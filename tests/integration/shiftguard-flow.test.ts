import {describe, expect, it} from "vitest";
import {InMemoryScenarioRepository, ShiftGuardOrchestrator} from "@shadow-moc/domain";

const waitForCompletion = async (repository: InMemoryScenarioRepository, runId: string) => {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    const run = await repository.get(runId);
    if (run?.status === "COMPLETED" || run?.status === "FAILED") return run;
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
});
