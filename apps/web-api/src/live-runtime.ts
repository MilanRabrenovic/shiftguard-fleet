import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import {checksum, EventIngestionService} from "@shadow-moc/domain";
import {
  CloudStorageArtifactStore,
  ModelArmorPromptSafetyGuard,
  PubSubEventQueue,
  SpannerGraphRepository,
  SpannerInvestigationRepository,
  VertexAdkModelGateway
} from "@shadow-moc/google";
import {InvestigationWorker} from "@shadow-moc/worker";
import type {CreateEventRequest, CreateEvidenceRequest, RawEventEnvelope, ReviewCase, Sandbox} from "@shadow-moc/contracts";

const runtimeDir = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(runtimeDir, "../../../fixtures/northstar/runtime");

export interface RuntimeSurface {
  ingest(input: CreateEventRequest): Promise<RawEventEnvelope>;
  runCompoundDemo(runId: string): Promise<RawEventEnvelope[]>;
  runScenario(scenarioId: "compound-change" | "benign-covered" | "ambiguous-input", runId: string): Promise<RawEventEnvelope[]>;
  uploadEvidence(caseId: string, input: CreateEvidenceRequest): Promise<RawEventEnvelope>;
  approveCase(caseId: string, approver: string): Promise<ReviewCase>;
  getInvestigation(investigationId: string): Promise<unknown>;
  getCase(caseId: string): Promise<unknown>;
  getRunSummary(runId: string): Promise<unknown>;
  getArtifact(artifactId: string): Promise<unknown>;
  getPublicBaseline(): Promise<unknown>;
  createRun(sessionIdHash: string): Promise<string>;
  ownsRun(runId: string, sessionIdHash: string): Promise<boolean>;
  countActiveInvestigations(sessionIdHash: string): Promise<number>;
  createSandbox(sessionIdHash: string, name: string): Promise<Sandbox>;
  getSandbox(id: string, sessionIdHash: string): Promise<Sandbox | null>;
  updateSandbox(id: string, sessionIdHash: string, update: Partial<Sandbox>): Promise<Sandbox>;
  activateSandbox(id: string, sessionIdHash: string): Promise<Sandbox>;
  reset(runId: string): Promise<void>;
}

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for SHADOW_MOC_MODE=live. Recorded mode is never used as a fallback.`);
  return value;
};

/**
 * Live composition root. It creates the same domain worker as recorded mode, but
 * never subscribes in-process: Pub/Sub invokes the private worker Cloud Run service.
 */
export class LiveRuntime implements RuntimeSurface {
  private readonly projectId = required("GOOGLE_CLOUD_PROJECT");
  private readonly instanceId = required("SHADOW_MOC_SPANNER_INSTANCE");
  private readonly databaseId = required("SHADOW_MOC_SPANNER_DATABASE");
  private readonly artifactBucket = required("SHADOW_MOC_ARTIFACT_BUCKET");
  private readonly topic = required("SHADOW_MOC_PUBSUB_TOPIC");
  private readonly artifacts = new CloudStorageArtifactStore(this.artifactBucket);
  private readonly queue = new PubSubEventQueue(this.topic);
  private readonly graph = new SpannerGraphRepository(this.projectId, this.instanceId, this.databaseId);
  private readonly repository = new SpannerInvestigationRepository(this.projectId, this.instanceId, this.databaseId);
  private readonly model = new VertexAdkModelGateway(this.createPromptSafetyGuard());
  private readonly bundledChecksums = new Set<string>();
  private readonly ingestion = new EventIngestionService(this.artifacts, this.queue, this.repository, this.bundledChecksums);

  /** Keeps live worker dependencies explicit; Cloud Run invokes it in the worker service. */
  public readonly worker = new InvestigationWorker(this.artifacts, this.graph, this.repository, this.model);

  public async ingest(input: CreateEventRequest): Promise<RawEventEnvelope> {
    return this.ingestion.ingest(input);
  }

  public async runCompoundDemo(runId: string): Promise<RawEventEnvelope[]> {
    return this.runScenario("compound-change", runId);
  }

  public async runScenario(scenarioId: "compound-change" | "benign-covered" | "ambiguous-input", runId: string): Promise<RawEventEnvelope[]> {
    const fixtures = {
      "compound-change": [
        {filename: "maintenance_event.json", mimeType: "application/json", sourceSystem: "cmms", occurredAt: "2026-08-12T08:15:00.000Z"},
        {filename: "plc_audit.json", mimeType: "application/json", sourceSystem: "plc-audit", occurredAt: "2026-08-12T08:24:00.000Z"},
        {filename: "procurement_document.pdf", mimeType: "application/pdf", sourceSystem: "procurement", occurredAt: "2026-08-12T08:29:00.000Z"}
      ],
      "benign-covered": [
        {filename: "maintenance_event.json", mimeType: "application/json", sourceSystem: "cmms", occurredAt: "2026-08-12T09:15:00.000Z"},
        {filename: "plc_audit.json", mimeType: "application/json", sourceSystem: "plc-audit", occurredAt: "2026-08-12T09:24:00.000Z"},
        {filename: "engineering_review.txt", mimeType: "text/plain", sourceSystem: "engineering", occurredAt: "2026-08-12T09:29:00.000Z"}
      ],
      "ambiguous-input": [
        {filename: "ambiguous_note.txt", mimeType: "text/plain", sourceSystem: "cmms", occurredAt: "2026-08-12T10:15:00.000Z"}
      ]
    } as const;
    const events: RawEventEnvelope[] = [];
    for (const fixture of fixtures[scenarioId]) {
      const text = await readFile(join(fixturesDir, fixture.filename), "utf8");
      this.bundledChecksums.add(checksum(text));
      events.push(await this.ingest({
        tenantId: "northstar",
        runId,
        sourceSystem: fixture.sourceSystem,
        occurredAt: fixture.occurredAt,
        filename: fixture.filename,
        mimeType: fixture.mimeType,
        text,
        idempotencyKey: `${runId}:${fixture.filename}`
      }));
    }
    return events;
  }

  public async uploadEvidence(caseId: string, input: CreateEvidenceRequest): Promise<RawEventEnvelope> {
    const reviewCase = await this.requireCase(caseId);
    await this.repository.updateCase(reviewCase.id, {status: "EVIDENCE_RECEIVED", updatedAt: new Date().toISOString()});
    return this.ingest({
      tenantId: reviewCase.tenantId,
      runId: reviewCase.runId,
      sourceSystem: input.sourceSystem ?? "engineering",
      occurredAt: input.occurredAt ?? new Date().toISOString(),
      filename: input.filename,
      mimeType: input.mimeType,
      ...(input.text ? {text: input.text} : {contentBase64: input.contentBase64}),
      purpose: "ENGINEERING_EVIDENCE",
      ...(input.supersedesEventId ? {supersedesEventId: input.supersedesEventId} : {}),
      idempotencyKey: input.idempotencyKey
    });
  }

  public async approveCase(caseId: string, approver: string): Promise<ReviewCase> {
    const reviewCase = await this.requireCase(caseId);
    const finding = await this.repository.getFinding(reviewCase.currentFindingId);
    if (!finding || finding.state !== "SUPPORTED" || reviewCase.status !== "AWAITING_HUMAN_APPROVAL") {
      throw new Error("A case can only close after new evidence produces a SUPPORTED finding.");
    }
    const update = {status: "CLOSED" as const, approvedBy: approver, updatedAt: new Date().toISOString()};
    await this.repository.updateCase(caseId, update);
    return {...reviewCase, ...update};
  }

  public async getInvestigation(investigationId: string) {
    const investigation = await this.repository.getInvestigation(investigationId);
    if (!investigation) return null;
    return {
      investigation,
      steps: await this.repository.listSteps(investigation.id),
      finding: investigation.findingId ? await this.repository.getFinding(investigation.findingId) : null,
      reviewCase: investigation.caseId ? await this.repository.getCase(investigation.caseId) : null
    };
  }

  public async getCase(caseId: string) {
    const reviewCase = await this.repository.getCase(caseId);
    if (!reviewCase) return null;
    return {reviewCase, finding: await this.repository.getFinding(reviewCase.currentFindingId)};
  }

  public async getRunSummary(runId: string) {
    const finding = await this.repository.getLatestFinding("northstar", runId);
    const reviewCase = await this.repository.getLatestCase("northstar", runId);
    const investigation = await this.repository.getLatestInvestigation("northstar", runId);
    const events = await this.repository.listEvents("northstar", runId);
    const artifacts = (await Promise.all(events.map((event) => this.artifacts.get(event.artifactUri)))).filter((artifact) => artifact !== null);
    return {
      mode: "live" as const,
      runId,
      runOutcome: investigation?.runOutcome ?? null,
      finding,
      reviewCase,
      events,
      artifacts,
      changes: await this.repository.listChanges("northstar", runId),
      observations: await this.repository.listObservations("northstar", runId),
      configurationSnapshot: await this.repository.getLatestSnapshot("northstar", runId),
      investigation,
      investigationSteps: investigation ? await this.repository.listSteps(investigation.id) : []
    };
  }

  public async getArtifact(artifactId: string) { return this.artifacts.getById(artifactId); }

  public async getPublicBaseline() {
    return {
      tenantId: "northstar",
      name: "Northstar Bottling — Line 3",
      assets: [
        {id: "P-18", displayName: "Reviewed process pump", aliases: ["P18"]},
        {id: "P-31", displayName: "Temporary replacement pump", aliases: ["P31"]},
        {id: "LIC-204", displayName: "Level-control loop", aliases: ["LIC204"]}
      ],
      assumption: await this.graph.getAssumptionForEntities(["P-18"])
    };
  }

  public async createRun(sessionIdHash: string): Promise<string> {
    const runId = `judge-${crypto.randomUUID()}`;
    await this.repository.registerJudgeRun(runId, "northstar", sessionIdHash, new Date(Date.now() + 86_400_000).toISOString());
    return runId;
  }

  public async ownsRun(runId: string, sessionIdHash: string): Promise<boolean> { return this.repository.ownsJudgeRun(runId, sessionIdHash); }
  public async countActiveInvestigations(sessionIdHash: string): Promise<number> { return this.repository.countRunningInvestigationsForSession(sessionIdHash); }

  public async createSandbox(sessionIdHash: string, name: string): Promise<Sandbox> {
    const sandbox: Sandbox = {id: `sandbox-${crypto.randomUUID()}`, sessionId: sessionIdHash, name, status: "DRAFT", draftGraph: {assets: [], predicates: []}, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString(), activatedAt: null};
    await this.repository.addSandbox(sandbox);
    return sandbox;
  }
  public async getSandbox(id: string, sessionIdHash: string): Promise<Sandbox | null> {
    const sandbox = await this.repository.getSandbox(id);
    return sandbox?.sessionId === sessionIdHash && sandbox.expiresAt > new Date().toISOString() ? sandbox : null;
  }
  public async updateSandbox(id: string, sessionIdHash: string, update: Partial<Sandbox>): Promise<Sandbox> {
    const current = await this.getSandbox(id, sessionIdHash);
    if (!current || current.status !== "DRAFT") throw new Error("Only an owned DRAFT sandbox can be edited.");
    const next = {...current, ...update, id: current.id, sessionId: current.sessionId, status: "DRAFT" as const, activatedAt: null};
    await this.repository.updateSandbox(id, next);
    return next;
  }
  public async activateSandbox(id: string, sessionIdHash: string): Promise<Sandbox> {
    const current = await this.getSandbox(id, sessionIdHash);
    if (!current || current.status !== "DRAFT") throw new Error("Only an owned DRAFT sandbox can be activated.");
    if (current.draftGraph.assets.length === 0 || current.draftGraph.predicates.length === 0) throw new Error("Review at least one cited asset predicate before activation.");
    const next = {...current, status: "ACTIVE" as const, activatedAt: new Date().toISOString()};
    await this.repository.updateSandbox(id, next);
    return next;
  }

  /** Durable demo records are audit evidence; starting a new guest run is the live reset. */
  public async reset(_runId: string): Promise<void> {}

  private async requireCase(caseId: string): Promise<ReviewCase> {
    const reviewCase = await this.repository.getCase(caseId);
    if (!reviewCase) throw new Error(`Case ${caseId} was not found.`);
    return reviewCase;
  }

  private createPromptSafetyGuard() {
    const template = process.env.SHADOW_MOC_MODEL_ARMOR_TEMPLATE?.trim();
    if (!template) return undefined;
    return new ModelArmorPromptSafetyGuard(template, process.env.SHADOW_MOC_MODEL_ARMOR_LOCATION ?? "us-central1");
  }
}
