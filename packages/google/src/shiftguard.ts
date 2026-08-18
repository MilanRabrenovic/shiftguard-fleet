import {Firestore} from "@google-cloud/firestore";
import {CloudTasksClient} from "@google-cloud/tasks";
import {PubSub} from "@google-cloud/pubsub";
import type {ScenarioControl, ScenarioRun} from "@shadow-moc/contracts";
import type {RunListener, ScenarioRepository} from "@shadow-moc/domain";

export class FirestoreScenarioRepository implements ScenarioRepository {
  private readonly firestore: Firestore;
  public constructor(projectId: string, private readonly collection = "shiftguardScenarioRuns") {
    this.firestore = new Firestore({projectId});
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
}
