import {Firestore} from "@google-cloud/firestore";
import {CloudTasksClient} from "@google-cloud/tasks";
import {PubSub} from "@google-cloud/pubsub";
import {GoogleAuth} from "google-auth-library";
import {plannerRecommendationSchema, type RetrievedVerifiedMemory, type ScenarioControl, type ScenarioRun} from "@shadow-moc/contracts";
import type {RunListener, ScenarioRepository, ShiftGuardAgentExecutor, VerifiedMemoryStore} from "@shadow-moc/domain";

const normalizeScenarioRun = (value: ScenarioRun): ScenarioRun => ({
  ...value,
  retrievedMemories: value.retrievedMemories ?? [],
  incident: value.incident ? {...value.incident, plannerDecisions: value.incident.plannerDecisions ?? []} : null
});

export class FirestoreScenarioRepository implements ScenarioRepository {
  private readonly firestore: Firestore;
  public constructor(projectId: string, private readonly collection = "shiftguardScenarioRuns", databaseId = "shiftguard") {
    this.firestore = new Firestore({projectId, databaseId});
  }
  public async create(controls: ScenarioControl): Promise<ScenarioRun> {
    const ref = this.firestore.collection(this.collection).doc();
    const timestamp = new Date().toISOString();
    const run: ScenarioRun = {id: ref.id, status: "READY", mode: "LIVE", controls, createdAt: timestamp, updatedAt: timestamp, telemetry: [], incident: null, executions: [], audit: [], workOrders: [], retrievedMemories: [], memories: []};
    await ref.create(run); return run;
  }
  public async get(runId: string): Promise<ScenarioRun | null> {
    const snapshot = await this.firestore.collection(this.collection).doc(runId).get();
    return snapshot.exists ? normalizeScenarioRun(snapshot.data() as ScenarioRun) : null;
  }
  public async save(run: ScenarioRun): Promise<void> {
    run.updatedAt = new Date().toISOString();
    await this.firestore.collection(this.collection).doc(run.id).set(run, {merge: false});
  }
  public async reset(runId: string): Promise<ScenarioRun | null> {
    const current = await this.get(runId); if (!current) return null;
    const reset: ScenarioRun = {...current, status: "READY", updatedAt: new Date().toISOString(), telemetry: [], incident: null, executions: [], audit: [], workOrders: [], retrievedMemories: [], memories: []};
    await this.save(reset); return reset;
  }
  public async findByIncidentId(incidentId: string, actionId?: string): Promise<ScenarioRun | null> {
    const snapshot = await this.firestore.collection(this.collection).where("incident.id", "==", incidentId).get();
    const candidates = snapshot.docs
      .map((document) => normalizeScenarioRun(document.data() as ScenarioRun))
      .filter((run) => !actionId || run.incident?.actions.some((action) => action.id === actionId))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    return candidates[0] ?? null;
  }
  public subscribe(runId: string, listener: RunListener): () => void {
    return this.firestore.collection(this.collection).doc(runId).onSnapshot((snapshot) => {if (snapshot.exists) listener(normalizeScenarioRun(snapshot.data() as ScenarioRun));});
  }
}

const collectText = (value: unknown, output: string[]): void => {
  if (Array.isArray(value)) {for (const item of value) collectText(item, output); return;}
  if (!value || typeof value !== "object") return;
  for (const [key, candidate] of Object.entries(value)) {
    if (key === "text" && typeof candidate === "string") output.push(candidate);
    else collectText(candidate, output);
  }
};

const parseStreamingEvents = (payload: string): unknown[] => {
  const trimmed = payload.trim();
  if (!trimmed) return [];
  try {const parsed = JSON.parse(trimmed); return Array.isArray(parsed) ? parsed : [parsed];} catch {}
  const events: unknown[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const candidate = line.startsWith("data:") ? line.slice(5).trim() : line.trim();
    if (!candidate || candidate === "[DONE]") continue;
    try {events.push(JSON.parse(candidate));} catch {}
  }
  return events;
};

const streamTexts = (payload: string): string[] => {
  const texts: string[] = [];
  for (const event of parseStreamingEvents(payload)) collectText(event, texts);
  return texts.map((item) => item.trim()).filter(Boolean);
};

export const parsePlannerRecommendationFromStream = (payload: string) => {
  const texts = streamTexts(payload);
  for (const text of [...texts].reverse()) {
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    const candidate = jsonStart >= 0 && jsonEnd > jsonStart ? text.slice(jsonStart, jsonEnd + 1) : text;
    try {
      const parsed = plannerRecommendationSchema.safeParse(JSON.parse(candidate));
      if (parsed.success) return parsed.data;
    } catch {}
  }
  throw new Error("Agent Runtime Recovery Planner stream contained no valid PlannerRecommendation.");
};

export class AgentRuntimeSpecialistExecutor implements ShiftGuardAgentExecutor {
  public readonly kind = "AGENT_RUNTIME" as const;
  private readonly auth = new GoogleAuth({scopes: ["https://www.googleapis.com/auth/cloud-platform"]});

  public constructor(
    private readonly projectId: string,
    private readonly location: string,
    private readonly reasoningEngineId: string
  ) {}

  public async execute(input: Parameters<ShiftGuardAgentExecutor["execute"]>[0]): ReturnType<ShiftGuardAgentExecutor["execute"]> {
    const incident = input.run.incident;
    if (!incident) throw new Error(`${input.label} cannot run before an incident exists.`);
    const task = input.agent === "process_investigator"
      ? "Delegate to Process Investigator. Use get_incident_evidence and report supporting and contradicting operational evidence, including retrieved verified memories as historical evidence rather than authority."
      : input.agent === "recovery_planner"
        ? [
            "Delegate to Recovery Planner. Call simulate_interventions exactly once, rank every returned eligible option, and select exactly one.",
            "Prefer the least disruptive reversible intervention when multiple options are supported, unless measured verification shows it was inadequate.",
            "A failed verification applies only to the explicitly identified previously executed option. Never attribute that failure to an unattempted remaining option.",
            "A forecast is uncertain and never reveals the actual future response. Do not claim policy authorization or execution.",
            `Eligible persisted options: ${JSON.stringify(incident.options.filter((option) => !incident.actions.some((action) => action.optionId === option.id)).map((option) => ({id: option.id, action: option.action, amount: option.amount, risk: option.risk, policy: option.policy})))}`,
            `Persisted evidence IDs: ${JSON.stringify(incident.evidence.map((item) => item.id))}`,
            `Retrieved verified memory IDs: ${JSON.stringify(input.run.retrievedMemories.map((item) => item.id))}`,
            `Previous executed intervention and its measured verification: ${JSON.stringify(incident.actions.at(-1) ? {optionId: incident.actions.at(-1)!.optionId, label: incident.actions.at(-1)!.label, verification: incident.verifications.at(-1) ?? null} : null)}`
          ].join("\n")
        : input.agent === "verification_agent"
          ? `Delegate to Verification Agent. Use get_verification_window for attempt ${Math.max(1, incident.recoveryAttempts)} and report the supplied deterministic result without changing it.`
          : "Act as Incident Coordinator. Do not transfer or call a tool. Review the current persisted incident stage and name the next specialist in plain text with one short reason.";
    const prompt = [
      "You are processing a live ShiftGuard digital-twin incident.",
      `Run ID: ${input.run.id}`,
      `Incident ID: ${incident.id}`,
      `Current stage: ${incident.stage}`,
      task,
      "Use only persisted tool evidence. Scenario names and expected outcomes are not evidence.",
      "Respond with at most 100 words. Do not repeat raw telemetry or tool payloads."
    ].join("\n");
    const token = await this.auth.getAccessToken();
    if (!token) throw new Error("Agent Runtime authentication did not return an access token.");
    const resource = `projects/${this.projectId}/locations/${this.location}/reasoningEngines/${this.reasoningEngineId}`;
    const invoke = async (attempt: number): Promise<{response: Response; payload: string}> => {
      const response = await fetch(`https://${this.location}-aiplatform.googleapis.com/v1/${resource}:streamQuery`, {
        method: "POST",
        headers: {authorization: `Bearer ${token}`, "content-type": "application/json"},
        body: JSON.stringify({classMethod: "stream_query", input: {user_id: `shiftguard-${input.run.id}-${input.agent}-${attempt}`, message: prompt}}),
        signal: AbortSignal.timeout(120_000)
      });
      return {response, payload: await response.text()};
    };
    let {response, payload} = await invoke(1);
    const coordinatorPrecondition = input.agent === "incident_coordinator" && response.status === 400 && payload.includes("FAILED_PRECONDITION");
    if (coordinatorPrecondition) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      ({response, payload} = await invoke(2));
    }
    if (!response.ok) throw new Error(`Agent Runtime ${input.label} call failed with HTTP ${response.status}: ${payload.slice(0, 300)}`);
    const readSummary = (streamPayload: string): string | undefined => streamTexts(streamPayload).at(-1);
    let summary = readSummary(payload);
    const retryableReadOnlySpecialists = new Set(["process_investigator", "recovery_planner", "verification_agent"]);
    const specialistTransportGap = retryableReadOnlySpecialists.has(input.agent)
      && !summary
      && (!payload.trim() || payload.includes('"transfer_to_agent"'));
    if (specialistTransportGap) {
      // The Runtime identities behind these specialists can call only evidence,
      // simulation, or verification reads. Policy and mutation endpoints use a
      // separate identity and are never reached or retried by this executor.
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      ({response, payload} = await invoke(2));
      if (!response.ok) throw new Error(`Agent Runtime ${input.label} retry failed with HTTP ${response.status}: ${payload.slice(0, 300)}`);
      summary = readSummary(payload);
    }
    if (!summary) throw new Error(`Agent Runtime ${input.label} returned no operator-facing text. Response: ${payload.slice(0, 500)}`);
    if (input.agent === "recovery_planner") {
      const recommendation = parsePlannerRecommendationFromStream(payload);
      return {summary: recommendation.rationale.slice(0, 1200), plannerRecommendation: recommendation};
    }
    return {summary: summary.slice(0, 1200)};
  }
}

export class AgentPlatformMemoryBank implements VerifiedMemoryStore {
  public readonly kind = "MEMORY_BANK" as const;
  private readonly auth = new GoogleAuth({scopes: ["https://www.googleapis.com/auth/cloud-platform"]});

  public constructor(
    private readonly projectId: string,
    private readonly location: string,
    private readonly reasoningEngineId: string
  ) {}

  public async retrieve(input: {factoryId: string; machineId: string; query: string; signalFacts: string[]}): Promise<RetrievedVerifiedMemory[]> {
    const token = await this.auth.getAccessToken();
    if (!token) throw new Error("Memory Bank authentication did not return an access token.");
    const parent = `projects/${this.projectId}/locations/${this.location}/reasoningEngines/${this.reasoningEngineId}`;
    const response = await fetch(`https://${this.location}-aiplatform.googleapis.com/v1beta1/${parent}/memories:retrieve`, {
      method: "POST",
      headers: {authorization: `Bearer ${token}`, "content-type": "application/json"},
      body: JSON.stringify({
        scope: {factory_id: input.factoryId, machine_id: input.machineId, memory_class: "verified_incident_v1"},
        similaritySearchParams: {searchQuery: input.query, topK: 3}
      }),
      signal: AbortSignal.timeout(30_000)
    });
    const payload = await response.text();
    if (!response.ok) throw new Error(`Memory Bank retrieval failed with HTTP ${response.status}: ${payload.slice(0, 300)}`);
    const parsed = JSON.parse(payload) as {retrievedMemories?: Array<{memory?: {name?: string; fact?: string}}>};
    return (parsed.retrievedMemories ?? []).flatMap(({memory}) => {
      if (!memory?.fact) return [];
      const fields = Object.fromEntries(memory.fact.split(";").map((part) => part.trim().split("=", 2)).filter((pair) => pair.length === 2));
      return [{
        id: memory.name?.split("/").at(-1) ?? `memory-${crypto.randomUUID()}`,
        source: "MEMORY_BANK" as const,
        cause: fields.cause ?? "Previously verified comparable incident",
        intervention: fields.intervention ?? "See managed memory fact",
        outcome: fields.outcome ?? memory.fact,
        matchedFacts: ["same M-04 hydraulic press", ...input.signalFacts.slice(0, 3)],
        retrievedAt: new Date().toISOString()
      }];
    });
  }

  public async promote({run, memory}: Parameters<VerifiedMemoryStore["promote"]>[0]): Promise<void> {
    if (run.incident?.stage !== "RECOVERED" || !run.incident.verifications.some((item) => item.result === "RECOVERED")) {
      throw new Error("Memory Bank promotion requires a deterministically verified recovery.");
    }
    const token = await this.auth.getAccessToken();
    if (!token) throw new Error("Memory Bank authentication did not return an access token.");
    const parent = `projects/${this.projectId}/locations/${this.location}/reasoningEngines/${this.reasoningEngineId}`;
    const response = await fetch(`https://${this.location}-aiplatform.googleapis.com/v1beta1/${parent}/memories:generate`, {
      method: "POST",
      headers: {authorization: `Bearer ${token}`, "content-type": "application/json"},
      body: JSON.stringify({
        directMemoriesSource: {directMemories: [{fact: `type=verified_incident_v1; cause=${memory.cause}; intervention=${memory.intervention}; outcome=${memory.outcome}`}]},
        scope: {factory_id: "factory-northstar", machine_id: run.incident.machineId, memory_class: "verified_incident_v1"}
      }),
      signal: AbortSignal.timeout(30_000)
    });
    const payload = await response.text();
    if (!response.ok) throw new Error(`Memory Bank promotion failed with HTTP ${response.status}: ${payload.slice(0, 300)}`);
    const operation = JSON.parse(payload) as {name?: string};
    if (!operation.name) throw new Error("Memory Bank accepted no long-running operation resource.");
  }
}

export class ShiftGuardEventPublisher {
  private readonly pubsub: PubSub;
  public constructor(projectId: string, private readonly topicName: string) {this.pubsub = new PubSub({projectId});}
  public async publish(type: string, runId: string, referenceId: string): Promise<string> {
    return this.pubsub.topic(this.topicName, {messageOrdering: true}).publishMessage({orderingKey: runId, json: {type, runId, referenceId, observedAt: new Date().toISOString()}});
  }
}

export class CloudTasksSimulationScheduler {
  private readonly client = new CloudTasksClient();
  public constructor(private readonly queuePath: string, private readonly callbackUrl: string, private readonly serviceAccountEmail: string) {}
  public async schedule(runId: string, tick: number, delaySeconds: number): Promise<string> {
    const [task] = await this.client.createTask({parent: this.queuePath, task: {
      scheduleTime: {seconds: Math.floor(Date.now() / 1000) + delaySeconds},
      httpRequest: {
        httpMethod: "POST",
        url: this.callbackUrl,
        oidcToken: {serviceAccountEmail: this.serviceAccountEmail},
        headers: {"content-type": "application/json"},
        body: Buffer.from(JSON.stringify({runId, tick})).toString("base64")
      }
    }});
    if (!task.name) throw new Error("Cloud Tasks created a task without a resource name.");
    return task.name;
  }

  public async scheduleRun(runId: string, delaySeconds = 0): Promise<string> {
    const [task] = await this.client.createTask({parent: this.queuePath, task: {
      scheduleTime: {seconds: Math.floor(Date.now() / 1000) + delaySeconds},
      httpRequest: {
        httpMethod: "POST",
        url: `${this.callbackUrl.replace(/\/$/, "")}/internal/scenario-runs/${encodeURIComponent(runId)}/start`,
        oidcToken: {serviceAccountEmail: this.serviceAccountEmail},
        headers: {"content-type": "application/json"},
        body: Buffer.from("{}").toString("base64")
      }
    }});
    if (!task.name) throw new Error("Cloud Tasks created a run task without a resource name.");
    return task.name;
  }
}

export class AuthenticatedOperationsClient {
  private readonly auth = new GoogleAuth();
  public constructor(private readonly baseUrl: string) {}

  private async post(path: string, body?: unknown): Promise<ScenarioRun> {
    const client = await this.auth.getIdTokenClient(this.baseUrl);
    const response = await client.request<ScenarioRun>({url: `${this.baseUrl}${path}`, method: "POST", data: body ?? {}});
    return response.data;
  }

  public approve(incidentId: string, actionId: string, approver: string): Promise<ScenarioRun> {
    return this.post(`/internal/incidents/${encodeURIComponent(incidentId)}/actions/${encodeURIComponent(actionId)}/approve`, {approver});
  }

  public reject(incidentId: string, actionId: string, reviewer: string): Promise<ScenarioRun> {
    return this.post(`/internal/incidents/${encodeURIComponent(incidentId)}/actions/${encodeURIComponent(actionId)}/reject`, {reviewer});
  }
}
