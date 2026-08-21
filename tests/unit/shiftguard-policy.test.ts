import {describe, expect, it} from "vitest";
import {applyDigitalTwinAction, buildInitialMemoryQuery, calculateProcessDeviation, evaluateActionPolicy, forecastIntervention, RECOVERY_TARGET, recoveryOptionsFor, shouldCreateIncident, UCI_HYDRAULIC_CALIBRATION, verifyRecoveryWindow} from "@shadow-moc/domain";
import {scenarioControlSchema} from "@shadow-moc/contracts";
import type {Incident, RecoveryOption, TelemetrySample} from "@shadow-moc/contracts";

const incident = (stage: Incident["stage"] = "POLICY_CHECK"): Incident => ({id: "INC-104", machineId: "M-04", stage, detectedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 4, processDeviationIndex: 70, correlatedDeviations: 3, projectedThresholdMinutes: 34, summary: "test", recoveryAttempts: 0, evidence: [], hypotheses: [], options: [], plannerDecisions: [], actions: [], verifications: [], assignedAgents: []});
const option = (overrides: Partial<RecoveryOption> = {}): RecoveryOption => ({id: "option", label: "Reduce throughput", action: "REDUCE_THROUGHPUT", amount: 8, risk: "LOW", expectedResponse: "test", policy: "ALLOWED", ...overrides});

describe("ShiftGuard deterministic boundaries", () => {
  it("detects only correlated drift", () => {
    const healthy: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 99, outletTemperature: 69, secondaryTemperature: 69, vibration: 2.25, lineAThroughput: 72, lineBThroughput: 100};
    const conflict = {...healthy, outletTemperature: 93};
    const drift = {...healthy, coolantPressure: 92.4, outletTemperature: 82, secondaryTemperature: 81.2, vibration: 2.42};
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

  it("exposes only a bounded uncertain forecast to the Planner", () => {
    const forecast = forecastIntervention(option());
    expect(forecast).toMatchObject({optionId: "option", operationalDisruption: "LOW", reversible: true, expectedResponse: "MODERATE", uncertainty: "MEDIUM"});
    const serialized = JSON.stringify(forecast);
    for (const forbidden of ["coolantPressure", "outletTemperature", "firstResponse", "scenario", "will fail", "will recover", "expectedOutcome"]) expect(serialized).not.toContain(forbidden);
  });

  it("builds the initial memory query from machine context and signals, not diagnosis", () => {
    const query = buildInitialMemoryQuery({timestamp: new Date().toISOString(), coolantPressure: 91, outletTemperature: 84, secondaryTemperature: 83, vibration: 2.7, coolantFlow: 8.1, pumpLeakageIndex: 0.4, valveResponseLagMs: 300, lineAThroughput: 72, lineBThroughput: 105});
    expect(query.signalFacts).toContain("coolant pressure declining");
    expect(query.query).toContain("M-04 hydraulic press");
    expect(query.query).not.toContain("Cooling-loop degradation");
    expect(query.query).not.toContain("diagnosed");
  });

  it("blocks autonomous actions after two recovery attempts", () => {
    const exhausted = {...incident(), recoveryAttempts: 2};
    expect(evaluateActionPolicy({agent: "recovery_planner", incident: exhausted, option: option(), idempotencyKey: "third-attempt", existingKeys: new Set(), expectedVersion: 4})).toMatchObject({allowed: false, decision: "FORBIDDEN"});
  });

  it("changes the digital twin only through the authorized action model", () => {
    const before: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 92.4, outletTemperature: 82, secondaryTemperature: 81.2, vibration: 2.42, lineAThroughput: 72, lineBThroughput: 100};
    const first = applyDigitalTwinAction(before, option(), {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    expect(first.lineBThroughput).toBe(92);
    expect(first.coolantPressure).toBeLessThan(95);

    const second = applyDigitalTwinAction(first, option({action: "SHIFT_LOAD", amount: 18}), {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    expect(second).toMatchObject({coolantPressure: RECOVERY_TARGET.pressure, outletTemperature: RECOVERY_TARGET.temperature, vibration: RECOVERY_TARGET.vibration, lineAThroughput: 90, lineBThroughput: 74});
  });

  it("does not let an unrelated load shift repair a coolant-flow restriction", () => {
    const controls = {scenario: "FLOW_RESTRICTION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"} as const;
    const before: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 91, outletTemperature: 84, secondaryTemperature: 83.5, vibration: 2.48, coolantFlow: 7.4, pumpLeakageIndex: 0.1, valveResponseLagMs: 80, lineAThroughput: 72, lineBThroughput: 105};
    const wrong = option({id: "wrong-shift", action: "SHIFT_LOAD", amount: 18}); const wrongWindow = [applyDigitalTwinAction(before, wrong, controls, {progress: 0.5}), applyDigitalTwinAction(before, wrong, controls, {progress: 1})];
    expect(verifyRecoveryWindow(before, wrongWindow, 1, "Coolant-flow restriction", wrong.action).result).not.toBe("RECOVERED");
    const bypass = option({id: "bypass", action: "OPEN_COOLANT_BYPASS", amount: undefined, risk: "MEDIUM"}); const rightWindow = [applyDigitalTwinAction(before, bypass, controls, {progress: 0.5}), applyDigitalTwinAction(before, bypass, controls, {progress: 1})];
    expect(verifyRecoveryWindow(before, rightWindow, 2, "Coolant-flow restriction", bypass.action).result).toBe("RECOVERED");
  });

  it("offers a human-gated shutdown when measured pump leakage exceeds standby limits", () => {
    const latest: TelemetrySample = {timestamp: new Date().toISOString(), coolantPressure: 90, outletTemperature: 84, secondaryTemperature: 83, vibration: 2.6, coolantFlow: 8.2, pumpLeakageIndex: 0.82, valveResponseLagMs: 80, lineAThroughput: 72, lineBThroughput: 108};
    const options = recoveryOptionsFor("Internal pump leakage", latest);
    expect(options.map((item) => item.action)).toEqual(["REDUCE_THROUGHPUT", "CONTROLLED_SHUTDOWN"]); expect(options[1]?.policy).toBe("REQUIRES_APPROVAL");
  });

  it("uses the measured UCI cooler signature only as simulator calibration", () => {
    const {healthy, reducedCooling, nearTotalFailure, statistics} = UCI_HYDRAULIC_CALIBRATION;
    expect(statistics.healthy100.cycleCount).toBe(10);
    expect(statistics.reduced20.cycleCount).toBe(10);
    expect(statistics.nearTotal3.cycleCount).toBe(10);
    expect(reducedCooling.pressure).toBeLessThan(healthy.pressure);
    expect(reducedCooling.temperature).toBeGreaterThan(healthy.temperature);
    expect(reducedCooling.vibration).toBeGreaterThan(healthy.vibration);
    expect(nearTotalFailure.temperature).toBeGreaterThan(reducedCooling.temperature);
    expect(UCI_HYDRAULIC_CALIBRATION.interventionOutcomesAreSimulated).toBe(true);
  });

  it("accepts judge composition only inside the bounded simulator envelope", () => {
    expect(scenarioControlSchema.safeParse({scenario: "CUSTOM_COMPOSITE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}).success).toBe(false);
    expect(scenarioControlSchema.safeParse({scenario: "CUSTOM_COMPOSITE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST", custom: {coolingLossPercent: 45, flowRestrictionPercent: 15, pumpLeakagePercent: 8, valveLagMs: 120, loadIncreasePercent: 8, temperatureSensorBiasC: 0, processOnsetStep: 1, sensorOnsetStep: 3}}).success).toBe(true);
    expect(scenarioControlSchema.safeParse({scenario: "CUSTOM_COMPOSITE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST", custom: {coolingLossPercent: 120, flowRestrictionPercent: 15, pumpLeakagePercent: 8, valveLagMs: 120, loadIncreasePercent: 8, temperatureSensorBiasC: 0, processOnsetStep: 1, sensorOnsetStep: 3}}).success).toBe(false);
  });
});
