import {z} from "zod";

export * from "./shiftguard.js";

export const findingStates = [
  "SUPPORTED",
  "REVIEW_REQUIRED",
  "CRITICAL_EVIDENCE_GAP",
  "UNDETERMINED"
] as const;
export const runOutcomes = [
  "NO_RELEVANT_CHANGE",
  "FINDING_CREATED",
  "MORE_INFORMATION_REQUIRED",
  "PROCESSING_FAILED"
] as const;
export const caseStatuses = [
  "OPEN",
  "EVIDENCE_REQUESTED",
  "EVIDENCE_RECEIVED",
  "AWAITING_HUMAN_APPROVAL",
  "CLOSED"
] as const;
export const investigationStepStatuses = ["PENDING", "RUNNING", "COMPLETE", "FAILED"] as const;
export const artifactPurposes = ["BASELINE", "OPERATIONAL_CHANGE", "ENGINEERING_EVIDENCE"] as const;
export const artifactContentKinds = ["TEXT", "PDF", "IMAGE"] as const;
export const sandboxStatuses = ["DRAFT", "ACTIVE", "EXPIRED"] as const;
export const coverageStatuses = [
  "MATCHES_CURRENT_CONFIGURATION",
  "STALE",
  "COVERED_BY_MOC",
  "MISSING",
  "UNKNOWN"
] as const;
export const predicateOperators = ["EQUALS", "ONE_OF"] as const;

export type FindingState = (typeof findingStates)[number];
export type RunOutcome = (typeof runOutcomes)[number];
export type CaseStatus = (typeof caseStatuses)[number];
export type ArtifactPurpose = (typeof artifactPurposes)[number];
export type ArtifactContentKind = (typeof artifactContentKinds)[number];
export type SandboxStatus = (typeof sandboxStatuses)[number];

export const citationLocationSchema = z.discriminatedUnion("type", [
  z.object({type: z.literal("TEXT_LINES"), startLine: z.number().int().positive(), endLine: z.number().int().positive()}),
  z.object({type: z.literal("JSON_POINTER"), pointer: z.string().min(1)}),
  z.object({type: z.literal("PDF_PAGE"), page: z.number().int().positive()}),
  z.object({
    type: z.literal("IMAGE_REGION"),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1)
  }),
  z.object({type: z.literal("WHOLE_ARTIFACT")})
]);
export type CitationLocation = z.infer<typeof citationLocationSchema>;

export const evidenceReferenceSchema = z.object({
  artifactId: z.string().min(1),
  /** Human-readable location retained for the UI and existing integrations. */
  location: z.string().min(1),
  sourceLocation: citationLocationSchema.optional(),
  excerpt: z.string().min(1),
  checksum: z.string().min(1),
  version: z.string().optional(),
  effectiveDate: z.string().optional()
});
export type EvidenceReference = z.infer<typeof evidenceReferenceSchema>;

export const rawEventEnvelopeSchema = z.object({
  eventId: z.string().min(1),
  tenantId: z.string().min(1),
  runId: z.string().min(1),
  artifactUri: z.string().min(1),
  mimeType: z.string().min(1),
  sourceSystem: z.string().min(1),
  occurredAt: z.string().datetime(),
  /** Server-stamped receipt time. It is never accepted from public clients. */
  observedAt: z.string().datetime(),
  idempotencyKey: z.string().min(1),
  supersedesEventId: z.string().min(1).optional()
}).strict();
export type RawEventEnvelope = z.infer<typeof rawEventEnvelopeSchema>;

export const pubSubPushRequestSchema = z.object({
  message: z.object({
    data: z.string().min(1),
    messageId: z.string().min(1),
    publishTime: z.string().datetime().optional(),
    attributes: z.record(z.string(), z.string()).optional()
  }).passthrough(),
  subscription: z.string().min(1)
}).strict();
export type PubSubPushRequest = z.infer<typeof pubSubPushRequestSchema>;

export const entityResolutionSchema = z.object({
  rawMention: z.string().min(1),
  normalizedMention: z.string().min(1),
  resolvedAssetId: z.string().min(1).nullable(),
  method: z.enum(["EXACT_TAG", "ALIAS", "UNRESOLVED"]),
  confidence: z.number().min(0).max(1)
});
export type EntityResolution = z.infer<typeof entityResolutionSchema>;

export const configurationFactSchema = z.object({
  factId: z.string().min(1),
  eventId: z.string().min(1),
  subjectId: z.string().min(1),
  property: z.string().min(1),
  value: z.string(),
  previousValue: z.string().optional(),
  unit: z.string().optional(),
  occurredAt: z.string().datetime(),
  observedAt: z.string().datetime(),
  citation: evidenceReferenceSchema
});
export type ConfigurationFact = z.infer<typeof configurationFactSchema>;

export const assumptionPredicateSchema = z.object({
  predicateId: z.string().min(1),
  subjectId: z.string().min(1),
  property: z.string().min(1),
  operator: z.enum(predicateOperators),
  expectedValues: z.array(z.string()).min(1),
  citation: evidenceReferenceSchema
});
export type AssumptionPredicate = z.infer<typeof assumptionPredicateSchema>;

export const changeKinds = [
  "EQUIPMENT_SUBSTITUTION",
  "CONTROL_SETPOINT",
  "PROCUREMENT_DOCUMENT",
  "ENGINEERING_REVIEW",
  "ASSET_OBSERVATION",
  "UNKNOWN"
] as const;
export const operationalChangeSchema = z.object({
  changeId: z.string().min(1),
  eventId: z.string().min(1),
  kind: z.enum(changeKinds),
  assetIds: z.array(z.string()).min(1),
  before: z.record(z.string(), z.string()).default({}),
  after: z.record(z.string(), z.string()).default({}),
  temporary: z.boolean().nullable(),
  occurredAt: z.string().datetime(),
  observedAt: z.string().datetime(),
  citations: z.array(evidenceReferenceSchema).min(1),
  facts: z.array(configurationFactSchema).default([]),
  entityResolutions: z.array(entityResolutionSchema).default([]),
  extractionConfidence: z.number().min(0).max(1),
  unresolvedMentions: z.array(z.string()).default([])
});
export type OperationalChange = z.infer<typeof operationalChangeSchema>;

export const informationalObservationSchema = z.object({
  observationId: z.string().min(1),
  eventId: z.string().min(1),
  subjectIds: z.array(z.string()),
  summary: z.string().min(1),
  properties: z.record(z.string(), z.string()).default({}),
  citations: z.array(evidenceReferenceSchema).min(1),
  extractionConfidence: z.number().min(0).max(1)
});
export type InformationalObservation = z.infer<typeof informationalObservationSchema>;

export const modelExtractionResultSchema = z.object({
  changes: z.array(operationalChangeSchema),
  observations: z.array(informationalObservationSchema)
});
export type ModelExtractionResult = z.infer<typeof modelExtractionResultSchema>;

export const investigationStepSchema = z.object({
  id: z.string().min(1),
  investigationId: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(investigationStepStatuses),
  detail: z.string().min(1),
  occurredAt: z.string().datetime(),
  executor: z.enum(["GEMINI", "DETERMINISTIC", "GOOGLE_CLOUD", "RECORDED"]).default("DETERMINISTIC"),
  model: z.string().nullable().default(null),
  inputArtifactIds: z.array(z.string()).default([]),
  outputSummary: z.string().nullable().default(null)
});
export type InvestigationStep = z.infer<typeof investigationStepSchema>;

export const dependencyPathSchema = z.object({
  assumptionId: z.string().min(1),
  nodes: z.array(z.string()).min(2),
  edges: z.array(z.string()).min(1)
});
export type DependencyPath = z.infer<typeof dependencyPathSchema>;

export const configurationDeltaSchema = z.object({
  subjectId: z.string().min(1),
  property: z.string().min(1),
  baselineValue: z.string().nullable(),
  currentValue: z.string().nullable(),
  eventId: z.string().nullable(),
  occurredAt: z.string().datetime().nullable(),
  observedAt: z.string().datetime().nullable(),
  citation: evidenceReferenceSchema.nullable(),
  affectedAssumptionIds: z.array(z.string()),
  coverage: z.enum(coverageStatuses)
});
export type ConfigurationDelta = z.infer<typeof configurationDeltaSchema>;

export const configurationSnapshotSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  runId: z.string().min(1),
  createdAt: z.string().datetime(),
  asOfOccurredAt: z.string().datetime().nullable(),
  baselineFacts: z.array(configurationFactSchema),
  currentFacts: z.array(configurationFactSchema),
  deltas: z.array(configurationDeltaSchema),
  supersededEventIds: z.array(z.string()),
  contradictions: z.array(z.object({
    subjectId: z.string().min(1),
    property: z.string().min(1),
    eventIds: z.array(z.string()).min(2),
    values: z.array(z.string()).min(2)
  })),
  affectedAssumptionIds: z.array(z.string()),
  coverage: z.enum(coverageStatuses)
});
export type ConfigurationSnapshot = z.infer<typeof configurationSnapshotSchema>;

export const findingRevisionSchema = z.object({
  id: z.string().min(1),
  investigationId: z.string().min(1),
  caseId: z.string().min(1).nullable(),
  snapshotId: z.string().min(1).nullable().default(null),
  state: z.enum(findingStates),
  assumptionId: z.string().nullable(),
  changedEntityIds: z.array(z.string()),
  dependencyPath: dependencyPathSchema.nullable(),
  supportingEvidence: z.array(evidenceReferenceSchema),
  missingEvidence: z.array(z.string()),
  policyRuleIds: z.array(z.string()),
  explanation: z.string().min(1),
  createdAt: z.string().datetime()
});
export type FindingRevision = z.infer<typeof findingRevisionSchema>;

export const reviewCaseSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  runId: z.string().min(1),
  status: z.enum(caseStatuses),
  currentFindingId: z.string().min(1),
  owner: z.string().nullable(),
  evidenceRequest: z.array(z.string()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  approvedBy: z.string().nullable()
});
export type ReviewCase = z.infer<typeof reviewCaseSchema>;

export const artifactSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  runId: z.string().min(1),
  uri: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  checksum: z.string().min(1),
  contentKind: z.enum(artifactContentKinds),
  purpose: z.enum(artifactPurposes),
  byteSize: z.number().int().nonnegative(),
  text: z.string().optional(),
  contentBase64: z.string().optional(),
  sourceSystem: z.string().min(1),
  occurredAt: z.string().datetime(),
  uploadedAt: z.string().datetime(),
  provenance: z.enum(["BUNDLED_SAMPLE", "JUDGE_SUPPLIED"]).default("JUDGE_SUPPLIED")
});
export type Artifact = z.infer<typeof artifactSchema>;

export const investigationSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  runId: z.string().min(1),
  eventIds: z.array(z.string()).min(1),
  status: z.enum(["QUEUED", "RUNNING", "COMPLETE", "FAILED"]),
  runOutcome: z.enum(runOutcomes).nullable().default(null),
  findingId: z.string().nullable(),
  snapshotId: z.string().nullable().default(null),
  caseId: z.string().nullable(),
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable()
});
export type Investigation = z.infer<typeof investigationSchema>;

export const createEventRequestSchema = z.object({
  tenantId: z.string().min(1).default("northstar"),
  runId: z.string().min(1).default("guest"),
  sourceSystem: z.string().min(1),
  occurredAt: z.string().datetime(),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  text: z.string().min(1).optional(),
  contentBase64: z.string().min(1).optional(),
  purpose: z.enum(artifactPurposes).default("OPERATIONAL_CHANGE"),
  supersedesEventId: z.string().min(1).optional(),
  idempotencyKey: z.string().min(1)
}).strict().refine((value) => Boolean(value.text) !== Boolean(value.contentBase64), {
  message: "Exactly one of text or contentBase64 is required."
});
type ParsedCreateEventRequest = z.infer<typeof createEventRequestSchema>;
export type CreateEventRequest = Omit<ParsedCreateEventRequest, "purpose"> & {purpose?: ArtifactPurpose};

export const createEvidenceRequestSchema = z.object({
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  text: z.string().min(1).optional(),
  contentBase64: z.string().min(1).optional(),
  occurredAt: z.string().datetime().optional(),
  supersedesEventId: z.string().min(1).optional(),
  idempotencyKey: z.string().min(1),
  sourceSystem: z.string().min(1).default("engineering")
}).strict().refine((value) => Boolean(value.text) !== Boolean(value.contentBase64), {
  message: "Exactly one of text or contentBase64 is required."
});
type ParsedCreateEvidenceRequest = z.infer<typeof createEvidenceRequestSchema>;
export type CreateEvidenceRequest = Omit<ParsedCreateEvidenceRequest, "sourceSystem"> & {sourceSystem?: string};

export const createRunRequestSchema = z.object({tenantId: z.literal("northstar").default("northstar")}).strict();
export const judgeSessionRequestSchema = z.object({code: z.string().min(1).max(256)}).strict();

export const sandboxSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  name: z.string().min(1),
  status: z.enum(sandboxStatuses),
  draftGraph: z.object({
    assets: z.array(z.object({id: z.string().min(1), displayName: z.string().min(1), aliases: z.array(z.string())})),
    predicates: z.array(assumptionPredicateSchema)
  }),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  activatedAt: z.string().datetime().nullable()
});
export type Sandbox = z.infer<typeof sandboxSchema>;

// The demo endpoint is deliberately defined with no scenario information in its body.
export const demoRunRequestSchema = z.object({runId: z.string().min(1).optional()}).strict();
