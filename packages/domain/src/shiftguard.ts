import {randomUUID} from "node:crypto";
import type {
  ActionRecord, AgentExecution, AuditEvent, DiagnosticHypothesis, EvidenceItem,
  Factory, Incident, RecoveryOption, ScenarioControl, ScenarioRun, TelemetrySample,
  VerificationResult
} from "@shadow-moc/contracts";
import {
  FIRST_ACTION_TARGETS,
  mappedDegradationSample,
  RECOVERY_ENVELOPE,
  RECOVERY_TARGET,
  SHIFTGUARD_DETECTOR_BANDS,
  UCI_HYDRAULIC_CALIBRATION
} from "./shiftguard-calibration.js";

export const SHIFTGUARD_FACTORY: Factory = {
  id: "factory-northstar",
  name: "Northstar Components — Belgrade Plant",
  lines: [
    {id: "line-a", name: "Line A", throughput: 72, machines: [{id: "M-02", name: "Primary Press A", type: "Hydraulic press", status: "HEALTHY"}]},
    {id: "line-b", name: "Line B", throughput: 100, machines: [{id: "M-04", name: "Primary Press B", type: "Hydraulic press", status: "HEALTHY"}]}
  ],
  baselines: {
    coolantPressure: UCI_HYDRAULIC_CALIBRATION.healthy.pressure,
    outletTemperature: UCI_HYDRAULIC_CALIBRATION.healthy.temperature,
    vibration: UCI_HYDRAULIC_CALIBRATION.healthy.vibration,
    coolantFlow: UCI_HYDRAULIC_CALIBRATION.statistics.healthy100.flow.mean
  }
};

const now = (): string => new Date().toISOString();
const uid = (prefix: string): string => `${prefix}-${randomUUID()}`;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
let incidentSequence = 104;

type DisturbanceProfile = {
  coolingLossPercent: number;
  flowRestrictionPercent: number;
  pumpLeakagePercent: number;
  valveLagMs: number;
  loadIncreasePercent: number;
  temperatureSensorBiasC: number;
  processOnsetStep: number;
  sensorOnsetStep: number;
};

export const DEFAULT_CUSTOM_DISTURBANCE: DisturbanceProfile = {
  coolingLossPercent: 45,
  flowRestrictionPercent: 15,
  pumpLeakagePercent: 8,
  valveLagMs: 120,
  loadIncreasePercent: 8,
  temperatureSensorBiasC: 0,
  processOnsetStep: 1,
  sensorOnsetStep: 3
};

const PRESET_DISTURBANCES: Record<Exclude<ScenarioControl["scenario"], "CUSTOM_COMPOSITE">, DisturbanceProfile> = {
  COOLING_DEGRADATION: {...DEFAULT_CUSTOM_DISTURBANCE, coolingLossPercent: 80, flowRestrictionPercent: 0, pumpLeakagePercent: 0, valveLagMs: 0, loadIncreasePercent: 0},
  SENSOR_CONFLICT: {...DEFAULT_CUSTOM_DISTURBANCE, coolingLossPercent: 0, flowRestrictionPercent: 0, pumpLeakagePercent: 0, valveLagMs: 0, loadIncreasePercent: 0, temperatureSensorBiasC: 24, processOnsetStep: 4, sensorOnsetStep: 2},
  FLOW_RESTRICTION: {...DEFAULT_CUSTOM_DISTURBANCE, coolingLossPercent: 0, flowRestrictionPercent: 35, pumpLeakagePercent: 0, valveLagMs: 0, loadIncreasePercent: 5},
  PUMP_LEAKAGE: {...DEFAULT_CUSTOM_DISTURBANCE, coolingLossPercent: 0, flowRestrictionPercent: 0, pumpLeakagePercent: 35, valveLagMs: 0, loadIncreasePercent: 10},
  VALVE_LAG: {...DEFAULT_CUSTOM_DISTURBANCE, coolingLossPercent: 0, flowRestrictionPercent: 8, pumpLeakagePercent: 0, valveLagMs: 520, loadIncreasePercent: 12}
};

export const disturbanceProfileForControls = (controls: ScenarioControl): DisturbanceProfile =>
  controls.scenario === "CUSTOM_COMPOSITE" ? {...DEFAULT_CUSTOM_DISTURBANCE, ...controls.custom} : PRESET_DISTURBANCES[controls.scenario];

const severityMultiplier = (strength: ScenarioControl["driftStrength"]): number => strength === "MILD" ? 0.75 : strength === "SEVERE" ? 1.18 : 1;
const round = (value: number, digits = 2): number => Number(value.toFixed(digits));

export const hasConflictingSensorEvidence = (sample: TelemetrySample): boolean =>
  Math.abs(sample.outletTemperature - sample.secondaryTemperature) >= 10;

type PatternAssessment = {cause: string; summary: string; evidence: EvidenceItem[]; hypotheses: DiagnosticHypothesis[]};

export const assessTelemetryPattern = (samples: TelemetrySample[]): PatternAssessment => {
  const latest = samples.at(-1)!;
  const pressureEvidence: EvidenceItem = {id: "ev-pressure", label: "Coolant pressure", value: `${latest.coolantPressure} bar — compared with 100 bar baseline`, direction: "SUPPORTS", source: "M-04 telemetry"};
  const temperatureEvidence: EvidenceItem = {id: "ev-temperature", label: "Outlet temperature", value: `${latest.outletTemperature}°C primary / ${latest.secondaryTemperature}°C secondary`, direction: "SUPPORTS", source: "Independent temperature sensors"};
  const vibrationEvidence: EvidenceItem = {id: "ev-vibration", label: "Motor vibration", value: `${latest.vibration} mm/s — compared with 2.2 mm/s baseline`, direction: "SUPPORTS", source: "M-04 telemetry"};
  const flowEvidence: EvidenceItem = {id: "ev-flow", label: "Coolant flow", value: `${latest.coolantFlow ?? 10.16} l/min — compared with 10.16 l/min baseline`, direction: "SUPPORTS", source: "M-04 flow meter"};
  const valveEvidence: EvidenceItem = {id: "ev-valve", label: "Valve response", value: `${latest.valveResponseLagMs ?? 0} ms response lag`, direction: "SUPPORTS", source: "M-04 valve telemetry"};
  const leakageEvidence: EvidenceItem = {id: "ev-leakage", label: "Pump leakage index", value: `${round(latest.pumpLeakageIndex ?? 0, 2)} normalized`, direction: "SUPPORTS", source: "M-04 hydraulic estimator"};
  let cause = "Cooling-loop degradation";
  let evidence = [pressureEvidence, temperatureEvidence, vibrationEvidence, flowEvidence];
  if ((latest.valveResponseLagMs ?? 0) >= 300) {cause = "Delayed coolant-valve response"; evidence = [valveEvidence, pressureEvidence, temperatureEvidence, flowEvidence];}
  else if ((latest.pumpLeakageIndex ?? 0) >= 0.5) {cause = "Internal pump leakage"; evidence = [leakageEvidence, pressureEvidence, vibrationEvidence, temperatureEvidence];}
  else if ((latest.coolantFlow ?? 10.16) <= 8.2) {cause = "Coolant-flow restriction"; evidence = [flowEvidence, pressureEvidence, temperatureEvidence, vibrationEvidence];}
  const supportingEvidenceIds = evidence.map((item) => item.id);
  return {
    cause,
    summary: `${cause} is supported by ${supportingEvidenceIds.length} independent telemetry observations.`,
    evidence,
    hypotheses: [
      {cause, support: "SUPPORTED", supportingEvidenceIds, contradictingEvidenceIds: []},
      {cause: "Faulty primary temperature sensor", support: "PLAUSIBLE", supportingEvidenceIds: [], contradictingEvidenceIds: supportingEvidenceIds.filter((id) => id !== "ev-temperature")}
    ]
  };
};

export const calculateProcessDeviation = (sample: TelemetrySample): {index: number; correlated: number} => {
  const pressure = Math.max(0, (UCI_HYDRAULIC_CALIBRATION.healthy.pressure - sample.coolantPressure) / SHIFTGUARD_DETECTOR_BANDS.pressureDelta);
  const temperature = Math.max(0, (sample.outletTemperature - UCI_HYDRAULIC_CALIBRATION.healthy.temperature) / SHIFTGUARD_DETECTOR_BANDS.temperatureDelta);
  const vibration = Math.max(0, (sample.vibration - UCI_HYDRAULIC_CALIBRATION.healthy.vibration) / SHIFTGUARD_DETECTOR_BANDS.vibrationDelta);
  const deviations = [pressure, temperature, vibration];
  const correlated = deviations.filter((value) => value >= SHIFTGUARD_DETECTOR_BANDS.correlatedRatio).length;
  return {index: Math.min(100, Math.round((pressure * 0.36 + temperature * 0.38 + vibration * 0.26) * 100)), correlated};
};

export const shouldCreateIncident = (sample: TelemetrySample): boolean => {
  const result = calculateProcessDeviation(sample);
  return result.correlated >= 3 && result.index >= SHIFTGUARD_DETECTOR_BANDS.incidentIndex;
};

export const applyDigitalTwinAction = (
  current: TelemetrySample,
  option: RecoveryOption,
  controls: ScenarioControl
): TelemetrySample => {
  const timestamp = now();
  if (option.action === "REDUCE_THROUGHPUT") {
    const amount = option.amount ?? 0;
    const target = FIRST_ACTION_TARGETS[controls.firstResponse];
    return {...current, timestamp, coolantPressure: target.pressure, outletTemperature: target.temperature, secondaryTemperature: target.temperature - 1, vibration: target.vibration, lineBThroughput: Math.max(0, current.lineBThroughput - amount)};
  }
  if (option.action === "SHIFT_LOAD") {
    const amount = option.amount ?? 0;
    return {...current, timestamp, coolantPressure: RECOVERY_TARGET.pressure, outletTemperature: RECOVERY_TARGET.temperature, secondaryTemperature: RECOVERY_TARGET.temperature - 0.5, vibration: RECOVERY_TARGET.vibration, lineAThroughput: current.lineAThroughput + amount, lineBThroughput: Math.max(0, current.lineBThroughput - amount)};
  }
  if (option.action === "CONTROLLED_SHUTDOWN") {
    return {...current, timestamp, coolantPressure: 100, outletTemperature: 68, secondaryTemperature: 68, vibration: 0, lineBThroughput: 0};
  }
  return {...current, timestamp};
};

export interface ActionPolicyInput {
  agent: string;
  incident: Incident;
  option: RecoveryOption;
  idempotencyKey: string;
  existingKeys: Set<string>;
  expectedVersion: number;
  approved?: boolean;
}

export interface ActionPolicyResult {allowed: boolean; decision: "ALLOWED" | "REQUIRES_APPROVAL" | "FORBIDDEN"; reason: string}

export const evaluateActionPolicy = (input: ActionPolicyInput): ActionPolicyResult => {
  if (input.agent !== "recovery_planner" && input.agent !== "incident_coordinator") return {allowed: false, decision: "FORBIDDEN", reason: "Agent does not have mutation-request permission."};
  if (input.existingKeys.has(input.idempotencyKey)) return {allowed: false, decision: "FORBIDDEN", reason: "Duplicate idempotency key."};
  if (input.incident.version !== input.expectedVersion) return {allowed: false, decision: "FORBIDDEN", reason: "Incident version is stale."};
  if (input.incident.recoveryAttempts >= 2) return {allowed: false, decision: "FORBIDDEN", reason: "Maximum autonomous recovery attempts reached."};
  if (!["POLICY_CHECK", "REPLANNING"].includes(input.incident.stage)) return {allowed: false, decision: "FORBIDDEN", reason: `Action is not permitted while incident is ${input.incident.stage}.`};
  if (input.option.action === "REDUCE_THROUGHPUT" && (input.option.amount ?? 0) > 12) return {allowed: false, decision: "FORBIDDEN", reason: "Throughput reduction exceeds the autonomous envelope."};
  if (input.option.action === "SHIFT_LOAD" && (input.option.amount ?? 0) > 20) return {allowed: false, decision: "FORBIDDEN", reason: "Load shift exceeds the autonomous envelope."};
  if (input.option.risk === "HIGH") return input.approved
    ? {allowed: true, decision: "ALLOWED", reason: "High-risk action has explicit human approval."}
    : {allowed: false, decision: "REQUIRES_APPROVAL", reason: "High-risk action requires supervisor approval."};
  return {allowed: true, decision: "ALLOWED", reason: "Action is inside the deterministic simulator envelope."};
};

export interface ScenarioRepository {
  create(controls: ScenarioControl): Promise<ScenarioRun>;
  get(runId: string): Promise<ScenarioRun | null>;
  save(run: ScenarioRun): Promise<void>;
  reset(runId: string): Promise<ScenarioRun | null>;
}

export type RunListener = (run: ScenarioRun) => void;

export class InMemoryScenarioRepository implements ScenarioRepository {
  private readonly runs = new Map<string, ScenarioRun>();
  private readonly listeners = new Map<string, Set<RunListener>>();
  public async create(controls: ScenarioControl): Promise<ScenarioRun> {
    const timestamp = now();
    const run: ScenarioRun = {id: uid("run"), status: "READY", mode: "RECORDED", controls, createdAt: timestamp, updatedAt: timestamp, telemetry: [], incident: null, executions: [], audit: [], workOrders: [], memories: []};
    this.runs.set(run.id, structuredClone(run));
    return structuredClone(run);
  }
  public async get(runId: string): Promise<ScenarioRun | null> {const run = this.runs.get(runId); return run ? structuredClone(run) : null;}
  public async save(run: ScenarioRun): Promise<void> {
    run.updatedAt = now();
    this.runs.set(run.id, structuredClone(run));
    for (const listener of this.listeners.get(run.id) ?? []) listener(structuredClone(run));
  }
  public async reset(runId: string): Promise<ScenarioRun | null> {
    const current = this.runs.get(runId); if (!current) return null;
    const reset: ScenarioRun = {...current, status: "READY", updatedAt: now(), telemetry: [], incident: null, executions: [], audit: [], workOrders: [], memories: []};
    await this.save(reset); return structuredClone(reset);
  }
  public subscribe(runId: string, listener: RunListener): () => void {
    const listeners = this.listeners.get(runId) ?? new Set<RunListener>(); listeners.add(listener); this.listeners.set(runId, listeners);
    return () => listeners.delete(listener);
  }
}

const pushAudit = (run: ScenarioRun, type: AuditEvent["type"], title: string, detail: string): void => {
  run.audit.push({id: uid("audit"), type, title, detail, timestamp: now()});
};

const executeAgent = async (run: ScenarioRun, repository: ScenarioRepository, agent: AgentExecution["agent"], label: string, summary: string, delay: number): Promise<void> => {
  const execution: AgentExecution = {id: uid("exec"), agent, label, status: "RUNNING", summary: "Working from persisted incident evidence…", executor: agent === "deterministic_policy" ? "DETERMINISTIC" : "RECORDED", startedAt: now()};
  run.executions.push(execution); pushAudit(run, agent === "deterministic_policy" ? "POLICY" : "AGENT", `${label} started`, execution.summary); await repository.save(run);
  await sleep(delay); execution.status = "COMPLETED"; execution.summary = summary; execution.completedAt = now(); pushAudit(run, agent === "deterministic_policy" ? "POLICY" : "AGENT", `${label} completed`, summary); await repository.save(run);
};

const sample = (index: number, controls: ScenarioControl, phase: "NORMAL" | "DRIFT" | "FIRST_ACTION" | "RECOVERY"): TelemetrySample => {
  const timestamp = now();
  if (phase === "NORMAL") return {timestamp, coolantPressure: 100 - index * 0.02, outletTemperature: 68 + index * 0.02, secondaryTemperature: 68 + index * 0.02, vibration: 2.2 + index * 0.005, coolantFlow: 10.16 - index * 0.002, pumpLeakageIndex: 0, valveResponseLagMs: 20, lineAThroughput: 72, lineBThroughput: 100};
  if (phase === "FIRST_ACTION") {
    const target = FIRST_ACTION_TARGETS[controls.firstResponse];
    return {timestamp, coolantPressure: target.pressure, outletTemperature: target.temperature, secondaryTemperature: target.temperature - 1, vibration: target.vibration, coolantFlow: 8.8, pumpLeakageIndex: 0.18, valveResponseLagMs: 120, lineAThroughput: 72, lineBThroughput: 92};
  }
  if (phase === "RECOVERY") return {timestamp, coolantPressure: RECOVERY_TARGET.pressure, outletTemperature: RECOVERY_TARGET.temperature, secondaryTemperature: RECOVERY_TARGET.temperature - 0.5, vibration: RECOVERY_TARGET.vibration, coolantFlow: 9.7, pumpLeakageIndex: 0.08, valveResponseLagMs: 70, lineAThroughput: 90, lineBThroughput: 74};
  const profile = disturbanceProfileForControls(controls);
  const step = index + 1;
  const processProgress = step < profile.processOnsetStep ? 0 : (step - profile.processOnsetStep + 1) / (5 - profile.processOnsetStep);
  const sensorProgress = step < profile.sensorOnsetStep ? 0 : (step - profile.sensorOnsetStep + 1) / (5 - profile.sensorOnsetStep);
  const multiplier = severityMultiplier(controls.driftStrength);
  const coolingStrength = profile.coolingLossPercent >= 90 ? "SEVERE" : profile.coolingLossPercent >= 55 ? controls.driftStrength : "MILD";
  const coolingProgress = Math.min(1, processProgress * profile.coolingLossPercent / 80);
  const cooling = mappedDegradationSample(coolingStrength, coolingProgress);
  const flow = profile.flowRestrictionPercent * processProgress * multiplier;
  const leakage = profile.pumpLeakagePercent * processProgress * multiplier;
  const valve = Math.min(1, profile.valveLagMs / 600) * processProgress * multiplier;
  const load = profile.loadIncreasePercent * processProgress;
  const physicalTemperature = cooling.temperature + flow * 0.22 + leakage * 0.25 + valve * 8 + load * 0.18;
  const primaryTemperature = physicalTemperature + profile.temperatureSensorBiasC * sensorProgress;
  return {
    timestamp,
    coolantPressure: round(cooling.pressure - flow * 0.12 - leakage * 0.14 - valve * 7, 1),
    outletTemperature: round(primaryTemperature, 1),
    secondaryTemperature: round(physicalTemperature - 0.6, 1),
    vibration: round(cooling.vibration + flow * 0.005 + leakage * 0.015 + valve * 0.15 + load * 0.005, 2),
    coolantFlow: round(10.16 * (1 - flow / 100) - leakage * 0.018, 2),
    pumpLeakageIndex: round(Math.min(1, leakage / 40), 2),
    valveResponseLagMs: round(profile.valveLagMs * processProgress, 0),
    lineAThroughput: 72,
    lineBThroughput: round(100 + load, 1)
  };
};

const makeIncident = (latest: TelemetrySample): Incident => {
  const deviation = calculateProcessDeviation(latest);
  return {id: `INC-${incidentSequence++}`, machineId: "M-04", stage: "DETECTED", detectedAt: now(), updatedAt: now(), version: 0, processDeviationIndex: deviation.index, correlatedDeviations: deviation.correlated, projectedThresholdMinutes: 34, summary: "Correlated hydraulic pressure, temperature and vibration drift detected on Primary Press B.", recoveryAttempts: 0, evidence: [], hypotheses: [], options: [], actions: [], verifications: [], assignedAgents: []};
};

const recoveryOptions = (): RecoveryOption[] => [
  {id: "option-throughput", label: "Reduce Line B throughput by 8%", action: "REDUCE_THROUGHPUT", amount: 8, risk: "LOW", expectedResponse: "Lower heat input while preserving production", policy: "ALLOWED"},
  {id: "option-shift", label: "Shift 18% load to Line A", action: "SHIFT_LOAD", amount: 18, risk: "LOW", expectedResponse: "Reduce M-04 duty cycle and restore coolant margin", policy: "ALLOWED"},
  {id: "option-shutdown", label: "Controlled shutdown of M-04", action: "CONTROLLED_SHUTDOWN", risk: "HIGH", expectedResponse: "Stop process heat generation", policy: "REQUIRES_APPROVAL"}
];

export class ShiftGuardOrchestrator {
  private readonly active = new Set<string>();
  private readonly actionKeys = new Set<string>();
  public constructor(private readonly repository: ScenarioRepository, private readonly tickMs = 280) {}

  public async start(runId: string): Promise<void> {
    if (this.active.has(runId)) return;
    const run = await this.repository.get(runId); if (!run || run.status !== "READY") throw new Error("Scenario run is not ready.");
    this.active.add(runId); run.status = "RUNNING"; pushAudit(run, "TELEMETRY", "Autonomous monitoring started", "The simulator is publishing operational measurements. No chat prompt started this workflow."); await this.repository.save(run);
    void this.execute(run).finally(() => this.active.delete(runId));
  }

  private async addTelemetry(run: ScenarioRun, value: TelemetrySample, detail: string): Promise<void> {
    run.telemetry.push(value);
    if (run.telemetry.length > 40) run.telemetry.shift();
    if (run.incident) {
      const deviation = calculateProcessDeviation(value);
      run.incident.processDeviationIndex = deviation.index;
      run.incident.correlatedDeviations = deviation.correlated;
      run.incident.updatedAt = now();
    }
    pushAudit(run, "TELEMETRY", "Telemetry received", detail); await this.repository.save(run); await sleep(this.tickMs);
  }

  private async execute(run: ScenarioRun): Promise<void> {
    try {
      for (let index = 0; index < 4; index += 1) await this.addTelemetry(run, sample(index, run.controls, "NORMAL"), "M-04 remains inside its operating baseline.");
      for (let index = 0; index < 4; index += 1) {
        const current = sample(index, run.controls, "DRIFT"); await this.addTelemetry(run, current, "Raw simulator measurements changed; the detector has not received a scenario label.");
        if (hasConflictingSensorEvidence(current)) return await this.executeSensorConflict(run, current);
        if (!run.incident && shouldCreateIncident(current)) {
          run.incident = makeIncident(current); pushAudit(run, "INCIDENT", `${run.incident.id} created`, run.incident.summary); await this.repository.save(run); break;
        }
      }
      if (!run.incident) {run.status = "COMPLETED"; pushAudit(run, "INCIDENT", "No incident created", "Drift remained below the deterministic correlated-deviation threshold."); return await this.repository.save(run);}
      const incident = run.incident;
      incident.stage = "TRIAGING"; incident.version += 1; incident.assignedAgents = ["incident_coordinator"];
      await executeAgent(run, this.repository, "incident_coordinator", "Incident Coordinator", "Correlated evidence warrants specialist process investigation.", this.tickMs * 2);
      incident.stage = "INVESTIGATING"; incident.version += 1; incident.assignedAgents.push("process_investigator");
      const assessment = assessTelemetryPattern(run.telemetry);
      await executeAgent(run, this.repository, "process_investigator", "Process Investigator", assessment.summary, this.tickMs * 2);
      incident.summary = assessment.summary;
      incident.evidence = assessment.evidence;
      incident.hypotheses = assessment.hypotheses;
      incident.stage = "PLANNING"; incident.version += 1; incident.assignedAgents.push("recovery_planner");
      await executeAgent(run, this.repository, "recovery_planner", "Recovery Planner", "Compared throughput reduction, load transfer and controlled shutdown.", this.tickMs * 2);
      incident.options = recoveryOptions();
      await this.applyOption(run, incident.options[0]!, 1);
      await this.addTelemetry(run, sample(0, run.controls, "FIRST_ACTION"), "Telemetry after the first intervention remains outside the recovery envelope.");
      incident.stage = "VERIFYING"; incident.version += 1; incident.assignedAgents.push("verification_agent");
      await executeAgent(run, this.repository, "verification_agent", "Verification Agent", "Recovery rejected: temperature and pressure remain outside the deterministic recovery envelope.", this.tickMs * 2);
      const failed: VerificationResult = {attempt: 1, result: "FAILED", summary: "Throughput reduction did not restore the cooling margin.", checkedAt: now(), criteria: [{label: `Coolant pressure ≥ ${RECOVERY_ENVELOPE.minimumPressure} bar`, passed: false, detail: `${run.telemetry.at(-1)!.coolantPressure} bar`}, {label: `Outlet temperature ≤ ${RECOVERY_ENVELOPE.maximumTemperature}°C`, passed: false, detail: `${run.telemetry.at(-1)!.outletTemperature}°C`}]};
      incident.verifications.push(failed); pushAudit(run, "VERIFICATION", "First intervention failed", failed.summary);
      incident.stage = "REPLANNING"; incident.version += 1; await this.repository.save(run);
      await executeAgent(run, this.repository, "incident_coordinator", "Incident Coordinator", "Verification failed. Delegating a bounded second recovery plan.", this.tickMs * 2);
      await executeAgent(run, this.repository, "recovery_planner", "Recovery Planner", "Selected an 18% load transfer to Line A after the first action failed.", this.tickMs * 2);
      await this.applyOption(run, incident.options[1]!, 2);
      await this.addTelemetry(run, sample(0, run.controls, "RECOVERY"), "The second action changed production load and subsequent telemetry responded.");
      incident.stage = "VERIFYING"; incident.version += 1;
      await executeAgent(run, this.repository, "verification_agent", "Verification Agent", "Recovery verified against pressure, temperature and vibration criteria.", this.tickMs * 2);
      const recovered: VerificationResult = {attempt: 2, result: "RECOVERED", summary: "Pressure stabilized, temperature returned toward baseline and vibration improved.", checkedAt: now(), criteria: [{label: `Coolant pressure ≥ ${RECOVERY_ENVELOPE.minimumPressure} bar`, passed: true, detail: `${RECOVERY_TARGET.pressure} bar`}, {label: `Outlet temperature ≤ ${RECOVERY_ENVELOPE.maximumTemperature}°C`, passed: true, detail: `${RECOVERY_TARGET.temperature}°C`}, {label: `Vibration ≤ ${RECOVERY_ENVELOPE.maximumVibration} mm/s`, passed: true, detail: `${RECOVERY_TARGET.vibration} mm/s`}]};
      incident.verifications.push(recovered); incident.stage = "RECOVERED"; incident.version += 1; pushAudit(run, "VERIFICATION", "Recovery verified", recovered.summary);
      const workOrder = {id: `WO-${Math.floor(Math.random() * 9000 + 1000)}`, kind: "Hydraulic-system inspection", priority: "HIGH", status: "OPEN", summary: `Inspect M-04 after verified operational recovery. Investigated pattern: ${assessment.cause}.`};
      run.workOrders.push(workOrder); incident.workOrderId = workOrder.id; pushAudit(run, "WORK_ORDER", `${workOrder.id} created`, workOrder.summary);
      incident.stage = "RESOLVED"; incident.version += 1;
      const memory = {id: uid("memory"), status: "VERIFIED" as const, cause: `${assessment.cause} supported by correlated telemetry`, intervention: "8% throughput reduction failed; 18% load transfer succeeded", outcome: "Recovery verified before memory promotion"};
      run.memories.push(memory); incident.memoryId = memory.id; pushAudit(run, "MEMORY", "Verified incident memory promoted", "Only the independently verified resolution was promoted; hypotheses were not stored as facts.");
      run.status = "COMPLETED"; await this.repository.save(run);
    } catch (error) {
      run.status = "FAILED"; if (run.incident) run.incident.stage = "FAILED"; pushAudit(run, "INCIDENT", "Workflow failed", error instanceof Error ? error.message : "Unknown workflow failure"); await this.repository.save(run);
    }
  }

  private async applyOption(run: ScenarioRun, option: RecoveryOption, attempt: number): Promise<void> {
    const incident = run.incident!; incident.stage = attempt === 1 ? "POLICY_CHECK" : "REPLANNING"; incident.version += 1;
    const idempotencyKey = `${incident.id}:${option.id}:${attempt}`;
    await executeAgent(run, this.repository, "deterministic_policy", "Deterministic action policy", `Checking ${option.label} against identity, state, envelope, risk and idempotency constraints.`, this.tickMs);
    const policy = evaluateActionPolicy({agent: "recovery_planner", incident, option, idempotencyKey, existingKeys: this.actionKeys, expectedVersion: incident.version});
    const action: ActionRecord = {id: uid("action"), optionId: option.id, label: option.label, requestedBy: "recovery_planner", risk: option.risk, policy: policy.decision, status: policy.allowed ? "EXECUTED" : "REJECTED", idempotencyKey, createdAt: now(), ...(policy.allowed ? {executedAt: now(), rollback: {lineAThroughput: 72, lineBThroughput: attempt === 1 ? 100 : 92}} : {})};
    incident.actions.push(action); pushAudit(run, "POLICY", policy.allowed ? "Action authorized" : "Action blocked", policy.reason);
    if (!policy.allowed) throw new Error(policy.reason);
    this.actionKeys.add(idempotencyKey); incident.recoveryAttempts += 1; incident.stage = "EXECUTING"; incident.version += 1; pushAudit(run, "ACTION", option.label, "Validated tool changed the synthetic digital twin; no real equipment was controlled."); await this.repository.save(run); await sleep(this.tickMs);
  }

  private async executeSensorConflict(run: ScenarioRun, conflict: TelemetrySample): Promise<void> {
    const incident = makeIncident(conflict); incident.summary = "Conflicting temperature evidence requires investigation without production intervention."; incident.processDeviationIndex = calculateProcessDeviation(conflict).index; incident.correlatedDeviations = 1; run.incident = incident; pushAudit(run, "INCIDENT", `${incident.id} created`, incident.summary); await this.repository.save(run);
    incident.stage = "TRIAGING"; incident.assignedAgents = ["incident_coordinator"]; incident.version += 1;
    await executeAgent(run, this.repository, "incident_coordinator", "Incident Coordinator", "One abnormal sensor conflicts with the surrounding process state; investigation only.", this.tickMs * 2);
    incident.stage = "INVESTIGATING"; incident.assignedAgents.push("process_investigator"); incident.version += 1;
    await executeAgent(run, this.repository, "process_investigator", "Process Investigator", "Evidence is conflicted. Production intervention is not justified.", this.tickMs * 2);
    incident.evidence = [
      {id: "ev-primary-temp", label: "Primary temperature", value: `${conflict.outletTemperature}°C`, direction: "SUPPORTS", source: "Primary temperature sensor"},
      {id: "ev-secondary-temp", label: "Secondary temperature", value: `${conflict.secondaryTemperature}°C`, direction: "CONTRADICTS", source: "Independent temperature sensor"},
      {id: "ev-normal-process", label: "Surrounding process", value: `${conflict.coolantPressure} bar pressure, ${conflict.vibration} mm/s vibration`, direction: "CONTRADICTS", source: "M-04 telemetry"}
    ];
    const hypothesis: DiagnosticHypothesis = {cause: "Faulty primary temperature sensor", support: "CONFLICTED", supportingEvidenceIds: ["ev-primary-temp"], contradictingEvidenceIds: ["ev-secondary-temp", "ev-normal-process"]}; incident.hypotheses = [hypothesis];
    const workOrder = {id: `WO-${Math.floor(Math.random() * 9000 + 1000)}`, kind: "Sensor calibration", priority: "MEDIUM", status: "OPEN", summary: "Inspect and calibrate the M-04 primary outlet-temperature sensor. No production action was executed."};
    run.workOrders.push(workOrder); incident.workOrderId = workOrder.id; pushAudit(run, "WORK_ORDER", `${workOrder.id} created without production intervention`, workOrder.summary);
    incident.stage = "RESOLVED"; incident.version += 1; run.status = "COMPLETED"; await this.repository.save(run);
  }
}
