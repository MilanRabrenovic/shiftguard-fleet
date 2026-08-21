# ShiftGuard Fleet — Limitations

- The factory is a small synthetic digital twin, not a mechanical-engineering or failure-probability model. Its cooling signature is ratio-calibrated against measured UCI hydraulic test-rig cycles, but this does not make the simulated plant or interventions experimentally validated.
- Judge freedom is intentionally bounded to known synthetic physics. The Incident Lab composes six disturbance dimensions and timing, but it is not an arbitrary factory builder or a real process simulator.
- Automatic actions mutate only simulator state.
- Process Deviation Index is a deterministic visualization of normalized deviations, not accident probability.
- Recorded agents use telemetry-driven deterministic heuristics. They demonstrate causal workflow, wrong-action failure, replanning, approval, verification and trust boundaries, but not live Gemini investigation/planning quality.
- The causal action model is intentionally small and deterministic. It is designed to make actions independently testable, not to reproduce a real hydraulic plant.
- The Google managed Fleet stack is provisioned and live-verified in `shadow-moc-hackathon` / `europe-west1`, but that proof applies only to this synthetic ShiftGuard deployment—not to a real industrial environment.
- Isolated ShiftGuard Terraform has been applied for Firestore, Pub/Sub, Cloud Tasks, IAM and Cloud Run. Agent Platform resources were configured separately and are documented as such. The legacy Terraform remains pre-pivot and must not be used for ShiftGuard.
- No real PLC, SCADA, CMMS, ERP or industrial hardware integration exists.
- The product does not certify equipment, predict accidents or replace an operator/engineer.
- Identity, Gateway, Registry, Runtime, Memory Bank, Model Armor and managed Observability have live proof for the hosted demo. Recorded mode and local fallbacks do not count as that proof.
- The Python ADK fleet is deployed to Agent Runtime and uses Gemini 3.5 Flash-Lite. Its judgment remains bounded by deterministic option generation, policy, mutation and verification.
- The production Node audit has no critical/high findings; eight upstream transitive findings remain (seven moderate, one low).
- The UCI calibration subset isolates cooler labels while other component labels remain healthy, but the public dataset still comes from a hydraulic test rig rather than this fictional factory. Aggregate reference bands validate direction and scale only.
