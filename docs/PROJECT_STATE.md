# Shadow MOC - Project State

**Last updated:** 2026-08-13  
**Current phase:** P0 Live Evidence Lab is implemented and verified in credential-free recorded mode. Live Google Cloud adapters and infrastructure source are implemented but have not been provisioned, deployed, or verified. P1 Custom Sandbox remains disabled until the hosted P0 gates pass.

## Product

Shadow MOC detects when operational change makes previously approved evidence no longer applicable.

> Safety evidence should expire when the assumptions supporting it change.

It is review assistance. It does not predict accidents, diagnose equipment condition, calculate danger probability, or certify a configuration as safe.

## What now works locally

The public page exposes the Northstar baseline before any authentication. The Evidence Lab accepts unfamiliar pasted text and validated text, JSON, PDF, JPEG, PNG, and WebP artifacts. One unfamiliar note can yield multiple operational changes.

The runtime now performs:

```text
raw artifact
-> neutral event envelope
-> extraction and observations
-> graph-backed alias resolution
-> full occurredAt-based configuration reconstruction
-> immutable ConfigurationSnapshot
-> deterministic RunOutcome / FindingState
-> review case
-> untagged evidence recomputation
-> explicit human closure
```

The primary UI is a derived **Before -> Current Configuration** comparison. It also shows artifact provenance/checksum, occurred/observed time, late/correction/superseded badges, extracted facts, citations, graph path, deterministic rules, and executor-labelled trace steps.

Recorded mode is visibly and technically distinct from live mode. Its trace says `RECORDED`; it does not claim Gemini, Spanner, Pub/Sub, or Cloud Storage execution.

## Domain behavior

### Run outcomes

```text
NO_RELEVANT_CHANGE
FINDING_CREATED
MORE_INFORMATION_REQUIRED
PROCESSING_FAILED
```

A finding exists only when an operational change intersects or may intersect a configured assumption.

- A P-31 nameplate alone is retained as an observation and returns `NO_RELEVANT_CHANGE`; it creates no finding or case.
- `P-18 replaced by P-73` intersects the PHA-014 assumption but has unresolved identity; it returns `MORE_INFORMATION_REQUIRED` plus `UNDETERMINED` and a case.
- An unrelated unknown change returns `MORE_INFORMATION_REQUIRED` without a safety finding or case.

### Finding and case state

```text
FindingState: SUPPORTED | REVIEW_REQUIRED | CRITICAL_EVIDENCE_GAP | UNDETERMINED
CaseStatus:   OPEN | EVIDENCE_REQUESTED | EVIDENCE_RECEIVED |
              AWAITING_HUMAN_APPROVAL | CLOSED
```

Gemini/recorded extraction may supply facts and explanations. Deterministic policy alone owns `RunOutcome`, `FindingState`, coverage, and policy rule IDs. Evidence can move a case to `AWAITING_HUMAN_APPROVAL`; only an explicit human approval can close it.

### Temporal model

The neutral envelope contains:

```text
eventId, tenantId, runId, artifactUri, mimeType, sourceSystem,
occurredAt, observedAt, idempotencyKey, supersedesEventId?
```

`observedAt` is server-stamped. Configuration reconstruction ignores Pub/Sub arrival order, excludes superseded events, selects facts by `occurredAt`, collapses identical same-time facts, and treats conflicting same-time facts as contradictory. Every processed event produces a new immutable snapshot; every policy recomputation that needs a safety conclusion produces a new immutable finding revision.

## Demo integrity

The guided button reads raw fixtures and calls the same `EventIngestionService` as manual submissions. It does not send scenario labels or expected results. Forbidden runtime fields remain:

```text
scenarioType, expectedFinding, expectedSeverity, dangerous,
missingMoc, resolvesCase, expectedPolicyRule
```

Expected outcomes remain only in `evals/`. Production Dockerfiles do not copy `evals/` or `output/`.

## Implementation status

| Area | Status | Notes |
| --- | --- | --- |
| Public Northstar exploration | Complete locally | No code wall before the product explanation/baseline. |
| Evidence Lab text/JSON/PDF/image upload | Complete locally | Magic bytes, MIME/extension agreement, PDF structure/page count, safe image dimensions, 4 MB/artifact, 5 artifacts and 20 MB/run. |
| Run outcomes and temporal snapshots | Complete | Includes delayed delivery, rollback, correction, supersession, duplicate collapse, and contradiction abstention. |
| Multi-change extraction | Complete | Recorded extractor and live Gemini contract both return zero-to-many changes plus observations. |
| Alias resolution | Complete | Tenant-scoped alias rows in the Spanner schema; equivalent in-memory records locally. |
| Before/current UI | Complete | Derived from persisted facts, not model prose. |
| Evidence upload and human closure | Complete locally | Text/PDF/image evidence uses normal ingestion; closed case remains visible. |
| Judge sessions and isolation | Implemented | Constant-time code check, signed 24-hour HttpOnly/SameSite cookie, same-origin mutation checks, ownership checks, login/upload rate limits, and three-running-investigation limit. Live secrets are injected from Secret Manager in Terraform. |
| P0 tests | Verified locally | 50 Vitest tests pass; `npm run verify` passes typecheck/test/build. |
| Browser winning-scenario test | Verified locally | Playwright in installed Google Chrome covers unfamiliar judge text, derived before/current state, evidence recomputation, and explicit human closure. |
| Recorded challenge evaluation | Verified locally | Balanced 36-case report passes 36/36. This is not a live Gemini score. |
| Genuine multimodal challenge inputs | Added and validated | Two rendered PDFs and one PNG under `output/`; never copied into production images or recorded responses. |
| Live Cloud adapters | Source complete, unverified | ADK/Vertex extraction, Storage, run-key-ordered Pub/Sub delivery, Spanner Graph/state, OIDC worker, and Cloud Logging-compatible Fastify logs are wired. No live fallback exists. |
| Terraform | Updated, unverified | Includes migration 003, Secret Manager injection, public API/private worker IAM, and one-day Storage lifecycle. Terraform is unavailable locally, so format/validate/plan were not run. |
| P1 Custom Sandbox | Hidden/incomplete | Draft graph CRUD and human activation safeguards exist, but baseline-artifact graph drafting and sandbox-specific run execution are not release-ready. Flag remains false. |
| 24-hour record cleanup | Incomplete | Sessions/runs expire for access and Storage has a one-day lifecycle. A scheduled durable Spanner record cleanup job is still required before public live release. |
| Hosted release gates | Not run | No project ID or cloud-creation approval was supplied. Ten-run, unseen-live-input, p95, redelivery, and Spanner integration gates remain. |

## Verification record

Verified on 2026-08-13 in the local environment:

```text
npm run verify
  TypeScript passed
  50 Vitest tests passed
  Vite production build passed

npm run evals
  36/36 balanced recorded cases passed

npm run test:e2e
  1/1 Playwright winning-scenario journey passed in Google Chrome

Browser end-to-end
  unfamiliar two-change note -> CRITICAL_EVIDENCE_GAP
  untagged engineering evidence -> SUPPORTED / AWAITING_HUMAN_APPROVAL
  human approval -> CLOSED and remains visible
  recorded trace labels verified honest
```

The host default Node is 20.19.5 even though the project requires Node 24.13+. The bundled Node 24.19 binary passes the doctor version checks, but its ARM architecture does not match the already-installed x64 native dependencies. The full local suite therefore ran on the host Node 20; the Dockerfiles pin Node 24.14.0. Reinstall dependencies under Node 24 before release verification.

`npm audit --omit=dev` still reports transitive advisories inside current Google ADK/Cloud dependency trees, including ADK's unused SQLite/node-gyp chain. Directly reachable static-server and image-parser advisories were removed. Do not use `npm audit fix --force`; it proposes breaking Google package downgrades. Re-audit against updated Google packages before deployment.

## Cloud stop point and remaining live gates

No bootstrap, Terraform apply, seed, deployment, or cloud mutation was run. Continue only after the user supplies the exact billing-enabled project ID and explicitly approves cloud creation.

Before calling P0 hosted-ready:

1. Install Terraform and Google Cloud CLI; run `npm run doctor -- --live`, Terraform format/validate/plan, and review the plan.
2. Create the two required Secret Manager secrets without putting secret values in Terraform state.
3. Bootstrap/retain `shadow-moc-free`, apply migrations 001-003, deploy both images, and seed Northstar.
4. Verify real multimodal Gemini extraction, Spanner Graph paths/aliases, Storage citations, Pub/Sub OIDC/redelivery, and immutable Spanner state.
5. Implement and verify scheduled deletion of expired Spanner guest records.
6. Run ten hosted Northstar journeys, two unseen challenge documents, arrival-order tests, citation checks, duplicate-state checks, and p95 <45 seconds.
7. Only after those pass, decide whether to complete and expose P1 Custom Sandbox.

## Code map

| Location | Responsibility |
| --- | --- |
| `packages/contracts` | Strict shared schemas for artifacts, changes, snapshots, run outcomes, findings, sessions, and sandboxes. |
| `packages/domain` | Ingestion, temporal reconstruction, generic predicates, deterministic policy, and state transitions. |
| `packages/local` | Credential-free recorded adapters and graph-backed aliases. |
| `packages/google` | Storage, Pub/Sub, Spanner/Graph, Model Armor, Chat, and ADK/Vertex adapters. |
| `apps/worker` | Shared investigation workflow and private Pub/Sub receiver. |
| `apps/web-api` | Public/live API, judge sessions, upload validation, runtimes, and React Evidence Lab. |
| `infra/migrations` | Versioned Spanner schema including Live Evidence Lab records. |
| `infra/terraform` | Existing-free-instance deployment source; never manages the free instance. |
| `evals` | Expected recorded outcomes only. |
| `output` | Post-freeze manual multimodal live-challenge inputs; excluded from images. |

## Handoff log

- **2026-08-12 - Initial P0 implementation:** Added workspace, contracts, deterministic policy, recorded adapters, UI, fixtures, integrity tests, Docker/Compose, cloud scaffolding, and handoff docs.
- **2026-08-12 - Durable/live source milestone:** Added Spanner persistence, private Pub/Sub worker, OIDC/IAM Terraform, Cloud Build, Northstar seed, Model Armor/Chat options, and 12/24/36 recorded benchmarks. No cloud execution.
- **2026-08-13 - Live Evidence Lab implementation:** Added run outcomes, temporal event/supersession model, configuration snapshots, multi-change/observation contracts, graph-backed aliases, PDF/image validation, judge sessions/ownership/quotas, public baseline, the Before -> Current UI, honest executor trace labels, multimodal case evidence, and hidden human-reviewed sandbox drafts. Added temporal/security/challenge tests; verified 50 Vitest tests, 36/36 recorded evals, the Playwright winning journey, and a local unfamiliar-input API smoke test. Updated Terraform for migration 003, per-run Pub/Sub ordering, and Secret Manager injection. Added and visually verified two genuine challenge PDFs plus one PNG. Cloud, Docker, and Terraform remained unexecuted.
- **2026-08-13 - Graph stability and readability:** Stopped completed-run polling so React Flow is not repeatedly remounted, made the Northstar dependency chain fit inside its panel, and replaced clipped SVG relationship text with centered HTML labels. Browser verification confirmed a stable viewport and readable relationship labels.
- **2026-08-13 - Plain-language judge view:** Kept operational asset tags while changing the judge-facing wording to explain their role. The graph is now titled `Evidence relationship path`, shows readable relationship verbs, and presents Spanner Graph only as technical supporting detail. Main cards and tables now use `approved before`, `current reality`, `evidence status`, and `human review` language.
- **2026-08-13 - Accumulated-drift storytelling:** Reframed the public copy and demo script around the product’s central workflow: one routine change, then another, can make the approved evidence stop describing the combined current setup. The Evidence Lab now makes continued submission explicit with `Add to this run` and a current event count; `New run` remains the intentional boundary for a separate investigation.
