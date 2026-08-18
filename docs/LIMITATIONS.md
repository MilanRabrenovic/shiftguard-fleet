# ShiftGuard Fleet — Limitations

- The factory is a small synthetic digital twin, not a mechanical-engineering or failure-probability model.
- Automatic actions mutate only simulator state.
- Process Deviation Index is a deterministic visualization of normalized deviations, not accident probability.
- Recorded agents demonstrate workflow and boundaries, not live Gemini quality.
- The Google managed Fleet stack has not been provisioned or verified.
- Isolated ShiftGuard Terraform is formatted and provider-validated but has not been planned or applied. The legacy Terraform remains pre-pivot and must not be used for ShiftGuard.
- No real PLC, SCADA, CMMS, ERP or industrial hardware integration exists.
- The product does not certify equipment, predict accidents or replace an operator/engineer.
- Identity, Gateway, Registry, Runtime, Memory Bank, Model Armor and managed Observability claims remain blocked until real proof exists.
- Python ADK dependencies and the fleet module were import-tested locally, but no Gemini call or Agent Runtime deployment has been made.
