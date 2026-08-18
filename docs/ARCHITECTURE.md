# Shadow MOC architecture

Shadow MOC detects when documented evidence no longer covers the operational configuration. It does not predict accidents, diagnose equipment, assess machine safety, or close cases automatically.

## Trust boundary

```text
untrusted artifact
-> model extracts cited facts
-> deterministic resolver canonicalizes graph-backed identities
-> deterministic temporal engine reconstructs current configuration
-> deterministic policy selects RunOutcome / FindingState
-> model explains locked facts
-> human approves closure
```

The model cannot change configuration snapshots, coverage, rule IDs, or state. Extraction/entity confidence is not a danger score. Live model output is schema-validated before it can reach deterministic code.

## Run outcome versus safety finding

`RunOutcome` describes processing even when there should be no safety finding:

```text
NO_RELEVANT_CHANGE | FINDING_CREATED |
MORE_INFORMATION_REQUIRED | PROCESSING_FAILED
```

`FindingState` exists only when a change intersects or may intersect a known assumption:

```text
SUPPORTED | REVIEW_REQUIRED | CRITICAL_EVIDENCE_GAP | UNDETERMINED
```

This prevents a nameplate-only upload from becoming a false safety alert while still allowing an unresolved replacement of a known pump to create an `UNDETERMINED` review case.

## Temporal configuration reconstruction

Clients provide `occurredAt`; the server stamps `observedAt`. Plant reality is reconstructed from operational time, not API/Pub/Sub arrival order.

For each event the worker reloads the run, validates same-run supersession, excludes superseded facts, groups facts by subject/property, selects the latest `occurredAt`, collapses identical facts, and records same-time conflicts as contradictions. It persists a new immutable `ConfigurationSnapshot` containing baseline facts, current facts, deltas, citations, superseded events, contradictions, affected assumptions, and coverage. Live messages use `runId` as their Pub/Sub ordering key so only one recomputation for a run is in flight at a time; that is a race-control mechanism, not the source of temporal truth.

Correction and rollback are different:

- A correction points to an incorrect event using neutral `supersedesEventId`.
- A rollback is a later operational fact that restores a previous/baseline value.

## Agent workflow

1. **Artifact Interpreter** - recorded extractor locally; ADK + Gemini 3.5 Flash-Lite live. Produces zero-to-many changes and observations with typed citations.
2. **Entity Resolver** - exact IDs and aliases are looked up in tenant-scoped graph records. Unmapped identity is preserved as uncertainty.
3. **Impact Investigator** - recorded bounded narrator locally; ADK + Gemini 3.6 Flash live. It may use graph/evidence/MOC context but cannot select state.
4. **Deterministic Drift Policy** - evaluates generic `EQUALS` and `ONE_OF` assumption predicates against the persisted snapshot. It solely owns run outcome, finding state, coverage, and policy rules.
5. **Case Composer** - explains locked inputs and missing evidence. Evidence creates a new revision; it never closes a case.

## Public and authenticated surfaces

Public, read-only:

- `GET /api/v1/public/northstar`
- `GET /api/v1/public/status`
- baseline source retrieval
- product page and architecture explanation

Code-gated in live mode:

- create/inspect runs
- upload artifacts or evidence
- inspect non-baseline artifacts/cases
- approve closure
- Custom Sandbox draft routes when explicitly enabled

Judge access uses a constant-time code comparison and signed 24-hour `Secure`, `HttpOnly`, `SameSite=Strict` cookie. Run ownership is checked on every protected read/write. Mutation requests are same-origin only. Login and processing endpoints are rate-limited, and a session is limited to three active investigations.

## Multimodal boundary

Accepted kinds are text/Markdown/JSON, structurally valid PDF, and JPEG/PNG/WebP document images. The API enforces extension/MIME agreement, magic bytes, safe filename, UTF-8/JSON validity, PDF EOF/page count, bounded image dimensions, 4 MB per artifact, five artifacts and 20 MB per run.

Images may establish text, diagram, document, or nameplate facts. They cannot produce equipment-condition or failure diagnosis.

## Deployment modes

### Recorded

In-memory artifacts/queue/state/graph plus deterministic recorded extraction. It is credential-free, reproducible, and visibly labelled. Trace executors are `RECORDED` or `DETERMINISTIC`; recorded mode never pretends to call Google services.

### Live

```text
Public Cloud Run web/API
  -> Cloud Storage raw artifact
  -> Spanner idempotency/event ledger
  -> Pub/Sub neutral envelope
  -> OIDC-authenticated private Cloud Run worker
  -> ADK/Gemini multimodal extraction
  -> Spanner alias lookup + Spanner Graph traversal
  -> temporal snapshot + deterministic policy
  -> immutable finding revision + review case
```

Live mode has no recorded fallback. Missing cloud configuration, Model Armor failure when configured, invalid Gemini output, or service errors fail explicitly.

## Evidence and case state machines

```text
CRITICAL_EVIDENCE_GAP
-> ordinary engineering evidence uploaded
-> new snapshot/revision: SUPPORTED
-> case: AWAITING_HUMAN_APPROVAL
-> explicit human approval
-> CLOSED
```

The latest closed case remains in the run read model. A later operational event may open a new case; it cannot mutate the closed revision history.

## Demo integrity

Guided and manual bytes both call `EventIngestionService`. Guided endpoints may choose raw fixture ordering only. They cannot place scenario labels, expected states, danger flags, missing-MOC hints, or resolution hints in envelopes, prompts, graph inputs, or policy inputs.

Expected outcomes live only under `evals/`. Docker images copy application packages and runtime fixtures but not `evals/` or post-freeze `output/` challenge documents.

## Custom Sandbox boundary

P1 graph drafts are session-owned and remain `DRAFT` until a human edits/reviews and explicitly activates them. Activation requires at least one asset and cited predicate. Gemini cannot activate trusted relationships. This route is hidden by default because baseline-artifact graph drafting and sandbox-specific processing are not yet release-ready.

## Retention and known deployment gap

Judge sessions/runs expire after 24 hours and Cloud Storage is configured with a one-day lifecycle. A scheduled cleanup of expired Spanner guest records is not yet implemented; this is a live-release blocker recorded in [PROJECT_STATE.md](PROJECT_STATE.md).

Direct graph traversal remains the only Northstar retrieval mechanism. Semantic embeddings stay out of P0 until a measured evidence-coverage gap justifies them.
