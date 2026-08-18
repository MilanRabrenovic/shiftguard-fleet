# Shadow MOC — Safety boundary and limitations

Shadow MOC is review-assistance software for fictional synthetic demonstrations. It detects possible evidence-coverage drift; it does not predict accidents, establish causal safety, certify equipment, or replace a formal management-of-change process.

- Gemini is constrained to fact extraction and evidence explanation. Deterministic code chooses every finding state.
- Extraction confidence describes extraction quality only. Shadow MOC shows no numeric danger or risk score.
- A `SUPPORTED` finding means the supplied evidence appears to cover the modeled configuration. It does not certify the configuration as safe.
- A review case cannot close automatically. A human must explicitly approve a current `SUPPORTED` revision.
- Ambiguous identity affecting a known assumption causes `UNDETERMINED`; an unrelated unknown change produces a run-level request for baseline context without creating a safety finding.
- Documentary/nameplate information without an operational change produces `NO_RELEVANT_CHANGE`; it is retained without a false case.
- Images are used only for text, document, diagram, screenshot, and nameplate facts. Shadow MOC does not infer equipment condition or failure from a general photograph.
- The recorded benchmark measures deterministic behavior over synthetic fixtures, not live model accuracy or operational performance.
- The live cloud architecture has not been provisioned or validated in the intended GCP project. No Cloud Run URL, live Gemini result, or real industrial integration is claimed.
- Cloud Storage has a one-day lifecycle and session access expires after 24 hours, but scheduled deletion of expired durable Spanner guest records is not implemented yet; this blocks public live release.
- Current Google ADK/Cloud dependency trees retain transitive audit advisories. Direct static/upload parser advisories were removed, but the remaining tree must be re-audited before deployment.
- This project uses no real PLC, CMMS, SAP, Maximo, customer, or incident data.
