# Shadow MOC — Evaluation report

**Last verified:** 2026-08-13

## What is evaluated

All evaluations use synthetic Northstar records and the credential-free recorded adapters. Each case sends raw text through the same event-ingestion service, worker, entity resolver, graph repository, deterministic policy, immutable finding revision, and case workflow used by the guided demo.

Expected outcomes exist only in `evals/`; Docker production images do not copy that directory.

| Suite | Mix | Command | Result |
| --- | --- | --- | --- |
| P0 | 4 critical, 4 covered, 4 ambiguous | `npm test` | Passed |
| P1 | 8 critical, 8 covered, 8 ambiguous | `npm test` or `npm run evals -- p1-24-cases.json` | Passed |
| P2 | 12 critical, 12 covered, 12 ambiguous | `npm run evals` | 36/36 passed |

The P1 gate asserts 100% critical-gap recall, zero recorded benign false alerts, 100% citation resolution/checksum validity, and 100% abstention for deliberately underspecified records. The suite additionally checks instruction-like source text becomes `UNDETERMINED`.

The full Vitest suite currently contains 50 tests. Beyond the balanced text benchmark it verifies `NO_RELEVANT_CHANGE`, unknown replacements, unrelated changes without findings, multiple changes and unfamiliar exchange wording, delayed/out-of-order delivery, rollback, correction, cross-run supersession rejection, same-time contradiction, duplicate fact collapse, signed sessions, MIME spoofing, artifact limits, and three genuine post-freeze PDF/image challenge inputs.

The separate Playwright winning-scenario test passed in installed Google Chrome. It exercises the visible unfamiliar-input workflow through `CRITICAL_EVIDENCE_GAP`, ordinary engineering-evidence upload, a new `SUPPORTED` revision, `AWAITING_HUMAN_APPROVAL`, and explicit human closure.

## Important limitation

These are **not** claimed as live-Gemini or production accuracy results. Recorded adapters prove the deterministic workflow, test fixtures, citations, state transitions, and safety boundaries. A separate live-cloud evaluation must establish model extraction quality, Pub/Sub redelivery behavior, Spanner Graph results, Cloud Run p95 latency, and ten successful hosted runs before any hosted reliability claim is made.

Three manually uploadable post-freeze inputs live under `output/`: two rendered PDFs and one PNG. They are not included in recorded responses, prompts, runtime fixtures, or production images. They are structural/multimodal release inputs for the future live gate, not evidence of live accuracy today.

## Reproduce

```bash
npm run verify
npm run evals
npm run test:e2e
```

Use Node `>=24.13.0` and npm `>=11.8.0`.
