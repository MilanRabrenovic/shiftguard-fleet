# ShiftGuard Fleet — Architecture

## Trust boundary

```text
synthetic telemetry
→ deterministic correlated-drift detector
→ durable incident
→ ADK Coordinator delegates judgment work
→ specialists return structured evidence/plans
→ deterministic gateway validates identity/state/envelope/risk/idempotency
→ digital-twin mutation
→ independent telemetry verification
→ deterministic resolution
→ verified memory promotion
```

Gemini cannot authorize actions, mutate state, mark recovery, close incidents or write trusted memory directly.

## Deployment topology

```text
React dashboard → Fastify Web/API → Firestore
                                 ↑
Private Operations service ← Pub/Sub / Cloud Tasks
        ↑ governed tools
Python ADK fleet on Agent Runtime
        ↕
Gemini / Memory Bank / Registry / Identity / Gateway / Model Armor / Observability
```

Recorded mode uses `InMemoryScenarioRepository`, the same deterministic simulator/policy, and recorded specialist decisions. Its executor labels are `RECORDED` or `DETERMINISTIC`.

Live mode must use the Python ADK fleet and managed services without a recorded fallback. Missing configuration fails closed.

## Command-center projection

The React command center is a read model over persisted scenario state and SSE updates; it never advances the workflow itself. The Incident Lab only selects raw simulator disturbances and timing before a run starts. Factory health, M-04 status, telemetry charts, agent progress, policy results, verification history, work orders and trusted memory are all derived from the returned run state. Closing the drawer or browser therefore cannot change the incident outcome.

Factory-flow animation is also a projection of persisted state. Healthy and verified states animate transform-only connector particles; warning states slow and recolor them; an active incident stops the two connectors adjacent to M-04; verified load transfer highlights the rerouted Line A flow. Connector geometry remains mounted across telemetry updates to prevent graph blinking, and `prefers-reduced-motion` disables motion without hiding state.

Preset controls cover cooling degradation, sensor conflict, flow restriction, pump leakage and valve lag. The custom composer combines bounded cooling loss, flow restriction, pump leakage, valve delay, load increase and temperature-sensor bias with separate process and sensor onset steps. Those values generate telemetry; deterministic assessment then classifies the measured pattern. Scenario identifiers are never exposed as evidence, hypotheses or expected outcomes. A run below the detector envelope produces no incident and no action.

The digital twin maintains a separate physical ground truth derived from those raw numeric disturbances. Action effectiveness is evaluated against that ground truth, not against the Investigator's selected hypothesis. Therefore a wrong plan can change telemetry without curing the real disturbance; the Verifier will observe failure or partial stabilization and force replanning/escalation.

## Governed Operations boundary

The private Operations service exposes four narrow tool endpoints: incident evidence, non-mutating intervention simulation, policy-gated action requests and deterministic verification windows. The Agent Runtime service account must pass Cloud Run IAM before a request reaches the application. The application then enforces the declared specialist role, incident/run ownership, expected incident version, action envelope, risk, idempotency and recovery-attempt limit.

An authorized action appends a variable-length settling window produced by the deterministic digital-twin action model. Cooling, flow, leakage and valve faults have different compatible interventions and settling behavior. Verification combines common operating-envelope checks, fault-specific checks and a stable/improving trend. `PARTIAL` explicitly means improved but not recovered, and cannot resolve an incident or create trusted memory.

High-risk options are persisted as `PROPOSED` and place the run in `AWAITING_APPROVAL`. No simulator mutation occurs while pending. Approval changes the state, reruns deterministic policy with the current version and identity, then executes and verifies; rejection records the decision and escalates. A verified safe shutdown is shown as a stopped line, not as normal production recovery.

The live Operations service invokes the real Agent Runtime resource and never falls back to recorded output. Runtime is deployed with the official Vertex `AdkApp` wrapper so managed sessions, Memory Bank and tracing use the supported runtime contract. It is bound to two persistent Gateways simultaneously. `shiftguard-egress` governs the registered private Operations and required Google API destinations; its Model Armor matcher is restricted to documented supported egress API paths and no longer intercepts native Vertex `generateContent`. IAP authorization is enforced: the Runtime identity receives endpoint-scoped `roles/iap.egressor` bindings, while an exact unregistered endpoint is denied before use. `shiftguard-ingress` protects the ADK `reasoningEngines.streamQuery` client-to-agent boundary with the regional `shiftguard-prompt-guard` template and fail-closed request-only screening. Safe prompts produce explicit `ALLOW` logs and poisoned input produces HTTP 403 before Runtime execution. Response screening is intentionally excluded because ADK streams internal transport frames such as `google.rpc.context.HttpHeaderContext` alongside model output; screening those frames produced a proven false positive rather than evaluating Gemini prose.

The source-based Runtime extends its normal CA bundle with the exact Gateway CA and keeps TLS verification enabled. The Runtime-only token-binding opt-out was explicitly approved and deployed, but a directly fetched Agent Identity credential is still not a Cloud Run-compatible OIDC token; Cloud Run rejects it with HTTP 401 before the application receives the request.

The deployed solution uses a dedicated `shiftguard-agent-invoker` service account as the privilege-bearing identity. Agent Identity has only `roles/iam.serviceAccountOpenIdTokenCreator` on that account, which has only `run.invoker` on Operations. Runtime asks the individually registered and endpoint-authorized IAM Credentials API for a five-minute audience-bound OIDC token; no service-account key exists. A complete hosted hero run proves that this path reaches every specialist tool while Operations remains private.

## Agent topology

- **Coordinator:** routing, retries, two-attempt bound and escalation; no simulator mutation.
- **Investigator:** telemetry/history/document/memory reads; no action request tool.
- **Planner:** read-only intervention simulation through the `recovery_planner_reader` identity; cannot request or execute mutation through Agent Runtime.
- **Verifier:** post-action evidence and recovery-envelope reads; cannot resolve the incident.

The intended Python deployment is one fleet/orchestrator with internal sub-agents. The Phase 0 no-tools probe automatically produced one real Agent Registry record linked to its Runtime resource, confirming that the honest production representation should be one deployed fleet record unless specialists later expose genuine independent endpoints. Local manifest data is explicitly not Registry data.

## State and safety

Incident stages are deterministic. Actions require a permitted caller, current incident version, allowed state, known parameter, bounded amount and unique idempotency key. High-risk shutdown requires human approval.

The hero scenario is not answer-tagged. A selected preset or custom disturbance affects raw simulator conditions; downstream detection, hypothesis selection and policy operate on resulting telemetry only.

## Measured calibration boundary

The digital twin imports only the small derived artifact at `fixtures/shiftguard/uci-hydraulic-calibration.json`. It contains aggregate cycle-mean statistics from 30 stable UCI hydraulic test-rig cycles: 10 each for healthy, reduced-efficiency and near-total-failure cooler labels while valve, pump and accumulator labels remain healthy.

Measured condition-to-healthy ratios calibrate the synthetic healthy/reduced/severe targets, detector normalization bands and chart reference bands. Current telemetry and every post-action value are still generated by the deterministic digital twin. UCI data is never represented as evidence that ShiftGuard's interventions work.

## Persistent memory

Recorded mode stores a clearly labelled local verified-memory record. Live mode has a separate `AgentPlatformMemoryBank` sink. It checks that the incident is in `RECOVERED` and contains a deterministic `RECOVERED` verification before issuing `GenerateMemories`; only after Google accepts that operation does the state machine advance to `RESOLVED` and expose the local verified-memory projection. Raw sensor streams, partial improvements, escalations and unverified hypotheses are excluded to reduce memory poisoning risk.

## Fleet compliance

Cloud Run/IAM/Firestore fallbacks may preserve functionality but do not satisfy the named managed-service requirements. Submission claims are gated on real Runtime, Registry, Memory Bank, Identity, Gateway, Model Armor and Observability proof.

Current cloud proof includes the full four-role ADK fleet, Gemini execution, Agent Identity, honest Registry discovery, individually registered governed Operations and required Google API endpoints, dual Runtime Gateway binding, enforced egress IAP, Firestore, Cloud Tasks, public/private Cloud Run services, managed Runtime logs, a governed tool-level Cloud Trace and verified Memory Bank persistence. Client-to-Agent Model Armor has live end-to-end `ALLOW` and `BLOCK` evidence through Agent Gateway. The uninterrupted hosted release matrix passed 12/12: ten failed-first/recovered-second hero runs, sensor-conflict abstention and one-attempt responsive-valve recovery, with p95 71.7 seconds. Audit evidence separately shows default-deny behavior for an unregistered endpoint.

The ShiftGuard Terraform directory provisions only known application infrastructure and deliberately excludes the managed Agent Platform resources until Phase 0 feasibility is proven. It has no dependency on the legacy Spanner instance.
