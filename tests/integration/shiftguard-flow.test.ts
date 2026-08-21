import {describe, expect, it} from "vitest";
import type {PlannerRecommendation} from "@shadow-moc/contracts";
import {InMemoryScenarioRepository, InMemoryVerifiedMemoryStore, ShiftGuardOrchestrator, type ShiftGuardAgentExecutor} from "@shadow-moc/domain";

const managedExecutor = (choose: (input: Parameters<ShiftGuardAgentExecutor["execute"]>[0]) => PlannerRecommendation): ShiftGuardAgentExecutor => ({
  kind: "AGENT_RUNTIME",
  async execute(input) {
    if (input.agent !== "recovery_planner") return {summary: `${input.label} completed from bounded persisted evidence.`};
    const recommendation = choose(input);
    return {summary: recommendation.rationale, plannerRecommendation: recommendation};
  }
});

const recommendationFor = (input: Parameters<ShiftGuardAgentExecutor["execute"]>[0], selectedOptionId: string): PlannerRecommendation => {
  const available = input.run.incident!.options.filter((option) => !input.run.incident!.actions.some((action) => action.optionId === option.id));
  return {
    selectedOptionId,
    rankedOptionIds: [selectedOptionId, ...available.filter((option) => option.id !== selectedOptionId).map((option) => option.id)],
    rationale: "Selected from bounded current evidence; policy and verification remain deterministic.",
    evidenceIds: input.run.incident!.evidence.slice(0, 2).map((item) => item.id),
    memoryIds: input.run.retrievedMemories.map((memory) => memory.id),
    rejectedOptions: available.filter((option) => option.id !== selectedOptionId).map((option) => ({optionId: option.id, reason: "Greater operational disruption."}))
  };
};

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
  it("executes the Planner-selected second option instead of array position one", async () => {
    const repository = new InMemoryScenarioRepository();
    const executor = managedExecutor((input) => recommendationFor(input, "option-shift"));
    const orchestrator = new ShiftGuardOrchestrator(repository, 0, executor);
    const run = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.options[0]?.id).toBe("option-throughput");
    expect(completed.incident?.plannerDecisions[0]?.recommendation.selectedOptionId).toBe("option-shift");
    expect(completed.incident?.plannerDecisions[0]?.policyResult).toBe("ALLOWED");
    expect(completed.incident?.actions[0]?.optionId).toBe("option-shift");
    expect(completed.incident?.verifications[0]?.result).toBe("RECOVERED");
  });

  it("escalates without mutation when the Planner structured response is malformed", async () => {
    const repository = new InMemoryScenarioRepository();
    const executor: ShiftGuardAgentExecutor = {
      kind: "AGENT_RUNTIME",
      async execute(input) {
        if (input.agent === "recovery_planner") throw new Error("Planner output failed schema validation");
        return {summary: `${input.label} completed.`};
      }
    };
    const orchestrator = new ShiftGuardOrchestrator(repository, 0, executor);
    const run = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.actions).toHaveLength(0);
    expect(completed.incident?.stage).toBe("ESCALATED");
    expect(completed.memories).toHaveLength(0);
  });

  it("fails closed without mutation when Planner selects an unknown option", async () => {
    const repository = new InMemoryScenarioRepository();
    const executor = managedExecutor((input) => recommendationFor(input, "option-does-not-exist"));
    const orchestrator = new ShiftGuardOrchestrator(repository, 0, executor);
    const run = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(completed.incident?.plannerDecisions[0]?.validation).toBe("INVALID");
    expect(completed.incident?.actions).toHaveLength(0);
    expect(completed.incident?.stage).toBe("ESCALATED");
    expect(completed.memories).toHaveLength(0);
  });

  it("retrieves verified memory before Investigator execution", async () => {
    const repository = new InMemoryScenarioRepository();
    let investigatorSawMemory = false;
    const executor = managedExecutor((input) => recommendationFor(input, input.run.incident!.actions.length ? "option-shift" : "option-throughput"));
    const observingExecutor: ShiftGuardAgentExecutor = {...executor, async execute(input) {
      if (input.agent === "process_investigator") investigatorSawMemory = input.run.retrievedMemories.length > 0;
      return executor.execute(input);
    }};
    const orchestrator = new ShiftGuardOrchestrator(repository, 0, observingExecutor);
    const run = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(run.id);
    const completed = await waitForCompletion(repository, run.id);
    expect(investigatorSawMemory).toBe(true);
    expect(completed.retrievedMemories[0]?.source).toBe("RECORDED");
    expect(completed.audit.findIndex((item) => item.title === "Verified incident memory retrieved")).toBeLessThan(completed.audit.findIndex((item) => item.title === "Process Investigator started"));
  });

  it("promotes a verified first run and retrieves it in a later run", async () => {
    const repository = new InMemoryScenarioRepository();
    const store = new InMemoryVerifiedMemoryStore([]);
    const orchestrator = new ShiftGuardOrchestrator(repository, 0, undefined, store);
    const first = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(first.id); const firstCompleted = await waitForCompletion(repository, first.id);
    expect(firstCompleted.retrievedMemories).toHaveLength(0);
    expect(firstCompleted.memories).toHaveLength(1);
    const second = await repository.create({scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"});
    await orchestrator.start(second.id); const secondCompleted = await waitForCompletion(repository, second.id);
    expect(secondCompleted.retrievedMemories.some((memory) => memory.id === firstCompleted.memories[0]?.id)).toBe(true);
    expect(secondCompleted.incident?.plannerDecisions[0]?.recommendation.memoryIds).toContain(firstCompleted.memories[0]?.id);
  });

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
    expect(completed.audit.findIndex((item) => item.title === "Verified incident memory promoted")).toBeGreaterThan(completed.audit.findIndex((item) => item.title === "Recovery verified"));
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

  it("resolves approval by globally unique action id when display incident ids collide", async () => {
    const repository = new InMemoryScenarioRepository(); const orchestrator = new ShiftGuardOrchestrator(repository, 0);
    const firstCreated = await repository.create({scenario: "PUMP_LEAKAGE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}); await orchestrator.start(firstCreated.id);
    const firstWaiting = await waitForCompletion(repository, firstCreated.id);
    const secondCreated = await repository.create({scenario: "PUMP_LEAKAGE", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}); await orchestrator.start(secondCreated.id);
    const secondWaiting = await waitForCompletion(repository, secondCreated.id); const secondPending = secondWaiting.incident!.actions.find((item) => item.status === "PROPOSED")!;
    secondWaiting.incident!.id = firstWaiting.incident!.id; await repository.save(secondWaiting);
    const approved = await orchestrator.approveAction(secondWaiting.incident!.id, secondPending.id, "Shift supervisor");
    expect(approved.id).toBe(secondWaiting.id); expect(approved.incident?.stage).toBe("RESOLVED"); expect(approved.incident?.actions.at(-1)?.approvedBy).toBe("Shift supervisor");
    expect((await repository.get(firstWaiting.id))?.status).toBe("AWAITING_APPROVAL");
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
