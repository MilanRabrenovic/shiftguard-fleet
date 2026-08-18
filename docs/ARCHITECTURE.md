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

The React command center is a read model over persisted scenario state and SSE updates; it never advances the workflow itself. Demo Controls only select raw simulator conditions and timing before a run starts. Factory health, M-04 status, telemetry charts, agent progress, policy results, verification history, work orders and trusted memory are all derived from the returned run state. Closing the drawer or browser therefore cannot change the incident outcome.

## Governed Operations boundary

The private Operations service exposes four narrow tool endpoints: incident evidence, non-mutating intervention simulation, policy-gated action requests and deterministic verification windows. The Agent Runtime service account must pass Cloud Run IAM before a request reaches the application. The application then enforces the declared specialist role, incident/run ownership, expected incident version, action envelope, risk, idempotency and recovery-attempt limit.

An authorized action appends a new telemetry sample produced by the deterministic digital-twin action model. The first throughput reduction changes load but remains outside the recovery envelope; the later bounded load shift changes both production allocation and measured process telemetry. The Verifier reads those measurements and cannot manufacture a recovery result.

The current source is intentionally not wired to a guessed Agent Runtime endpoint. Phase 0 must first prove the real regional Runtime/Gateway invocation contract, then connect this boundary without a fallback.

## Agent topology

- **Coordinator:** routing, retries, two-attempt bound and escalation; no simulator mutation.
- **Investigator:** telemetry/history/document/memory reads; no action request tool.
- **Planner:** intervention simulation and policy-gateway requests; cannot execute directly.
- **Verifier:** post-action evidence and recovery-envelope reads; cannot resolve the incident.

The current Python deployment is one fleet/orchestrator with internal sub-agents. Phase 0 must decide whether that remains the honest Registry representation. Local manifest data is explicitly not Registry data.

## State and safety

Incident stages are deterministic. Actions require a permitted caller, current incident version, allowed state, known parameter, bounded amount and unique idempotency key. High-risk shutdown requires human approval.

The hero scenario is not answer-tagged. The selected scenario affects raw simulator conditions; downstream detection and policy operate on resulting telemetry only.

## Persistent memory

Recorded mode stores a clearly labelled local verified-memory record. Live mode will promote only resolved, independently verified incidents to Memory Bank. Raw sensor streams and unverified hypotheses are excluded to reduce memory poisoning risk.

## Fleet compliance

Cloud Run/IAM/Firestore fallbacks may preserve functionality but do not satisfy the named managed-service requirements. Submission claims are gated on real Runtime, Registry, Memory Bank, Identity, Gateway, Model Armor and Observability proof.

The ShiftGuard Terraform directory provisions only known application infrastructure and deliberately excludes the managed Agent Platform resources until Phase 0 feasibility is proven. It has no dependency on the legacy Spanner instance.
