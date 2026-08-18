# ShiftGuard Fleet — Project State

**Last updated:** 2026-08-18
**Current phase:** Local P0 is verified. The approved Phase 0 managed Agent Runtime probe is live in `europe-west1`; full ShiftGuard cloud integration has not started.

## What works

- Seeded digital twin with pressure, outlet/secondary temperature, vibration, coolant flow, pump leakage, valve response and production load.
- Deterministic Process Deviation Index and three-signal correlated-drift detector.
- Incident creation without a prompt.
- Four visibly separated roles: Coordinator, Investigator, Planner and Verifier.
- Deterministic identity, state-version, risk, envelope and idempotency checks.
- Hero path: failed throughput reduction, replanning, successful load transfer, verified recovery, work order and trusted-memory promotion.
- Conflicting-sensor path with no production mutation.
- Asynchronous backend run with SSE updates; the UI is not the workflow driver.
- Bounded Incident Lab with cooling, sensor-conflict, flow-restriction, pump-leakage and valve-lag presets plus a custom composite composer. Judges can combine six disturbance controls and independent onset times without sending scenario identity or expected outcomes downstream.
- Telemetry-derived pattern assessment distinguishes cooling degradation, flow restriction, pump leakage and valve lag; benign custom inputs finish without creating an incident.
- Cause-specific causal recovery: cooling uses bounded load transfer, flow restriction uses a coolant bypass, pump leakage uses a standby pump or approval-gated safe shutdown, and valve lag uses controller reset/bypass. The simulator response is derived from raw physical controls, never from the Investigator's hypothesis.
- Dynamic outcomes include no incident, one-attempt recovery, failed-first-action then recovery, partial stabilization then recovery, two-attempt escalation, sensor-conflict abstention, and human-approved/rejected high-risk action paths.
- Post-action verification evaluates variable-length telemetry windows and cause-specific criteria. An agent's wrong diagnosis cannot make its chosen intervention succeed automatically.
- High-risk actions persist in `AWAITING_APPROVAL`; approval revalidates state/policy before mutation, while rejection causes no mutation and no trusted-memory promotion.
- Responsive industrial command center with real telemetry charts, live factory-machine status, state-driven material-flow animation, persistent failed/verified attempt history, bounded Demo Controls, and honest recorded/managed-service labels.
- Python ADK 2.x fleet source with specialist tool separation and fail-closed live gateway configuration.
- Firestore, Pub/Sub and Cloud Tasks adapter source.
- Private Operations service with per-role tool scopes, stale-version/idempotency policy checks, deterministic digital-twin mutation and independent recovery-envelope reads.
- Isolated ShiftGuard Terraform for Firestore, Pub/Sub, Cloud Tasks, IAM and two Cloud Run services. It cannot touch the legacy Spanner instance and has an explicit apply guard.
- Read-only Agent Platform environment/region preflight.
- Poisoned-maintenance Model Armor fixture.
- UCI hydraulic test-rig calibration artifact derived from 30 isolated measured cycles, detector/simulator ratio mapping, chart reference bands and CC BY 4.0 attribution. Raw source data is not committed and intervention outcomes remain simulated.
- Real Phase 0 Agent Runtime resource in `shadow-moc-hackathon` / `europe-west1`, deployed with Google ADK 2.7.1, Gemini 3.6 Flash through the global Vertex endpoint and `AGENT_IDENTITY`.
- Successful managed invocation returning `SHIFTGUARD_RUNTIME_OK`; Cloud Logging records the real `gemini-3.6-flash` request and HTTP 200 response.
- Automatic real Agent Registry record whose Agent ID points to the same deployed Reasoning Engine. This is the one deployed probe/orchestrator record, not four fabricated specialist records.

## Verification record

Verified locally on 2026-08-18:

```text
Node 24.19.0 typecheck/build passed
npm test                    71/71 passed
npm run test:e2e            3/3 passed in Google Chrome
Python ADK import smoke      passed (`shiftguard_incident_coordinator`, ADK App)
Terraform fmt/validate       passed with HashiCorp Google provider 7.44.0
```

The suite includes deterministic detector, UCI calibration-boundary, policy, attempt-limit and simulator-action tests, the hero/abstention domain flows, all four degradation families, custom composites, benign no-action inputs, sensor-conflict abstention, causal wrong-action failure, approval/rejection safety, and ten consecutive local hero runs across two drift strengths and both first-response controls. Those runs also assert that scenario identity and expected-outcome metadata never enter agent execution or audit text. Browser tests prove the visible failed-first-action → verified-second-action → memory journey, a judge-composed flow-restriction incident with partial stabilization, and a pump-leakage run that cannot shut down until a human approves.

The system shell still resolves Node 20.19.5. Verification was therefore run with the bundled Node 24.19.0 runtime explicitly prepended to `PATH`. That runtime satisfies the repository's Node requirement.

Google Phase 0 verified on 2026-08-18:

```text
Project              shadow-moc-hackathon
Project lifecycle    ACTIVE
Billing              enabled
Active account       developsolid@gmail.com
Project IAM          roles/owner
gcloud               580.0.0
ADC quota project    shadow-moc-hackathon
Runtime region       europe-west1
Gemini endpoint      global
Agent Runtime        reasoningEngines/1012527063879385088
Agent Identity       AGENT_IDENTITY (dedicated effective principal)
Agent Registry       automatic record verified
Gemini invocation    SHIFTGUARD_RUNTIME_OK
Cloud Logging        managed Runtime model request + HTTP 200 verified
```

Enabled for the approved probe: Vertex AI, Agent Registry, Model Armor, Artifact Registry, Cloud Build, IAM Credentials, Cloud Resource Manager, Telemetry, Logging, Monitoring and Cloud Trace APIs. The staging bucket is `gs://shiftguard-agent-staging-757998470324`. The Runtime identity has only the additional observability writer roles required by Google's tracing setup. Firestore, Pub/Sub/Tasks application resources, Gateway and full ShiftGuard services remain unprovisioned.

## Not complete or verified

- The full four-agent ShiftGuard fleet has not been deployed; the live resource is intentionally a no-tools capability probe.
- No Memory Bank write/retrieval.
- Agent Identity is proven on the probe, but Agent Gateway enforcement is not configured.
- No real Model Armor poisoned-document test.
- Managed Runtime logs are proven. Cloud Trace spans have not yet appeared through the Trace list API after first-time telemetry setup, so trace proof remains incomplete.
- Firestore/Pub/Sub/Cloud Tasks and the Operations service are not integrated into a deployed live topology.
- The ShiftGuard Terraform is validated but unplanned and unapplied. Agent Platform resources are intentionally absent until Phase 0 resolves their supported APIs and regions.
- Ten hosted hero runs and two hosted control variations have not run.

Technical fallbacks do not count as Fortified Enterprise Fleet compliance. The category remains provisional until every required managed capability is demonstrated.

## Next priority

1. Recheck Cloud Trace after its first-project storage initialization; do not claim trace completion until a span is visible.
2. Keep the honest Registry topology as one deployed fleet/orchestrator record with four internal ADK specialists unless the specialists later gain genuine independent endpoints.
3. Obtain a separate explicit approval before provisioning Firestore/Pub/Sub/Cloud Tasks, applying ShiftGuard Terraform or deploying the full Operations service/fleet.
4. Connect the private Operations tool gateway and durable state to the full Agent Runtime fleet.
5. Prove Memory Bank, Gateway and the real Model Armor poisoned-document path.
6. Run the hosted release gates before additional features.

## Handoff log

- **2026-08-18 — Pivot baseline:** Committed and tagged the complete Shadow MOC implementation as `shadow-moc-baseline`; created `codex/shiftguard-fleet`.
- **2026-08-18 — Local ShiftGuard vertical slice:** Added factory/incident contracts, causal simulator, detector, action policy, asynchronous four-role recorded workflow, hero and abstention scenarios, SSE API, command-center UI, Python ADK source, Google storage/scheduling adapters, security fixture, tests and pivot documentation. No cloud mutation occurred.
- **2026-08-18 — Live-boundary hardening:** Installed and import-tested the Python ADK fleet in an isolated temporary environment; added the private Operations tool gateway, measurable deterministic simulator mutations, read-only platform preflight and isolated guarded ShiftGuard Terraform. Verified under Node 24 and validated Terraform without planning, applying or mutating cloud state.
- **2026-08-18 — Browser reliability fix:** Removed an invalid empty JSON content-type from bodyless POST requests and isolated Playwright on port 3100 with a fresh production build, eliminating false reuse of a developer server. The complete browser journey passes again.
- **2026-08-18 — Command-center redesign:** Replaced the interim page with the factory-first command center, moved bounded scenario inputs into a Demo Controls drawer, added live Recharts telemetry and state-driven machine/agent/policy/result views, retained the failed first verification after recovery, and corrected telemetry-derived incident health. The 59-test suite, production build and full browser hero journey pass; no cloud mutation occurred.
- **2026-08-18 — Measured telemetry grounding:** Derived a 30-cycle calibration subset from the CC BY 4.0 UCI hydraulic-system dataset, mapped measured cooler-condition ratios into the deterministic simulator and detector, added measured chart reference bands and explicit intervention-simulation labels, attribution, and a calibration-boundary test. No raw dataset or cloud state was added.
- **2026-08-18 — Bounded Incident Lab:** Expanded the simulator to flow restriction, pump leakage, valve lag and arbitrary bounded composites; added raw disturbance/onset controls, telemetry-derived hypotheses, benign no-action behavior and scenario-integrity coverage. Verified 67 tests, a production build and two Chrome journeys. No cloud mutation occurred.
- **2026-08-18 — State-driven factory flow:** Added stable CSS material-flow connectors between machines: green/teal motion for healthy or rerouted production, slower amber motion during degradation, and stopped red breaks adjacent to failed M-04. Added reduced-motion behavior and verified the unchanged 67-test and two-browser-journey gates.
- **2026-08-18 — Causal recovery engine:** Replaced the fixed two-action playback with cause-specific planning, independent causal simulator effects, variable verification windows, partial recovery, bounded escalation and real approval/rejection handling. Verified 71 tests, a production build and three Chrome journeys. The local pre-Google product is complete; no cloud mutation occurred.
- **2026-08-18 — Google authentication preflight:** Installed gcloud 580.0.0, authenticated user and ADC as `developsolid@gmail.com`, selected the explicitly approved `shadow-moc-hackathon` project, verified active billing and Owner access, and reviewed current official Agent Platform location constraints. No API was enabled and no cloud resource was created.
- **2026-08-18 — Phase 0 managed Runtime probe:** Enabled the approved platform/telemetry APIs, created a regional staging bucket and deployed one no-tools Google ADK probe to Agent Runtime in `europe-west1` with a dedicated Agent Identity. A live Gemini 3.6 Flash invocation returned `SHIFTGUARD_RUNTIME_OK`; managed logs and the automatically generated Agent Registry record were verified. Cloud Trace storage has not returned a span yet and remains an explicit open check. No Firestore, Gateway, application Terraform or legacy Spanner mutation occurred.
