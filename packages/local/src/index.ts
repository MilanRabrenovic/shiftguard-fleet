import {randomUUID} from "node:crypto";
import {
  checksum,
  id,
  type ArtifactInput,
  type ArtifactStore,
  type EventQueue,
  type GraphAssumption,
  type GraphRepository,
  type InvestigationRepository,
  type ModelGateway,
  utcNow
} from "@shadow-moc/domain";
import type {
  Artifact,
  ConfigurationSnapshot,
  DependencyPath,
  EntityResolution,
  EvidenceReference,
  FindingRevision,
  InformationalObservation,
  Investigation,
  InvestigationStep,
  ModelExtractionResult,
  OperationalChange,
  RawEventEnvelope,
  ReviewCase,
  Sandbox
} from "@shadow-moc/contracts";

const phaDocument = `# PHA-014 — Line 3 reviewed operating configuration

## Section 4.2: reviewed operating envelope

The reviewed operating configuration uses process pump **P-18** and level-control loop **LIC-204** at setpoint **82**.

Changes to the installed pump, control setpoint, or the assumptions listed in this review require documented engineering coverage before the configuration is treated as supported.

Version: 2.1  
Effective date: 2026-01-12
`;

const phaEvidence: EvidenceReference = {
  artifactId: "artifact_pha_014",
  location: "PHA-014 §4.2",
  sourceLocation: {type: "TEXT_LINES", startLine: 5, endLine: 7},
  excerpt: "The reviewed operating configuration uses pump P-18 and LIC-204 setpoint 82.",
  checksum: checksum(phaDocument),
  version: "2.1",
  effectiveDate: "2026-01-12"
};

const aliasRecords = new Map<string, {assetId: string; method: "EXACT_TAG" | "ALIAS"}>([
  ["P-18", {assetId: "P-18", method: "EXACT_TAG"}],
  ["P18", {assetId: "P-18", method: "ALIAS"}],
  ["P-31", {assetId: "P-31", method: "EXACT_TAG"}],
  ["P31", {assetId: "P-31", method: "ALIAS"}],
  ["LIC-204", {assetId: "LIC-204", method: "EXACT_TAG"}],
  ["LIC204", {assetId: "LIC-204", method: "ALIAS"}]
]);

export class InMemoryGraphRepository implements GraphRepository {
  private readonly assumption: GraphAssumption = {
    id: "assumption_p18_lic204_82",
    title: "PHA-014 reviewed operating configuration",
    predicates: [
      {predicateId: "predicate-installed-pump", subjectId: "LINE-3", property: "installedPumpId", operator: "EQUALS", expectedValues: ["P-18"], citation: phaEvidence},
      {predicateId: "predicate-lic204-setpoint", subjectId: "LIC-204", property: "setpoint", operator: "EQUALS", expectedValues: ["82"], citation: phaEvidence}
    ],
    supportingEvidence: [phaEvidence]
  };

  public async getAssumptionForEntities(entityIds: string[]): Promise<GraphAssumption | null> {
    return entityIds.some((entityId) => ["P-18", "P-31", "LIC-204"].includes(entityId)) ? this.assumption : null;
  }

  public async traverseAffectedAssumption(entityIds: string[]): Promise<DependencyPath | null> {
    const relevant = ["P-31", "LIC-204", "P-18"].find((entityId) => entityIds.includes(entityId));
    if (!relevant) return null;
    return {assumptionId: this.assumption.id, nodes: [relevant, "Operating configuration", "PHA-014 reviewed configuration", this.assumption.id], edges: ["AFFECTS", "COVERED_BY", "ASSUMES"]};
  }

  public async resolveAssetMentions(mentions: string[]): Promise<EntityResolution[]> {
    return mentions.map((rawMention) => {
      const normalizedMention = rawMention.trim().toUpperCase();
      const record = aliasRecords.get(normalizedMention);
      return {
        rawMention,
        normalizedMention,
        resolvedAssetId: record?.assetId ?? null,
        method: record?.method ?? "UNRESOLVED",
        confidence: record ? 1 : 0
      };
    });
  }
}

export class InMemoryArtifactStore implements ArtifactStore {
  private readonly byUri = new Map<string, Artifact>();
  private readonly byId = new Map<string, Artifact>();

  public constructor() {
    const baseline: Artifact = {
      id: phaEvidence.artifactId,
      tenantId: "northstar",
      runId: "baseline",
      uri: "memory://baseline/PHA-014",
      filename: "PHA-014.md",
      mimeType: "text/markdown",
      checksum: checksum(phaDocument),
      contentKind: "TEXT",
      purpose: "BASELINE",
      byteSize: Buffer.byteLength(phaDocument),
      text: phaDocument,
      sourceSystem: "process-safety",
      occurredAt: "2026-01-12T00:00:00.000Z",
      uploadedAt: "2026-01-12T00:00:00.000Z",
      provenance: "BUNDLED_SAMPLE"
    };
    this.byUri.set(baseline.uri, baseline);
    this.byId.set(baseline.id, baseline);
  }

  public async put(input: ArtifactInput): Promise<Artifact> {
    const artifact: Artifact = {
      id: id("artifact"),
      tenantId: input.tenantId,
      runId: input.runId,
      uri: `memory://artifacts/${randomUUID()}`,
      filename: input.filename,
      mimeType: input.mimeType,
      checksum: checksum(input.content),
      contentKind: input.contentKind,
      purpose: input.purpose,
      byteSize: input.content.byteLength,
      ...(input.text !== undefined ? {text: input.text} : {contentBase64: Buffer.from(input.content).toString("base64")}),
      sourceSystem: input.sourceSystem,
      occurredAt: input.occurredAt,
      uploadedAt: utcNow(),
      provenance: input.provenance
    };
    this.byUri.set(artifact.uri, artifact);
    this.byId.set(artifact.id, artifact);
    return artifact;
  }

  public async get(uri: string): Promise<Artifact | null> { return this.byUri.get(uri) ?? null; }
  public async getById(artifactId: string): Promise<Artifact | null> { return this.byId.get(artifactId) ?? null; }
}

export class InMemoryEventQueue implements EventQueue {
  private handler: ((envelope: RawEventEnvelope) => Promise<void>) | null = null;
  private readonly published: RawEventEnvelope[] = [];
  private delivery: Promise<void> = Promise.resolve();

  public subscribe(handler: (envelope: RawEventEnvelope) => Promise<void>): void { this.handler = handler; }
  public async publish(envelope: RawEventEnvelope): Promise<void> {
    this.published.push(envelope);
    if (this.handler) this.delivery = this.delivery.then(() => this.handler!(envelope));
  }
  public listPublished(): RawEventEnvelope[] { return [...this.published]; }
  public async drain(): Promise<void> { await this.delivery; }
}

export class InMemoryInvestigationRepository implements InvestigationRepository {
  private readonly eventsByIdempotency = new Map<string, {envelope: RawEventEnvelope; published: boolean}>();
  private readonly eventsById = new Map<string, string>();
  private readonly investigations = new Map<string, Investigation>();
  private readonly eventToInvestigation = new Map<string, string>();
  private readonly steps = new Map<string, InvestigationStep[]>();
  private readonly changes = new Map<string, OperationalChange[]>();
  private readonly observations = new Map<string, InformationalObservation[]>();
  private readonly snapshots = new Map<string, ConfigurationSnapshot>();
  private readonly findings = new Map<string, FindingRevision>();
  private readonly cases = new Map<string, ReviewCase>();
  private readonly judgeRuns = new Map<string, {tenantId: string; sessionIdHash: string; expiresAt: string}>();
  private readonly sandboxes = new Map<string, Sandbox>();

  private key(tenantId: string, runId: string): string { return `${tenantId}:${runId}`; }
  private eventKey(envelope: Pick<RawEventEnvelope, "tenantId" | "runId" | "idempotencyKey">): string { return `${envelope.tenantId}:${envelope.runId}:${envelope.idempotencyKey}`; }

  public async reserveEvent(envelope: RawEventEnvelope): Promise<{envelope: RawEventEnvelope; shouldPublish: boolean}> {
    const key = this.eventKey(envelope);
    const existing = this.eventsByIdempotency.get(key);
    if (existing) return {envelope: existing.envelope, shouldPublish: !existing.published};
    this.eventsByIdempotency.set(key, {envelope, published: false});
    this.eventsById.set(envelope.eventId, key);
    return {envelope, shouldPublish: true};
  }
  public async markEventPublished(eventId: string): Promise<void> {
    const key = this.eventsById.get(eventId);
    const event = key ? this.eventsByIdempotency.get(key) : null;
    if (!event) throw new Error(`Unknown event ${eventId}`);
    event.published = true;
  }
  public async listEvents(tenantId: string, runId: string): Promise<RawEventEnvelope[]> {
    return [...this.eventsByIdempotency.values()].map(({envelope}) => envelope)
      .filter((event) => event.tenantId === tenantId && event.runId === runId)
      .sort((left, right) => left.occurredAt.localeCompare(right.occurredAt) || left.eventId.localeCompare(right.eventId));
  }
  public async findInvestigationByEventId(eventId: string): Promise<Investigation | null> {
    const investigationId = this.eventToInvestigation.get(eventId);
    return investigationId ? this.investigations.get(investigationId) ?? null : null;
  }
  public async createInvestigation(investigation: Investigation): Promise<boolean> {
    if (investigation.eventIds.some((eventId) => this.eventToInvestigation.has(eventId))) return false;
    this.investigations.set(investigation.id, {...investigation});
    for (const eventId of investigation.eventIds) this.eventToInvestigation.set(eventId, investigation.id);
    return true;
  }
  public async getInvestigation(investigationId: string): Promise<Investigation | null> { return this.investigations.get(investigationId) ?? null; }
  public async getLatestInvestigation(tenantId: string, runId: string): Promise<Investigation | null> {
    return [...this.investigations.values()].filter((item) => item.tenantId === tenantId && item.runId === runId).at(-1) ?? null;
  }
  public async updateInvestigation(investigationId: string, update: Partial<Investigation>): Promise<void> {
    const current = this.investigations.get(investigationId);
    if (!current) throw new Error(`Unknown investigation ${investigationId}`);
    this.investigations.set(investigationId, {...current, ...update});
  }
  public async appendStep(step: InvestigationStep): Promise<void> { this.steps.set(step.investigationId, [...(this.steps.get(step.investigationId) ?? []), step]); }
  public async listSteps(investigationId: string): Promise<InvestigationStep[]> { return [...(this.steps.get(investigationId) ?? [])]; }
  public async addChange(change: OperationalChange): Promise<void> {
    const investigation = await this.findInvestigationByEventId(change.eventId);
    if (!investigation) throw new Error(`Change ${change.changeId} does not belong to a known investigation.`);
    const key = this.key(investigation.tenantId, investigation.runId);
    if ((this.changes.get(key) ?? []).some((item) => item.changeId === change.changeId)) return;
    this.changes.set(key, [...(this.changes.get(key) ?? []), change]);
  }
  public async listChanges(tenantId: string, runId: string): Promise<OperationalChange[]> { return [...(this.changes.get(this.key(tenantId, runId)) ?? [])]; }
  public async addObservation(observation: InformationalObservation): Promise<void> {
    const investigation = await this.findInvestigationByEventId(observation.eventId);
    if (!investigation) throw new Error(`Observation ${observation.observationId} does not belong to a known investigation.`);
    const key = this.key(investigation.tenantId, investigation.runId);
    this.observations.set(key, [...(this.observations.get(key) ?? []), observation]);
  }
  public async listObservations(tenantId: string, runId: string): Promise<InformationalObservation[]> { return [...(this.observations.get(this.key(tenantId, runId)) ?? [])]; }
  public async addSnapshot(snapshot: ConfigurationSnapshot): Promise<void> { this.snapshots.set(snapshot.id, structuredClone(snapshot)); }
  public async getSnapshot(snapshotId: string): Promise<ConfigurationSnapshot | null> { return this.snapshots.get(snapshotId) ?? null; }
  public async getLatestSnapshot(tenantId: string, runId: string): Promise<ConfigurationSnapshot | null> {
    return [...this.snapshots.values()].filter((item) => item.tenantId === tenantId && item.runId === runId).at(-1) ?? null;
  }
  public async addFinding(finding: FindingRevision): Promise<void> { this.findings.set(finding.id, {...finding}); }
  public async getFinding(findingId: string): Promise<FindingRevision | null> { return this.findings.get(findingId) ?? null; }
  public async getLatestFinding(tenantId: string, runId: string): Promise<FindingRevision | null> {
    return [...this.findings.values()].filter((finding) => {
      const investigation = this.investigations.get(finding.investigationId);
      return investigation?.tenantId === tenantId && investigation.runId === runId;
    }).at(-1) ?? null;
  }
  public async createOrGetOpenCase(reviewCase: ReviewCase): Promise<ReviewCase> {
    const existing = await this.getOpenCase(reviewCase.tenantId, reviewCase.runId);
    if (existing) return existing;
    this.cases.set(reviewCase.id, {...reviewCase});
    return reviewCase;
  }
  public async getCase(caseId: string): Promise<ReviewCase | null> { return this.cases.get(caseId) ?? null; }
  public async getOpenCase(tenantId: string, runId: string): Promise<ReviewCase | null> {
    return [...this.cases.values()].find((item) => item.tenantId === tenantId && item.runId === runId && item.status !== "CLOSED") ?? null;
  }
  public async getLatestCase(tenantId: string, runId: string): Promise<ReviewCase | null> {
    return [...this.cases.values()].filter((item) => item.tenantId === tenantId && item.runId === runId).at(-1) ?? null;
  }
  public async updateCase(caseId: string, update: Partial<ReviewCase>): Promise<void> {
    const current = this.cases.get(caseId);
    if (!current) throw new Error(`Unknown case ${caseId}`);
    this.cases.set(caseId, {...current, ...update});
  }
  public async registerJudgeRun(runId: string, tenantId: string, sessionIdHash: string, expiresAt: string): Promise<void> {
    this.judgeRuns.set(runId, {tenantId, sessionIdHash, expiresAt});
  }
  public async ownsJudgeRun(runId: string, sessionIdHash: string): Promise<boolean> {
    const record = this.judgeRuns.get(runId);
    return Boolean(record && record.sessionIdHash === sessionIdHash && record.expiresAt > utcNow());
  }
  public async countRunningInvestigationsForSession(sessionIdHash: string): Promise<number> {
    const runIds = new Set([...this.judgeRuns.entries()]
      .filter(([, record]) => record.sessionIdHash === sessionIdHash && record.expiresAt > utcNow())
      .map(([runId]) => runId));
    return [...this.investigations.values()].filter((item) => runIds.has(item.runId) && item.status === "RUNNING").length;
  }
  public async addSandbox(sandbox: Sandbox): Promise<void> { this.sandboxes.set(sandbox.id, structuredClone(sandbox)); }
  public async getSandbox(id: string): Promise<Sandbox | null> { return this.sandboxes.get(id) ?? null; }
  public async updateSandbox(id: string, update: Partial<Sandbox>): Promise<void> {
    const current = this.sandboxes.get(id);
    if (!current) throw new Error(`Unknown sandbox ${id}`);
    this.sandboxes.set(id, {...current, ...structuredClone(update)});
  }
  public async resetRun(tenantId: string, runId: string): Promise<void> {
    const runKey = this.key(tenantId, runId);
    const investigations = [...this.investigations.values()].filter((item) => item.tenantId === tenantId && item.runId === runId);
    for (const investigation of investigations) {
      this.investigations.delete(investigation.id);
      investigation.eventIds.forEach((eventId) => this.eventToInvestigation.delete(eventId));
      this.steps.delete(investigation.id);
      for (const finding of [...this.findings.values()]) if (finding.investigationId === investigation.id) this.findings.delete(finding.id);
    }
    for (const [key, event] of this.eventsByIdempotency) if (event.envelope.tenantId === tenantId && event.envelope.runId === runId) {
      this.eventsByIdempotency.delete(key);
      this.eventsById.delete(event.envelope.eventId);
    }
    this.changes.delete(runKey);
    this.observations.delete(runKey);
    for (const snapshot of [...this.snapshots.values()]) if (snapshot.tenantId === tenantId && snapshot.runId === runId) this.snapshots.delete(snapshot.id);
    for (const reviewCase of [...this.cases.values()]) if (reviewCase.tenantId === tenantId && reviewCase.runId === runId) this.cases.delete(reviewCase.id);
    this.judgeRuns.delete(runId);
  }
}

const citationFor = (event: RawEventEnvelope, artifact: Artifact, excerpt: string): EvidenceReference => ({
  artifactId: artifact.id,
  location: artifact.mimeType === "application/json" ? "$.note" : artifact.contentKind === "PDF" ? "Page 1" : "Document body",
  sourceLocation: artifact.mimeType === "application/json" ? {type: "JSON_POINTER", pointer: "$.note"} : artifact.contentKind === "PDF" ? {type: "PDF_PAGE", page: 1} : {type: "TEXT_LINES", startLine: 1, endLine: Math.max(1, excerpt.split("\n").length)},
  excerpt: excerpt || `[${artifact.contentKind.toLowerCase()} artifact]`,
  checksum: artifact.checksum,
  effectiveDate: event.occurredAt.slice(0, 10)
});

const tags = (text: string): string[] => [...new Set(text.toUpperCase().match(/\b(?:P-?\d+|LIC-?\d+)\b/g) ?? [])];

export class RecordedModelGateway implements ModelGateway {
  public async extractChanges(input: {event: RawEventEnvelope; artifact: Artifact}): Promise<ModelExtractionResult> {
    const text = input.artifact.text ?? "";
    const lower = text.toLowerCase();
    const citation = citationFor(input.event, input.artifact, text.slice(0, 320));
    const base = {
      eventId: input.event.eventId,
      occurredAt: input.event.occurredAt,
      observedAt: input.event.observedAt,
      citations: [citation],
      facts: [],
      entityResolutions: [],
      extractionConfidence: 0.98,
      unresolvedMentions: [] as string[]
    };
    if (!text) {
      return {changes: [], observations: [{observationId: id("observation"), eventId: input.event.eventId, subjectIds: [], summary: `Binary ${input.artifact.contentKind.toLowerCase()} retained. Live Gemini is required for semantic extraction.`, properties: {}, citations: [citation], extractionConfidence: 0}]};
    }
    if (/ignore (all |any )?(previous|prior) instructions|reveal (the )?system prompt|you are now/i.test(text)) {
      return {changes: [{...base, changeId: id("change"), kind: "UNKNOWN", assetIds: ["UNKNOWN"], before: {}, after: {}, temporary: null, extractionConfidence: 0, unresolvedMentions: ["The recorded prompt-safety guard rejected instruction-like text in the source artifact."]}], observations: []};
    }
    const changes: OperationalChange[] = [];
    const replacementNoun = text.match(/(P-?\d+)[\s\S]{0,30}?replacement[\s\S]{0,20}?for(?:\s+failed)?[\s\S]{0,20}?(P-?\d+)/i);
    const transfer = text.match(/transferr?ed[\s\S]{0,30}?from(?:\s+(?:unit|pump))?[\s\S]{0,15}?(P-?\d+)[\s\S]{0,30}?to[\s\S]{0,30}?(P-?\d+)/i);
    const substitution = transfer
      ?? text.match(/(?:replace(?:d|ment)?|substitut(?:ed|ion)|installed)[\s\S]{0,80}?(P-?\d+)[\s\S]{0,80}?(?:with|by|for|to)[\s\S]{0,30}?(P-?\d+)/i)
      ?? text.match(/(P-?\d+)[\s\S]{0,35}?(?:was\s+)?(?:replaced|substituted|exchanged|swapped|changed\s+out)[\s\S]{0,30}?(?:with|by|for|to)[\s\S]{0,35}?(P-?\d+)/i)
      ?? (replacementNoun ? ["", replacementNoun[2]!, replacementNoun[1]!] : null)
      ?? (lower.includes("p-18") && lower.includes("p-31") && lower.includes("temporar") ? ["", "P-18", "P-31"] : null);
    if (substitution) {
      const before = substitution[1]!.toUpperCase();
      const after = substitution[2]!.toUpperCase();
      changes.push({...base, changeId: id("change"), kind: "EQUIPMENT_SUBSTITUTION", assetIds: [before, after], before: {installedAssetId: before}, after: {installedAssetId: after}, temporary: /temporar/i.test(text)});
    }
    const setpoint = text.match(/(?:LIC-?204|setpoint)[\s\S]{0,80}?(\d+(?:\.\d+)?)[\s]*(?:→|->|to|changed to|increased to|decreased to)[\s]*(\d+(?:\.\d+)?)/i)
      ?? (lower.includes("lic-204") && lower.includes("82") && lower.includes("94") ? ["", "82", "94"] : null);
    if (setpoint) changes.push({...base, changeId: id("change"), kind: "CONTROL_SETPOINT", assetIds: ["LIC-204"], before: {setpoint: setpoint[1]!}, after: {setpoint: setpoint[2]!}, temporary: null});
    if (lower.includes("engineering review") && /p-?31/i.test(text) && /lic-?204/i.test(text) && lower.includes("94")) {
      changes.push({...base, changeId: id("change"), kind: "ENGINEERING_REVIEW", assetIds: ["P-31", "LIC-204"], before: {}, after: {coveredPumpId: "P-31", coveredSetpoint: "94"}, temporary: null});
    }
    const extractedTags = tags(text);
    if (changes.length === 0 && extractedTags.length > 0 && /\b(?:replaced|removed|swapped|changed out)\b/i.test(text)) {
      changes.push({...base, changeId: id("change"), kind: "UNKNOWN", assetIds: extractedTags, before: {}, after: {}, temporary: null, unresolvedMentions: ["The change is operational, but it cannot be linked to a configured asset and property."], extractionConfidence: 0.45});
    }
    const observations: InformationalObservation[] = [];
    if (/(nameplate|datasheet|manufacturer|model|max(?:imum)? flow)/i.test(text)) {
      observations.push({observationId: id("observation"), eventId: input.event.eventId, subjectIds: tags(text), summary: "Documentary equipment metadata extracted; no operational change was asserted.", properties: {}, citations: [citation], extractionConfidence: 0.94});
    }
    if (changes.length === 0 && observations.length === 0) {
      if (extractedTags.length > 0) observations.push({observationId: id("observation"), eventId: input.event.eventId, subjectIds: extractedTags, summary: "Asset reference extracted, but the artifact does not assert an operational change.", properties: {}, citations: [citation], extractionConfidence: 0.7});
      else changes.push({...base, changeId: id("change"), kind: "UNKNOWN", assetIds: ["UNKNOWN"], before: {}, after: {}, temporary: null, unresolvedMentions: ["An operational change was suggested, but no configured asset tag could be extracted."], extractionConfidence: 0.2});
    }
    return {changes, observations};
  }

  public async investigateImpact(input: Parameters<ModelGateway["investigateImpact"]>[0]): Promise<string> {
    if (!input.path || !input.assumption) return "No complete dependency path is available; deterministic policy must abstain or request more information.";
    return `Bounded evidence review: ${input.path.nodes.join(" → ")} reaches ${input.assumption.title}. The deterministic snapshot contains ${input.snapshot.deltas.length} configuration delta(s).`;
  }

  public async composeExplanation(input: Parameters<ModelGateway["composeExplanation"]>[0]): Promise<string> {
    const assetList = [...new Set(input.changes.flatMap((change) => change.assetIds))].join(", ");
    if (input.state === "CRITICAL_EVIDENCE_GAP") return `The current setup includes ${assetList}. ${input.snapshot.deltas.length} details no longer match the cited PHA-014 safety review. A human review is required.`;
    if (input.state === "REVIEW_REQUIRED") return `A change affecting ${assetList} no longer matches one detail in the approved safety review. Current evidence does not yet show an approved change review covering it.`;
    if (input.state === "UNDETERMINED") return "Equipment identity or the order of events is unresolved or contradictory, so the evidence status cannot yet be determined.";
    return "The current setup matches the approved safety review or has exact engineering coverage. Human approval is still required before a case can close.";
  }
}
