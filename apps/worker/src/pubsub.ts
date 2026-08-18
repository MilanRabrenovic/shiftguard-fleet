import {pubSubPushRequestSchema, rawEventEnvelopeSchema, type RawEventEnvelope} from "@shadow-moc/contracts";

/** Decode and validate only the standard Pub/Sub push wrapper plus our neutral event envelope. */
export const decodePubSubEnvelope = (body: unknown): RawEventEnvelope => {
  const push = pubSubPushRequestSchema.parse(body);
  const decoded = Buffer.from(push.message.data, "base64").toString("utf8");
  return rawEventEnvelopeSchema.parse(JSON.parse(decoded));
};
