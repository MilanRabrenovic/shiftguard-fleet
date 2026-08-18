import {
  buildConfigurationSnapshot,
  DeterministicDriftPolicy,
  id,
  resolveOperationalChange,
  statusForFinding,
  utcNow,
  type ArtifactStore,
  type GraphRepository,
  type InvestigationRepository,
  type ModelGateway,
  type NotificationDestination,
  NoopNotificationDestination
} from "@shadow-moc/domain";
import type {FindingRevision, Investigation, InvestigationStep, RawEventEnvelope, ReviewCase} from "@shadow-moc/contracts";

export class InvestigationWorker {
  private readonly policy = new DeterministicDriftPolicy();

  public constructor(
    private readonly artifacts: ArtifactStore,
    private readonly graph: GraphRepository,
    private readonly repository: InvestigationRepository,
    private readonly model: ModelGateway,
    private readonly notifications: NotificationDestination = new NoopNotificationDestination(),
    private readonly executionMode: "live" | "recorded" = "live"
  ) {}

  private get modelExecutor(): InvestigationStep["executor"] { return this.executionMode === "live" ? "GEMINI" : "RECORDED"; }
  private get cloudExecutor(): InvestigationStep["executor"] { return this.executionMode === "live" ? "GOOGLE_CLOUD" : "RECORDED"; }

  public async process(envelope: RawEventEnvelope): Promise<void> {
    const claimed = await this.repository.findInvestigationByEventId(envelope.eventId);
    if (claimed?.status === "COMPLETE") return;
    if (claimed) {
      // Acking an incomplete investigation would silently lose a Pub/Sub retry.
      // Retain at-least-once delivery until the active owner finishes or Pub/Sub
      // moves a repeatedly failing event to the configured dead-letter topic.
      throw new Error(`Event ${envelope.eventId} is already claimed by ${claimed.id} with status ${claimed.status}.`);
    }

    const investigation: Investigation = {
      id: id("inv"),
      tenantId: envelope.tenantId,
      runId: envelope.runId,
      eventIds: [envelope.eventId],
      status: "RUNNING",
      runOutcome: null,
      findingId: null,
      snapshotId: null,
      caseId: null,
      createdAt: utcNow(),
      completedAt: null
    };
    if (!await this.repository.createInvestigation(investigation)) {
      const competing = await this.repository.findInvestigationByEventId(envelope.eventId);
      if (competing?.status === "COMPLETE") return;
      throw new Error(`Event ${envelope.eventId} was concurrently claimed and is not yet complete.`);
    }

    try {
      await this.step(investigation.id, "Interpret artifact", "RUNNING", "Reading the raw source artifact through the extraction gateway.", this.modelExecutor, this.executionMode === "live" ? "gemini-3.5-flash-lite" : "recorded-extractor");
      const artifact = await this.artifacts.get(envelope.artifactUri);
      if (!artifact) throw new Error(`Artifact ${envelope.artifactUri} was not found.`);
      const extraction = await this.model.extractChanges({event: envelope, artifact});
      const resolvedChanges = [];
      for (const extracted of extraction.changes) {
        const resolved = await resolveOperationalChange(extracted, this.graph);
        resolvedChanges.push(resolved);
        await this.repository.addChange(resolved);
      }
      for (const observation of extraction.observations) await this.repository.addObservation(observation);
      await this.step(investigation.id, "Interpret artifact", "COMPLETE", `Extracted ${resolvedChanges.length} operational change(s) and ${extraction.observations.length} informational observation(s).`, this.modelExecutor, this.executionMode === "live" ? "gemini-3.5-flash-lite" : "recorded-extractor", [artifact.id]);

      const unresolved = resolvedChanges.flatMap((change) => change.unresolvedMentions);
      await this.step(investigation.id, "Resolve entities", "COMPLETE", unresolved.length > 0
        ? `Could not verify: ${unresolved.join(", ")}.`
        : resolvedChanges.length > 0 ? `Resolved affected entities: ${[...new Set(resolvedChanges.flatMap((change) => change.assetIds))].join(", ")}.` : "No operational entity resolution was required.", "DETERMINISTIC");

      const changes = await this.repository.listChanges(envelope.tenantId, envelope.runId);
      const events = await this.repository.listEvents(envelope.tenantId, envelope.runId);
      await this.step(investigation.id, "Reconstruct configuration", "RUNNING", "Recomputing plant state by occurredAt; delivery order is not used as operational truth.", "DETERMINISTIC");
      const built = await buildConfigurationSnapshot({tenantId: envelope.tenantId, runId: envelope.runId, events, changes, graph: this.graph});
      await this.repository.addSnapshot(built.snapshot);
      await this.step(investigation.id, "Reconstruct configuration", "COMPLETE", `Snapshot ${built.snapshot.id} contains ${built.snapshot.deltas.length} delta(s), ${built.snapshot.supersededEventIds.length} superseded event(s), and ${built.snapshot.contradictions.length} contradiction(s).`, "DETERMINISTIC");

      await this.step(investigation.id, "Traverse assumptions", "RUNNING", this.executionMode === "live" ? "Tracing current evidence dependencies through Spanner Graph." : "Tracing current evidence dependencies through the deterministic recorded graph adapter.", this.cloudExecutor);
      const decision = this.policy.evaluate(built);
      await this.step(investigation.id, "Traverse assumptions", "COMPLETE", decision.path
        ? `Found dependency path: ${decision.path.nodes.join(" → ")}.`
        : "No complete dependency path could be established.", this.cloudExecutor);

      if (!decision.state) {
        await this.step(investigation.id, "Apply deterministic coverage policy", "COMPLETE", `Run outcome is ${decision.runOutcome}; no safety finding or case was created. ${decision.missingEvidence.join(" ")}`.trim(), "DETERMINISTIC");
        await this.repository.updateInvestigation(investigation.id, {
          status: "COMPLETE",
          runOutcome: decision.runOutcome,
          snapshotId: built.snapshot.id,
          completedAt: utcNow()
        });
        return;
      }

      await this.step(investigation.id, "Investigate evidence scope", "RUNNING", "Reviewing a bounded graph and evidence snapshot without selecting a finding state.", this.modelExecutor, this.executionMode === "live" ? "gemini-3.6-flash" : "recorded-investigator");
      const impactNarrative = await this.model.investigateImpact({assumption: decision.assumption, path: decision.path, changes: built.activeChanges, snapshot: built.snapshot});
      await this.step(investigation.id, "Investigate evidence scope", "COMPLETE", impactNarrative, this.modelExecutor, this.executionMode === "live" ? "gemini-3.6-flash" : "recorded-investigator");

      await this.step(investigation.id, "Apply deterministic coverage policy", "RUNNING", "Evaluating the persisted configuration snapshot without a model-selected severity.", "DETERMINISTIC");
      const explanation = await this.model.composeExplanation({
        state: decision.state,
        assumption: decision.assumption,
        changes: built.activeChanges,
        snapshot: built.snapshot,
        missingEvidence: decision.missingEvidence,
        ruleIds: decision.ruleIds
      });

      const existingCase = await this.repository.getOpenCase(envelope.tenantId, envelope.runId);
      const finding: FindingRevision = {
        id: id("finding"),
        investigationId: investigation.id,
        // Case linkage lives on the mutable case record. The finding revision itself
        // stays immutable once persisted, including during concurrent deliveries.
        caseId: null,
        snapshotId: built.snapshot.id,
        state: decision.state,
        assumptionId: decision.assumption?.id ?? null,
        changedEntityIds: decision.changedEntityIds,
        dependencyPath: decision.path,
        supportingEvidence: decision.supportingEvidence,
        missingEvidence: decision.missingEvidence,
        policyRuleIds: decision.ruleIds,
        explanation,
        createdAt: utcNow()
      };
      await this.repository.addFinding(finding);

      const reviewCase = await this.upsertCase(envelope, finding, existingCase);
      await this.step(investigation.id, "Apply deterministic coverage policy", "COMPLETE", `Run outcome is ${decision.runOutcome}; finding state is ${finding.state}; policy rules: ${finding.policyRuleIds.join(", ")}.`, "DETERMINISTIC");
      try {
        await this.notifications.notify({reviewCase, finding});
        await this.step(investigation.id, "Notify configured destination", "COMPLETE", this.executionMode === "live" ? "Delivered the case update to the configured destination." : "Recorded notification adapter accepted the case update.", this.cloudExecutor);
      } catch (notificationError) {
        // Notification delivery is optional. A Chat outage must not turn a complete,
        // persisted review finding into a permanently retried worker message.
        await this.step(investigation.id, "Notify configured destination", "FAILED", notificationError instanceof Error ? notificationError.message : "Notification delivery failed.", this.cloudExecutor);
      }

      await this.repository.updateInvestigation(investigation.id, {
        status: "COMPLETE",
        runOutcome: decision.runOutcome,
        findingId: finding.id,
        snapshotId: built.snapshot.id,
        caseId: reviewCase.id,
        completedAt: utcNow()
      });
    } catch (error) {
      await this.repository.updateInvestigation(investigation.id, {status: "FAILED", runOutcome: "PROCESSING_FAILED", completedAt: utcNow()});
      await this.step(investigation.id, "Investigation failed", "FAILED", error instanceof Error ? error.message : "Unknown worker error.", "DETERMINISTIC");
      throw error;
    }
  }

  private async upsertCase(envelope: RawEventEnvelope, finding: FindingRevision, existing: ReviewCase | null): Promise<ReviewCase> {
    if (existing) {
      const status = statusForFinding(finding.state);
      const update: Partial<ReviewCase> = {
        currentFindingId: finding.id,
        status,
        evidenceRequest: finding.missingEvidence,
        updatedAt: utcNow()
      };
      await this.repository.updateCase(existing.id, update);
      return {...existing, ...update};
    }

    const reviewCase: ReviewCase = {
      id: id("case"),
      tenantId: envelope.tenantId,
      runId: envelope.runId,
      status: statusForFinding(finding.state),
      currentFindingId: finding.id,
      owner: null,
      evidenceRequest: finding.missingEvidence,
      createdAt: utcNow(),
      updatedAt: utcNow(),
      approvedBy: null
    };
    const activeCase = await this.repository.createOrGetOpenCase(reviewCase);
    if (activeCase.id === reviewCase.id) return reviewCase;
    const update: Partial<ReviewCase> = {
      currentFindingId: finding.id,
      status: statusForFinding(finding.state),
      evidenceRequest: finding.missingEvidence,
      updatedAt: utcNow()
    };
    await this.repository.updateCase(activeCase.id, update);
    return {...activeCase, ...update};
  }

  private async step(
    investigationId: string,
    name: string,
    status: InvestigationStep["status"],
    detail: string,
    executor: InvestigationStep["executor"],
    model: string | null = null,
    inputArtifactIds: string[] = []
  ): Promise<void> {
    await this.repository.appendStep({id: id("step"), investigationId, name, status, detail, occurredAt: utcNow(), executor, model, inputArtifactIds, outputSummary: status === "COMPLETE" ? detail : null});
  }
}
