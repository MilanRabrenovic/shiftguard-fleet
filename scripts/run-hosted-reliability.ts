import {scenarioRunSchema, type ScenarioControl, type ScenarioRun} from "@shadow-moc/contracts";

const baseUrl = (process.env.SHIFTGUARD_HOSTED_URL ?? "https://shiftguard-api-gv4pc65ieq-ew.a.run.app").replace(/\/$/, "");
const pollMs = Number(process.env.SHIFTGUARD_RELIABILITY_POLL_MS ?? 4_000);
const timeoutMs = Number(process.env.SHIFTGUARD_RELIABILITY_TIMEOUT_MS ?? 360_000);
const cooldownMs = Number(process.env.SHIFTGUARD_RELIABILITY_COOLDOWN_MS ?? 30_000);

type MatrixCase = {
  name: string;
  controls: ScenarioControl;
  validate: (run: ScenarioRun, durationMs: number) => string[];
};

type Result = {
  name: string;
  runId: string;
  passed: boolean;
  durationMs: number;
  status: ScenarioRun["status"];
  stage: string;
  attempts: number;
  verifications: string[];
  actions: string[];
  workOrders: number;
  memories: number;
  errors: string[];
};

const request = async (path: string, init?: RequestInit): Promise<unknown> => {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${text}`);
  return text ? JSON.parse(text) : null;
};

const commonErrors = (run: ScenarioRun, durationMs: number): string[] => {
  const errors: string[] = [];
  if (run.mode !== "LIVE") errors.push(`Expected LIVE mode, received ${run.mode}.`);
  if (durationMs > 240_000) errors.push(`Duration ${(durationMs / 1_000).toFixed(1)}s exceeds the four-minute gate.`);
  const runtimeText = JSON.stringify({executions: run.executions, audit: run.audit, plannerDecisions: run.incident?.plannerDecisions, retrievedMemories: run.retrievedMemories});
  for (const forbidden of [run.controls.scenario, "expectedOutcome", "expectedFinding", "expectedSeverity", "expectedPolicyRule"]) {
    if (runtimeText.includes(forbidden)) errors.push(`Runtime text leaked forbidden marker ${forbidden}.`);
  }
  return errors;
};

const heroErrors = (run: ScenarioRun, durationMs: number): string[] => {
  const errors = commonErrors(run, durationMs);
  if (run.status !== "COMPLETED") errors.push(`Run ended as ${run.status}.`);
  if (run.incident?.stage !== "RESOLVED") errors.push(`Incident stage is ${run.incident?.stage ?? "missing"}, not RESOLVED.`);
  if (run.incident?.recoveryAttempts !== 2) errors.push(`Expected two recovery attempts, received ${run.incident?.recoveryAttempts ?? 0}.`);
  const verificationResults = run.incident?.verifications.map((item) => item.result) ?? [];
  if (verificationResults.join(",") !== "FAILED,RECOVERED") errors.push(`Verification sequence was ${verificationResults.join(",") || "empty"}.`);
  if (run.incident?.actions.length !== 2 || run.incident.actions.some((item) => item.status !== "EXECUTED")) errors.push("Expected exactly two executed actions.");
  if (run.incident?.plannerDecisions.length !== 2) errors.push(`Expected two persisted Planner decisions, received ${run.incident?.plannerDecisions.length ?? 0}.`);
  for (const [index, action] of (run.incident?.actions ?? []).entries()) {
    const decision = run.incident?.plannerDecisions[index];
    if (decision?.validation !== "VALID" || decision.recommendation.selectedOptionId !== action.optionId) errors.push(`Action ${index + 1} does not match a validated Planner decision.`);
  }
  if (run.incident?.actions.map((item) => item.optionId).join(",") !== "option-throughput,option-shift") errors.push("Hero did not preserve conservative-first Planner selection followed by evidence-driven replanning.");
  if (new Set(run.incident?.actions.map((item) => item.idempotencyKey)).size !== 2) errors.push("Action idempotency keys are not unique.");
  if (run.workOrders.length !== 1) errors.push(`Expected one work order, received ${run.workOrders.length}.`);
  if (run.memories.length !== 1) errors.push(`Expected one verified memory, received ${run.memories.length}.`);
  if (!run.retrievedMemories.some((memory) => memory.source === "MEMORY_BANK")) errors.push("Hero did not retrieve managed verified memory before investigation.");
  for (const agent of ["incident_coordinator", "process_investigator", "recovery_planner", "verification_agent"] as const) {
    if (!run.executions.some((item) => item.agent === agent && item.status === "COMPLETED" && item.executor === "AGENT_RUNTIME")) errors.push(`${agent} did not complete through Agent Runtime.`);
  }
  return errors;
};

const sensorConflictErrors = (run: ScenarioRun, durationMs: number): string[] => {
  const errors = commonErrors(run, durationMs);
  if (run.status !== "COMPLETED" || run.incident?.stage !== "ESCALATED") errors.push(`Expected completed human escalation, received ${run.status}/${run.incident?.stage ?? "no incident"}.`);
  if (run.incident?.actions.length) errors.push("Sensor conflict mutated production.");
  if (run.incident?.verifications.length) errors.push("Sensor conflict incorrectly produced recovery verification.");
  if (run.memories.length) errors.push("Sensor conflict promoted unverified memory.");
  if (run.workOrders.length !== 1 || run.workOrders[0]?.kind !== "Sensor calibration") errors.push("Sensor conflict did not create exactly one calibration work order.");
  if (run.incident?.hypotheses[0]?.support !== "CONFLICTED") errors.push("Sensor evidence was not marked CONFLICTED.");
  return errors;
};

const responsiveValveErrors = (run: ScenarioRun, durationMs: number): string[] => {
  const errors = commonErrors(run, durationMs);
  if (run.status !== "COMPLETED" || run.incident?.stage !== "RESOLVED") errors.push(`Expected resolved valve run, received ${run.status}/${run.incident?.stage ?? "no incident"}.`);
  if (run.incident?.recoveryAttempts !== 1) errors.push(`Expected one recovery attempt, received ${run.incident?.recoveryAttempts ?? 0}.`);
  if (run.incident?.verifications.map((item) => item.result).join(",") !== "RECOVERED") errors.push("Responsive valve run was not recovered by its first verification.");
  if (run.incident?.actions[0]?.optionId !== "option-valve-reset") errors.push(`Expected valve reset, received ${run.incident?.actions[0]?.optionId ?? "no action"}.`);
  if (run.memories.length !== 1) errors.push("Verified valve recovery did not promote exactly one memory.");
  return errors;
};

const heroControls: ScenarioControl = {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"};
const cases: MatrixCase[] = [
  ...Array.from({length: 10}, (_, index): MatrixCase => ({name: `hero-${String(index + 1).padStart(2, "0")}`, controls: heroControls, validate: heroErrors})),
  {name: "control-sensor-conflict", controls: {scenario: "SENSOR_CONFLICT", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"}, validate: sensorConflictErrors},
  {name: "control-responsive-valve", controls: {scenario: "VALVE_LAG", driftStrength: "NOMINAL", firstResponse: "RESPONSIVE", speed: "FAST"}, validate: responsiveValveErrors}
];

const runCase = async (matrixCase: MatrixCase, position: number): Promise<Result> => {
  const startedAt = Date.now();
  const created = scenarioRunSchema.parse(await request("/api/v1/scenario-runs", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(matrixCase.controls)}));
  console.log(`[${position}/${cases.length}] ${matrixCase.name} created ${created.id}`);
  await request(`/api/v1/scenario-runs/${created.id}/start`, {method: "POST"});
  let lastHeartbeat = 0;
  while (Date.now() - startedAt < timeoutMs) {
    const run = scenarioRunSchema.parse(await request(`/api/v1/scenario-runs/${created.id}`));
    if (["COMPLETED", "FAILED", "AWAITING_APPROVAL"].includes(run.status)) {
      const durationMs = Date.now() - startedAt;
      const errors = matrixCase.validate(run, durationMs);
      console.log(`[${position}/${cases.length}] ${matrixCase.name} ${errors.length ? "FAIL" : "PASS"} ${(durationMs / 1_000).toFixed(1)}s ${run.status}/${run.incident?.stage ?? "NO_INCIDENT"}`);
      return {name: matrixCase.name, runId: run.id, passed: errors.length === 0, durationMs, status: run.status, stage: run.incident?.stage ?? "NO_INCIDENT", attempts: run.incident?.recoveryAttempts ?? 0, verifications: run.incident?.verifications.map((item) => item.result) ?? [], actions: run.incident?.actions.map((item) => item.optionId) ?? [], workOrders: run.workOrders.length, memories: run.memories.length, errors};
    }
    if (Date.now() - lastHeartbeat >= 20_000) {
      console.log(`[${position}/${cases.length}] ${matrixCase.name} running ${(Date.now() - startedAt) / 1_000 | 0}s stage=${run.incident?.stage ?? "DETECTING"}`);
      lastHeartbeat = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return {name: matrixCase.name, runId: created.id, passed: false, durationMs: Date.now() - startedAt, status: "FAILED", stage: "TIMEOUT", attempts: 0, verifications: [], actions: [], workOrders: 0, memories: 0, errors: [`Timed out after ${timeoutMs / 1_000}s.`]};
};

const results: Result[] = [];
for (const [index, matrixCase] of cases.entries()) {
  try {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, cooldownMs));
    results.push(await runCase(matrixCase, index + 1));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${index + 1}/${cases.length}] ${matrixCase.name} ERROR ${message}`);
    results.push({name: matrixCase.name, runId: "not-created", passed: false, durationMs: 0, status: "FAILED", stage: "REQUEST_ERROR", attempts: 0, verifications: [], actions: [], workOrders: 0, memories: 0, errors: [message]});
  }
}

const passed = results.filter((item) => item.passed).length;
const durations = results.filter((item) => item.durationMs > 0).map((item) => item.durationMs).sort((a, b) => a - b);
const p95 = durations[Math.max(0, Math.ceil(durations.length * 0.95) - 1)] ?? 0;
console.log(`SHIFTGUARD_RELIABILITY_RESULT ${JSON.stringify({baseUrl, startedAt: new Date().toISOString(), passed, total: results.length, p95Ms: p95, results})}`);
if (passed !== results.length) process.exitCode = 1;
