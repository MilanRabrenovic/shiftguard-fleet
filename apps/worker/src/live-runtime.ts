import {
  CloudStorageArtifactStore,
  GoogleChatNotificationDestination,
  ModelArmorPromptSafetyGuard,
  SpannerGraphRepository,
  SpannerInvestigationRepository,
  VertexAdkModelGateway
} from "@shadow-moc/google";
import {InvestigationWorker} from "./index.js";
import {NoopNotificationDestination} from "@shadow-moc/domain";

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required for the live worker.`);
  return value;
};

export const createLiveWorker = (): InvestigationWorker => {
  const projectId = required("GOOGLE_CLOUD_PROJECT");
  const instanceId = required("SHADOW_MOC_SPANNER_INSTANCE");
  const databaseId = required("SHADOW_MOC_SPANNER_DATABASE");
  const bucket = required("SHADOW_MOC_ARTIFACT_BUCKET");
  const modelArmorTemplate = process.env.SHADOW_MOC_MODEL_ARMOR_TEMPLATE?.trim();
  const model = new VertexAdkModelGateway(modelArmorTemplate
    ? new ModelArmorPromptSafetyGuard(modelArmorTemplate, process.env.SHADOW_MOC_MODEL_ARMOR_LOCATION ?? "us-central1")
    : undefined);
  const webhook = process.env.SHADOW_MOC_GOOGLE_CHAT_WEBHOOK?.trim();
  const notifications = webhook ? new GoogleChatNotificationDestination(webhook) : new NoopNotificationDestination();
  return new InvestigationWorker(
    new CloudStorageArtifactStore(bucket),
    new SpannerGraphRepository(projectId, instanceId, databaseId),
    new SpannerInvestigationRepository(projectId, instanceId, databaseId),
    model,
    notifications
  );
};
