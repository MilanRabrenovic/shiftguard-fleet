import {describe, expect, it} from "vitest";
import {decodePubSubEnvelope} from "../../apps/worker/src/pubsub.js";

const envelope = {
  eventId: "evt_123",
  tenantId: "northstar",
  runId: "guest-123",
  artifactUri: "gs://shadow-moc-artifacts/northstar/guest-123/artifact.txt",
  mimeType: "text/plain",
  sourceSystem: "cmms",
  occurredAt: "2026-08-12T08:15:00.000Z",
  observedAt: "2026-08-12T08:15:01.000Z",
  idempotencyKey: "guest-123:maintenance"
};

const push = (payload: unknown) => ({
  subscription: "projects/demo/subscriptions/shadow-moc-worker-push",
  message: {messageId: "message-1", data: Buffer.from(JSON.stringify(payload)).toString("base64")}
});

describe("private Pub/Sub worker boundary", () => {
  it("accepts a standard push wrapper containing only a neutral event envelope", () => {
    expect(decodePubSubEnvelope(push(envelope))).toEqual(envelope);
  });

  it("rejects expected-outcome metadata before it reaches the worker", () => {
    expect(() => decodePubSubEnvelope(push({...envelope, expectedFinding: "CRITICAL_EVIDENCE_GAP"}))).toThrow();
  });

  it("rejects malformed push wrappers", () => {
    expect(() => decodePubSubEnvelope({message: {data: "not-an-envelope"}})).toThrow();
  });
});
