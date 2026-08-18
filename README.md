# ShiftGuard Fleet

> Agentic where judgment is useful. Deterministic where safety matters.

ShiftGuard is an autonomous factory incident-response fleet for a synthetic digital twin. It detects correlated process drift, delegates investigation and recovery planning to four bounded specialists, executes only policy-approved simulator actions, and independently verifies whether the intervention worked.

## Fastest demo

Prerequisites: Node 24.13+ and npm 11.8+.

```bash
npm install
npm run demo
```

Open <http://localhost:3000>, open **Demo Controls**, keep **Cooling degradation**, and select **Start autonomous run**. The backend continues if the page closes.

The credential-free recorded run demonstrates the default resistant-cooling path:

```text
healthy telemetry
→ correlated drift
→ incident created without a prompt
→ Process Investigator delegated
→ Recovery Planner compares options
→ deterministic policy authorizes throughput -8%
→ Verification Agent rejects recovery
→ Coordinator replans
→ deterministic policy authorizes 18% load transfer
→ Verification Agent proves recovery
→ work order
→ verified memory promotion
```

The factory map visualizes the same state: healthy material flow moves between machines, degraded flow slows and turns amber, a failed M-04 interrupts adjacent connectors, and verified load transfer restores or reroutes the animation. Motion is disabled when the operating system requests reduced motion.

Choose **Conflicting temperature sensor** to verify abstention: contradictory evidence creates a calibration work order and no production mutation.

The Incident Lab also includes flow-restriction, pump-leakage and valve-lag presets. Recovery is no longer one fixed animation: the measured pattern changes the available actions and their physical effect. Flow restriction can require a coolant bypass, pump leakage can require a standby pump or human-approved shutdown, and a responsive valve controller can recover in one attempt. An ineffective action may merely stabilize the process, and two unsuccessful attempts escalate without creating trusted memory.

Select **Custom composite** to combine cooling loss, restricted flow, pump leakage, valve delay, extra load, sensor bias and independent process/sensor onset times. These are raw digital-twin inputs; the downstream investigator receives telemetry, not the selected scenario name or an expected answer. A sufficiently mild custom run correctly finishes with **No actionable deviation** and no intervention.

High-risk shutdown is a genuine stop point: the backend persists a proposed action, waits for **Approve** or **Reject**, performs no mutation while waiting, revalidates policy after approval, and escalates without trusted learning after rejection.

## Honesty boundary

Recorded mode uses deterministic local adapters and a telemetry-driven heuristic investigator/planner, and labels itself accordingly. It proves causal simulator, policy, verification, approval and state-machine behavior; it does not prove Gemini judgment. It does not claim Agent Runtime, Agent Registry, Memory Bank, Agent Identity, Agent Gateway, Model Armor or managed Agent Observability execution.

The hosted application runs on public/private Cloud Run services with Firestore durable state and Cloud Tasks scheduling. The real four-role Google ADK fleet is deployed through Vertex `AdkApp` to Agent Runtime in `shadow-moc-hackathon` / `europe-west1`, invokes Gemini 3.6 Flash, uses a dedicated Agent Identity, appears honestly as one fleet in Agent Registry, and emits managed Runtime logs and traces. The private Operations endpoint and IAM Credentials endpoint are registered and endpoint-authorized through the persistent Agent-to-Anywhere Gateway. A pre-Model-Armor hosted incident reached `RESOLVED` and wrote verified Memory Bank state. The regional Model Armor template directly blocks the poisoned-maintenance fixture and its Service Extensions roles/content policy are attached, but testing native Vertex interception returned HTTP 500 without a sanitize verdict. That failed transport is not represented as a security block; supported protocol scoping and native Gemini screening remain release gates. IAP is still audit-only and is not represented as enforced.

Automatic actions affect the synthetic digital twin only. ShiftGuard does not certify equipment, predict accidents or directly control industrial machinery.

The synthetic M-04 baseline and cooling-degradation signature are ratio-calibrated against 30 isolated measured cycles from the UCI Condition Monitoring of Hydraulic Systems dataset. This grounding does not validate intervention outcomes; all recovery effects remain explicitly simulated.

## Project documentation

- [Project state](docs/PROJECT_STATE.md)
- [Commands](docs/COMMANDS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Four-minute demo](docs/DEMO_SCRIPT.md)
- [Submission provenance](docs/SUBMISSION_PROVENANCE.md)
- [Limitations](docs/LIMITATIONS.md)
- [Dataset calibration and attribution](docs/DATASET_ATTRIBUTION.md)
