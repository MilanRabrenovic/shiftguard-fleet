# ShiftGuard Fleet — Project State

**Last updated:** 2026-08-18
**Current phase:** Local P0 vertical slice implemented and verified. Managed Google deployment remains blocked and unverified.

## What works

- Seeded digital twin with pressure, outlet/secondary temperature, vibration and production load.
- Deterministic Process Deviation Index and three-signal correlated-drift detector.
- Incident creation without a prompt.
- Four visibly separated roles: Coordinator, Investigator, Planner and Verifier.
- Deterministic identity, state-version, risk, envelope and idempotency checks.
- Hero path: failed throughput reduction, replanning, successful load transfer, verified recovery, work order and trusted-memory promotion.
- Conflicting-sensor path with no production mutation.
- Asynchronous backend run with SSE updates; the UI is not the workflow driver.
- Bounded judge controls that alter simulator conditions without sending expected outcomes downstream.
- Responsive operations command center with honest recorded/managed-service labels.
- Python ADK 2.x fleet source with specialist tool separation and fail-closed live gateway configuration.
- Firestore, Pub/Sub and Cloud Tasks adapter source.
- Poisoned-maintenance Model Armor fixture.

## Verification record

Verified locally on 2026-08-18:

```text
npm run typecheck  passed
npm test           57/57 passed
npm run build      passed
npm run test:e2e   1/1 passed in Google Chrome
```

The suite includes four deterministic policy tests, the hero/abstention domain flows, and ten consecutive local hero runs across two drift strengths and both first-response controls. Those runs also assert that scenario identity and expected-outcome metadata never enter agent execution or audit text. The browser test proves the visible failed-first-action → verified-second-action → memory journey.

The host Node version remains 20.19.5 and produces engine warnings; release verification must be rerun under the pinned Node 24 runtime.

## Not complete or verified

- No approved Google Cloud project or frozen Agent Platform region combination.
- No Agent Runtime deployment or invocation.
- No real Agent Registry record.
- No Memory Bank write/retrieval.
- No Agent Identity or Agent Gateway enforcement.
- No real Model Armor poisoned-document test.
- No managed Agent Observability trace.
- Firestore/Pub/Sub/Cloud Tasks adapters are not integrated into a deployed live topology.
- Terraform still represents the pre-pivot Shadow MOC deployment and must not be applied for ShiftGuard.
- Ten hosted hero runs and two hosted control variations have not run.

Technical fallbacks do not count as Fortified Enterprise Fleet compliance. The category remains provisional until every required managed capability is demonstrated.

## Next priority

1. Obtain explicit approval and exact billing-enabled project ID.
2. Freeze compatible Agent Platform, Vertex, Registry, Gateway and Firestore locations.
3. Deploy a minimal Python ADK probe and verify Runtime, Registry and trace visibility.
4. Decide the honest Registry topology.
5. Replace/refactor Terraform for ShiftGuard without touching `shadow-moc-free`.
6. Connect the private Operations tool gateway and Firestore state to Agent Runtime.
7. Prove Memory Bank, Identity, Gateway, Model Armor and Observability.
8. Run the hosted release gates before additional features.

## Handoff log

- **2026-08-18 — Pivot baseline:** Committed and tagged the complete Shadow MOC implementation as `shadow-moc-baseline`; created `codex/shiftguard-fleet`.
- **2026-08-18 — Local ShiftGuard vertical slice:** Added factory/incident contracts, causal simulator, detector, action policy, asynchronous four-role recorded workflow, hero and abstention scenarios, SSE API, command-center UI, Python ADK source, Google storage/scheduling adapters, security fixture, tests and pivot documentation. No cloud mutation occurred.
