import {z} from "zod";

export const incidentStageSchema = z.enum([
  "DETECTED", "TRIAGING", "INVESTIGATING", "PLANNING", "POLICY_CHECK",
  "EXECUTING", "VERIFYING", "REPLANNING", "AWAITING_APPROVAL",
  "RECOVERED", "RESOLVED", "ESCALATED", "FAILED"
]);
export type IncidentStage = z.infer<typeof incidentStageSchema>;

export const telemetrySchema = z.object({
  timestamp: z.string().datetime(),
  coolantPressure: z.number(),
  outletTemperature: z.number(),
  secondaryTemperature: z.number(),
  vibration: z.number(),
  coolantFlow: z.number().optional(),
  pumpLeakageIndex: z.number().min(0).max(1).optional(),
  valveResponseLagMs: z.number().nonnegative().optional(),
  lineAThroughput: z.number(),
  lineBThroughput: z.number()
});
export type TelemetrySample = z.infer<typeof telemetrySchema>;

export const customDisturbanceSchema = z.object({
  coolingLossPercent: z.number().min(0).max(97),
  flowRestrictionPercent: z.number().min(0).max(40),
  pumpLeakagePercent: z.number().min(0).max(40),
  valveLagMs: z.number().min(0).max(600),
  loadIncreasePercent: z.number().min(0).max(25),
  temperatureSensorBiasC: z.number().min(0).max(25),
  processOnsetStep: z.number().int().min(1).max(4),
  sensorOnsetStep: z.number().int().min(1).max(4)
}).strict();
export type CustomDisturbance = z.infer<typeof customDisturbanceSchema>;

export const scenarioControlSchema = z.object({
  scenario: z.enum(["COOLING_DEGRADATION", "SENSOR_CONFLICT", "FLOW_RESTRICTION", "PUMP_LEAKAGE", "VALVE_LAG", "CUSTOM_COMPOSITE"]),
  driftStrength: z.enum(["MILD", "NOMINAL", "SEVERE"]).default("NOMINAL"),
  firstResponse: z.enum(["RESPONSIVE", "RESISTANT"]).default("RESISTANT"),
  speed: z.enum(["NORMAL", "FAST"]).default("FAST"),
  custom: customDisturbanceSchema.optional()
}).strict().refine((value) => value.scenario !== "CUSTOM_COMPOSITE" || value.custom !== undefined, {message: "Custom disturbance controls are required for a custom composite scenario.", path: ["custom"]});
export type ScenarioControl = z.infer<typeof scenarioControlSchema>;

export const evidenceSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
  direction: z.enum(["SUPPORTS", "CONTRADICTS", "CONTEXT"]),
  source: z.string()
});
export type EvidenceItem = z.infer<typeof evidenceSchema>;

export const hypothesisSchema = z.object({
  cause: z.string(),
  support: z.enum(["SUPPORTED", "PLAUSIBLE", "CONFLICTED", "INSUFFICIENT"]),
  supportingEvidenceIds: z.array(z.string()),
  contradictingEvidenceIds: z.array(z.string())
});
export type DiagnosticHypothesis = z.infer<typeof hypothesisSchema>;

export const recoveryOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  action: z.enum([
    "REDUCE_THROUGHPUT", "SHIFT_LOAD", "OPEN_COOLANT_BYPASS",
    "SWITCH_BACKUP_PUMP", "RESET_VALVE_CONTROLLER", "CONTROLLED_SHUTDOWN",
    "CALIBRATION_WORK_ORDER"
  ]),
  amount: z.number().optional(),
  risk: z.enum(["LOW", "MEDIUM", "HIGH"]),
  expectedResponse: z.string(),
  policy: z.enum(["ALLOWED", "REQUIRES_APPROVAL", "FORBIDDEN"])
});
export type RecoveryOption = z.infer<typeof recoveryOptionSchema>;

export const plannerRecommendationSchema = z.object({
  selectedOptionId: z.string().min(1),
  rankedOptionIds: z.array(z.string().min(1)).min(1),
  rationale: z.string().min(1).max(800),
  evidenceIds: z.array(z.string().min(1)),
  memoryIds: z.array(z.string().min(1)),
  rejectedOptions: z.array(z.object({optionId: z.string().min(1), reason: z.string().min(1).max(300)}).strict())
}).strict();
export type PlannerRecommendation = z.infer<typeof plannerRecommendationSchema>;

export const plannerDecisionSchema = z.object({
  id: z.string(),
  attempt: z.number().int().positive(),
  recommendation: plannerRecommendationSchema,
  validation: z.enum(["VALID", "INVALID"]),
  validationReason: z.string(),
  policyResult: z.enum(["ALLOWED", "REQUIRES_APPROVAL", "FORBIDDEN"]).nullable(),
  executor: z.enum(["RECORDED", "AGENT_RUNTIME"]),
  createdAt: z.string().datetime()
});
export type PlannerDecision = z.infer<typeof plannerDecisionSchema>;

export const retrievedVerifiedMemorySchema = z.object({
  id: z.string(),
  source: z.enum(["MEMORY_BANK", "RECORDED"]),
  cause: z.string(),
  intervention: z.string(),
  outcome: z.string(),
  matchedFacts: z.array(z.string()),
  retrievedAt: z.string().datetime()
});
export type RetrievedVerifiedMemory = z.infer<typeof retrievedVerifiedMemorySchema>;

export const interventionForecastSchema = z.object({
  optionId: z.string(),
  expectedSignalDirections: z.array(z.string()).min(1),
  affectedMeasurements: z.array(z.string()).min(1),
  operationalDisruption: z.enum(["LOW", "MEDIUM", "HIGH"]),
  reversible: z.boolean(),
  expectedResponse: z.enum(["LIMITED", "MODERATE", "STRONG"]),
  uncertainty: z.enum(["LOW", "MEDIUM", "HIGH"])
}).strict();
export type InterventionForecast = z.infer<typeof interventionForecastSchema>;

export const actionRecordSchema = z.object({
  id: z.string(),
  optionId: z.string(),
  label: z.string(),
  requestedBy: z.enum(["incident_coordinator", "recovery_planner"]),
  risk: z.enum(["LOW", "MEDIUM", "HIGH"]),
  policy: z.enum(["ALLOWED", "REQUIRES_APPROVAL", "FORBIDDEN"]),
  status: z.enum(["PROPOSED", "APPROVED", "EXECUTED", "REJECTED", "ROLLED_BACK"]),
  idempotencyKey: z.string(),
  createdAt: z.string().datetime(),
  executedAt: z.string().datetime().optional(),
  approvedBy: z.string().optional(),
  rollback: z.record(z.string(), z.number()).optional()
});
export type ActionRecord = z.infer<typeof actionRecordSchema>;

export const verificationSchema = z.object({
  attempt: z.number().int().positive(),
  result: z.enum(["RECOVERED", "PARTIAL", "FAILED", "INCONCLUSIVE"]),
  summary: z.string(),
  checkedAt: z.string().datetime(),
  criteria: z.array(z.object({label: z.string(), passed: z.boolean(), detail: z.string()}))
});
export type VerificationResult = z.infer<typeof verificationSchema>;

export const agentExecutionSchema = z.object({
  id: z.string(),
  agent: z.enum(["incident_coordinator", "process_investigator", "recovery_planner", "verification_agent", "deterministic_policy"]),
  label: z.string(),
  status: z.enum(["RUNNING", "COMPLETED", "FAILED", "BLOCKED"]),
  summary: z.string(),
  executor: z.enum(["RECORDED", "DETERMINISTIC", "AGENT_RUNTIME"]),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional()
});
export type AgentExecution = z.infer<typeof agentExecutionSchema>;

export const auditEventSchema = z.object({
  id: z.string(),
  type: z.enum(["TELEMETRY", "INCIDENT", "AGENT", "POLICY", "ACTION", "VERIFICATION", "WORK_ORDER", "MEMORY", "SECURITY"]),
  title: z.string(),
  detail: z.string(),
  timestamp: z.string().datetime()
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const incidentSchema = z.object({
  id: z.string(),
  machineId: z.string(),
  stage: incidentStageSchema,
  detectedAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  version: z.number().int().nonnegative(),
  processDeviationIndex: z.number().min(0).max(100),
  correlatedDeviations: z.number().int().nonnegative(),
  projectedThresholdMinutes: z.number().nonnegative().nullable(),
  summary: z.string(),
  recoveryAttempts: z.number().int().nonnegative(),
  evidence: z.array(evidenceSchema),
  hypotheses: z.array(hypothesisSchema),
  options: z.array(recoveryOptionSchema),
  plannerDecisions: z.array(plannerDecisionSchema),
  actions: z.array(actionRecordSchema),
  verifications: z.array(verificationSchema),
  assignedAgents: z.array(z.string()),
  workOrderId: z.string().optional(),
  memoryId: z.string().optional()
});
export type Incident = z.infer<typeof incidentSchema>;

export const scenarioRunSchema = z.object({
  id: z.string(),
  status: z.enum(["READY", "RUNNING", "AWAITING_APPROVAL", "COMPLETED", "FAILED"]),
  mode: z.enum(["RECORDED", "LIVE"]),
  controls: scenarioControlSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  telemetry: z.array(telemetrySchema),
  incident: incidentSchema.nullable(),
  executions: z.array(agentExecutionSchema),
  audit: z.array(auditEventSchema),
  workOrders: z.array(z.object({id: z.string(), kind: z.string(), priority: z.string(), status: z.string(), summary: z.string()})),
  retrievedMemories: z.array(retrievedVerifiedMemorySchema),
  memories: z.array(z.object({id: z.string(), status: z.literal("VERIFIED"), cause: z.string(), intervention: z.string(), outcome: z.string()}))
});
export type ScenarioRun = z.infer<typeof scenarioRunSchema>;

export const factorySchema = z.object({
  id: z.string(),
  name: z.string(),
  lines: z.array(z.object({
    id: z.string(),
    name: z.string(),
    throughput: z.number(),
    machines: z.array(z.object({id: z.string(), name: z.string(), type: z.string(), status: z.string()}))
  })),
  baselines: z.object({coolantPressure: z.number(), outletTemperature: z.number(), vibration: z.number(), coolantFlow: z.number().optional()})
});
export type Factory = z.infer<typeof factorySchema>;
