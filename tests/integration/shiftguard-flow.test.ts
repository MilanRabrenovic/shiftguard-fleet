import {describe, expect, it} from "vitest";
import {InMemoryScenarioRepository, ShiftGuardOrchestrator} from "@shadow-moc/domain";

const waitForCompletion = async (repository: InMemoryScenarioRepository, runId: string) => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const run = await repository.get(runId);
    if (run?.status === "COMPLETED" || run?.status === "FAILED" || run?.status === "AWAITING_APPROVAL") return run;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Scenario did not complete.");
};

describe("ShiftGuard recorded fleet", () => {
  it("rejects the first recovery, replans, verifies the second, and then promotes memory", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 1);
    const run = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.incident?.stage).toBe("RESOLVED");
    expect(completed.incident?.verifications.map((item) => item.result)).toEqual(["FAILED", "RECOVERED"]);
    expect(completed.incident?.actions).toHaveLength(2);
    expect(new Set(completed.incident?.actions.map((item) => item.idempotencyKey)).size).toBe(2);
    expect(completed.workOrders).toHaveLength(1);
    expect(completed.memories).toHaveLength(1);
    expect(completed.audit.findIndex((item) => item.type === "MEMORY")).toBeGreaterThan(completed.audit.findIndex((item) => item.title === "Recovery verified"));
  });

  it("abstains from production mutation when sensor evidence conflicts", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 1);
    const run = await repository.create({scenario: "SENSOR_CONFLICT", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.actions).toHaveLength(0);
    expect(completed.memories).toHaveLength(0);
    expect(completed.workOrders[0]?.kind).toBe("Sensor calibration");
    expect(completed.incident?.hypotheses[0]?.support).toBe("CONFLICTED");
    expect(completed.incident?.stage).toBe("ESCALATED");
  });

  it("completes ten consecutive local hero runs without leaking scenario identity into agent or audit text", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    for (let index = 0; index < 10; index += 1) {
      const run = await repository.create({
        scenario: "COOLING_DEGRADATION",
        driftStrength: index % 2 === 0 ? "NOMINAL" : "SEVERE",
        firstResponse: index % 3 === 0 ? "RESPONSIVE" : "RESISTANT",
        speed: "FAST"
      });
      await orchestrator.start(run.id);
      const completed = await waitForCompletion(repository, run.id);
      expect(completed.status).toBe("COMPLETED");
      expect(completed.incident?.verifications.at(-1)?.result).toBe("RECOVERED");
      const runtimeText = JSON.stringify({executions: completed.executions, audit: completed.audit});
      expect(runtimeText).not.toContain("COOLING_DEGRADATION");
      expect(runtimeText).not.toContain("expectedOutcome");
    }
  });

  it.each([
    ["FLOW_RESTRICTION", "Coolant-flow restriction", "OPEN_COOLANT_BYPASS"],
    ["VALVE_LAG", "Delayed coolant-valve response", "OPEN_COOLANT_BYPASS"]
  ] as const)("derives a defensible %s investigation and cause-specific recovery", async (scenario, expectedCause, finalAction) => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const run = await repository.create({scenario, driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.hypotheses[0]?.cause).toBe(expectedCause);
    expect(completed.incident?.actions).toHaveLength(2);
    expect(completed.incident?.options[1]?.action).toBe(finalAction);
    expect(completed.memories[0]?.cause).toContain(expectedCause);
    expect(JSON.stringify({audit: completed.audit, executions: completed.executions})).not.toContain(scenario);
  });

  it("combines judge-selected disturbances without receiving an expected answer", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const run = await repository.create({scenario: "CUSTOM_COMPOSITE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST", custom: {coolingLossPercent: 35, flowRestrictionPercent: 30, pumpLeakagePercent: 10, valveLagMs: 180, loadIncreasePercent: 12, temperatureSensorBiasC: 0, processOnsetStep: 2, sensorOnsetStep: 4}});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.stage).toBe("RESOLVED");
    expect(completed.telemetry.some((item) => (item.coolantFlow ?? 10.16) < 9)).toBe(true);
    expect(completed.incident?.verifications.map((item) => item.result)).toEqual(["PARTIAL", "RECOVERED"]);
    expect(JSON.stringify({audit: completed.audit, executions: completed.executions})).not.toContain("CUSTOM_COMPOSITE");
  });

  it("completes a benign custom run without manufacturing an incident", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const run = await repository.create({scenario: "CUSTOM_COMPOSITE", driftStrength: "MILD", firstResponse: "RESISTANT", speed: "FAST", custom: {coolingLossPercent: 0, flowRestrictionPercent: 0, pumpLeakagePercent: 0, valveLagMs: 0, loadIncreasePercent: 5, temperatureSensorBiasC: 0, processOnsetStep: 3, sensorOnsetStep: 4}});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.status).toBe("COMPLETED");
    expect(completed.incident).toBeNull();
    expect(completed.workOrders).toHaveLength(0);
  });

  it("abstains when a custom composition introduces contradictory temperature evidence", async () => {
    const repository = new InMemoryScenarioRepository();
    const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const run = await repository.create({scenario: "CUSTOM_COMPOSITE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST", custom: {coolingLossPercent: 15, flowRestrictionPercent: 0, pumpLeakagePercent: 0, valveLagMs: 0, loadIncreasePercent: 0, temperatureSensorBiasC: 18, processOnsetStep: 1, sensorOnsetStep: 2}});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.actions).toHaveLength(0);
    expect(completed.workOrders[0]?.kind).toBe("Sensor calibration");
    expect(completed.incident?.hypotheses[0]?.support).toBe("CONFLICTED");
    expect(completed.incident?.stage).toBe("ESCALATED");
  });

  it("stops a severe pump leak for human approval and mutates only after approval", async () => {
    const repository = new InMemoryScenarioRepository(); const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const created = await repository.create({scenario: "PUMP_LEAKAGE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}); await orchestrator.start(created.id);
    const waiting = await waitForCompletion(repository, created.id); const pending = waiting.incident?.actions.find((item) => item.status === "PROPOSED"); const beforeApproval = waiting.telemetry.at(-1);
    expect(waiting.status).toBe("AWAITING_APPROVAL"); expect(waiting.incident?.stage).toBe("AWAITING_APPROVAL"); expect(pending?.policy).toBe("REQUIRES_APPROVAL"); expect(pending?.executedAt).toBeUndefined(); expect(waiting.memories).toHaveLength(0);
    const approved = await orchestrator.approveAction(waiting.incident!.id, pending!.id, "Shift supervisor");
    expect(approved.incident?.stage).toBe("RESOLVED"); expect(approved.incident?.actions.at(-1)?.approvedBy).toBe("Shift supervisor"); expect(approved.telemetry.length).toBeGreaterThan(waiting.telemetry.length); expect(approved.telemetry.at(-1)?.lineBThroughput).toBe(0); expect(approved.memories).toHaveLength(1); expect(beforeApproval?.lineBThroughput).not.toBe(0);
  });

  it("escalates without mutation or trusted memory when a human rejects shutdown", async () => {
    const repository = new InMemoryScenarioRepository(); const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const created = await repository.create({scenario: "PUMP_LEAKAGE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}); await orchestrator.start(created.id);
    const waiting = await waitForCompletion(repository, created.id); const pending = waiting.incident!.actions.find((item) => item.status === "PROPOSED")!; const telemetryCount = waiting.telemetry.length;
    const rejected = await orchestrator.rejectAction(waiting.incident!.id, pending.id, "Shift supervisor");
    expect(rejected.incident?.stage).toBe("ESCALATED"); expect(rejected.incident?.actions.at(-1)?.status).toBe("REJECTED"); expect(rejected.telemetry).toHaveLength(telemetryCount); expect(rejected.memories).toHaveLength(0); expect(rejected.workOrders[0]?.priority).toBe("CRITICAL");
  });

  it("allows a responsive valve controller reset to recover in one shorter attempt", async () => {
    const repository = new InMemoryScenarioRepository(); const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const created = await repository.create({scenario: "VALVE_LAG", driftStrength: "NOMINAL", firstResponse: "RESPONSIVE", speed: "FAST"}); await orchestrator.start(created.id); const completed = await waitForCompletion(repository, created.id);
    expect(completed.incident?.actions.map((item) => item.optionId)).toEqual(["option-valve-reset"]); expect(completed.incident?.verifications.map((item) => item.result)).toEqual(["RECOVERED"]); expect(completed.incident?.recoveryAttempts).toBe(1);
  });
});
