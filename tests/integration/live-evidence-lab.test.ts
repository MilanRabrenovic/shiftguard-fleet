import {describe, expect, it} from "vitest";
import {RecordedRuntime} from "../../apps/web-api/src/runtime.js";

const ingestText = async (
  runtime: RecordedRuntime,
  runId: string,
  text: string,
  occurredAt: string,
  suffix: string,
  supersedesEventId?: string
) => runtime.ingest({
  tenantId: "northstar",
  runId,
  sourceSystem: "judge-input",
  occurredAt,
  filename: `${suffix}.txt`,
  mimeType: "text/plain",
  text,
  idempotencyKey: `${runId}:${suffix}`,
  ...(supersedesEventId ? {supersedesEventId} : {})
});

describe("Northstar Live Evidence Lab", () => {
  it("retains a nameplate as information without creating a finding or case", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "nameplate", "P-31 nameplate. Manufacturer: Northstar Pumps. Model P31. Maximum flow 120.", "2026-08-12T10:00:00.000Z", "nameplate");
    await runtime.drain();
    const summary = await runtime.getRunSummary("nameplate");
    expect(summary.runOutcome).toBe("NO_RELEVANT_CHANGE");
    expect(summary.observations).toHaveLength(1);
    expect(summary.finding).toBeNull();
    expect(summary.reviewCase).toBeNull();
  });

  it("creates an undetermined finding when an unknown replacement affects a known assumption", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "unknown-replacement", "P-18 was replaced with P-73 during the shift.", "2026-08-12T10:00:00.000Z", "replacement");
    await runtime.drain();
    const summary = await runtime.getRunSummary("unknown-replacement");
    expect(summary.runOutcome).toBe("MORE_INFORMATION_REQUIRED");
    expect(summary.finding?.state).toBe("UNDETERMINED");
    expect(summary.reviewCase?.status).toBe("EVIDENCE_REQUESTED");
  });

  it("requests baseline context without a safety finding for an unrelated unknown change", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "unrelated", "The filter on P-73 was replaced during routine service.", "2026-08-12T10:00:00.000Z", "filter");
    await runtime.drain();
    const summary = await runtime.getRunSummary("unrelated");
    expect(summary.runOutcome).toBe("MORE_INFORMATION_REQUIRED");
    expect(summary.finding).toBeNull();
    expect(summary.reviewCase).toBeNull();
  });

  it("extracts multiple operational changes from one previously unseen note", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "multi-change", "P-18 was replaced with P-31 temporarily. LIC-204 setpoint changed from 82 to 94.", "2026-08-12T10:00:00.000Z", "multi");
    await runtime.drain();
    const summary = await runtime.getRunSummary("multi-change");
    expect(summary.changes).toHaveLength(2);
    expect(summary.configurationSnapshot?.deltas).toHaveLength(2);
    expect(summary.finding?.state).toBe("CRITICAL_EVIDENCE_GAP");
  });

  it("handles unfamiliar exchange wording without a scripted scenario label", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "exchange-wording", "During the night shift, duty pump P18 was exchanged for staged spare P31. LIC204 was adjusted from 82 to 94.", "2026-08-13T10:00:00.000Z", "judge-note");
    await runtime.drain();
    const summary = await runtime.getRunSummary("exchange-wording");
    expect(summary.changes.map((change) => change.kind)).toEqual(["EQUIPMENT_SUBSTITUTION", "CONTROL_SETPOINT"]);
    expect(summary.finding?.state).toBe("CRITICAL_EVIDENCE_GAP");
  });

  it("reconstructs the same current state when an older event arrives late", async () => {
    const runtime = new RecordedRuntime();
    await ingestText(runtime, "late", "LIC-204 setpoint changed from 94 to 82.", "2026-08-12T10:20:00.000Z", "rollback-arrived-first");
    await runtime.drain();
    await ingestText(runtime, "late", "LIC-204 setpoint changed from 82 to 94.", "2026-08-12T10:05:00.000Z", "older-arrived-late");
    await runtime.drain();
    const summary = await runtime.getRunSummary("late");
    expect(summary.configurationSnapshot?.currentFacts.find((fact) => fact.property === "setpoint")?.value).toBe("82");
    expect(summary.configurationSnapshot?.deltas).toHaveLength(0);
    expect(summary.finding?.state).toBe("SUPPORTED");
  });

  it("excludes a superseded fact and rejects cross-run correction references", async () => {
    const runtime = new RecordedRuntime();
    const original = await ingestText(runtime, "correction", "P-18 was replaced with P-31.", "2026-08-12T10:00:00.000Z", "original");
    await runtime.drain();
    await ingestText(runtime, "correction", "P-18 was replaced with P-18; the earlier note was incorrect.", "2026-08-12T10:01:00.000Z", "corrected", original.eventId);
    await runtime.drain();
    const summary = await runtime.getRunSummary("correction");
    expect(summary.configurationSnapshot?.supersededEventIds).toContain(original.eventId);
    expect(summary.configurationSnapshot?.deltas).toHaveLength(0);
    await expect(ingestText(runtime, "other-run", "P-18 was replaced with P-31.", "2026-08-12T10:02:00.000Z", "cross-run", original.eventId)).rejects.toThrow(/same tenant and run/i);
  });

  it("abstains on conflicting same-time facts and collapses identical duplicates", async () => {
    const contradictory = new RecordedRuntime();
    await ingestText(contradictory, "contradiction", "LIC-204 setpoint changed from 82 to 94.", "2026-08-12T10:00:00.000Z", "value-94");
    await contradictory.drain();
    await ingestText(contradictory, "contradiction", "LIC-204 setpoint changed from 82 to 88.", "2026-08-12T10:00:00.000Z", "value-88");
    await contradictory.drain();
    const conflicted = await contradictory.getRunSummary("contradiction");
    expect(conflicted.configurationSnapshot?.contradictions).toHaveLength(1);
    expect(conflicted.finding?.state).toBe("UNDETERMINED");

    const duplicate = new RecordedRuntime();
    await ingestText(duplicate, "duplicate-fact", "LIC-204 setpoint changed from 82 to 94.", "2026-08-12T10:00:00.000Z", "first");
    await duplicate.drain();
    await ingestText(duplicate, "duplicate-fact", "LIC-204 setpoint changed from 82 to 94.", "2026-08-12T10:00:00.000Z", "second");
    await duplicate.drain();
    expect((await duplicate.getRunSummary("duplicate-fact")).configurationSnapshot?.contradictions).toHaveLength(0);
  });
});
