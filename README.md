# Shadow MOC

> Safety evidence should expire when the assumptions supporting it change.

Shadow MOC detects configuration drift that existing safety evidence does not cover. One operational change can look routine; another can make the accumulated current setup no longer match what was approved. It is a review-assistance system, not a safety certification or accident-prediction system.

## Fastest local demo

Prerequisites: Node 24.13.0+ and npm 11.8.0+.

```bash
npm install
npm run demo
```

Open `http://localhost:3000`. Submit one operational change, then submit a later change to the **same run** using **Add to this run**. Inspect the derived **Before -> Current Configuration**, then upload engineering evidence and approve closure. Use **New run** only to begin a separate investigation. The interface visibly labels this mode as **Recorded Demo Mode**, and its trace labels recorded adapters honestly.

With Docker installed:

```bash
docker compose up --build
```

## What a submission actually does

Manual judge text, JSON, PDF, or document images enter the normal path:

```text
artifact -> ingestion -> extraction -> alias resolution -> temporal snapshot
         -> deterministic policy -> finding/case
```

The server stamps `observedAt`; the source supplies `occurredAt`. Late delivery does not change reconstructed plant state. Nameplate-only evidence produces `NO_RELEVANT_CHANGE` and no false safety finding.

## What the backup sample button does

The demo button reads only three raw fixtures and submits them through normal event ingestion:

```text
maintenance_event.json → P-18 failed; P-31 installed temporarily
plc_audit.json         → LIC-204 setpoint 82 → 94
procurement_document.pdf → P-31 datasheet
```

It passes no expected finding, danger flag, missing-MOC flag, or resolution hint to the worker, model, graph, or policy engine.

The recorded demo is for local reproducibility. Live mode has no recorded fallback; real Gemini/Google service labels appear only in a real live deployment.

## Cloud setup

Do not run this unless you intend to configure a billing-enabled Google Cloud project:

```bash
gcloud init
gcloud config set project YOUR_PROJECT_ID
npm run bootstrap:gcp -- --dry-run
npm run bootstrap:gcp
```

The bootstrap creates a `free-instance` Spanner instance only when it does not already exist. It supports Spanner Graph, lasts 90 days, and is intentionally outside Terraform. One free instance is available per project lifecycle; do not delete it.

Terraform in `infra/terraform` references that existing instance. It includes `prevent_destroy` for the application database. A paid Spanner instance is refused unless `ALLOW_PAID_SPANNER=true` is explicitly set. The live deployment code is implemented but has **not** been applied or verified in a Google Cloud project. P1 Custom Sandbox remains hidden, and hosted release gates plus durable record cleanup remain open. Follow the gated runbook in [commands](docs/COMMANDS.md).

## Commands

```bash
npm run doctor
npm run typecheck
npm test
npm run evals
npm run verify
npm run test:e2e
```

`npm run dev:live` starts only with a complete live Cloud configuration; it never silently substitutes recorded AI results.

## Project handoff

The repository keeps its live status and operating instructions current for future chats and contributors:

- [Working agreement](AGENTS.md) — mandatory safety, demo-integrity, documentation, and cloud guardrails.
- [Project state](docs/PROJECT_STATE.md) — implemented scope, verified results, live-cloud gaps, and next priorities.
- [Commands and runbook](docs/COMMANDS.md) — local demo, testing, Docker, API smoke tests, environment variables, and cloud-bootstrap instructions.
- [Architecture notes](docs/ARCHITECTURE.md) — trust boundary, data flow, and deployment modes.
- [Evaluation report](docs/EVALUATION.md) — what the 12/24/36-case recorded benchmarks prove, and what they do not.
- [Demo script](docs/DEMO_SCRIPT.md) — four-minute judge walkthrough and the truthful demo-integrity response.
- [Safety limitations](docs/LIMITATIONS.md) — submission-ready safety boundary and known constraints.
