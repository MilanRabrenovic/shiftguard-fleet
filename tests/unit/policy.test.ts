import {describe, expect, it} from "vitest";
import {buildConfigurationSnapshot, DeterministicDriftPolicy} from "@shadow-moc/domain";
import {InMemoryGraphRepository} from "@shadow-moc/local";
import type {OperationalChange, RawEventEnvelope} from "@shadow-moc/contracts";

const createChange = (
  kind: OperationalChange["kind"],
  assetIds: string[],
  before: Record<string, string>,
  after: Record<string, string>,
  unresolvedMentions: string[] = [],
  time = "2026-08-12T08:00:00.000Z"
): OperationalChange => ({
  changeId: `${kind}-${time}`,
  eventId: `${kind}-${time}-event`,
  kind,
  assetIds,
  before,
  after,
  temporary: kind === "EQUIPMENT_SUBSTITUTION" ? true : null,
  occurredAt: time,
  observedAt: "2026-08-12T09:00:00.000Z",
  citations: [{artifactId: "fixture", location: "body", excerpt: kind, checksum: "abc"}],
  facts: [],
  entityResolutions: [],
  extractionConfidence: 1,
  unresolvedMentions
});

const eventFor = (change: OperationalChange): RawEventEnvelope => ({
  eventId: change.eventId,
  tenantId: "northstar",
  runId: "policy",
  artifactUri: `memory://${change.eventId}`,
  mimeType: "text/plain",
  sourceSystem: "test",
  occurredAt: change.occurredAt,
  observedAt: change.observedAt,
  idempotencyKey: change.eventId
});

describe("deterministic drift policy", () => {
  const evaluate = async (changes: OperationalChange[]) => {
    const graph = new InMemoryGraphRepository();
    const built = await buildConfigurationSnapshot({tenantId: "northstar", runId: "policy", events: changes.map(eventFor), changes, graph});
    return new DeterministicDriftPolicy().evaluate(built);
  };

  it.each([
    ["pump substitution", [createChange("EQUIPMENT_SUBSTITUTION", ["P-18", "P-31"], {installedAssetId: "P-18"}, {installedAssetId: "P-31"})], "REVIEW_REQUIRED"],
    ["setpoint only", [createChange("CONTROL_SETPOINT", ["LIC-204"], {setpoint: "82"}, {setpoint: "94"})], "REVIEW_REQUIRED"],
    ["compound change", [createChange("EQUIPMENT_SUBSTITUTION", ["P-18", "P-31"], {installedAssetId: "P-18"}, {installedAssetId: "P-31"}), createChange("CONTROL_SETPOINT", ["LIC-204"], {setpoint: "82"}, {setpoint: "94"})], "CRITICAL_EVIDENCE_GAP"],
    ["covered compound change", [createChange("EQUIPMENT_SUBSTITUTION", ["P-18", "P-31"], {installedAssetId: "P-18"}, {installedAssetId: "P-31"}), createChange("CONTROL_SETPOINT", ["LIC-204"], {setpoint: "82"}, {setpoint: "94"}), createChange("ENGINEERING_REVIEW", ["P-31", "LIC-204"], {}, {coveredPumpId: "P-31", coveredSetpoint: "94"})], "SUPPORTED"],
    ["unresolved replacement", [createChange("EQUIPMENT_SUBSTITUTION", ["P-18", "UNKNOWN"], {installedAssetId: "P-18"}, {installedAssetId: "UNKNOWN"}, ["missing replacement tag"])], "UNDETERMINED"]
  ])("returns %s without a model-selected severity", async (_name, changes, expected) => {
    expect((await evaluate(changes as OperationalChange[])).state).toBe(expected);
  });

  it("requests baseline context without creating a finding for an unrelated unknown asset", async () => {
    const decision = await evaluate([createChange("EQUIPMENT_SUBSTITUTION", ["P-99"], {}, {installedAssetId: "P-99"}, ["unmapped"])]);
    expect(decision.state).toBeNull();
    expect(decision.runOutcome).toBe("MORE_INFORMATION_REQUIRED");
  });
});
