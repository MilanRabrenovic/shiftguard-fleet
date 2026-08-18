# ShiftGuard Fleet — Project State

**Last updated:** 2026-08-18
**Current phase:** P0 managed execution is verified. Separate ingress/egress Gateways, enforced egress IAP, fail-closed request-side Model Armor, Runtime, Registry, Identity, Memory Bank and managed observability all have live proof. The uninterrupted hosted 10+2 release matrix passed 12/12 with p95 71.7 seconds.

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
- Real Agent Runtime resource in `shadow-moc-hackathon` / `europe-west1`, deployed with the official Vertex `AdkApp`, Google ADK 2.7.1, GA Gemini 3.5 Flash-Lite through the global Vertex endpoint and `AGENT_IDENTITY`. Flash-Lite replaced Gemini 3.6 Flash after live 429/120-second capacity failures violated the demo SLO; bounded tool evidence and deterministic safety decisions are unchanged.
- Successful managed invocation returning `SHIFTGUARD_RUNTIME_OK`; Cloud Logging records the real `gemini-3.6-flash` request and HTTP 200 response.
- Automatic real Agent Registry record whose Agent ID points to the same deployed Reasoning Engine. This is the one deployed probe/orchestrator record, not four fabricated specialist records.
- Full four-role fleet source is deployed inside that one honest Runtime/Registry topology and direct managed invocation confirms specialist delegation.
- Applied Firestore, Pub/Sub, Cloud Tasks, Artifact Registry, IAM and public/private Cloud Run infrastructure. The public app is `https://shiftguard-api-gv4pc65ieq-ew.a.run.app`.
- Registered the exact private Operations URL as `ShiftGuard Governed Operations` in regional Agent Registry and granted the Runtime Agent Identity `roles/iap.egressor` only to that endpoint.
- Created the persistent `shiftguard-egress` Agent-to-Anywhere Gateway in `europe-west1`, attached the enforced `shiftguard-iap-policy` authorization policy, registered only Operations and required Google API endpoint variants, granted endpoint-scoped access to the Runtime identity, and bound the existing Runtime to the Gateway. Audit proof shows an unregistered exact endpoint is denied.
- Installed the Gateway CA alongside the normal certifi trust bundle for the source-based Python Runtime. TLS verification remains enabled; no global certificate bypass or insecure transport is used.
- Dedicated keyless `shiftguard-agent-invoker` identity: only `run.invoker` on Operations; Runtime Agent Identity has only `roles/iam.serviceAccountOpenIdTokenCreator` on that account; IAM Credentials is individually registered and endpoint-authorized through Gateway.
- Deployed a verified-only Memory Bank sink. It refuses promotion without deterministic `RECOVERED` verification and advances to `RESOLVED` only after `GenerateMemories` is accepted.
- Completed hosted hero run `0GvsagSsYkvFlYY1femJ`: autonomous detection, managed Coordinator/Investigator/Planner/Verifier calls, policy-authorized failed first intervention, replanning, successful second intervention, deterministic recovery, work order, `RESOLVED` state and live Memory Bank persistence.
- Read-only Memory Bank verification returned managed memory `5545756880351002624` with the expected factory/machine scope and only the verified final intervention.
- Cloud Trace `01dd6b6e1485bcb5dc25e863349299c8` contains the governed `/internal/tools/simulate-intervention` span from the successful hosted run; message-content capture remains disabled.
- Persistent `shiftguard-ingress` Client-to-Agent Gateway is bound alongside `shiftguard-egress`. Its fail-closed `CONTENT_AUTHZ` policy screens ADK `reasoningEngines.streamQuery` requests with `shiftguard-prompt-guard`; response transport frames are not screened.
- The final live ingress probe returned safe HTTP 200 on Gemini 3.5 Flash-Lite (`977ea1d136fcff11b13cb07192deffa9`) and poisoned HTTP 403 with `blockedByModelArmor: true` (`e5cb6d1de252e86a9b88b7f99cc65872`).
- Post-ingress hosted hero run `aO4cTc4fzOPBn9bYCMeX` reached `RESOLVED` with two attempts (`FAILED`, then `RECOVERED`), one work order and one verified-memory projection.
- Enforced-egress hosted hero run `BVrfFoTRIVLG9fHfdSx3` reached `RESOLVED` with two policy-approved actions, deterministic verification results `FAILED` then `RECOVERED`, work order `WO-7212` and verified memory. A pre-registration enforcement attempt failed closed on an unregistered Vertex mTLS endpoint, while the completed run proves the narrowly registered execution path remains usable.
- Added a repeatable sequential hosted reliability runner covering ten strict hero runs, sensor-conflict abstention and one-attempt responsive valve recovery. It validates four-minute timing, managed specialist execution, idempotency, deterministic verification order, work orders, memory promotion and runtime-metadata integrity.
- Bounded managed-agent output to concise 512-token responses, made the coordinator routing-summary explicitly tool-free, and limited transport retry to one fresh-session retry only for read-only specialists after an HTTP 200 empty/transfer-only stream. The Runtime Planner now uses the `recovery_planner_reader` identity, which is accepted only by non-mutating simulation and rejected by the action endpoint.
- Deterministic incident transition now routes measured verification failure directly back to the Planner and records `Replanning routed`; it does not spend a redundant second Coordinator LLM call. Coordinator still executes live and delegates the initial investigation.
- Final hosted matrix passed 12/12. Hero run IDs: `jlcOb8siNb6NbsGIw4Mk`, `q13ViMIuQnBPprhOal6x`, `Kn8icCF0biPkNqBZ3eZY`, `n7o4gMPATOqZe6SFwdU1`, `AG66KTHA9kW2dFIbli5k`, `tJcuIzr3COPGe9aAR8rk`, `wPW01Cco06vYWjSynR7z`, `MODzHKkxSGGfRXsoOVRC`, `Nu7JoypNw0j2PKt4B5v1`, `8dWS1kiBzfRgW4ni2ybn`; controls: `6dlekgySw4IaAaQTF6NK`, `oKJg7Gg85rEr2dR5yM0U`. p95 was 71,695 ms.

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

Enabled platform/application APIs include Vertex AI, Agent Registry, Model Armor, Artifact Registry, Cloud Build, IAM Credentials, Cloud Resource Manager, Telemetry, Logging, Monitoring, Cloud Trace, Firestore, Pub/Sub, Cloud Tasks and Cloud Run. The staging bucket is `gs://shiftguard-agent-staging-757998470324`. The isolated ShiftGuard Terraform is applied; it has no Spanner resources.

## Not complete or verified

- The active Model Armor filter-version log warns that its current V2 alias is scheduled to become legacy on 2026-09-01. Template migration/revalidation is required before that date and requires a separately approved template administration change.
- Managed Runtime logs and a tool-level Cloud Trace span are proven.
- The Runtime-only `GOOGLE_API_PREVENT_AGENT_TOKEN_SHARING_FOR_GCP_SERVICES=False` opt-out remains deployed under explicit approval. Private Operations authentication now uses a five-minute, audience-bound OIDC token minted keylessly through the dedicated invoker identity.
- `shiftguard-model-armor-policy` remains attached to egress but matches only documented supported OpenAI-compatible/A2A paths; it does not intercept native Vertex `generateContent`. `shiftguard-ingress-model-armor-policy` is the proven fail-closed request boundary. The earlier response-side `HttpHeaderContext` false positive remains documented and is not counted as security proof.
- `npm audit --omit=dev` currently reports 32 transitive findings, including one critical `tar` chain under the legacy Node `@google/adk` dependency that is installed in the monorepo image even though ShiftGuard's managed fleet is Python. Do not present the container as security-hardened until the unused Node ADK path is split/pruned or safely upgraded and the production audit is rerun.

Technical fallbacks do not count as Fortified Enterprise Fleet compliance. The live deployment now demonstrates each named managed capability; recorded mode still makes no such claim.

## Next priority

1. Remove the unused vulnerable Node ADK dependency chain from production images, then rerun the production dependency audit.
2. Migrate the Model Armor template away from the filter version scheduled to become legacy on 2026-09-01, then repeat safe/poison ingress proof.
3. Freeze functional scope and rehearse the four-minute demo against the proven hosted run path.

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
- **2026-08-18 — Live application and full fleet:** Applied the isolated ShiftGuard Terraform in `shadow-moc-hackathon`, creating Firestore, Pub/Sub, Cloud Tasks, Artifact Registry, IAM and public/private Cloud Run services without touching legacy Spanner. Deployed the four-role ADK fleet to the existing Runtime and verified managed delegation. Hosted execution reaches Runtime but fails closed when direct Cloud Run IAM rejects the Runtime tool token.
- **2026-08-18 — Governed endpoint and Memory Bank boundary:** Registered the exact private Operations URL in regional Agent Registry and granted its endpoint-scoped IAP egress role to the Runtime identity. Updated Runtime to the official Vertex `AdkApp` and deployed a verified-only Memory Bank sink. Google rejected Service Extensions as restricted for the project, and Agent-to-Anywhere Gateway creation was left unperformed pending separate risk-aware approval. Verified 71 tests, typecheck, Cloud Build revision `20260818d`, healthy Cloud Run endpoints and a Terraform apply with 0 additions and 0 destroys.
- **2026-08-18 — Persistent Agent Gateway:** Created `shiftguard-egress` in `shadow-moc-hackathon/europe-west1`, attached an IAP dry-run authorization policy, registered only the private Operations host and required Google API host variants, granted endpoint-scoped egress to the Runtime Agent Identity, installed the exact Gateway CA without disabling TLS verification, and updated the existing Runtime in place. Live invocation reaches Gemini and the Investigator but fails closed with HTTP 401 when the manually injected Agent Identity token reaches private Cloud Run; the documented CAA opt-out was not enabled without separate risk-aware approval.
- **2026-08-18 — Runtime token-binding opt-out test:** Applied the user's explicit Runtime-only approval for `GOOGLE_API_PREVENT_AGENT_TOKEN_SHARING_FOR_GCP_SERVICES=False` and redeployed the same Runtime/Agent Identity. Gateway, Gemini and Investigator execution still succeed, but Cloud Run continues to reject the directly fetched Agent Identity credential as a non-verifiable access token. Added undeployed support for keyless short-lived OIDC impersonation through a dedicated least-privilege invoker; no service account or IAM binding was created.
- **2026-08-18 — Governed hosted hero proven:** Created the approved keyless `shiftguard-agent-invoker`, granted only Operations invoke and Agent Identity OIDC minting, registered/authorized IAM Credentials through Gateway, and redeployed the same Runtime. Fixed the Memory Bank REST path from the obsolete action form to `/memories:generate`. Hosted run `0GvsagSsYkvFlYY1femJ` completed with failed attempt one, successful attempt two, deterministic verification, work order, `RESOLVED` state and managed memory `5545756880351002624`. Local verify remained 71/71 plus build.
- **2026-08-18 — Managed observability proven:** Read the Cloud Trace API after the hosted hero run and verified trace `01dd6b6e1485bcb5dc25e863349299c8` with a governed tool span for `/internal/tools/simulate-intervention`. Prompt/message content capture remains disabled.
- **2026-08-18 — Model Armor direct proof and Gateway attachment:** Temporarily granted the explicitly approved human Model Armor administrator role, created regional template `shiftguard-prompt-guard`, and verified the poisoned-maintenance fixture was blocked with a HIGH prompt-injection match and a corresponding sanitize-operation log. Attached fail-closed `shiftguard-model-armor-authz` / `shiftguard-model-armor-policy` as a `CONTENT_AUTHZ` layer on `shiftguard-egress`, then removed the temporary human role. Gateway-path proof remains pending explicit approval for the three Google-documented Service Extensions service-agent roles.
- **2026-08-18 — Model Armor Gateway compatibility test:** Granted the three explicitly approved roles to the Gateway output-card Service Extensions account. An all-JSON matcher broke managed session creation; narrowing to native Vertex `generateContent` allowed sessions but returned an empty 500 at model invocation, with no Model Armor sanitize log. Recorded both failed run IDs and stopped rather than claiming a block. Restoring supported protocol scope requires explicit approval because it reduces policy coverage; IAP remains unchanged in dry-run.
- **2026-08-18 — Dual Gateway Model Armor proof:** Restricted egress Model Armor matching to documented supported API paths, created persistent `shiftguard-ingress`, attached the same regional template fail-closed, granted the two documented roles to the Reasoning Engine service agent and bound the existing Runtime to both Gateways. Safe ADK traffic returned 200; poisoned prompts returned real Model Armor 403/`BLOCK` verdicts, including trace `73f732213f1d13669767447aa374098a` from the committed repeatable probe. Hosted hero `aO4cTc4fzOPBn9bYCMeX` then reached `RESOLVED` with failed-first verification, replanning, measured recovery, work order and memory. Local verify passed 71/71 plus build; API revision `shiftguard-api-00006-x65` exposes the verified status. IAP remains `DRY_RUN`. A read-only production audit also exposed a pre-existing critical transitive `tar` chain under the unused Node ADK path; remediation is recorded as a release gate and no automatic breaking upgrade was applied.
- **2026-08-18 — Egress IAP enforcement:** Removed `DRY_RUN` from `shiftguard-iap-authz`, registered four exact mTLS Google API host variants observed from the Runtime, and granted only endpoint-scoped `roles/iap.egressor` to the Runtime Agent Identity. Enforcement first denied an unregistered Vertex mTLS session endpoint, proving default-deny behavior. After narrow registration, hosted run `BVrfFoTRIVLG9fHfdSx3` reached `RESOLVED` through all four agents with two actions, failed-first verification, replanning, measured recovery, work order and verified memory. The ingress probe remained healthy: safe request 200 and poisoned request 403/Model Armor block. Local verify passed 71/71 plus build; API revision `shiftguard-api-00007-gk6` now reports enforcement as verified while leaving Fleet compliance provisional until the hosted reliability matrix passes.
- **2026-08-18 — Hosted reliability hardening:** Added the repeatable 10+2 hosted runner and used it to expose a 90-second planner cutoff, one malformed coordinator transfer and one transient managed precondition. Deployed concise 512-token agent outputs, an explicit tool-free coordinator summary, a 120-second transport window and a coordinator-only precondition retry; canary and multiple hero runs then resolved in 67.8–130.9 seconds. The strict matrix remains failed because response-side Model Armor blocked an internal ADK HTTP-header event as prompt injection during an otherwise valid replanning response. The matrix was stopped rather than retrying or weakening security silently; request-only Model Armor requires explicit approval.
- **2026-08-18 — Request-only Model Armor and 12/12 hosted gate:** Created a separate fail-closed request-only ingress extension, preserving the egress extension, and reproved safe HTTP 200 / poisoned HTTP 403. Reliability runs then exposed empty/transfer-only ADK streams and Gemini 3.6 on-demand 429/120-second timeouts. Added one user-approved retry only for HTTP 200 empty/transfer-only read-specialist streams, split Runtime Planner into a simulation-only `recovery_planner_reader` identity, routed replanning deterministically without a redundant Coordinator call, and deployed GA Gemini 3.5 Flash-Lite for all bounded agents. Operations revision `shiftguard-operations-00009-42z`, API revision `shiftguard-api-00008-82d` and the updated Runtime passed local 71/71 tests plus build and an uninterrupted 12/12 hosted matrix with p95 71.7 seconds. The public status now reports the named Fleet capabilities as genuinely demonstrated.
