import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import {readFile} from "node:fs/promises";
import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import {scenarioControlSchema} from "@shadow-moc/contracts";
import {InMemoryScenarioRepository, SHIFTGUARD_FACTORY, ShiftGuardOrchestrator} from "@shadow-moc/domain";

const currentDir = dirname(fileURLToPath(import.meta.url));
const distDir = join(currentDir, "../dist");
const repository = new InMemoryScenarioRepository();
const orchestrator = new ShiftGuardOrchestrator(repository, process.env.SHIFTGUARD_DEMO_SPEED === "slow" ? 650 : 220);
const app = Fastify({logger: true, bodyLimit: 256 * 1024});
await app.register(rateLimit, {global: false});

app.addHook("onSend", async (_request, reply, payload) => {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Referrer-Policy", "no-referrer");
  reply.header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  return payload;
});

app.get("/healthz", async () => ({status: "ok"}));
app.get("/readyz", async () => ({status: "ready", product: "ShiftGuard Fleet", mode: "recorded", workflow: "deterministic-simulator-with-recorded-agent-fleet"}));
app.get("/api/v1/public/factory", async () => SHIFTGUARD_FACTORY);
app.get("/api/v1/public/agents", async () => ({
  registry: {kind: "LOCAL_MANIFEST", managedGoogleRegistry: false, note: "Local descriptors are not represented as Google Agent Registry records."},
  agents: [
    {id: "incident_coordinator", name: "Incident Coordinator", version: "0.1.0", role: "Routes work and owns bounded recovery cycles", tools: ["delegate", "escalate"]},
    {id: "process_investigator", name: "Process Investigator", version: "0.1.0", role: "Builds evidence and competing hypotheses", tools: ["telemetry", "history", "documentation", "verified-memory"]},
    {id: "recovery_planner", name: "Recovery Planner", version: "0.1.0", role: "Compares recovery strategies", tools: ["simulate-intervention", "request-action"]},
    {id: "verification_agent", name: "Verification Agent", version: "0.1.0", role: "Independently checks recovery criteria", tools: ["telemetry", "verify-envelope"]}
  ]
}));
app.get("/api/v1/public/status", async () => ({
  product: "ShiftGuard Fleet",
  mode: "RECORDED",
  autonomy: "SIMULATED_DIGITAL_TWIN_ONLY",
  services: {agentRuntime: "NOT_CONFIGURED", registry: "NOT_CONFIGURED", memoryBank: "NOT_CONFIGURED", identity: "NOT_CONFIGURED", gateway: "NOT_CONFIGURED", modelArmor: "NOT_CONFIGURED", observability: "LOCAL_AUDIT_ONLY"},
  compliance: {fortifiedEnterpriseFleet: false, reason: "Managed Google services require an approved project and Phase 0 deployment verification."}
}));

app.post("/api/v1/judge/session", async () => ({authenticated: true, mode: "RECORDED", note: "Credential-free local mode."}));
app.delete("/api/v1/judge/session", async (_request, reply) => reply.code(204).send());

app.post("/api/v1/scenario-runs", {config: {rateLimit: {max: 30, timeWindow: "1 hour"}}}, async (request, reply) => {
  const parsed = scenarioControlSchema.safeParse(request.body ?? {});
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  return reply.code(201).send(await repository.create(parsed.data));
});

app.post("/api/v1/scenario-runs/:id/start", async (request, reply) => {
  const {id} = request.params as {id: string};
  const run = await repository.get(id); if (!run) return reply.code(404).send({error: "Scenario run not found."});
  try {await orchestrator.start(id); return reply.code(202).send({runId: id, status: "RUNNING"});}
  catch (error) {return reply.code(409).send({error: error instanceof Error ? error.message : "Could not start scenario."});}
});

app.post("/api/v1/scenario-runs/:id/reset", async (request, reply) => {
  const result = await repository.reset((request.params as {id: string}).id);
  return result ? result : reply.code(404).send({error: "Scenario run not found."});
});

app.get("/api/v1/scenario-runs/:id", async (request, reply) => {
  const result = await repository.get((request.params as {id: string}).id);
  return result ? result : reply.code(404).send({error: "Scenario run not found."});
});

app.get("/api/v1/scenario-runs/:id/stream", async (request, reply) => {
  const {id} = request.params as {id: string};
  const run = await repository.get(id); if (!run) return reply.code(404).send({error: "Scenario run not found."});
  reply.hijack();
  reply.raw.writeHead(200, {"Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no"});
  const send = (value: unknown): void => {if (!reply.raw.destroyed) reply.raw.write(`data: ${JSON.stringify(value)}\n\n`);};
  send(run);
  const unsubscribe = repository.subscribe(id, send);
  const heartbeat = setInterval(() => {if (!reply.raw.destroyed) reply.raw.write(": keepalive\n\n");}, 15_000);
  request.raw.on("close", () => {clearInterval(heartbeat); unsubscribe();});
});

app.get("/api/v1/incidents/:id", async (request, reply) => {
  const incidentId = (request.params as {id: string}).id;
  return reply.code(404).send({error: `Incident ${incidentId} is read through its scenario run in recorded mode.`});
});
app.get("/api/v1/incidents/:id/audit", async (_request, reply) => reply.code(404).send({error: "Use the scenario run audit stream in recorded mode."}));
app.post("/api/v1/incidents/:id/actions/:actionId/approve", async (request, reply) => {
  const {id, actionId} = request.params as {id: string; actionId: string}; const approver = typeof (request.body as {approver?: unknown} | undefined)?.approver === "string" ? (request.body as {approver: string}).approver.trim() : "Recorded demo supervisor";
  try {return await orchestrator.approveAction(id, actionId, approver || "Recorded demo supervisor");}
  catch (error) {return reply.code(409).send({error: error instanceof Error ? error.message : "Action could not be approved."});}
});
app.post("/api/v1/incidents/:id/actions/:actionId/reject", async (request, reply) => {
  const {id, actionId} = request.params as {id: string; actionId: string}; const reviewer = typeof (request.body as {reviewer?: unknown} | undefined)?.reviewer === "string" ? (request.body as {reviewer: string}).reviewer.trim() : "Recorded demo supervisor";
  try {return await orchestrator.rejectAction(id, actionId, reviewer || "Recorded demo supervisor");}
  catch (error) {return reply.code(409).send({error: error instanceof Error ? error.message : "Action could not be rejected."});}
});

app.get("/assets/:filename", async (request, reply) => {
  const {filename} = request.params as {filename: string};
  if (!/^[A-Za-z0-9._-]+$/.test(filename)) return reply.code(404).send({error: "Asset not found."});
  const type = filename.endsWith(".css") ? "text/css; charset=utf-8" : filename.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/octet-stream";
  try {return reply.type(type).send(await readFile(join(distDir, "assets", filename)));} catch {return reply.code(404).send({error: "Asset not found."});}
});
app.get("/*", async (_request, reply) => {
  try {return reply.type("text/html; charset=utf-8").send(await readFile(join(distDir, "index.html")));} catch {return reply.code(404).send({error: "UI has not been built. Run npm run build."});}
});

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
await app.listen({host: "0.0.0.0", port});
