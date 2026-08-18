import {describe, expect, it} from "vitest";
import {RecordedRuntime} from "../../apps/web-api/src/runtime.js";

describe("recorded P0 vertical slice", () => {
  it("ingests only raw demo fixtures and reaches a critical evidence gap", async () => {
    const runtime = new RecordedRuntime();
    const events = await runtime.runCompoundDemo("integrity-run");
    await runtime.drain();
    const summary = await runtime.getRunSummary("integrity-run");

    expect(events).toHaveLength(3);
    expect(summary.finding?.state).toBe("CRITICAL_EVIDENCE_GAP");
    expect(summary.finding?.policyRuleIds).toEqual(["COMPOUND_CONFIGURATION_OUTSIDE_EVIDENCE", "MOC_COVERAGE_REQUIRED"]);
    expect(summary.finding?.dependencyPath?.nodes).toContain("P-31");
    expect(summary.finding?.supportingEvidence[0]?.location).toBe("PHA-014 §4.2");
    expect(summary.reviewCase?.status).toBe("EVIDENCE_REQUESTED");
    expect(summary.reviewCase?.currentFindingId).toBe(summary.finding?.id);
    expect(summary.investigationSteps.map((step) => step.name)).toContain("Investigate evidence scope");

    for (const event of events) {
      expect(Object.keys(event).sort()).toEqual(["artifactUri", "eventId", "idempotencyKey", "mimeType", "observedAt", "occurredAt", "runId", "sourceSystem", "tenantId"]);
      expect(JSON.stringify(event)).not.toMatch(/expectedFinding|expectedSeverity|dangerous|missingMoc|resolvesCase|expectedPolicyRule/i);
    }
  });

  it("recomputes evidence coverage but requires a human to close the case", async () => {
    const runtime = new RecordedRuntime();
    await runtime.runCompoundDemo("review-run");
    await runtime.drain();
    const before = await runtime.getRunSummary("review-run");
    const caseId = before.reviewCase!.id;

    await runtime.uploadEvidence(caseId, {
      filename: "engineering-review.txt",
      mimeType: "text/plain",
      sourceSystem: "engineering",
      idempotencyKey: "review-run:engineering",
      text: "Engineering Review ER-205 covers temporary pump P-31 on Line 3 with LIC-204 setpoint 94."
    });
    await runtime.drain();
    const after = await runtime.getCase(caseId);
    expect(after?.finding?.state).toBe("SUPPORTED");
    expect(after?.reviewCase.status).toBe("AWAITING_HUMAN_APPROVAL");
    expect(after?.reviewCase.status).not.toBe("CLOSED");

    const closed = await runtime.approveCase(caseId, "Process Safety Lead");
    expect(closed.status).toBe("CLOSED");
    expect(closed.approvedBy).toBe("Process Safety Lead");
    expect((await runtime.getRunSummary("review-run")).reviewCase?.status).toBe("CLOSED");
  });

  it("deduplicates event ingestion by tenant, run, and idempotency key", async () => {
    const runtime = new RecordedRuntime();
    const request = {
      tenantId: "northstar",
      runId: "idempotency-run",
      sourceSystem: "cmms",
      occurredAt: "2026-08-12T08:15:00.000Z",
      filename: "maintenance.json",
      mimeType: "application/json",
      text: "P-18 failed. P-31 installed temporarily.",
      idempotencyKey: "same-key"
    };
    const [first, second] = await Promise.all([runtime.ingest(request), runtime.ingest(request)]);
    await runtime.drain();
    expect(first.eventId).toBe(second.eventId);
    expect((await runtime.getRunSummary("idempotency-run")).events).toHaveLength(1);
  });

  it("gives manual and guided ingestion identical maintenance-only coverage", async () => {
    const guided = new RecordedRuntime();
    const event = await guided.ingest({
      tenantId: "northstar", runId: "guided", sourceSystem: "cmms", occurredAt: "2026-08-12T08:15:00.000Z", filename: "maintenance_event.json", mimeType: "application/json", text: "P-18 failed during Line 3 operation. P-31 installed temporarily while replacement parts are sourced.", idempotencyKey: "guided-maintenance"
    });
    await guided.drain();
    const manual = new RecordedRuntime();
    await manual.ingest({
      tenantId: "northstar", runId: "manual", sourceSystem: event.sourceSystem, occurredAt: event.occurredAt, filename: "maintenance_event.json", mimeType: event.mimeType, text: "P-18 failed during Line 3 operation. P-31 installed temporarily while replacement parts are sourced.", idempotencyKey: "manual-maintenance"
    });
    await manual.drain();
    expect((await guided.getRunSummary("guided")).finding?.state).toBe("REVIEW_REQUIRED");
    expect((await manual.getRunSummary("manual")).finding?.state).toBe("REVIEW_REQUIRED");
  });

  it("keeps P1 covered and ambiguous scenarios in the normal raw-event path", async () => {
    const covered = new RecordedRuntime();
    const coveredEvents = await covered.runScenario("benign-covered", "covered-run");
    await covered.drain();
    expect(coveredEvents).toHaveLength(3);
    expect((await covered.getRunSummary("covered-run")).finding?.state).toBe("SUPPORTED");

    const ambiguous = new RecordedRuntime();
    const ambiguousEvents = await ambiguous.runScenario("ambiguous-input", "ambiguous-run");
    await ambiguous.drain();
    expect(ambiguousEvents).toHaveLength(1);
    const ambiguousSummary = await ambiguous.getRunSummary("ambiguous-run");
    expect(ambiguousSummary.finding).toBeNull();
    expect(ambiguousSummary.runOutcome).toBe("MORE_INFORMATION_REQUIRED");
  });
});
