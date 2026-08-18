import Fastify from "fastify";
import {z} from "zod";
import type {RecoveryOption, ScenarioRun, TelemetrySample} from "@shadow-moc/contracts";
import {applyDigitalTwinAction, evaluateActionPolicy, RECOVERY_ENVELOPE, RECOVERY_TARGET} from "@shadow-moc/domain";
import {FirestoreScenarioRepository} from "@shadow-moc/google";

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the live Operations service.`);
  return value;
};
const projectId = required("GOOGLE_CLOUD_PROJECT");
const repository = new FirestoreScenarioRepository(projectId);
const app = Fastify({logger: true, bodyLimit: 128 * 1024});

const incidentRequestSchema = z.object({runId: z.string().min(1), incidentId: z.string().min(1)}).strict();
const interventionSchema = incidentRequestSchema.extend({action: z.enum(["REDUCE_THROUGHPUT", "SHIFT_LOAD", "CONTROLLED_SHUTDOWN"]), amount: z.number().nonnegative().nullable().optional()}).strict();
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
const optionFor = (action: "REDUCE_THROUGHPUT" | "SHIFT_LOAD" | "CONTROLLED_SHUTDOWN", amount?: number | null): RecoveryOption => {
  if (action === "REDUCE_THROUGHPUT") return {id: "live-throughput", label: `Reduce throughput by ${amount ?? 0}%`, action, amount: amount ?? 0, risk: "LOW", expectedResponse: "Reduce process heat input", policy: "ALLOWED"};
  if (action === "SHIFT_LOAD") return {id: "live-load-shift", label: `Shift ${amount ?? 0}% load`, action, amount: amount ?? 0, risk: "LOW", expectedResponse: "Reduce M-04 duty cycle", policy: "ALLOWED"};
  return {id: "live-shutdown", label: "Controlled shutdown", action, risk: "HIGH", expectedResponse: "Stop process heat generation", policy: "REQUIRES_APPROVAL"};
};
const latest = (run: ScenarioRun): TelemetrySample => {
  const sample = run.telemetry.at(-1); if (!sample) throw new Error("No telemetry is available for this incident."); return sample;
};

app.get("/healthz", async () => ({status: "ok"}));
app.get("/readyz", async () => ({status: "ready", mode: "live", state: "firestore", boundary: "private-governed-tools"}));

app.post("/internal/tools/get-incident-evidence", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["incident_coordinator", "process_investigator"]);
    const parsed = incidentRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId);
    return {incident: run.incident, telemetry: run.telemetry.slice(-20), verifiedMemories: run.memories, workOrders: run.workOrders};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

app.post("/internal/tools/simulate-intervention", async (request, reply) => {
  try {
    requireAgent(request.headers["x-shiftguard-agent"], ["recovery_planner"]);
    const parsed = interventionSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId); const option = optionFor(parsed.action, parsed.amount);
    const current = latest(run);
    return {option, current, projected: option.action === "SHIFT_LOAD" ? {coolantPressure: RECOVERY_TARGET.pressure, outletTemperature: RECOVERY_TARGET.temperature, vibration: RECOVERY_TARGET.vibration} : {coolantPressure: current.coolantPressure + 2, outletTemperature: current.outletTemperature - 2, vibration: current.vibration - 0.05}, mutationApplied: false};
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
    const parsed = verificationRequestSchema.parse(request.body); const run = await ownedRun(parsed.runId, parsed.incidentId); const value = latest(run);
    const criteria = [{label: `Coolant pressure ≥ ${RECOVERY_ENVELOPE.minimumPressure} bar`, passed: value.coolantPressure >= RECOVERY_ENVELOPE.minimumPressure, detail: `${value.coolantPressure} bar`}, {label: `Outlet temperature ≤ ${RECOVERY_ENVELOPE.maximumTemperature}°C`, passed: value.outletTemperature <= RECOVERY_ENVELOPE.maximumTemperature, detail: `${value.outletTemperature}°C`}, {label: `Vibration ≤ ${RECOVERY_ENVELOPE.maximumVibration} mm/s`, passed: value.vibration <= RECOVERY_ENVELOPE.maximumVibration, detail: `${value.vibration} mm/s`}];
    return {attempt: parsed.attempt, telemetry: value, criteria, deterministicResult: criteria.every((item) => item.passed) ? "RECOVERED" : "FAILED"};
  } catch (error) {return reply.code(403).send({error: error instanceof Error ? error.message : "Tool request failed."});}
});

const port = Number.parseInt(process.env.PORT ?? "8080", 10);
await app.listen({host: "0.0.0.0", port});
