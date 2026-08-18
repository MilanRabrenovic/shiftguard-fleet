import Fastify from "fastify";
import {createLiveWorker} from "./live-runtime.js";
import {decodePubSubEnvelope} from "./pubsub.js";

const app = Fastify({logger: true});
const worker = createLiveWorker();

app.get("/healthz", async () => ({status: "ok"}));
app.get("/readyz", async () => ({status: "ready", mode: "live", delivery: "cloud-run-oidc-push"}));

/**
 * Cloud Run verifies the Pub/Sub OIDC token before this container receives the
 * request. Terraform grants `roles/run.invoker` solely to the push identity.
 */
app.post("/internal/pubsub/investigations", async (request, reply) => {
  let envelope;
  try {
    envelope = decodePubSubEnvelope(request.body);
  } catch {
    return reply.code(400).send({error: "Invalid Pub/Sub push envelope or event payload."});
  }
  await worker.process(envelope);
  return reply.code(204).send();
});

const port = Number.parseInt(process.env.PORT ?? "8080", 10);
await app.listen({host: "0.0.0.0", port});
