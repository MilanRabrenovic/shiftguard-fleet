# ShiftGuard Fleet

> Agentic where judgment is useful. Deterministic where safety matters.

ShiftGuard is an autonomous factory incident-response fleet for a synthetic digital twin. It detects correlated process drift, delegates investigation and recovery planning to four bounded specialists, executes only policy-approved simulator actions, and independently verifies whether the intervention worked.

## Fastest demo

- Hosted live demo: <https://shiftguard-api-gv4pc65ieq-ew.a.run.app/>
- Public source: <https://github.com/MilanRabrenovic/shiftguard-fleet>

Prerequisites: Node 24.13+ and npm 11.8+.

```bash
npm install
npm run demo
```

Open <http://localhost:3000>, select **Run demo scenario**, keep **Thermal-hydraulic drift**, and select **Start scenario**. The backend continues if the page closes.

The credential-free recorded run demonstrates the default resistant-cooling path:

```text
healthy telemetry
→ correlated drift
→ incident created without a prompt
→ Process Investigator delegated
→ verified historical memory retrieved before investigation
→ Recovery Planner returns a structured option selection
→ deterministic policy authorizes throughput -8%
→ Verification Agent rejects recovery
→ Coordinator replans
→ deterministic policy authorizes 18% load transfer
→ Verification Agent proves recovery
→ work order
→ verified memory promotion
```

Planner selection is no longer inferred from option order. The agent returns a strict `selectedOptionId` with evidence references; invalid or repeated selections fail closed without simulator mutation. Planning forecasts expose direction, disruption and uncertainty, never hidden future telemetry.

The factory map visualizes the same state: healthy material flow moves between machines, degraded flow slows and turns amber, a failed M-04 interrupts adjacent connectors, and verified load transfer restores or reroutes the animation. Motion is disabled when the operating system requests reduced motion.

Choose **Conflicting temperature sensor** to verify abstention: contradictory evidence creates a calibration work order and no production mutation.

The Incident Lab also includes flow-restriction, pump-leakage and valve-lag presets. Recovery is no longer one fixed animation: the measured pattern changes the available actions and their physical effect. Flow restriction can require a coolant bypass, pump leakage can require a standby pump or human-approved shutdown, and a responsive valve controller can recover in one attempt. An ineffective action may merely stabilize the process, and two unsuccessful attempts escalate without creating trusted memory.

Select **Custom composite** to combine cooling loss, restricted flow, pump leakage, valve delay, extra load, sensor bias and independent process/sensor onset times. These are raw digital-twin inputs; the downstream investigator receives telemetry, not the selected scenario name or an expected answer. A sufficiently mild custom run correctly finishes with **No actionable deviation** and no intervention.

High-risk shutdown is a genuine stop point: the backend persists a proposed action, waits for **Approve** or **Reject**, performs no mutation while waiting, revalidates policy after approval, and escalates without trusted learning after rejection.

## Honesty boundary

Recorded mode uses deterministic local adapters and a telemetry-driven heuristic investigator/planner, and labels itself accordingly. It proves causal simulator, policy, verification, approval and state-machine behavior; it does not prove Gemini judgment. It does not claim Agent Runtime, Agent Registry, Memory Bank, Agent Identity, Agent Gateway, Model Armor or managed Agent Observability execution.

The hosted application runs on public/private Cloud Run services with Firestore durable state and Cloud Tasks scheduling. The real four-role Google ADK fleet is deployed through Vertex `AdkApp` to Agent Runtime in `shadow-moc-hackathon` / `europe-west1`, invokes GA Gemini 3.5 Flash-Lite, uses a dedicated Agent Identity, appears honestly as one fleet in Agent Registry, and emits managed Runtime logs and traces. The Runtime is bound to separate persistent Agent-to-Anywhere and Client-to-Agent Gateways. The egress Gateway enforces IAP authorization against individually registered private Operations and required Google API endpoints; an unregistered endpoint is denied. The ingress Gateway applies the regional fail-closed Model Armor template to ADK `streamQuery` requests. Response screening is deliberately excluded because ADK streams internal transport frames alongside model output. A live safe request returned HTTP 200, a poisoned maintenance prompt was blocked with HTTP 403 before agent execution, and the hosted 10+2 matrix passed with p95 71.7 seconds.

The deployed Planner returns a strict structured option selection after one governed batch read of bounded qualitative forecasts. Deterministic code validates that selection and separately authorizes execution. The deployed Memory Bank flow retrieves verified history before investigation and later promotes only independently verified recovery. A seed/following-run proof retrieved and cited managed memory, and the updated hosted 10+2 matrix passed 12/12 with p95 71.687 seconds.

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
