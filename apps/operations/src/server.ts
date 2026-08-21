import Fastify from "fastify";
import {z} from "zod";
import type {RecoveryOption, ScenarioRun, TelemetrySample} from "@shadow-moc/contracts";
import {applyDigitalTwinAction, evaluateActionPolicy, forecastIntervention, ShiftGuardOrchestrator, verifyRecoveryWindow} from "@shadow-moc/domain";
import {AgentPlatformMemoryBank, AgentRuntimeSpecialistExecutor, FirestoreScenarioRepository} from "@shadow-moc/google";

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the live Operations service.`);
  return value;
};
const projectId = required("GOOGLE_CLOUD_PROJECT");
const databaseId = process.env.SHIFTGUARD_FIRESTORE_DATABASE?.trim() || "shiftguard";
const runtimeLocation = required("SHIFTGUARD_AGENT_PLATFORM_REGION");
const runtimeResource = required("SHIFTGUARD_AGENT_RUNTIME_RESOURCE");
const runtimeId = runtimeResource.split("/").at(-1);
if (!runtimeId) throw new Error("SHIFTGUARD_AGENT_RUNTIME_RESOURCE must end with a Reasoning Engine ID.");
const repository = new FirestoreScenarioRepository(projectId, "shiftguardScenarioRuns", databaseId);
const managedAgents = new AgentRuntimeSpecialistExecutor(projectId, runtimeLocation, runtimeId);
const memoryBank = new AgentPlatformMemoryBank(projectId, runtimeLocation, runtimeId);
const orchestrator = new ShiftGuardOrchestrator(repository, Number.parseInt(process.env.SHIFTGUARD_LIVE_TICK_MS ?? "120", 10), managedAgents, memoryBank);
const app = Fastify({logger: true, bodyLimit: 128 * 1024});

const incidentRequestSchema = z.object({runId: z.string().min(1), incidentId: z.string().min(1)}).strict();
const interventionActionSchema = z.enum(["REDUCE_THROUGHPUT", "SHIFT_LOAD", "OPEN_COOLANT_BYPASS", "SWITCH_BACKUP_PUMP", "RESET_VALVE_CONTROLLER", "CONTROLLED_SHUTDOWN"]);
type InterventionAction = z.infer<typeof interventionActionSchema>;
const interventionSchema = incidentRequestSchema.extend({action: interventionActionSchema, amount: z.number().nonnegative().nullable().optional()}).strict();
const actionRequestSchema = interventionSchema.extend({idempotencyKey: z.string().min(8), expectedVersion: z.number().int().nonnegative()}).strict();
const verificationRequestSchema = incidentRequestSchema.extend({attempt: z.number().int().positive().max(2)}).strict();

const ownedRun = async (runId: string, incidentId: string): Promise<ScenarioRun> => {
  const run = await repository.get(runId);
  if (!run?.incident || run.incident.id !== incidentId) throw new Error("Incident was not found in the supplied run.");
  return run;
};
const requireAgent = (header: unknown, allowed: string[]): string => {
  if (typeof header !== "string" || !allowed.includes(header)) throw new Error("Agent identity is missing or not permitted for this tool.");
  return header;
};
const optionFor = (action: InterventionAction, amount?: number | null): RecoveryOption => {
  if (action === "REDUCE_THROUGHPUT") return {id: "live-throughput", label: `Reduce throughput by ${amount ?? 0}%`, action, amount: amount ?? 0, risk: "LOW", expectedResponse: "Reduce process heat input", policy: "ALLOWED"};
  if (action === "SHIFT_LOAD") return {id: "live-load-shift", label: `Shift ${amount ?? 0}% load`, action, amount: amount ?? 0, risk: "LOW", expectedResponse: "Reduce M-04 duty cycle", policy: "ALLOWED"};
  if (action === "OPEN_COOLANT_BYPASS") return {id: "live-bypass", label: "Open validated coolant bypass", action, risk: "MEDIUM", expectedResponse: "Restore flow around a restricted or lagging branch", policy: "ALLOWED"};
  if (action === "SWITCH_BACKUP_PUMP") return {id: "live-backup-pump", label: "Switch to validated standby pump", action, risk: "MEDIUM", expectedResponse: "Isolate pump leakage and restore hydraulic pressure", policy: "ALLOWED"};
  if (action === "RESET_VALVE_CONTROLLER") return {id: "live-valve-reset", label: "Reset redundant valve controller", action, risk: "LOW", expectedResponse: "Restore bounded valve response", policy: "ALLOWED"};
  return {id: "live-shutdown", label: "Controlled shutdown", action, risk: "HIGH", expectedResponse: "Stop process heat generation", policy: "REQUIRES_APPROVAL"};
};
const latest = (run: ScenarioRun): TelemetrySample => {
  const sample = run.telemetry.at(-1); if (!sample) throw new Error("No telemetry is available for this incident."); return sample;
};

app.get("/healthz", async () => ({status: "ok"}));
app.get("/readyz", async () => ({status: "ready", mode: "live", state: "firestore", boundary: "private-governed-tools"}));

app.post("/internal/scenario-runs/:id/start", async (request, reply) => {
  try {
    const {id} = request.params as {id: string};
    await orchestrator.startAndWait(id);
    const run = await repository.get(id);
    return run ?? reply.code(404).send({error: "Scenario run not found."});
  } catch (error) {
    request.log.error(error);
    return reply.code(409).send({error: error instanceof Error ? error.message : "Scenario run failed."});
  }
});

app.post("/internal/incidents/:id/actions/:actionId/approve", async (request, reply) => {
  try {
    const {id, actionId} = request.params as {id: string; actionId: string};
    const approver = z.object({approver: z.string().min(1).max(120)}).parse(request.body).approver;
    return await orchestrator.approveAction(id, actionId, approver);
  } catch (error) {return reply.code(409).send({error: error instanceof Error ? error.message : "Action could not be approved."});}
});

app.post("/internal/incidents/:id/actions/:actionId/reject", async (request, reply) => {
  try {
    const {id, actionId} = request.params as {id: string; actionId: string};
    const reviewer = z.object({reviewer: z.string().min(1).max(120)}).parse(request.body).reviewer;
    return await orchestrator.rejectAction(id, actionId, reviewer);
  } catch (error) {return reply.code(409).send({error: error instanceof Error ? error.message : "Action could not be rejected."});}
});

app.post("/internal/tools/get-incident-evidence", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["incident_coordinator", "process_investigator"]);
    const parsed = incidentRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId);
    return {incident: run.incident, telemetry: run.telemetry.slice(-20), retrievedVerifiedMemories: run.retrievedMemories, workOrders: run.workOrders};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

app.post("/internal/tools/simulate-intervention", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["recovery_planner_reader"]);
    const parsed = interventionSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId);
    const attempted = new Set(run.incident!.actions.map((action) => action.optionId));
    const option = run.incident!.options.find((candidate) => candidate.action === parsed.action && !attempted.has(candidate.id) && (parsed.amount == null || candidate.amount === parsed.amount));
    if (!option || option.policy === "FORBIDDEN") return reply.code(403).send({error: "The requested intervention is not a persisted eligible option."});
    return {option: {id: option.id, label: option.label, action: option.action, amount: option.amount, risk: option.risk, policy: option.policy}, forecast: forecastIntervention(option), mutationApplied: false};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

app.post("/internal/tools/simulate-interventions", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["recovery_planner_reader"]);
    const parsed = incidentRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId);
    const attempted = new Set(run.incident!.actions.map((action) => action.optionId));
    const options = run.incident!.options
      .filter((option) => !attempted.has(option.id) && option.policy !== "FORBIDDEN")
      .map((option) => ({
        option: {id: option.id, label: option.label, action: option.action, amount: option.amount, risk: option.risk, policy: option.policy},
        forecast: forecastIntervention(option)
      }));
    if (!options.length) return reply.code(403).send({error: "No persisted eligible recovery option remains."});
    return {options, mutationApplied: false};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

app.post("/internal/tools/request-action", async (request, reply) => {
  try {
    const agent = requireAgent(request.headers["x-shiftguard-agent"], ["recovery_planner", "incident_coordinator"]);
    const parsed = actionRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId); const incident = run.incident!;
    if (incident.version !== parsed.expectedVersion) return reply.code(409).send({error: "Incident version is stale."});
    if (incident.stage === "PLANNING") incident.stage = "POLICY_CHECK";
    const option = optionFor(parsed.action, parsed.amount);
    const policy = evaluateActionPolicy({agent, incident, option, idempotencyKey: parsed.idempotencyKey, existingKeys: new Set(incident.actions.map((item) => item.idempotencyKey)), expectedVersion: incident.version});
    if (!policy.allowed) return reply.code(policy.decision === "REQUIRES_APPROVAL" ? 409 : 403).send({policy});
    const before = latest(run); const timestamp = new Date().toISOString();
    const after = applyDigitalTwinAction(before, option, run.controls);
    incident.actions.push({id: `action-${crypto.randomUUID()}`, optionId: option.id, label: option.label, requestedBy: agent as "incident_coordinator" | "recovery_planner", risk: option.risk, policy: policy.decision, status: "EXECUTED", idempotencyKey: parsed.idempotencyKey, createdAt: timestamp, executedAt: timestamp, rollback: {lineAThroughput: before.lineAThroughput, lineBThroughput: before.lineBThroughput}});
    incident.stage = "EXECUTING"; incident.version += 1; incident.recoveryAttempts += 1; incident.updatedAt = timestamp;
    run.telemetry.push(after);
    run.audit.push({id: `audit-${crypto.randomUUID()}`, type: "ACTION", title: option.label, detail: "Private deterministic tool gateway applied a digital-twin action.", timestamp});
    await repository.save(run); return {policy, action: incident.actions.at(-1), incidentVersion: incident.version, telemetryBefore: before, telemetryAfter: after};
  } catch (error) {return reply.code(400).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

app.post("/internal/tools/get-verification-window", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["verification_agent"]);
    const parsed = verificationRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId); const incident = run.incident!; const action = incident.actions.at(-1); const option = incident.options.find((item) => item.id === action?.optionId);
    if (!option) throw new Error("No executed recovery option is available for verification.");
    const window = run.telemetry.slice(-Math.min(4, run.telemetry.length)); const before = run.telemetry.at(-(window.length + 1)) ?? window[0]!; const verification = verifyRecoveryWindow(before, window, parsed.attempt, incident.hypotheses[0]?.cause ?? "Unknown hydraulic deviation", option.action);
    return {attempt: parsed.attempt, telemetry: window, criteria: verification.criteria, deterministicResult: verification.result};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

const port = Number.parseInt(process.env.PORT ?? "8080", 10);
await app.listen({host: "0.0.0.0", port});
