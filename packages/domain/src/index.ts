import {createHash, randomUUID} from "node:crypto";

export * from "./shiftguard.js";
export * from "./shiftguard-calibration.js";
import type {
  Artifact,
  ArtifactContentKind,
  ArtifactPurpose,
  AssumptionPredicate,
  CaseStatus,
  ConfigurationFact,
  ConfigurationSnapshot,
  CreateEventRequest,
  DependencyPath,
  EntityResolution,
  EvidenceReference,
  FindingRevision,
  FindingState,
  InformationalObservation,
  Investigation,
  InvestigationStep,
  ModelExtractionResult,
  OperationalChange,
  RawEventEnvelope,
  ReviewCase,
  RunOutcome
} from "@shadow-moc/contracts";

export interface GraphAssumption {
  id: string;
  title: string;
  predicates: AssumptionPredicate[];
  supportingEvidence: EvidenceReference[];
}

export interface GraphRepository {
  getAssumptionForEntities(entityIds: string[]): Promise<GraphAssumption | null>;
  traverseAffectedAssumption(entityIds: string[]): Promise<DependencyPath | null>;
  resolveAssetMentions(mentions: string[]): Promise<EntityResolution[]>;
}

export interface ArtifactInput {
  tenantId: string;
  runId: string;
  filename: string;
  mimeType: string;
  content: Uint8Array;
  text?: string;
  contentKind: ArtifactContentKind;
  purpose: ArtifactPurpose;
  sourceSystem: string;
  occurredAt: string;
  provenance: "BUNDLED_SAMPLE" | "JUDGE_SUPPLIED";
}

export interface ArtifactStore {
  put(input: ArtifactInput): Promise<Artifact>;
  get(uri: string): Promise<Artifact | null>;
  getById(id: string): Promise<Artifact | null>;
}

export interface EventQueue {
  publish(envelope: RawEventEnvelope): Promise<void>;
  subscribe(handler: (envelope: RawEventEnvelope) => Promise<void>): void;
}

export interface EventLedger {
  reserveEvent(envelope: RawEventEnvelope): Promise<{envelope: RawEventEnvelope; shouldPublish: boolean}>;
  markEventPublished(eventId: string): Promise<void>;
  listEvents(tenantId: string, runId: string): Promise<RawEventEnvelope[]>;
}

export interface ModelGateway {
  extractChanges(input: {event: RawEventEnvelope; artifact: Artifact}): Promise<ModelExtractionResult>;
  investigateImpact(input: {
    assumption: GraphAssumption | null;
    path: DependencyPath | null;
    changes: OperationalChange[];
    snapshot: ConfigurationSnapshot;
  }): Promise<string>;
  composeExplanation(input: {
    state: FindingState;
    assumption: GraphAssumption | null;
    changes: OperationalChange[];
    snapshot: ConfigurationSnapshot;
    missingEvidence: string[];
    ruleIds: string[];
  }): Promise<string>;
}

export interface NotificationDestination {
  notify(input: {reviewCase: ReviewCase; finding: FindingRevision}): Promise<void>;
}

export class NoopNotificationDestination implements NotificationDestination {
  public async notify(): Promise<void> {}
}

export interface InvestigationRepository extends EventLedger {
  findInvestigationByEventId(eventId: string): Promise<Investigation | null>;
  createInvestigation(investigation: Investigation): Promise<boolean>;
  getInvestigation(id: string): Promise<Investigation | null>;
  getLatestInvestigation(tenantId: string, runId: string): Promise<Investigation | null>;
  updateInvestigation(id: string, update: Partial<Investigation>): Promise<void>;
  appendStep(step: InvestigationStep): Promise<void>;
  listSteps(investigationId: string): Promise<InvestigationStep[]>;
  addChange(change: OperationalChange): Promise<void>;
  listChanges(tenantId: string, runId: string): Promise<OperationalChange[]>;
  addObservation(observation: InformationalObservation): Promise<void>;
  listObservations(tenantId: string, runId: string): Promise<InformationalObservation[]>;
  addSnapshot(snapshot: ConfigurationSnapshot): Promise<void>;
  getSnapshot(id: string): Promise<ConfigurationSnapshot | null>;
  getLatestSnapshot(tenantId: string, runId: string): Promise<ConfigurationSnapshot | null>;
  addFinding(finding: FindingRevision): Promise<void>;
  getFinding(id: string): Promise<FindingRevision | null>;
  getLatestFinding(tenantId: string, runId: string): Promise<FindingRevision | null>;
  createOrGetOpenCase(reviewCase: ReviewCase): Promise<ReviewCase>;
  getCase(id: string): Promise<ReviewCase | null>;
  getOpenCase(tenantId: string, runId: string): Promise<ReviewCase | null>;
  getLatestCase(tenantId: string, runId: string): Promise<ReviewCase | null>;
  updateCase(id: string, update: Partial<ReviewCase>): Promise<void>;
  registerJudgeRun(runId: string, tenantId: string, sessionIdHash: string, expiresAt: string): Promise<void>;
  ownsJudgeRun(runId: string, sessionIdHash: string): Promise<boolean>;
  countRunningInvestigationsForSession(sessionIdHash: string): Promise<number>;
  addSandbox(sandbox: import("@shadow-moc/contracts").Sandbox): Promise<void>;
  getSandbox(id: string): Promise<import("@shadow-moc/contracts").Sandbox | null>;
  updateSandbox(id: string, update: Partial<import("@shadow-moc/contracts").Sandbox>): Promise<void>;
  resetRun(tenantId: string, runId: string): Promise<void>;
}

export const utcNow = (): string => new Date().toISOString();
export const id = (prefix: string): string => `${prefix}_${randomUUID()}`;
export const checksum = (content: string | Uint8Array): string => createHash("sha256").update(content).digest("hex");

export const contentKindForMimeType = (mimeType: string): ArtifactContentKind => {
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType.startsWith("image/")) return "IMAGE";
  return "TEXT";
};

export class EventIngestionService {
  public constructor(
    private readonly artifacts: ArtifactStore,
    private readonly queue: EventQueue,
    private readonly ledger?: EventLedger,
    private readonly bundledChecksums: ReadonlySet<string> = new Set()
  ) {}

  public async ingest(input: CreateEventRequest): Promise<RawEventEnvelope> {
    const content = input.text !== undefined ? Buffer.from(input.text, "utf8") : Buffer.from(input.contentBase64!, "base64");
    const digest = checksum(content);
    const observedAt = utcNow();
    if (input.supersedesEventId) await this.assertValidSupersession(input, input.supersedesEventId);
    const artifact = await this.artifacts.put({
      tenantId: input.tenantId,
      runId: input.runId,
      filename: input.filename,
      mimeType: input.mimeType,
      content,
      text: input.text,
      contentKind: contentKindForMimeType(input.mimeType),
      purpose: input.purpose ?? "OPERATIONAL_CHANGE",
      sourceSystem: input.sourceSystem,
      occurredAt: input.occurredAt,
      provenance: this.bundledChecksums.has(digest) ? "BUNDLED_SAMPLE" : "JUDGE_SUPPLIED"
    });
    const envelope: RawEventEnvelope = {
      eventId: id("evt"),
      tenantId: input.tenantId,
      runId: input.runId,
      artifactUri: artifact.uri,
      mimeType: input.mimeType,
      sourceSystem: input.sourceSystem,
      occurredAt: input.occurredAt,
      observedAt,
      idempotencyKey: input.idempotencyKey,
      ...(input.supersedesEventId ? {supersedesEventId: input.supersedesEventId} : {})
    };
    const reservation = this.ledger
      ? await this.ledger.reserveEvent(envelope)
      : {envelope, shouldPublish: true};
    if (reservation.shouldPublish) {
      await this.queue.publish(reservation.envelope);
      await this.ledger?.markEventPublished(reservation.envelope.eventId);
    }
    return reservation.envelope;
  }

  private async assertValidSupersession(input: CreateEventRequest, targetEventId: string): Promise<void> {
    if (!this.ledger) throw new Error("Corrections require a durable event ledger.");
    const events = await this.ledger.listEvents(input.tenantId, input.runId);
    const target = events.find((event) => event.eventId === targetEventId);
    if (!target) throw new Error("supersedesEventId must reference an event in the same tenant and run.");
    const byId = new Map(events.map((event) => [event.eventId, event]));
    const visited = new Set<string>();
    let current: RawEventEnvelope | undefined = target;
    while (current?.supersedesEventId) {
      if (visited.has(current.eventId)) throw new Error("Supersession cycles are not allowed.");
      visited.add(current.eventId);
      current = byId.get(current.supersedesEventId);
    }
  }
}

const configuredIdKeys = ["installedAssetId", "coveredPumpId"];

export const resolveOperationalChange = async (
  change: OperationalChange,
  graph: GraphRepository
): Promise<OperationalChange> => {
  const rawMentions = [...new Set([
    ...change.assetIds,
    ...configuredIdKeys.flatMap((key) => [change.before[key], change.after[key]]).filter((value): value is string => Boolean(value))
  ].filter((value) => value !== "UNKNOWN"))];
  const resolutions = await graph.resolveAssetMentions(rawMentions);
  const byNormalized = new Map(resolutions.map((resolution) => [resolution.normalizedMention, resolution]));
  const unresolved = new Set(change.unresolvedMentions);
  const normalize = (value: string): string => {
    if (value === "UNKNOWN") return value;
    const normalized = value.trim().toUpperCase();
    const resolution = byNormalized.get(normalized);
    if (resolution?.resolvedAssetId) return resolution.resolvedAssetId;
    unresolved.add(`Unmapped asset identifier: ${value}`);
    return "UNKNOWN";
  };
  const normalizeConfiguration = (configuration: Record<string, string>): Record<string, string> => {
    const next = {...configuration};
    for (const key of configuredIdKeys) if (next[key]) next[key] = normalize(next[key]);
    return next;
  };
  return {
    ...change,
    assetIds: [...new Set(change.assetIds.map(normalize))],
    before: normalizeConfiguration(change.before),
    after: normalizeConfiguration(change.after),
    entityResolutions: resolutions,
    unresolvedMentions: [...unresolved]
  };
};

const deriveFacts = (change: OperationalChange): ConfigurationFact[] => {
  if (change.facts.length > 0) return change.facts;
  const citation = change.citations[0];
  if (!citation) return [];
  const create = (subjectId: string, property: string, value: string, previousValue?: string): ConfigurationFact => ({
    factId: id("fact"),
    eventId: change.eventId,
    subjectId,
    property,
    value,
    ...(previousValue ? {previousValue} : {}),
    occurredAt: change.occurredAt,
    observedAt: change.observedAt,
    citation
  });
  if (change.kind === "EQUIPMENT_SUBSTITUTION" && change.after.installedAssetId) {
    return [create("LINE-3", "installedPumpId", change.after.installedAssetId, change.before.installedAssetId)];
  }
  if (change.kind === "CONTROL_SETPOINT" && change.after.setpoint) {
    return [create(change.assetIds.find((assetId) => assetId === "LIC-204") ?? change.assetIds[0]!, "setpoint", change.after.setpoint, change.before.setpoint)];
  }
  return [];
};

const isOperational = (change: OperationalChange): boolean =>
  ["EQUIPMENT_SUBSTITUTION", "CONTROL_SETPOINT", "UNKNOWN"].includes(change.kind);

const activeEventIds = (events: RawEventEnvelope[]): {active: Set<string>; superseded: string[]} => {
  const superseded = new Set(events.flatMap((event) => event.supersedesEventId ? [event.supersedesEventId] : []));
  return {active: new Set(events.filter((event) => !superseded.has(event.eventId)).map((event) => event.eventId)), superseded: [...superseded]};
};

export interface SnapshotBuildResult {
  snapshot: ConfigurationSnapshot;
  assumption: GraphAssumption | null;
  path: DependencyPath | null;
  activeChanges: OperationalChange[];
}

export const buildConfigurationSnapshot = async (input: {
  tenantId: string;
  runId: string;
  events: RawEventEnvelope[];
  changes: OperationalChange[];
  graph: GraphRepository;
}): Promise<SnapshotBuildResult> => {
  const {active, superseded} = activeEventIds(input.events);
  const activeChanges = input.changes.filter((change) => active.has(change.eventId));
  const entityIds = [...new Set(activeChanges.flatMap((change) => change.assetIds).filter((assetId) => assetId !== "UNKNOWN"))];
  const assumption = await input.graph.getAssumptionForEntities(entityIds);
  const path = assumption ? await input.graph.traverseAffectedAssumption(entityIds) : null;
  const baselineFacts: ConfigurationFact[] = (assumption?.predicates ?? []).map((predicate) => ({
    factId: `baseline_${predicate.predicateId}`,
    eventId: "baseline",
    subjectId: predicate.subjectId,
    property: predicate.property,
    value: predicate.expectedValues[0]!,
    occurredAt: predicate.citation.effectiveDate ? `${predicate.citation.effectiveDate}T00:00:00.000Z` : "1970-01-01T00:00:00.000Z",
    observedAt: predicate.citation.effectiveDate ? `${predicate.citation.effectiveDate}T00:00:00.000Z` : "1970-01-01T00:00:00.000Z",
    citation: predicate.citation
  }));
  const facts = activeChanges.flatMap(deriveFacts);
  const grouped = new Map<string, ConfigurationFact[]>();
  for (const fact of facts) {
    const key = `${fact.subjectId}:${fact.property}`;
    grouped.set(key, [...(grouped.get(key) ?? []), fact]);
  }
  const currentFacts: ConfigurationFact[] = [];
  const contradictions: ConfigurationSnapshot["contradictions"] = [];
  for (const [key, candidates] of grouped) {
    const maxTime = [...candidates].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]!.occurredAt;
    const latest = candidates.filter((candidate) => candidate.occurredAt === maxTime);
    const values = [...new Set(latest.map((candidate) => candidate.value))];
    if (values.length > 1) {
      const [subjectId, property] = key.split(":");
      contradictions.push({subjectId: subjectId!, property: property!, eventIds: latest.map((fact) => fact.eventId), values});
      continue;
    }
    currentFacts.push([...latest].sort((a, b) => a.eventId.localeCompare(b.eventId))[0]!);
  }
  const factKeys = new Set([...baselineFacts, ...currentFacts].map((fact) => `${fact.subjectId}:${fact.property}`));
  const deltas: ConfigurationSnapshot["deltas"] = [];
  for (const key of factKeys) {
    const baseline = baselineFacts.find((fact) => `${fact.subjectId}:${fact.property}` === key) ?? null;
    const current = currentFacts.find((fact) => `${fact.subjectId}:${fact.property}` === key) ?? baseline;
    if ((baseline?.value ?? null) === (current?.value ?? null)) continue;
    const affected = assumption?.predicates.some((predicate) => `${predicate.subjectId}:${predicate.property}` === key) ?? false;
    deltas.push({
      subjectId: current?.subjectId ?? baseline!.subjectId,
      property: current?.property ?? baseline!.property,
      baselineValue: baseline?.value ?? null,
      currentValue: current?.value ?? null,
      eventId: current?.eventId === "baseline" ? null : current?.eventId ?? null,
      occurredAt: current?.eventId === "baseline" ? null : current?.occurredAt ?? null,
      observedAt: current?.eventId === "baseline" ? null : current?.observedAt ?? null,
      citation: current?.citation ?? baseline?.citation ?? null,
      affectedAssumptionIds: affected && assumption ? [assumption.id] : [],
      coverage: affected ? "STALE" : "UNKNOWN"
    });
  }
  const hasCoveringReview = activeChanges.some((change) => {
    if (change.kind !== "ENGINEERING_REVIEW") return false;
    const pump = currentFacts.find((fact) => fact.property === "installedPumpId")?.value;
    const setpoint = currentFacts.find((fact) => fact.property === "setpoint")?.value;
    return change.after.coveredPumpId === pump && change.after.coveredSetpoint === setpoint;
  });
  if (hasCoveringReview) for (const delta of deltas) if (delta.affectedAssumptionIds.length > 0) delta.coverage = "COVERED_BY_MOC";
  const affectedAssumptionIds = [...new Set(deltas.flatMap((delta) => delta.affectedAssumptionIds))];
  const coverage: ConfigurationSnapshot["coverage"] = contradictions.length > 0
    ? "UNKNOWN"
    : deltas.length === 0
      ? "MATCHES_CURRENT_CONFIGURATION"
      : hasCoveringReview
        ? "COVERED_BY_MOC"
        : affectedAssumptionIds.length > 0
          ? "STALE"
          : "UNKNOWN";
  return {
    snapshot: {
      id: id("snapshot"),
      tenantId: input.tenantId,
      runId: input.runId,
      createdAt: utcNow(),
      asOfOccurredAt: input.events.length > 0 ? [...input.events].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]!.occurredAt : null,
      baselineFacts,
      currentFacts,
      deltas,
      supersededEventIds: superseded,
      contradictions,
      affectedAssumptionIds,
      coverage
    },
    assumption,
    path,
    activeChanges
  };
};

export interface PolicyDecision {
  runOutcome: RunOutcome;
  state: FindingState | null;
  assumption: GraphAssumption | null;
  path: DependencyPath | null;
  changedEntityIds: string[];
  missingEvidence: string[];
  ruleIds: string[];
  supportingEvidence: EvidenceReference[];
}

export class DeterministicDriftPolicy {
  public evaluate(input: SnapshotBuildResult): PolicyDecision {
    const {snapshot, assumption, path, activeChanges} = input;
    const operational = activeChanges.filter(isOperational);
    const changedEntityIds = [...new Set(operational.flatMap((change) => change.assetIds))];
    if (operational.length === 0) {
      return {runOutcome: "NO_RELEVANT_CHANGE", state: null, assumption, path, changedEntityIds: [], missingEvidence: [], ruleIds: ["NO_OPERATIONAL_CHANGE"], supportingEvidence: assumption?.supportingEvidence ?? []};
    }
    const unresolved = operational.some((change) => change.unresolvedMentions.length > 0 || change.assetIds.includes("UNKNOWN"));
    const hasKnownIntersection = Boolean(assumption || path);
    if (unresolved && !hasKnownIntersection) {
      return {runOutcome: "MORE_INFORMATION_REQUIRED", state: null, assumption: null, path: null, changedEntityIds, missingEvidence: ["Provide a configured asset identity and baseline assumption before coverage can be evaluated."], ruleIds: ["BASELINE_CONTEXT_REQUIRED"], supportingEvidence: []};
    }
    if (unresolved) {
      return {runOutcome: "MORE_INFORMATION_REQUIRED", state: "UNDETERMINED", assumption, path, changedEntityIds, missingEvidence: ["A verified equipment identifier or control-loop mapping is required before coverage can be evaluated."], ruleIds: ["ENTITY_IDENTITY_REQUIRED"], supportingEvidence: assumption?.supportingEvidence ?? []};
    }
    if (!assumption || !path) {
      return {runOutcome: "MORE_INFORMATION_REQUIRED", state: null, assumption, path, changedEntityIds, missingEvidence: ["A mapped safety assumption is required for the changed configuration."], ruleIds: ["ASSUMPTION_MAPPING_REQUIRED"], supportingEvidence: []};
    }
    const relevantContradiction = snapshot.contradictions.some((contradiction) => assumption.predicates.some((predicate) => predicate.subjectId === contradiction.subjectId && predicate.property === contradiction.property));
    if (relevantContradiction) {
      return {runOutcome: "MORE_INFORMATION_REQUIRED", state: "UNDETERMINED", assumption, path, changedEntityIds, missingEvidence: ["Contradictory facts with the same operational timestamp must be corrected or superseded."], ruleIds: ["CONTRADICTORY_CURRENT_CONFIGURATION"], supportingEvidence: assumption.supportingEvidence};
    }
    if (snapshot.coverage === "COVERED_BY_MOC") {
      return {runOutcome: "FINDING_CREATED", state: "SUPPORTED", assumption, path, changedEntityIds, missingEvidence: [], ruleIds: ["ENGINEERING_REVIEW_COVERS_CONFIGURATION"], supportingEvidence: assumption.supportingEvidence};
    }
    if (snapshot.coverage === "MATCHES_CURRENT_CONFIGURATION") {
      return {runOutcome: "FINDING_CREATED", state: "SUPPORTED", assumption, path, changedEntityIds, missingEvidence: [], ruleIds: ["CURRENT_CONFIGURATION_MATCHES_BASELINE"], supportingEvidence: assumption.supportingEvidence};
    }
    const affectedDeltas = snapshot.deltas.filter((delta) => delta.affectedAssumptionIds.includes(assumption.id));
    if (affectedDeltas.length >= 2) {
      return {runOutcome: "FINDING_CREATED", state: "CRITICAL_EVIDENCE_GAP", assumption, path, changedEntityIds, missingEvidence: ["An approved change review (MOC) or engineering review covering the complete current setup."], ruleIds: ["COMPOUND_CONFIGURATION_OUTSIDE_EVIDENCE", "MOC_COVERAGE_REQUIRED"], supportingEvidence: assumption.supportingEvidence};
    }
    if (affectedDeltas.length === 1) {
      return {runOutcome: "FINDING_CREATED", state: "REVIEW_REQUIRED", assumption, path, changedEntityIds, missingEvidence: ["Approved evidence covering the changed configuration property."], ruleIds: ["ASSUMPTION_PREDICATE_CHANGED"], supportingEvidence: assumption.supportingEvidence};
    }
    return {runOutcome: "MORE_INFORMATION_REQUIRED", state: null, assumption, path, changedEntityIds, missingEvidence: ["The operational change is mapped, but no supported policy predicate describes it."], ruleIds: ["PREDICATE_MAPPING_REQUIRED"], supportingEvidence: assumption.supportingEvidence};
  }
}

export const statusForFinding = (state: FindingState): CaseStatus => state === "SUPPORTED" ? "AWAITING_HUMAN_APPROVAL" : "EVIDENCE_REQUESTED";
