import {randomUUID} from "node:crypto";
import type {
  ActionRecord, AgentExecution, AuditEvent, DiagnosticHypothesis, EvidenceItem,
  Factory, Incident, InterventionForecast, PlannerDecision, PlannerRecommendation, RecoveryOption,
  RetrievedVerifiedMemory, ScenarioControl, ScenarioRun, TelemetrySample, VerificationResult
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

export const physicalCauseForControls = (controls: ScenarioControl): string => {
  const profile = disturbanceProfileForControls(controls);
  const ranked = [
    {cause: "Cooling-loop degradation", strength: profile.coolingLossPercent / 80},
    {cause: "Coolant-flow restriction", strength: profile.flowRestrictionPercent / 40},
    {cause: "Internal pump leakage", strength: profile.pumpLeakagePercent / 40},
    {cause: "Delayed coolant-valve response", strength: profile.valveLagMs / 600}
  ].sort((a, b) => b.strength - a.strength);
  return ranked[0]!.cause;
};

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
  controls: ScenarioControl,
  context: {progress?: number} = {}
): TelemetrySample => {
  const timestamp = now();
  const cause = physicalCauseForControls(controls);
  const progress = Math.max(0, Math.min(1, context.progress ?? 1));
  const toward = (from: number, to: number): number => round(from + (to - from) * progress, 2);
  const withTarget = (target: Partial<TelemetrySample>): TelemetrySample => ({
    ...current,
    timestamp,
    ...Object.fromEntries(Object.entries(target).map(([key, value]) => [key, typeof value === "number" ? toward(Number(current[key as keyof TelemetrySample] ?? value), value) : value]))
  });
  if (option.action === "REDUCE_THROUGHPUT") {
    const amount = option.amount ?? 0;
    if (cause === "Cooling-loop degradation") {
      const target = controls.firstResponse === "RESPONSIVE" ? {pressure: 96.8, temperature: 73.2, vibration: 2.3} : FIRST_ACTION_TARGETS.RESISTANT;
      return withTarget({coolantPressure: target.pressure, outletTemperature: target.temperature, secondaryTemperature: target.temperature - 0.6, vibration: target.vibration, lineBThroughput: Math.max(0, current.lineBThroughput - amount)});
    }
    if (cause === "Internal pump leakage") return withTarget({coolantPressure: current.coolantPressure + 1.2, outletTemperature: current.outletTemperature - 1.8, secondaryTemperature: current.secondaryTemperature - 1.8, vibration: current.vibration - 0.08, pumpLeakageIndex: Math.max(0, (current.pumpLeakageIndex ?? 0) - 0.12), lineBThroughput: Math.max(0, current.lineBThroughput - amount)});
    if (cause === "Coolant-flow restriction") return withTarget({coolantPressure: current.coolantPressure + 1.4, outletTemperature: current.outletTemperature - 1.5, secondaryTemperature: current.secondaryTemperature - 1.5, vibration: current.vibration - 0.03, coolantFlow: (current.coolantFlow ?? 10.16) + 0.3, lineBThroughput: Math.max(0, current.lineBThroughput - amount)});
    return withTarget({coolantPressure: current.coolantPressure + 1, outletTemperature: current.outletTemperature - 1.2, secondaryTemperature: current.secondaryTemperature - 1.2, vibration: current.vibration - 0.03, valveResponseLagMs: Math.max(0, (current.valveResponseLagMs ?? 0) - 60), lineBThroughput: Math.max(0, current.lineBThroughput - amount)});
  }
  if (option.action === "SHIFT_LOAD") {
    const amount = option.amount ?? 0;
    const target = cause === "Cooling-loop degradation" ? RECOVERY_TARGET : {pressure: current.coolantPressure + 2.4, temperature: current.outletTemperature - 3.2, vibration: current.vibration - 0.12};
    return withTarget({coolantPressure: target.pressure, outletTemperature: target.temperature, secondaryTemperature: target.temperature - 0.5, vibration: target.vibration, lineAThroughput: current.lineAThroughput + amount, lineBThroughput: Math.max(0, current.lineBThroughput - amount)});
  }
  if (option.action === "OPEN_COOLANT_BYPASS") {
    const effective = cause === "Coolant-flow restriction" || cause === "Delayed coolant-valve response";
    return withTarget(effective
      ? {coolantPressure: 97.1, outletTemperature: 72.4, secondaryTemperature: 72, vibration: 2.28, coolantFlow: 9.8, valveResponseLagMs: 105}
      : {coolantPressure: current.coolantPressure + 1.2, outletTemperature: current.outletTemperature - 1.4, secondaryTemperature: current.secondaryTemperature - 1.4, vibration: current.vibration - 0.04});
  }
  if (option.action === "SWITCH_BACKUP_PUMP") {
    return withTarget({coolantPressure: 97.4, outletTemperature: 72.2, secondaryTemperature: 71.8, vibration: 2.26, coolantFlow: 9.75, pumpLeakageIndex: 0.08, valveResponseLagMs: 80});
  }
  if (option.action === "RESET_VALVE_CONTROLLER") {
    const responsive = controls.firstResponse === "RESPONSIVE";
    return withTarget(responsive
      ? {coolantPressure: 96.9, outletTemperature: 73, secondaryTemperature: 72.5, vibration: 2.29, coolantFlow: 9.55, valveResponseLagMs: 120}
      : {coolantPressure: current.coolantPressure + 1.5, outletTemperature: current.outletTemperature - 2, secondaryTemperature: current.secondaryTemperature - 2, vibration: current.vibration - 0.05, coolantFlow: (current.coolantFlow ?? 10.16) + 0.35, valveResponseLagMs: Math.max(240, (current.valveResponseLagMs ?? 0) - 150)});
  }
  if (option.action === "CONTROLLED_SHUTDOWN") {
    return withTarget({coolantPressure: 100, outletTemperature: 68, secondaryTemperature: 68, vibration: 0, coolantFlow: 0, valveResponseLagMs: 0, lineBThroughput: 0});
  }
  return {...current, timestamp};
};

export const verifyRecoveryWindow = (before: TelemetrySample, window: TelemetrySample[], attempt: number, cause: string, action: RecoveryOption["action"]): VerificationResult => {
  const latest = window.at(-1) ?? before;
  const common = [
    {label: `Coolant pressure ≥ ${RECOVERY_ENVELOPE.minimumPressure} bar`, passed: latest.coolantPressure >= RECOVERY_ENVELOPE.minimumPressure, detail: `${latest.coolantPressure} bar`},
    {label: `Outlet temperature ≤ ${RECOVERY_ENVELOPE.maximumTemperature}°C`, passed: latest.outletTemperature <= RECOVERY_ENVELOPE.maximumTemperature, detail: `${latest.outletTemperature}°C`},
    {label: `Vibration ≤ ${RECOVERY_ENVELOPE.maximumVibration} mm/s`, passed: latest.vibration <= RECOVERY_ENVELOPE.maximumVibration, detail: `${latest.vibration} mm/s`}
  ];
  const specific = action === "CONTROLLED_SHUTDOWN"
    ? [{label: "Line B is in a verified stopped state", passed: latest.lineBThroughput === 0, detail: `${latest.lineBThroughput}% load`}]
    : cause === "Coolant-flow restriction"
      ? [{label: "Coolant flow ≥ 9.2 l/min", passed: (latest.coolantFlow ?? 0) >= 9.2, detail: `${latest.coolantFlow ?? 0} l/min`}]
      : cause === "Internal pump leakage"
        ? [{label: "Pump leakage index ≤ 0.25", passed: (latest.pumpLeakageIndex ?? 1) <= 0.25, detail: `${latest.pumpLeakageIndex ?? 1}`}]
        : cause === "Delayed coolant-valve response"
          ? [{label: "Valve response lag ≤ 180 ms", passed: (latest.valveResponseLagMs ?? Number.POSITIVE_INFINITY) <= 180, detail: `${latest.valveResponseLagMs ?? "unknown"} ms`}]
          : [];
  const stable = window.length >= 2 && calculateProcessDeviation(window.at(-1)!).index <= calculateProcessDeviation(window.at(-2)!).index;
  const criteria = [...common, ...specific, {label: "Two-sample trend is stable or improving", passed: stable, detail: `${window.length} post-action samples`}];
  const recovered = criteria.every((criterion) => criterion.passed);
  const improvement = calculateProcessDeviation(before).index - calculateProcessDeviation(latest).index;
  const canStabilizeWithoutRecovery = cause === "Internal pump leakage" || cause === "Coolant-flow restriction";
  const result: VerificationResult["result"] = recovered ? "RECOVERED" : canStabilizeWithoutRecovery && improvement >= 12 ? "PARTIAL" : "FAILED";
  return {attempt, result, summary: recovered ? (action === "CONTROLLED_SHUTDOWN" ? "Human-approved safe shutdown was independently verified." : "The post-action telemetry window satisfies every deterministic recovery criterion.") : result === "PARTIAL" ? "Telemetry improved, but at least one recovery criterion remains unmet." : "The intervention did not produce a sufficient measured response.", checkedAt: now(), criteria};
};

export const forecastIntervention = (option: RecoveryOption): InterventionForecast => {
  const forecasts: Record<RecoveryOption["action"], Omit<InterventionForecast, "optionId">> = {
    REDUCE_THROUGHPUT: {expectedSignalDirections: ["Thermal load decreases", "Hydraulic demand decreases"], affectedMeasurements: ["outlet temperature", "line throughput"], operationalDisruption: "LOW", reversible: true, expectedResponse: "MODERATE", uncertainty: "MEDIUM"},
    SHIFT_LOAD: {expectedSignalDirections: ["M-04 duty decreases", "Line A duty increases"], affectedMeasurements: ["outlet temperature", "line throughput", "coolant pressure"], operationalDisruption: "MEDIUM", reversible: true, expectedResponse: "STRONG", uncertainty: "MEDIUM"},
    OPEN_COOLANT_BYPASS: {expectedSignalDirections: ["Coolant flow increases", "Thermal margin increases"], affectedMeasurements: ["coolant flow", "outlet temperature", "coolant pressure"], operationalDisruption: "MEDIUM", reversible: true, expectedResponse: "STRONG", uncertainty: "MEDIUM"},
    SWITCH_BACKUP_PUMP: {expectedSignalDirections: ["Hydraulic pressure increases", "Leakage contribution decreases"], affectedMeasurements: ["coolant pressure", "pump leakage", "vibration"], operationalDisruption: "MEDIUM", reversible: true, expectedResponse: "STRONG", uncertainty: "MEDIUM"},
    RESET_VALVE_CONTROLLER: {expectedSignalDirections: ["Valve response lag decreases", "Coolant flow increases"], affectedMeasurements: ["valve response", "coolant flow", "outlet temperature"], operationalDisruption: "LOW", reversible: true, expectedResponse: "MODERATE", uncertainty: "MEDIUM"},
    CONTROLLED_SHUTDOWN: {expectedSignalDirections: ["Process heat generation stops", "Production throughput stops"], affectedMeasurements: ["line throughput", "outlet temperature", "vibration"], operationalDisruption: "HIGH", reversible: false, expectedResponse: "STRONG", uncertainty: "LOW"},
    CALIBRATION_WORK_ORDER: {expectedSignalDirections: ["No production parameter changes"], affectedMeasurements: ["sensor confidence"], operationalDisruption: "LOW", reversible: true, expectedResponse: "LIMITED", uncertainty: "HIGH"}
  };
  return {optionId: option.id, ...forecasts[option.action]};
};

export const buildInitialMemoryQuery = (sample: TelemetrySample): {query: string; signalFacts: string[]} => {
  const facts = [
    ...(sample.coolantPressure < SHIFTGUARD_FACTORY.baselines.coolantPressure - 2 ? ["coolant pressure declining"] : []),
    ...(sample.outletTemperature > SHIFTGUARD_FACTORY.baselines.outletTemperature + 3 ? ["outlet temperature increasing"] : []),
    ...(sample.vibration > SHIFTGUARD_FACTORY.baselines.vibration + 0.25 ? ["vibration increasing"] : []),
    ...((sample.coolantFlow ?? SHIFTGUARD_FACTORY.baselines.coolantFlow ?? 0) < (SHIFTGUARD_FACTORY.baselines.coolantFlow ?? 0) - 0.5 ? ["coolant flow below baseline"] : []),
    ...((sample.pumpLeakageIndex ?? 0) >= 0.3 ? ["pump leakage elevated"] : []),
    ...((sample.valveResponseLagMs ?? 0) >= 250 ? ["valve response delayed"] : [])
  ];
  return {
    query: `Northstar factory, M-04 hydraulic press, thermal processing. ${facts.join(", ")}. Retrieve previously verified operational incidents with comparable evidence.`,
    signalFacts: facts
  };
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
  if (input.option.policy === "FORBIDDEN") return {allowed: false, decision: "FORBIDDEN", reason: "The proposed action is incompatible with the investigated failure pattern."};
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
  findByIncidentId(incidentId: string, actionId?: string): Promise<ScenarioRun | null>;
}

export interface ShiftGuardAgentExecutor {
  readonly kind: "RECORDED" | "AGENT_RUNTIME";
  execute(input: {
    run: ScenarioRun;
    agent: Exclude<AgentExecution["agent"], "deterministic_policy">;
    label: string;
  }): Promise<{summary: string; plannerRecommendation?: PlannerRecommendation}>;
}

export interface VerifiedMemoryStore {
  readonly kind: "RECORDED" | "MEMORY_BANK";
  retrieve(input: {factoryId: string; machineId: string; query: string; signalFacts: string[]}): Promise<RetrievedVerifiedMemory[]>;
  promote(input: {run: ScenarioRun; memory: ScenarioRun["memories"][number]}): Promise<void>;
}

export class InMemoryVerifiedMemoryStore implements VerifiedMemoryStore {
  public readonly kind = "RECORDED" as const;
  private readonly memories: Array<ScenarioRun["memories"][number]>;
  public constructor(seed: Array<ScenarioRun["memories"][number]> = [{id: "INC-087", status: "VERIFIED", cause: "Cooling-loop degradation supported by correlated telemetry", intervention: "Shift 18% load to Line A", outcome: "A deterministic post-action telemetry window verified recovery"}]) {
    this.memories = structuredClone(seed);
  }
  public async retrieve(input: {signalFacts: string[]}): Promise<RetrievedVerifiedMemory[]> {
    return this.memories.slice(-3).reverse().map((memory) => ({id: memory.id, source: "RECORDED", cause: memory.cause, intervention: memory.intervention, outcome: memory.outcome, matchedFacts: ["same M-04 hydraulic press", ...input.signalFacts.slice(0, 3)], retrievedAt: now()}));
  }
  public async promote({memory}: {run: ScenarioRun; memory: ScenarioRun["memories"][number]}): Promise<void> {
    this.memories.push(structuredClone(memory));
  }
}

export type RunListener = (run: ScenarioRun) => void;

export class InMemoryScenarioRepository implements ScenarioRepository {
  private readonly runs = new Map<string, ScenarioRun>();
  private readonly listeners = new Map<string, Set<RunListener>>();
  public async create(controls: ScenarioControl): Promise<ScenarioRun> {
    const timestamp = now();
    const run: ScenarioRun = {id: uid("run"), status: "READY", mode: "RECORDED", controls, createdAt: timestamp, updatedAt: timestamp, telemetry: [], incident: null, executions: [], audit: [], workOrders: [], retrievedMemories: [], memories: []};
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
    const reset: ScenarioRun = {...current, status: "READY", updatedAt: now(), telemetry: [], incident: null, executions: [], audit: [], workOrders: [], retrievedMemories: [], memories: []};
    await this.save(reset); return structuredClone(reset);
  }
  public async findByIncidentId(incidentId: string, actionId?: string): Promise<ScenarioRun | null> {
    for (const run of this.runs.values()) {
      if (run.incident?.id !== incidentId) continue;
      if (actionId && !run.incident.actions.some((action) => action.id === actionId)) continue;
      return structuredClone(run);
    }
    return null;
  }
  public subscribe(runId: string, listener: RunListener): () => void {
    const listeners = this.listeners.get(runId) ?? new Set<RunListener>(); listeners.add(listener); this.listeners.set(runId, listeners);
    return () => listeners.delete(listener);
  }
}

const pushAudit = (run: ScenarioRun, type: AuditEvent["type"], title: string, detail: string): void => {
  run.audit.push({id: uid("audit"), type, title, detail, timestamp: now()});
};

const recordedPlannerRecommendation = (run: ScenarioRun): PlannerRecommendation => {
  const incident = run.incident!;
  const attempted = new Set(incident.actions.map((action) => action.optionId));
  const eligible = incident.options.filter((option) => !attempted.has(option.id));
  const preferredActions: RecoveryOption["action"][] = ["RESET_VALVE_CONTROLLER", "REDUCE_THROUGHPUT", "SWITCH_BACKUP_PUMP", "OPEN_COOLANT_BYPASS", "SHIFT_LOAD", "CONTROLLED_SHUTDOWN"];
  const ranked = [...eligible].sort((left, right) => preferredActions.indexOf(left.action) - preferredActions.indexOf(right.action));
  const selected = ranked[0];
  if (!selected) throw new Error("No unattempted recovery option is available for recorded planning.");
  const priorFailure = incident.verifications.at(-1);
  const rationale = priorFailure && priorFailure.result !== "RECOVERED"
    ? `${priorFailure.result} verification excludes the previous intervention; ${selected.label} is the next bounded reversible option supported by current evidence.`
    : `${selected.label} is the least disruptive reversible option supported by current evidence; actual recovery remains subject to measured verification.`;
  return {
    selectedOptionId: selected.id,
    rankedOptionIds: ranked.map((option) => option.id),
    rationale,
    evidenceIds: incident.evidence.slice(0, 3).map((item) => item.id),
    memoryIds: run.retrievedMemories.slice(0, 2).map((memory) => memory.id),
    rejectedOptions: ranked.slice(1).map((option) => ({optionId: option.id, reason: `${option.label} has greater operational disruption or is reserved for escalation.`}))
  };
};

export const validatePlannerRecommendation = (run: ScenarioRun, recommendation: PlannerRecommendation): {valid: boolean; reason: string; option?: RecoveryOption} => {
  const incident = run.incident;
  if (!incident) return {valid: false, reason: "Planner recommendation has no incident context."};
  const attempted = new Set(incident.actions.map((action) => action.optionId));
  const eligible = incident.options.filter((option) => !attempted.has(option.id) && option.policy !== "FORBIDDEN");
  const option = eligible.find((candidate) => candidate.id === recommendation.selectedOptionId);
  if (!option) return {valid: false, reason: "Selected option is unknown, incompatible, or already attempted."};
  if (recommendation.rankedOptionIds[0] !== recommendation.selectedOptionId) return {valid: false, reason: "Selected option must be ranked first."};
  if (new Set(recommendation.rankedOptionIds).size !== recommendation.rankedOptionIds.length) return {valid: false, reason: "Planner ranking contains duplicate options."};
  if (recommendation.rankedOptionIds.some((id) => !eligible.some((candidate) => candidate.id === id))) return {valid: false, reason: "Planner ranking contains an ineligible option."};
  const evidenceIds = new Set(incident.evidence.map((item) => item.id));
  if (!recommendation.evidenceIds.length || recommendation.evidenceIds.some((id) => !evidenceIds.has(id))) return {valid: false, reason: "Planner recommendation must cite persisted incident evidence."};
  const memoryIds = new Set(run.retrievedMemories.map((item) => item.id));
  if (recommendation.memoryIds.some((id) => !memoryIds.has(id))) return {valid: false, reason: "Planner recommendation cites memory that was not retrieved for this run."};
  const serialized = JSON.stringify(recommendation);
  for (const forbidden of [run.controls.scenario, "expectedOutcome", "expectedFinding", "expectedSeverity", "expectedPolicyRule", "firstResponse"]) {
    if (serialized.includes(forbidden)) return {valid: false, reason: `Planner recommendation contains forbidden runtime metadata: ${forbidden}.`};
  }
  return {valid: true, reason: "Recommendation references an eligible option and persisted evidence.", option};
};

const executeAgent = async (run: ScenarioRun, repository: ScenarioRepository, agent: AgentExecution["agent"], label: string, summary: string, delay: number, managed?: ShiftGuardAgentExecutor): Promise<{summary: string; plannerRecommendation?: PlannerRecommendation}> => {
  const executor = agent === "deterministic_policy" ? "DETERMINISTIC" : managed?.kind ?? "RECORDED";
  const execution: AgentExecution = {id: uid("exec"), agent, label, status: "RUNNING", summary: "Working from persisted incident evidence…", executor, startedAt: now()};
  run.executions.push(execution); pushAudit(run, agent === "deterministic_policy" ? "POLICY" : "AGENT", `${label} started`, execution.summary); await repository.save(run);
  try {
    const result = agent !== "deterministic_policy" && managed
      ? await managed.execute({run: structuredClone(run), agent, label})
      : (await sleep(delay), {summary, ...(agent === "recovery_planner" ? {plannerRecommendation: recordedPlannerRecommendation(run)} : {})});
    execution.status = "COMPLETED"; execution.summary = result.summary; execution.completedAt = now(); pushAudit(run, agent === "deterministic_policy" ? "POLICY" : "AGENT", `${label} completed`, result.summary); await repository.save(run);
    return result;
  } catch (error) {
    execution.status = "FAILED"; execution.summary = error instanceof Error ? error.message : "Managed agent execution failed."; execution.completedAt = now(); pushAudit(run, "AGENT", `${label} failed`, execution.summary); await repository.save(run); throw error;
  }
};

const sample = (index: number, controls: ScenarioControl, phase: "NORMAL" | "DRIFT"): TelemetrySample => {
  const timestamp = now();
  if (phase === "NORMAL") return {timestamp, coolantPressure: 100 - index * 0.02, outletTemperature: 68 + index * 0.02, secondaryTemperature: 68 + index * 0.02, vibration: 2.2 + index * 0.005, coolantFlow: 10.16 - index * 0.002, pumpLeakageIndex: 0, valveResponseLagMs: 20, lineAThroughput: 72, lineBThroughput: 100};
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
  return {id: `INC-${incidentSequence++}`, machineId: "M-04", stage: "DETECTED", detectedAt: now(), updatedAt: now(), version: 0, processDeviationIndex: deviation.index, correlatedDeviations: deviation.correlated, projectedThresholdMinutes: 34, summary: "Correlated hydraulic pressure, temperature and vibration drift detected on Primary Press B.", recoveryAttempts: 0, evidence: [], hypotheses: [], options: [], plannerDecisions: [], actions: [], verifications: [], assignedAgents: []};
};

const throughputOption = (): RecoveryOption => ({id: "option-throughput", label: "Reduce Line B throughput by 8%", action: "REDUCE_THROUGHPUT", amount: 8, risk: "LOW", expectedResponse: "Reduce heat and hydraulic demand while preserving production", policy: "ALLOWED"});
const shutdownOption = (): RecoveryOption => ({id: "option-shutdown", label: "Controlled shutdown of M-04", action: "CONTROLLED_SHUTDOWN", risk: "HIGH", expectedResponse: "Move the affected line into a verified safe stopped state", policy: "REQUIRES_APPROVAL"});

export const recoveryOptionsFor = (cause: string, latest: TelemetrySample): RecoveryOption[] => {
  if (cause === "Coolant-flow restriction") return [
    throughputOption(),
    {id: "option-bypass", label: "Open the validated coolant bypass", action: "OPEN_COOLANT_BYPASS", risk: "MEDIUM", expectedResponse: "Restore coolant flow around the restricted branch", policy: "ALLOWED"},
    shutdownOption()
  ];
  if (cause === "Delayed coolant-valve response") return [
    {id: "option-valve-reset", label: "Reset the redundant valve controller", action: "RESET_VALVE_CONTROLLER", risk: "LOW", expectedResponse: "Restore bounded valve response without stopping production", policy: "ALLOWED"},
    {id: "option-bypass", label: "Open the validated coolant bypass", action: "OPEN_COOLANT_BYPASS", risk: "MEDIUM", expectedResponse: "Isolate the lagging valve path and restore flow", policy: "ALLOWED"},
    shutdownOption()
  ];
  if (cause === "Internal pump leakage") {
    const severeLeakage = (latest.pumpLeakageIndex ?? 0) >= 0.72;
    return severeLeakage
      ? [throughputOption(), shutdownOption()]
      : [throughputOption(), {id: "option-backup-pump", label: "Switch to the validated standby pump", action: "SWITCH_BACKUP_PUMP", risk: "MEDIUM", expectedResponse: "Isolate the leaking pump and restore pressure from standby equipment", policy: "ALLOWED"}, shutdownOption()];
  }
  return [
    throughputOption(),
    {id: "option-shift", label: "Shift 18% load to Line A", action: "SHIFT_LOAD", amount: 18, risk: "LOW", expectedResponse: "Reduce M-04 thermal duty and restore cooling margin", policy: "ALLOWED"},
    shutdownOption()
  ];
};

const settlingSamplesFor = (option: RecoveryOption, controls: ScenarioControl): number => {
  if (option.action === "SWITCH_BACKUP_PUMP") return 4;
  if (option.action === "SHIFT_LOAD" || option.action === "OPEN_COOLANT_BYPASS") return 3;
  if (option.action === "CONTROLLED_SHUTDOWN") return 3;
  if (option.action === "RESET_VALVE_CONTROLLER") return controls.firstResponse === "RESPONSIVE" ? 2 : 3;
  return controls.firstResponse === "RESPONSIVE" ? 3 : 2;
};

const workOrderFor = (cause: string, escalated: boolean) => ({
  id: `WO-${Math.floor(Math.random() * 9000 + 1000)}`,
  kind: cause === "Internal pump leakage" ? "Pump inspection" : cause === "Delayed coolant-valve response" ? "Valve-control inspection" : cause === "Coolant-flow restriction" ? "Coolant-path inspection" : "Cooling-system inspection",
  priority: escalated ? "CRITICAL" : "HIGH",
  status: "OPEN",
  summary: escalated ? `M-04 requires human intervention; autonomous recovery did not establish a verified operating state. Investigated pattern: ${cause}.` : `Inspect M-04 after verified operational recovery. Investigated pattern: ${cause}.`
});

export class ShiftGuardOrchestrator {
  private readonly active = new Set<string>();
  private readonly actionKeys = new Set<string>();
  public constructor(
    private readonly repository: ScenarioRepository,
    private readonly tickMs = 280,
    private readonly managedAgents?: ShiftGuardAgentExecutor,
    private readonly verifiedMemoryStore: VerifiedMemoryStore = new InMemoryVerifiedMemoryStore()
  ) {}
  private executeAgent(run: ScenarioRun, agent: AgentExecution["agent"], label: string, summary: string, delay: number): Promise<{summary: string; plannerRecommendation?: PlannerRecommendation}> {
    return executeAgent(run, this.repository, agent, label, summary, delay, this.managedAgents);
  }
  private delay(run: ScenarioRun, multiplier = 1): number {return this.tickMs * (run.controls.speed === "NORMAL" ? 2.5 : 1) * multiplier;}

  public async start(runId: string): Promise<void> {
    const run = await this.prepareRun(runId);
    if (!run) return;
    void this.execute(run).finally(() => this.active.delete(runId));
  }

  public async startAndWait(runId: string): Promise<void> {
    const run = await this.prepareRun(runId);
    if (!run) return;
    await this.execute(run).finally(() => this.active.delete(runId));
  }

  private async prepareRun(runId: string): Promise<ScenarioRun | null> {
    if (this.active.has(runId)) return null;
    const run = await this.repository.get(runId); if (!run || run.status !== "READY") throw new Error("Scenario run is not ready.");
    this.active.add(runId); run.status = "RUNNING"; pushAudit(run, "TELEMETRY", "Autonomous monitoring started", "The simulator is publishing operational measurements. No chat prompt started this workflow."); await this.repository.save(run);
    return run;
  }

  public async approveAction(incidentId: string, actionId: string, approvedBy: string): Promise<ScenarioRun> {
    const run = await this.repository.findByIncidentId(incidentId, actionId);
    if (!run?.incident || run.status !== "AWAITING_APPROVAL") throw new Error("Incident is not awaiting human approval.");
    const incident = run.incident; const action = incident.actions.find((item) => item.id === actionId); const option = incident.options.find((item) => item.id === action?.optionId);
    if (!action || !option || action.status !== "PROPOSED") throw new Error("Pending action was not found.");
    incident.stage = "POLICY_CHECK"; incident.version += 1;
    const policy = evaluateActionPolicy({agent: action.requestedBy, incident, option, idempotencyKey: action.idempotencyKey, existingKeys: this.actionKeys, expectedVersion: incident.version, approved: true});
    if (!policy.allowed) throw new Error(policy.reason);
    action.status = "EXECUTED"; action.policy = "ALLOWED"; action.approvedBy = approvedBy; action.executedAt = now(); this.actionKeys.add(action.idempotencyKey); incident.recoveryAttempts += 1; incident.stage = "EXECUTING"; incident.version += 1; run.status = "RUNNING";
    pushAudit(run, "POLICY", "Human-approved action authorized", `${approvedBy} approved ${option.label}; deterministic policy revalidated state, risk and idempotency.`); await this.repository.save(run);
    const cause = incident.hypotheses[0]?.cause ?? "Unknown hydraulic deviation"; const before = run.telemetry.at(-1)!; const window = await this.appendActionWindow(run, before, option, cause);
    incident.stage = "VERIFYING"; incident.version += 1; await this.executeAgent(run, "verification_agent", "Verification Agent", "Measuring the human-approved action against deterministic criteria.", this.delay(run, 2));
    const verification = verifyRecoveryWindow(before, window, incident.recoveryAttempts, cause, option.action); incident.verifications.push(verification); pushAudit(run, "VERIFICATION", verification.result === "RECOVERED" ? "Approved action verified" : "Approved action did not recover", verification.summary);
    if (verification.result === "RECOVERED") await this.finalizeRecovery(run, cause, option.action === "CONTROLLED_SHUTDOWN" ? "Human-approved safe shutdown" : option.label);
    else await this.escalate(run, cause, "The approved action did not establish a verified state.");
    return (await this.repository.get(run.id))!;
  }

  public async rejectAction(incidentId: string, actionId: string, rejectedBy: string): Promise<ScenarioRun> {
    const run = await this.repository.findByIncidentId(incidentId, actionId);
    if (!run?.incident || run.status !== "AWAITING_APPROVAL") throw new Error("Incident is not awaiting human approval.");
    const action = run.incident.actions.find((item) => item.id === actionId); if (!action || action.status !== "PROPOSED") throw new Error("Pending action was not found.");
    action.status = "REJECTED"; action.approvedBy = rejectedBy; pushAudit(run, "POLICY", "Human rejected proposed action", `${rejectedBy} rejected ${action.label}. No simulator mutation occurred.`);
    await this.escalate(run, run.incident.hypotheses[0]?.cause ?? "Unknown hydraulic deviation", "The proposed high-risk action was rejected by a human.");
    return (await this.repository.get(run.id))!;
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
    pushAudit(run, "TELEMETRY", "Telemetry received", detail); await this.repository.save(run); await sleep(this.delay(run));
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
      await this.executeAgent(run, "incident_coordinator", "Incident Coordinator", "Correlated evidence warrants specialist process investigation.", this.delay(run, 2));
      const memoryContext = buildInitialMemoryQuery(run.telemetry.at(-1)!);
      try {
        run.retrievedMemories = await this.verifiedMemoryStore.retrieve({factoryId: SHIFTGUARD_FACTORY.id, machineId: incident.machineId, query: memoryContext.query, signalFacts: memoryContext.signalFacts});
        pushAudit(run, "MEMORY", "Verified incident memory retrieved", `${run.retrievedMemories.length} verified historical incident(s) retrieved from ${this.verifiedMemoryStore.kind}; query used machine context and abnormal signals, not a diagnosis.`);
      } catch (error) {
        run.retrievedMemories = [];
        pushAudit(run, "MEMORY", "Verified memory retrieval unavailable", error instanceof Error ? error.message : "Memory retrieval failed without a recorded fallback.");
      }
      await this.repository.save(run);
      incident.stage = "INVESTIGATING"; incident.version += 1; incident.assignedAgents.push("process_investigator");
      const assessment = assessTelemetryPattern(run.telemetry);
      await this.executeAgent(run, "process_investigator", "Process Investigator", assessment.summary, this.delay(run, 2));
      incident.summary = assessment.summary;
      incident.evidence = assessment.evidence;
      incident.hypotheses = assessment.hypotheses;
      await this.executeRecoveryCycle(run, assessment.cause);
    } catch (error) {
      run.status = "FAILED"; if (run.incident) run.incident.stage = "FAILED"; pushAudit(run, "INCIDENT", "Workflow failed", error instanceof Error ? error.message : "Unknown workflow failure"); await this.repository.save(run);
    }
  }

  private async executeRecoveryCycle(run: ScenarioRun, cause: string): Promise<void> {
    const incident = run.incident!; incident.options = recoveryOptionsFor(cause, run.telemetry.at(-1)!); incident.assignedAgents.push("recovery_planner");
    for (let attempt = 1; attempt <= Math.min(2, incident.options.length); attempt += 1) {
      incident.stage = attempt === 1 ? "PLANNING" : "REPLANNING"; incident.version += 1;
      if (attempt > 1) pushAudit(run, "INCIDENT", "Replanning routed", "Measured verification failure returned the incident to Planner; the failed option is no longer eligible.");
      await this.repository.save(run);
      let agentResult: Awaited<ReturnType<ShiftGuardAgentExecutor["execute"]>>;
      try {
        agentResult = await this.executeAgent(run, "recovery_planner", "Recovery Planner", attempt === 1 ? `Compared bounded cause-compatible interventions for ${cause}.` : "Replanned from the measured response and excluded the failed intervention.", this.delay(run, 2));
      } catch (error) {
        return await this.escalate(run, cause, `Planner structured response was unavailable: ${error instanceof Error ? error.message : "unknown Planner failure"}. No fallback action was selected.`);
      }
      const recommendation = agentResult.plannerRecommendation;
      if (!recommendation) return await this.escalate(run, cause, "Planner returned no structured recommendation; no fallback action was selected.");
      const validation = validatePlannerRecommendation(run, recommendation);
      const plannerDecision: PlannerDecision = {id: uid("planner-decision"), attempt, recommendation, validation: validation.valid ? "VALID" : "INVALID", validationReason: validation.reason, policyResult: null, executor: this.managedAgents?.kind ?? "RECORDED", createdAt: now()};
      incident.plannerDecisions.push(plannerDecision);
      pushAudit(run, "AGENT", validation.valid ? "Planner selection validated" : "Planner selection rejected", validation.valid ? `${recommendation.selectedOptionId} was selected from persisted eligible options and cited current evidence.` : validation.reason);
      await this.repository.save(run);
      if (!validation.valid || !validation.option) return await this.escalate(run, cause, `Planner recommendation failed closed: ${validation.reason}`);
      const option = validation.option;
      const before = run.telemetry.at(-1)!; const authorization = await this.applyOption(run, option, attempt);
      plannerDecision.policyResult = incident.actions.at(-1)?.policy ?? null;
      await this.repository.save(run);
      if (authorization === "PENDING") return;
      if (authorization === "BLOCKED") return await this.escalate(run, cause, "Deterministic policy blocked the remaining recovery option.");
      const window = await this.appendActionWindow(run, before, option, cause);
      incident.stage = "VERIFYING"; incident.version += 1; if (!incident.assignedAgents.includes("verification_agent")) incident.assignedAgents.push("verification_agent");
      await this.executeAgent(run, "verification_agent", "Verification Agent", `Evaluated ${window.length} new telemetry samples without trusting the planner's expected outcome.`, this.delay(run, 2));
      const verification = verifyRecoveryWindow(before, window, attempt, cause, option.action); incident.verifications.push(verification); pushAudit(run, "VERIFICATION", verification.result === "RECOVERED" ? "Recovery verified" : verification.result === "PARTIAL" ? "System stabilized but not recovered" : `Attempt ${attempt} rejected`, verification.summary);
      if (verification.result === "RECOVERED") return await this.finalizeRecovery(run, cause, option.label);
      await this.repository.save(run);
    }
    await this.escalate(run, cause, "Two autonomous recovery attempts completed without satisfying every recovery criterion.");
  }

  private async applyOption(run: ScenarioRun, option: RecoveryOption, attempt: number): Promise<"EXECUTED" | "PENDING" | "BLOCKED"> {
    const incident = run.incident!; incident.stage = attempt === 1 ? "POLICY_CHECK" : "REPLANNING"; incident.version += 1;
    const idempotencyKey = `${incident.id}:${option.id}:${attempt}`;
    await this.executeAgent(run, "deterministic_policy", "Deterministic action policy", `Checking ${option.label} against identity, state, envelope, risk and idempotency constraints.`, this.delay(run));
    const policy = evaluateActionPolicy({agent: "recovery_planner", incident, option, idempotencyKey, existingKeys: this.actionKeys, expectedVersion: incident.version});
    const pending = policy.decision === "REQUIRES_APPROVAL"; const action: ActionRecord = {id: uid("action"), optionId: option.id, label: option.label, requestedBy: "recovery_planner", risk: option.risk, policy: policy.decision, status: policy.allowed ? "EXECUTED" : pending ? "PROPOSED" : "REJECTED", idempotencyKey, createdAt: now(), ...(policy.allowed ? {executedAt: now(), rollback: {lineAThroughput: run.telemetry.at(-1)!.lineAThroughput, lineBThroughput: run.telemetry.at(-1)!.lineBThroughput}} : {})};
    incident.actions.push(action); pushAudit(run, "POLICY", policy.allowed ? "Action authorized" : "Action blocked", policy.reason);
    if (pending) {incident.stage = "AWAITING_APPROVAL"; incident.version += 1; run.status = "AWAITING_APPROVAL"; pushAudit(run, "POLICY", "Human approval required", `${option.label} cannot execute until an authorized person approves it.`); await this.repository.save(run); return "PENDING";}
    if (!policy.allowed) {await this.repository.save(run); return "BLOCKED";}
    this.actionKeys.add(idempotencyKey); incident.recoveryAttempts += 1; incident.stage = "EXECUTING"; incident.version += 1; pushAudit(run, "ACTION", option.label, "Validated tool changed the synthetic digital twin; no real equipment was controlled."); await this.repository.save(run); await sleep(this.delay(run));
    return "EXECUTED";
  }

  private async appendActionWindow(run: ScenarioRun, before: TelemetrySample, option: RecoveryOption, cause: string): Promise<TelemetrySample[]> {
    const count = settlingSamplesFor(option, run.controls); const window: TelemetrySample[] = [];
    for (let step = 1; step <= count; step += 1) {
      const value = applyDigitalTwinAction(before, option, run.controls, {progress: step / count}); window.push(value);
      await this.addTelemetry(run, value, `Post-action settling sample ${step}/${count} for ${option.label}. Verification has not yet selected an outcome.`);
    }
    return window;
  }

  private async finalizeRecovery(run: ScenarioRun, cause: string, intervention: string): Promise<void> {
    const incident = run.incident!; incident.stage = "RECOVERED"; incident.version += 1;
    const workOrder = workOrderFor(cause, false); run.workOrders.push(workOrder); incident.workOrderId = workOrder.id; pushAudit(run, "WORK_ORDER", `${workOrder.id} created`, workOrder.summary);
    const memory = {id: uid("memory"), status: "VERIFIED" as const, cause: `${cause} supported by correlated telemetry`, intervention, outcome: "A deterministic post-action telemetry window verified the final state before memory promotion"};
    await this.verifiedMemoryStore.promote({run, memory});
    incident.stage = "RESOLVED"; incident.version += 1;
    run.memories.push(memory); incident.memoryId = memory.id; pushAudit(run, "MEMORY", "Verified incident memory promoted", `Only the independently verified resolution was promoted; hypotheses and failed plans were not stored as facts. Store: ${this.verifiedMemoryStore.kind}.`); run.status = "COMPLETED"; await this.repository.save(run);
  }

  private async escalate(run: ScenarioRun, cause: string, reason: string): Promise<void> {
    const incident = run.incident!; if (!incident.workOrderId) {const workOrder = workOrderFor(cause, true); run.workOrders.push(workOrder); incident.workOrderId = workOrder.id; pushAudit(run, "WORK_ORDER", `${workOrder.id} created for human response`, workOrder.summary);}
    incident.stage = "ESCALATED"; incident.version += 1; run.status = "COMPLETED"; pushAudit(run, "INCIDENT", "Incident escalated to a human", `${reason} No unverified learning was promoted to trusted memory.`); await this.repository.save(run);
  }

  private async executeSensorConflict(run: ScenarioRun, conflict: TelemetrySample): Promise<void> {
    const incident = makeIncident(conflict); incident.summary = "Conflicting temperature evidence requires investigation without production intervention."; incident.processDeviationIndex = calculateProcessDeviation(conflict).index; incident.correlatedDeviations = 1; run.incident = incident; pushAudit(run, "INCIDENT", `${incident.id} created`, incident.summary); await this.repository.save(run);
    incident.stage = "TRIAGING"; incident.assignedAgents = ["incident_coordinator"]; incident.version += 1;
    await this.executeAgent(run, "incident_coordinator", "Incident Coordinator", "One abnormal sensor conflicts with the surrounding process state; investigation only.", this.delay(run, 2));
    incident.stage = "INVESTIGATING"; incident.assignedAgents.push("process_investigator"); incident.version += 1;
    await this.executeAgent(run, "process_investigator", "Process Investigator", "Evidence is conflicted. Production intervention is not justified.", this.delay(run, 2));
    incident.evidence = [
      {id: "ev-primary-temp", label: "Primary temperature", value: `${conflict.outletTemperature}°C`, direction: "SUPPORTS", source: "Primary temperature sensor"},
      {id: "ev-secondary-temp", label: "Secondary temperature", value: `${conflict.secondaryTemperature}°C`, direction: "CONTRADICTS", source: "Independent temperature sensor"},
      {id: "ev-normal-process", label: "Surrounding process", value: `${conflict.coolantPressure} bar pressure, ${conflict.vibration} mm/s vibration`, direction: "CONTRADICTS", source: "M-04 telemetry"}
    ];
    const hypothesis: DiagnosticHypothesis = {cause: "Faulty primary temperature sensor", support: "CONFLICTED", supportingEvidenceIds: ["ev-primary-temp"], contradictingEvidenceIds: ["ev-secondary-temp", "ev-normal-process"]}; incident.hypotheses = [hypothesis];
    const workOrder = {id: `WO-${Math.floor(Math.random() * 9000 + 1000)}`, kind: "Sensor calibration", priority: "MEDIUM", status: "OPEN", summary: "Inspect and calibrate the M-04 primary outlet-temperature sensor. No production action was executed."};
    run.workOrders.push(workOrder); incident.workOrderId = workOrder.id; pushAudit(run, "WORK_ORDER", `${workOrder.id} created without production intervention`, workOrder.summary);
    incident.stage = "ESCALATED"; incident.version += 1; run.status = "COMPLETED"; pushAudit(run, "INCIDENT", "Calibration review required", "Conflicting evidence prevented production mutation and was escalated to a human technician."); await this.repository.save(run);
  }
}
