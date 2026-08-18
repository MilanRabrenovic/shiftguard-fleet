import {Firestore} from "@google-cloud/firestore";
import {CloudTasksClient} from "@google-cloud/tasks";
import {PubSub} from "@google-cloud/pubsub";
import {GoogleAuth} from "google-auth-library";
import type {ScenarioControl, ScenarioRun} from "@shadow-moc/contracts";
import type {RunListener, ScenarioRepository, ShiftGuardAgentExecutor, VerifiedMemorySink} from "@shadow-moc/domain";

export class FirestoreScenarioRepository implements ScenarioRepository {
  private readonly firestore: Firestore;
  public constructor(projectId: string, private readonly collection = "shiftguardScenarioRuns", databaseId = "shiftguard") {
    this.firestore = new Firestore({projectId, databaseId});
  }
  public async create(controls: ScenarioControl): Promise<ScenarioRun> {
    const ref = this.firestore.collection(this.collection).doc();
    const timestamp = new Date().toISOString();
    const run: ScenarioRun = {id: ref.id, status: "READY", mode: "LIVE", controls, createdAt: timestamp, updatedAt: timestamp, telemetry: [], incident: null, executions: [], audit: [], workOrders: [], memories: []};
    await ref.create(run); return run;
  }
  public async get(runId: string): Promise<ScenarioRun | null> {
    const snapshot = await this.firestore.collection(this.collection).doc(runId).get();
    return snapshot.exists ? snapshot.data() as ScenarioRun : null;
  }
  public async save(run: ScenarioRun): Promise<void> {
    run.updatedAt = new Date().toISOString();
    await this.firestore.collection(this.collection).doc(run.id).set(run, {merge: false});
  }
  public async reset(runId: string): Promise<ScenarioRun | null> {
    const current = await this.get(runId); if (!current) return null;
    const reset: ScenarioRun = {...current, status: "READY", updatedAt: new Date().toISOString(), telemetry: [], incident: null, executions: [], audit: [], workOrders: [], memories: []};
    await this.save(reset); return reset;
  }
  public async findByIncidentId(incidentId: string): Promise<ScenarioRun | null> {
    const snapshot = await this.firestore.collection(this.collection).where("incident.id", "==", incidentId).limit(1).get();
    return snapshot.empty ? null : snapshot.docs[0]!.data() as ScenarioRun;
  }
  public subscribe(runId: string, listener: RunListener): () => void {
    return this.firestore.collection(this.collection).doc(runId).onSnapshot((snapshot) => {if (snapshot.exists) listener(snapshot.data() as ScenarioRun);});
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

export class AgentRuntimeSpecialistExecutor implements ShiftGuardAgentExecutor {
  public readonly kind = "AGENT_RUNTIME" as const;
  private readonly auth = new GoogleAuth({scopes: ["https://www.googleapis.com/auth/cloud-platform"]});

  public constructor(
    private readonly projectId: string,
    private readonly location: string,
    private readonly reasoningEngineId: string
  ) {}

  public async execute(input: Parameters<ShiftGuardAgentExecutor["execute"]>[0]): Promise<string> {
    const incident = input.run.incident;
    if (!incident) throw new Error(`${input.label} cannot run before an incident exists.`);
    const task = input.agent === "process_investigator"
      ? "Delegate to Process Investigator. Use get_incident_evidence and report supporting and contradicting operational evidence."
      : input.agent === "recovery_planner"
        ? "Delegate to Recovery Planner. Read the current incident, simulate the available bounded options, and explain the best defensible option. Do not claim that policy has authorized or executed it."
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
    const readSummary = (streamPayload: string): string | undefined => {
      const texts: string[] = [];
      for (const event of parseStreamingEvents(streamPayload)) collectText(event, texts);
      return texts.at(-1)?.trim();
    };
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
    return summary.slice(0, 1200);
  }
}

export class AgentPlatformMemoryBank implements VerifiedMemorySink {
  public readonly kind = "MEMORY_BANK" as const;
  private readonly auth = new GoogleAuth({scopes: ["https://www.googleapis.com/auth/cloud-platform"]});

  public constructor(
    private readonly projectId: string,
    private readonly location: string,
    private readonly reasoningEngineId: string
  ) {}

  public async promote({run, memory}: Parameters<VerifiedMemorySink["promote"]>[0]): Promise<void> {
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
        directMemoriesSource: {directMemories: [{fact: `${memory.cause}. Verified intervention: ${memory.intervention}. ${memory.outcome}.`}]},
        scope: {factory_id: "factory-northstar", machine_id: run.incident.machineId}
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
