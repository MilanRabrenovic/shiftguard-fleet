import {fileURLToPath} from "node:url";
import {dirname, join} from "node:path";
import {readFile} from "node:fs/promises";
import Fastify, {type FastifyReply, type FastifyRequest} from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import {
  createEventRequestSchema,
  createEvidenceRequestSchema,
  createRunRequestSchema,
  demoRunRequestSchema,
  judgeSessionRequestSchema,
  sandboxSchema
} from "@shadow-moc/contracts";
import {RecordedRuntime} from "./runtime.js";
import {LiveRuntime, type RuntimeSurface} from "./live-runtime.js";
import {JudgeSessionManager} from "./session.js";
import {
  MAX_ARTIFACTS_PER_RUN,
  MAX_RUN_BYTES,
  validateUploadedArtifact
} from "./upload-validation.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const distDir = join(currentDir, "../dist");
const mode = process.env.SHADOW_MOC_MODE ?? "recorded";
if (mode !== "recorded" && mode !== "live") throw new Error(`Unsupported SHADOW_MOC_MODE=${mode}.`);

const runtime: RuntimeSurface = mode === "live" ? new LiveRuntime() : new RecordedRuntime();
const requireJudgeCode = mode === "live" || process.env.SHADOW_MOC_REQUIRE_JUDGE_CODE === "true";
const judgeCode = process.env.SHADOW_MOC_JUDGE_ACCESS_CODE?.trim() || (mode === "recorded" ? "shadow-moc-judge" : "");
const sessionSecret = process.env.SHADOW_MOC_SESSION_SECRET?.trim() || (mode === "recorded" ? "recorded-demo-session-secret-not-for-production" : "");
if (requireJudgeCode && (!judgeCode || !sessionSecret)) throw new Error("Live Evidence Lab requires SHADOW_MOC_JUDGE_ACCESS_CODE and SHADOW_MOC_SESSION_SECRET from Secret Manager.");
const sessions = new JudgeSessionManager(judgeCode || "disabled", sessionSecret || "disabled");
const cookieName = "shadow_moc_judge";
const customSandboxesEnabled = process.env.SHADOW_MOC_CUSTOM_SANDBOX_ENABLED === "true";

const app = Fastify({logger: true, bodyLimit: 5 * 1024 * 1024, trustProxy: true});
await app.register(cors, {origin: false});
await app.register(cookie);
await app.register(multipart, {limits: {fileSize: 4 * 1024 * 1024, files: 1, fields: 12, parts: 13}});
await app.register(rateLimit, {global: false});

app.addHook("onSend", async (_request, reply, payload) => {
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Referrer-Policy", "no-referrer");
  reply.header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  return payload;
});

app.addHook("preHandler", async (request, reply) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return;
  const origin = request.headers.origin;
  if (!origin) return;
  try {
    if (new URL(origin).host !== request.headers.host) return reply.code(403).send({error: "Cross-origin mutations are not allowed."});
  } catch {
    return reply.code(403).send({error: "Invalid Origin header."});
  }
});

const sessionHashFor = (request: FastifyRequest): string | null => {
  if (!requireJudgeCode) return sessions.hashSessionId("credential-free-recorded-mode");
  const session = sessions.verify(request.cookies[cookieName]);
  return session ? sessions.hashSessionId(session.id) : null;
};

const requireSession = (request: FastifyRequest, reply: FastifyReply): string | null => {
  const sessionHash = sessionHashFor(request);
  if (!sessionHash) {
    reply.code(401).send({error: "Enter the judge access code to start or inspect a live run."});
    return null;
  }
  return sessionHash;
};

const requireOwnedRun = async (request: FastifyRequest, reply: FastifyReply, runId: string): Promise<string | null> => {
  const sessionHash = requireSession(request, reply);
  if (!sessionHash) return null;
  if (!requireJudgeCode) return sessionHash;
  if (!await runtime.ownsRun(runId, sessionHash)) {
    reply.code(404).send({error: "Run not found."});
    return null;
  }
  return sessionHash;
};

const parseArtifactRequest = async (request: FastifyRequest, runId: string) => {
  if (!request.isMultipart()) {
    const parsed = createEventRequestSchema.safeParse({...request.body as object, tenantId: "northstar", runId});
    if (!parsed.success) throw new Error(JSON.stringify(parsed.error.flatten()));
    const content = parsed.data.text ? Buffer.from(parsed.data.text) : Buffer.from(parsed.data.contentBase64!, "base64");
    const validated = validateUploadedArtifact(parsed.data.filename, parsed.data.mimeType, content);
    return {...parsed.data, mimeType: validated.mimeType, ...(validated.text !== undefined ? {text: validated.text, contentBase64: undefined} : {contentBase64: Buffer.from(validated.content).toString("base64"), text: undefined})};
  }
  const fields: Record<string, string> = {};
  let uploaded: {filename: string; mimeType: string; content: Buffer} | null = null;
  for await (const part of request.parts()) {
    if (part.type === "file") {
      if (uploaded) throw new Error("Only one file is allowed per artifact request.");
      const content = await part.toBuffer();
      if (part.file.truncated) throw new Error("The file exceeds the 4 MB limit.");
      uploaded = {filename: part.filename, mimeType: part.mimetype, content};
    } else fields[part.fieldname] = String(part.value);
  }
  const source = uploaded ?? (fields.text ? {filename: fields.filename || "pasted-note.txt", mimeType: fields.mimeType || "text/plain", content: Buffer.from(fields.text)} : null);
  if (!source) throw new Error("Upload one file or provide pasted text.");
  const validated = validateUploadedArtifact(source.filename, source.mimeType, source.content);
  const parsed = createEventRequestSchema.safeParse({
    tenantId: "northstar",
    runId,
    sourceSystem: fields.sourceSystem || "judge-upload",
    occurredAt: fields.occurredAt,
    filename: validated.filename,
    mimeType: validated.mimeType,
    ...(validated.text !== undefined ? {text: validated.text} : {contentBase64: Buffer.from(validated.content).toString("base64")}),
    purpose: fields.purpose || "OPERATIONAL_CHANGE",
    ...(fields.supersedesEventId ? {supersedesEventId: fields.supersedesEventId} : {}),
    idempotencyKey: fields.idempotencyKey || crypto.randomUUID()
  });
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.flatten()));
  return parsed.data;
};

app.get("/healthz", async () => ({status: "ok"}));
app.get("/readyz", async () => ({
  status: "ready",
  mode,
  services: mode === "live"
    ? {graph: "spanner", queue: "pubsub", model: "vertex-adk", artifacts: "cloud-storage"}
    : {graph: "in-memory", queue: "in-memory", model: "recorded", artifacts: "in-memory"}
}));

app.get("/api/v1/public/status", async () => ({mode, liveEvidenceLab: mode === "live", judgeCodeRequired: requireJudgeCode, customSandboxesEnabled}));
app.get("/api/v1/public/northstar", async () => runtime.getPublicBaseline());

app.post("/api/v1/judge/session", {config: {rateLimit: {max: 5, timeWindow: "10 minutes"}}}, async (request, reply) => {
  const parsed = judgeSessionRequestSchema.safeParse(request.body);
  if (!parsed.success || !sessions.validateCode(parsed.data.code)) return reply.code(401).send({error: "The judge access code is invalid."});
  const issued = sessions.issue();
  reply.setCookie(cookieName, issued.token, {path: "/", httpOnly: true, secure: mode === "live", sameSite: "strict", expires: new Date(issued.session.expiresAt)});
  return {authenticated: true, expiresAt: issued.session.expiresAt};
});
app.get("/api/v1/judge/session", async (request) => ({authenticated: Boolean(sessionHashFor(request)), required: requireJudgeCode}));
app.delete("/api/v1/judge/session", async (_request, reply) => { reply.clearCookie(cookieName, {path: "/"}); return reply.code(204).send(); });

app.post("/api/v1/runs", {config: {rateLimit: {max: 20, timeWindow: "1 hour"}}}, async (request, reply) => {
  const sessionHash = requireSession(request, reply);
  if (!sessionHash) return;
  const parsed = createRunRequestSchema.safeParse(request.body ?? {});
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  return reply.code(201).send({runId: await runtime.createRun(sessionHash)});
});

app.post("/api/v1/events", {config: {rateLimit: {max: 20, timeWindow: "1 hour"}}}, async (request, reply) => {
  const parsed = createEventRequestSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  if (!await requireOwnedRun(request, reply, parsed.data.runId)) return;
  try { return reply.code(202).send({event: await runtime.ingest(parsed.data)}); }
  catch (error) { return reply.code(409).send({error: error instanceof Error ? error.message : "Could not ingest event."}); }
});

app.post("/api/v1/runs/:runId/artifacts", {config: {rateLimit: {max: 20, timeWindow: "1 hour"}}}, async (request, reply) => {
  const {runId} = request.params as {runId: string};
  const sessionHash = await requireOwnedRun(request, reply, runId);
  if (!sessionHash) return;
  try {
    if (await runtime.countActiveInvestigations(sessionHash) >= 3) return reply.code(429).send({error: "This session already has three active investigations. Wait for one to finish."});
    const summary = await runtime.getRunSummary(runId) as {artifacts?: Array<{byteSize: number}>};
    if ((summary.artifacts?.length ?? 0) >= MAX_ARTIFACTS_PER_RUN) return reply.code(409).send({error: "A run may contain at most five artifacts."});
    const input = await parseArtifactRequest(request, runId);
    const addedBytes = input.text ? Buffer.byteLength(input.text) : Buffer.from(input.contentBase64!, "base64").byteLength;
    const existingBytes = summary.artifacts?.reduce((total, artifact) => total + artifact.byteSize, 0) ?? 0;
    if (existingBytes + addedBytes > MAX_RUN_BYTES) return reply.code(413).send({error: "A run may contain at most 20 MB of evidence."});
    return reply.code(202).send({event: await runtime.ingest(input)});
  } catch (error) {
    return reply.code(400).send({error: error instanceof Error ? error.message : "Could not validate artifact."});
  }
});

const runDemo = async (request: FastifyRequest, reply: FastifyReply, scenarioId: "compound-change" | "benign-covered" | "ambiguous-input") => {
  const parsed = demoRunRequestSchema.safeParse(request.body ?? {});
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  const sessionHash = requireSession(request, reply);
  if (!sessionHash) return;
  let runId = parsed.data.runId;
  if (runId && requireJudgeCode && !await runtime.ownsRun(runId, sessionHash)) return reply.code(404).send({error: "Run not found."});
  runId ??= await runtime.createRun(sessionHash);
  const events = await runtime.runScenario(scenarioId, runId);
  return reply.code(202).send({runId, eventIds: events.map((event) => event.eventId)});
};
app.post("/api/v1/demo/scenarios/compound-change/run", async (request, reply) => runDemo(request, reply, "compound-change"));
app.post("/api/v1/demo/scenarios/:scenarioId/run", async (request, reply) => {
  const {scenarioId} = request.params as {scenarioId: string};
  if (!( ["compound-change", "benign-covered", "ambiguous-input"] as const).includes(scenarioId as never)) return reply.code(404).send({error: "Unknown demo scenario."});
  return runDemo(request, reply, scenarioId as "compound-change" | "benign-covered" | "ambiguous-input");
});

app.post("/api/v1/demo/reset", async (request, reply) => {
  const parsed = demoRunRequestSchema.safeParse(request.body ?? {});
  if (!parsed.success || !parsed.data.runId) return reply.code(400).send({error: "runId is required."});
  if (!await requireOwnedRun(request, reply, parsed.data.runId)) return;
  if (mode === "live") return reply.code(409).send({error: "Live records are immutable. Start a new run instead."});
  await runtime.reset(parsed.data.runId);
  return reply.code(204).send();
});

app.get("/api/v1/runs/:runId", async (request, reply) => {
  const {runId} = request.params as {runId: string};
  if (!await requireOwnedRun(request, reply, runId)) return;
  return runtime.getRunSummary(runId);
});

app.get("/api/v1/artifacts/:artifactId/content", async (request, reply) => {
  const {artifactId} = request.params as {artifactId: string};
  const artifact = await runtime.getArtifact(artifactId) as {runId: string; filename: string; mimeType: string; text?: string; contentBase64?: string} | null;
  if (!artifact) return reply.code(404).send({error: "Artifact not found."});
  if (artifact.runId !== "baseline" && !await requireOwnedRun(request, reply, artifact.runId)) return;
  reply.type(artifact.mimeType).header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(artifact.filename)}`);
  return reply.send(artifact.text ?? Buffer.from(artifact.contentBase64 ?? "", "base64"));
});

app.get("/api/v1/investigations/:id", async (request, reply) => {
  const {id: investigationId} = request.params as {id: string};
  const investigation = await runtime.getInvestigation(investigationId) as {investigation?: {runId: string}} | null;
  if (!investigation) return reply.code(404).send({error: "Investigation not found."});
  if (!await requireOwnedRun(request, reply, investigation.investigation!.runId)) return;
  return investigation;
});

app.get("/api/v1/cases/:id", async (request, reply) => {
  const {id} = request.params as {id: string};
  const result = await runtime.getCase(id) as {reviewCase: {runId: string}} | null;
  if (!result) return reply.code(404).send({error: "Case not found."});
  if (!await requireOwnedRun(request, reply, result.reviewCase.runId)) return;
  return result;
});

app.post("/api/v1/cases/:id/evidence", async (request, reply) => {
  const {id} = request.params as {id: string};
  const current = await runtime.getCase(id) as {reviewCase: {runId: string}} | null;
  if (!current) return reply.code(404).send({error: "Case not found."});
  const sessionHash = await requireOwnedRun(request, reply, current.reviewCase.runId);
  if (!sessionHash) return;
  if (await runtime.countActiveInvestigations(sessionHash) >= 3) return reply.code(429).send({error: "This session already has three active investigations. Wait for one to finish."});
  let candidate: unknown = request.body;
  if (request.isMultipart()) {
    try {
      const summary = await runtime.getRunSummary(current.reviewCase.runId) as {artifacts?: Array<{byteSize: number}>};
      if ((summary.artifacts?.length ?? 0) >= MAX_ARTIFACTS_PER_RUN) return reply.code(409).send({error: "A run may contain at most five artifacts."});
      const eventInput = await parseArtifactRequest(request, current.reviewCase.runId);
      const addedBytes = eventInput.text ? Buffer.byteLength(eventInput.text) : Buffer.from(eventInput.contentBase64!, "base64").byteLength;
      const existingBytes = summary.artifacts?.reduce((total, artifact) => total + artifact.byteSize, 0) ?? 0;
      if (existingBytes + addedBytes > MAX_RUN_BYTES) return reply.code(413).send({error: "A run may contain at most 20 MB of evidence."});
      candidate = {
        filename: eventInput.filename,
        mimeType: eventInput.mimeType,
        ...(eventInput.text ? {text: eventInput.text} : {contentBase64: eventInput.contentBase64}),
        occurredAt: eventInput.occurredAt,
        ...(eventInput.supersedesEventId ? {supersedesEventId: eventInput.supersedesEventId} : {}),
        idempotencyKey: eventInput.idempotencyKey,
        sourceSystem: eventInput.sourceSystem
      };
    } catch (error) {
      return reply.code(400).send({error: error instanceof Error ? error.message : "Could not validate evidence."});
    }
  }
  const parsed = createEvidenceRequestSchema.safeParse(candidate);
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  try { return reply.code(202).send({event: await runtime.uploadEvidence(id, parsed.data)}); }
  catch (error) { return reply.code(409).send({error: error instanceof Error ? error.message : "Could not upload evidence."}); }
});

app.post("/api/v1/cases/:id/approve", async (request, reply) => {
  const {id} = request.params as {id: string};
  const current = await runtime.getCase(id) as {reviewCase: {runId: string}} | null;
  if (!current) return reply.code(404).send({error: "Case not found."});
  if (!await requireOwnedRun(request, reply, current.reviewCase.runId)) return;
  const body = request.body as {approver?: unknown};
  if (typeof body?.approver !== "string" || !body.approver.trim()) return reply.code(400).send({error: "approver is required."});
  try { return await runtime.approveCase(id, body.approver.trim()); }
  catch (error) { return reply.code(409).send({error: error instanceof Error ? error.message : "Could not approve case."}); }
});

app.post("/api/v1/sandboxes", async (request, reply) => {
  if (!customSandboxesEnabled) return reply.code(404).send({error: "Custom Sandbox is not enabled in this deployment."});
  const sessionHash = requireSession(request, reply);
  if (!sessionHash) return;
  const name = typeof (request.body as {name?: unknown})?.name === "string" ? (request.body as {name: string}).name.trim() : "Custom baseline";
  return reply.code(201).send(await runtime.createSandbox(sessionHash, name));
});
app.get("/api/v1/sandboxes/:id/draft-graph", async (request, reply) => {
  if (!customSandboxesEnabled) return reply.code(404).send({error: "Custom Sandbox is not enabled in this deployment."});
  const sessionHash = requireSession(request, reply); if (!sessionHash) return;
  const sandbox = await runtime.getSandbox((request.params as {id: string}).id, sessionHash);
  return sandbox ? sandbox : reply.code(404).send({error: "Sandbox not found."});
});
app.patch("/api/v1/sandboxes/:id/draft-graph", async (request, reply) => {
  if (!customSandboxesEnabled) return reply.code(404).send({error: "Custom Sandbox is not enabled in this deployment."});
  const sessionHash = requireSession(request, reply); if (!sessionHash) return;
  const parsed = sandboxSchema.shape.draftGraph.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({error: parsed.error.flatten()});
  try { return await runtime.updateSandbox((request.params as {id: string}).id, sessionHash, {draftGraph: parsed.data}); }
  catch (error) { return reply.code(409).send({error: error instanceof Error ? error.message : "Could not update sandbox."}); }
});
app.post("/api/v1/sandboxes/:id/activate", async (request, reply) => {
  if (!customSandboxesEnabled) return reply.code(404).send({error: "Custom Sandbox is not enabled in this deployment."});
  const sessionHash = requireSession(request, reply); if (!sessionHash) return;
  try { return await runtime.activateSandbox((request.params as {id: string}).id, sessionHash); }
  catch (error) { return reply.code(409).send({error: error instanceof Error ? error.message : "Could not activate sandbox."}); }
});

app.get("/assets/:filename", async (request, reply) => {
  const {filename} = request.params as {filename: string};
  if (!/^[A-Za-z0-9._-]+$/.test(filename)) return reply.code(404).send({error: "Asset not found."});
  const type = filename.endsWith(".css") ? "text/css; charset=utf-8"
    : filename.endsWith(".js") ? "text/javascript; charset=utf-8"
      : filename.endsWith(".map") ? "application/json"
        : "application/octet-stream";
  try { return reply.type(type).send(await readFile(join(distDir, "assets", filename))); }
  catch { return reply.code(404).send({error: "Asset not found."}); }
});

app.get("/*", async (_request, reply) => {
  try { return reply.type("text/html; charset=utf-8").send(await readFile(join(distDir, "index.html"))); }
  catch { return reply.code(404).send({error: "UI has not been built. Run npm run build."}); }
});

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
await app.listen({host: "0.0.0.0", port});
