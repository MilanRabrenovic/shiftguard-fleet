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

The application source is intentionally not wired to a guessed Agent Runtime endpoint. Phase 0 has now proven a real Google ADK deployment/invocation contract in `europe-west1`, with Gemini on the global endpoint and a dedicated Agent Identity. The deployed resource is a no-tools probe; the private Operations boundary still requires a separately approved Gateway/full-fleet integration.

## Agent topology

- **Coordinator:** routing, retries, two-attempt bound and escalation; no simulator mutation.
- **Investigator:** telemetry/history/document/memory reads; no action request tool.
- **Planner:** intervention simulation and policy-gateway requests; cannot execute directly.
- **Verifier:** post-action evidence and recovery-envelope reads; cannot resolve the incident.

The intended Python deployment is one fleet/orchestrator with internal sub-agents. The Phase 0 no-tools probe automatically produced one real Agent Registry record linked to its Runtime resource, confirming that the honest production representation should be one deployed fleet record unless specialists later expose genuine independent endpoints. Local manifest data is explicitly not Registry data.

## State and safety

Incident stages are deterministic. Actions require a permitted caller, current incident version, allowed state, known parameter, bounded amount and unique idempotency key. High-risk shutdown requires human approval.

The hero scenario is not answer-tagged. A selected preset or custom disturbance affects raw simulator conditions; downstream detection, hypothesis selection and policy operate on resulting telemetry only.

## Measured calibration boundary

The digital twin imports only the small derived artifact at `fixtures/shiftguard/uci-hydraulic-calibration.json`. It contains aggregate cycle-mean statistics from 30 stable UCI hydraulic test-rig cycles: 10 each for healthy, reduced-efficiency and near-total-failure cooler labels while valve, pump and accumulator labels remain healthy.

Measured condition-to-healthy ratios calibrate the synthetic healthy/reduced/severe targets, detector normalization bands and chart reference bands. Current telemetry and every post-action value are still generated by the deterministic digital twin. UCI data is never represented as evidence that ShiftGuard's interventions work.

## Persistent memory

Recorded mode stores a clearly labelled local verified-memory record. Live mode will promote only resolved, independently verified incidents to Memory Bank. Raw sensor streams, partial improvements, escalations and unverified hypotheses are excluded to reduce memory poisoning risk.

## Fleet compliance

Cloud Run/IAM/Firestore fallbacks may preserve functionality but do not satisfy the named managed-service requirements. Submission claims are gated on real Runtime, Registry, Memory Bank, Identity, Gateway, Model Armor and Observability proof.

Phase 0 currently proves real Runtime, Gemini execution, Agent Identity, automatic Registry discovery and managed Runtime logs. It does not yet prove the full fleet, Memory Bank, Gateway, Model Armor enforcement or a visible Cloud Trace span. Those remain release gates rather than inferred capabilities.

The ShiftGuard Terraform directory provisions only known application infrastructure and deliberately excludes the managed Agent Platform resources until Phase 0 feasibility is proven. It has no dependency on the legacy Spanner instance.
