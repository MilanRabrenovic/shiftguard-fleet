import {describe, expect, it} from "vitest";
import {applyDigitalTwinAction, calculateProcessDeviation, evaluateActionPolicy, shouldCreateIncident} from "@shadow-moc/domain";
import type {Incident, RecoveryOption, TelemetrySample} from "@shadow-moc/contracts";

const incident = (stage: Incident["stage"] = "POLICY_CHECK"): Incident => ({id: "INC-104", machineId: "M-04", stage, detectedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 4, processDeviationIndex: 70, correlatedDeviations: 3, projectedThresholdMinutes: 34, summary: "test", recoveryAttempts: 0, evidence: [], hypotheses: [], options: [], actions: [], verifications: [], assignedAgents: []});
const option = (overrides: Partial<RecoveryOption> = {}): RecoveryOption => ({id: "option", label: "Reduce throughput", action: "REDUCE_THROUGHPUT", amount: 8, risk: "LOW", expectedResponse: "test", policy: "ALLOWED", ...overrides});

describe("ShiftGuard deterministic boundaries", () => {
  it("detects only correlated drift", () => {
    const healthy: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 99, outletTemperature: 69, secondaryTemperature: 69, vibration: 2.25, lineAThroughput: 72, lineBThroughput: 100};
    const conflict = {...healthy, outletTemperature: 93};
    const drift = {...healthy, coolantPressure: 73, outletTemperature: 85, secondaryTemperature: 84, vibration: 4.1};
    expect(shouldCreateIncident(healthy)).toBe(false);
    expect(shouldCreateIncident(conflict)).toBe(false);
    expect(shouldCreateIncident(drift)).toBe(true);
    expect(calculateProcessDeviation(drift).correlated).toBe(3);
  });

  it("blocks an investigator from requesting mutations", () => {
    const result = evaluateActionPolicy({agent: "process_investigator", incident: incident(), option: option(), idempotencyKey: "one", existingKeys: new Set(), expectedVersion: 4});
    expect(result).toMatchObject({allowed: false, decision: "FORBIDDEN"});
  });

  it("blocks stale, duplicate, and out-of-envelope actions", () => {
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: incident(), option: option(), idempotencyKey: "one", existingKeys: new Set(), expectedVersion: 3}).allowed).toBe(false);
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: incident(), option: option(), idempotencyKey: "one", existingKeys: new Set(["one"]), expectedVersion: 4}).allowed).toBe(false);
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: incident(), option: option({amount: 25}), idempotencyKey: "two", existingKeys: new Set(), expectedVersion: 4}).allowed).toBe(false);
  });

  it("requires approval for high-risk shutdown", () => {
    const shutdown = option({action: "CONTROLLED_SHUTDOWN", risk: "HIGH", amount: undefined, policy: "REQUIRES_APPROVAL"});
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: incident(), option: shutdown, idempotencyKey: "shutdown", existingKeys: new Set(), expectedVersion: 4})).toMatchObject({allowed: false, decision: "REQUIRES_APPROVAL"});
  });

  it("blocks autonomous actions after two recovery attempts", () => {
    const exhausted = {...incident(), recoveryAttempts: 2};
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: exhausted, option: option(), idempotencyKey: "third-attempt", existingKeys: new Set(), expectedVersion: 4})).toMatchObject({allowed: false, decision: "FORBIDDEN"});
  });

  it("changes the digital twin only through the authorized action model", () => {
    const before: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 73, outletTemperature: 85, secondaryTemperature: 84, vibration: 4.1, lineAThroughput: 72, lineBThroughput: 100};
    const first = applyDigitalTwinAction(before, option(), {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    expect(first.lineBThroughput).toBe(92);
    expect(first.coolantPressure).toBeLessThan(86);

    const second = applyDigitalTwinAction(first, option({action: "SHIFT_LOAD", amount: 18}), {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    expect(second).toMatchObject({coolantPressure: 91, outletTemperature: 72, vibration: 2.6, lineAThroughput: 90, lineBThroughput: 74});
  });
});
