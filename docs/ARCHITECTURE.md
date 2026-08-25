# ShiftGuard Fleet — Architecture

## Trust boundary

```text
synthetic telemetry
→ deterministic correlated-drift detector
→ durable incident
→ verified-memory retrieval from machine/process/signal context
→ ADK Coordinator delegates judgment work
→ Investigator receives current evidence plus historical verified memory
→ deterministic code generates eligible recovery options
→ Planner returns one structured option selection
→ deterministic gateway validates identity/state/envelope/risk/idempotency
→ digital-twin mutation
→ independent telemetry verification
→ deterministic resolution
→ verified memory promotion
```

Gemini can diagnose and choose among the current bounded options. It cannot authorize actions, mutate state, mark recovery, close incidents or write trusted memory directly. An invalid or malformed Planner recommendation fails closed, creates no fallback action and escalates the incident for human review.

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

The obsolete Shadow MOC Node ADK live adapter is retired and fails explicitly if invoked. Its `@google/adk` dependency is not shipped. ShiftGuard's real agent path is the governed Python ADK Agent Runtime described below; this cleanup does not change the live fleet topology.

## Command-center projection

The React command center is a read model over persisted scenario state and SSE updates; it never advances the workflow itself. **Run demo scenario** only selects raw simulator disturbances and timing before a run starts. Monitored-process health, M-04 status, telemetry charts, agent progress, policy results, verification history, work orders and trusted memory are all derived from the returned run state. Closing the drawer or browser therefore cannot change the incident outcome.

The stable command-center shell projects the lifecycle into five macro stages—Detected, Investigating, Planning, Acting and Verifying—while retaining detailed events such as Memory retrieved, Recovery not verified and Replanning. Planner recommendation, deterministic policy authorization and persisted tool execution are rendered as three distinct responsibilities. Inactive areas collapse to compact standby states instead of being removed, which preserves layout geometry across SSE updates.

Contradictory sensor evidence has a separate **Safe abstention** projection. The UI keeps factory flow healthy, replaces the unreliable threshold projection with a sensor cross-check, places supporting and contradicting evidence beside the incident, and records `Conflicting evidence → Production action withheld → Calibration work order created`. Planner, policy authorization and production tools remain uninvoked because no process mutation is justified. This is a presentation of existing persisted evidence and actions, not a separate frontend outcome engine.

Factory-flow animation is also a projection of persisted state. Healthy and verified states animate transform-only connector particles; warning states slow and recolor them; an active incident stops the two connectors adjacent to M-04; verified load transfer highlights the rerouted Line A flow. Connector geometry remains mounted across telemetry updates to prevent graph blinking, and `prefers-reduced-motion` disables motion without hiding state.

The scenario drawer is a modal dialog with keyboard focus trapping, Escape dismissal and opener-focus restoration. Screen-reader announcements are limited to meaningful response-stage changes; telemetry ticks are intentionally silent. At 1280×720 the page scrolls vertically without page-level horizontal overflow, while mobile factory lanes keep readable machine cards through local horizontal scrolling.

Preset controls use symptom-level names—thermal-hydraulic drift, conflicting temperature readings, pressure-flow disturbance, pressure loss with rising vibration and delayed hydraulic response—rather than displaying the hidden physical diagnosis. The custom composer combines bounded cooling loss, flow restriction, pump leakage, valve delay, load increase and temperature-sensor bias with separate process and sensor onset steps. The low-impact response-reserve control is collapsed under Advanced controls and described only as physical simulator capacity, never as an expected success or failure. Those values generate telemetry; deterministic assessment then classifies the measured pattern. Scenario identifiers are never exposed as evidence, hypotheses or expected outcomes. A run below the detector envelope produces no incident and no action.

The digital twin maintains a separate physical ground truth derived from those raw numeric disturbances. Action effectiveness is evaluated against that ground truth, not against the Investigator's selected hypothesis. Therefore a wrong plan can change telemetry without curing the real disturbance; the Verifier will observe failure or partial stabilization and force replanning/escalation.

## Governed Operations boundary

The private Operations service exposes four narrow tool endpoints: incident evidence, non-mutating intervention simulation, policy-gated action requests and deterministic verification windows. The Agent Runtime service account must pass Cloud Run IAM before a request reaches the application. The application then enforces the declared specialist role, incident/run ownership, expected incident version, action envelope, risk, idempotency and recovery-attempt limit.

An authorized action appends a variable-length settling window produced by the deterministic digital-twin action model. Cooling, flow, leakage and valve faults have different compatible interventions and settling behavior. Verification combines common operating-envelope checks, fault-specific checks and a stable/improving trend. `PARTIAL` explicitly means improved but not recovered, and cannot resolve an incident or create trusted memory.

High-risk options are persisted as `PROPOSED` and place the run in `AWAITING_APPROVAL`. No simulator mutation occurs while pending. Approval changes the state, reruns deterministic policy with the current version and identity, then executes and verifies; rejection records the decision and escalates. A verified safe shutdown is shown as a stopped line, not as normal production recovery.

The live Operations service invokes the real Agent Runtime resource and never falls back to recorded output. Runtime is deployed with the official Vertex `AdkApp` wrapper so managed sessions, Memory Bank and tracing use the supported runtime contract. It is bound to two persistent Gateways simultaneously. `shiftguard-egress` governs the registered private Operations and required Google API destinations; its Model Armor matcher is restricted to documented supported egress API paths and no longer intercepts native Vertex `generateContent`. IAP authorization is enforced: the Runtime identity receives endpoint-scoped `roles/iap.egressor` bindings, while an exact unregistered endpoint is denied before use. The Gateway-provided workload certificate must not make ordinary Google client-library probes auto-select mTLS endpoints: Runtime explicitly sets `GOOGLE_API_USE_CLIENT_CERTIFICATE=false` and `GOOGLE_API_USE_MTLS_ENDPOINT=never`, keeping TLS verification and managed telemetry enabled through standard registered Google API endpoints. `shiftguard-ingress` protects the ADK `reasoningEngines.streamQuery` client-to-agent boundary with the regional `shiftguard-prompt-guard` template and fail-closed request-only screening. Safe prompts produce explicit `ALLOW` logs and poisoned input produces HTTP 403 before Runtime execution. Response screening is intentionally excluded because ADK streams internal transport frames such as `google.rpc.context.HttpHeaderContext` alongside model output; screening those frames produced a proven false positive rather than evaluating Gemini prose.

The source-based Runtime extends its normal CA bundle with the exact Gateway CA and keeps TLS verification enabled. The Runtime-only token-binding opt-out was explicitly approved and deployed, but a directly fetched Agent Identity credential is still not a Cloud Run-compatible OIDC token; Cloud Run rejects it with HTTP 401 before the application receives the request.

The deployed solution uses a dedicated `shiftguard-agent-invoker` service account as the privilege-bearing identity. Agent Identity has only `roles/iam.serviceAccountOpenIdTokenCreator` on that account, which has only `run.invoker` on Operations. Runtime asks the individually registered and endpoint-authorized IAM Credentials API for a five-minute audience-bound OIDC token; no service-account key exists. A complete hosted hero run proves that this path reaches every specialist tool while Operations remains private.

## Agent topology

- **Coordinator:** routing, retries, two-attempt bound and escalation; no simulator mutation.
- **Investigator:** telemetry/history/document/memory reads; no action request tool.
- **Planner:** makes one governed batch read through the `recovery_planner_reader` identity to obtain qualitative bounded forecasts for every currently eligible persisted option, then ranks them and returns one structured selection. The single batch read avoids repeated managed tool round-trips without moving selection into code. Forecasts never expose exact future telemetry, hidden disturbance controls or the eventual verification result. The Planner cannot request or execute mutation through Agent Runtime.
- **Verifier:** post-action evidence and recovery-envelope reads; cannot resolve the incident.

The intended Python deployment is one fleet/orchestrator with internal sub-agents. The Phase 0 no-tools probe automatically produced one real Agent Registry record linked to its Runtime resource, confirming that the honest production representation should be one deployed fleet record unless specialists later expose genuine independent endpoints. Local manifest data is explicitly not Registry data.

## State and safety

Incident stages are deterministic. Actions require a permitted caller, current incident version, allowed state, known parameter, bounded amount and unique idempotency key. High-risk shutdown requires human approval. Human-readable incident numbers may repeat across process restarts, so approval and rejection resolve persisted state by the pair of display incident ID and globally unique action UUID; they never use an arbitrary first incident-number match.

The hero scenario is not answer-tagged. A selected preset or custom disturbance affects raw simulator conditions; downstream detection, hypothesis selection and policy operate on resulting telemetry only.

## Measured calibration boundary

The digital twin imports only the small derived artifact at `fixtures/shiftguard/uci-hydraulic-calibration.json`. It contains aggregate cycle-mean statistics from 30 stable UCI hydraulic test-rig cycles: 10 each for healthy, reduced-efficiency and near-total-failure cooler labels while valve, pump and accumulator labels remain healthy.

Measured condition-to-healthy ratios calibrate the synthetic healthy/reduced/severe targets, detector normalization bands and chart reference bands. Current telemetry and every post-action value are still generated by the deterministic digital twin. UCI data is never represented as evidence that ShiftGuard's interventions work.

## Persistent memory

Recorded mode uses a clearly labelled local `VerifiedMemoryStore`. Live mode uses `AgentPlatformMemoryBank` for both retrieval and promotion. Before Investigator execution, deterministic code builds a query from factory, machine, process area and abnormal signal names/directions—never a diagnosed cause or scenario label—and searches up to three memories inside the exact `factory_id`, `machine_id`, `memory_class=verified_incident_v1` scope. Retrieved memory is persisted as historical evidence and cannot authorize or verify an action.

Promotion checks that the incident is in `RECOVERED` and contains a deterministic `RECOVERED` verification before issuing `GenerateMemories`. Only after Google accepts that operation does the state machine advance to `RESOLVED` and expose the verified-memory projection. Raw sensor streams, partial improvements, escalations and unverified hypotheses are excluded to reduce memory poisoning risk.

## Fleet compliance

Cloud Run/IAM/Firestore fallbacks may preserve functionality but do not satisfy the named managed-service requirements. Submission claims are gated on real Runtime, Registry, Memory Bank, Identity, Gateway, Model Armor and Observability proof.

Current cloud proof includes the full four-role ADK fleet, Gemini execution, Agent Identity, honest Registry discovery, individually registered governed Operations and required Google API endpoints, dual Runtime Gateway binding, enforced egress IAP, Firestore, Cloud Tasks, public/private Cloud Run services, managed Runtime logs, a governed tool-level Cloud Trace and verified Memory Bank persistence. Client-to-Agent Model Armor has live end-to-end `ALLOW` and `BLOCK` evidence through Agent Gateway. The uninterrupted hosted release matrix passed 12/12: ten failed-first/recovered-second hero runs, sensor-conflict abstention and one-attempt responsive-valve recovery, with p95 71.7 seconds. Audit evidence separately shows default-deny behavior for an unregistered endpoint.

The ShiftGuard Terraform directory provisions only known application infrastructure and deliberately excludes the managed Agent Platform resources until Phase 0 feasibility is proven. It has no dependency on the legacy Spanner instance.
