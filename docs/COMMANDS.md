# Shadow MOC — Commands and Runbook

Run all commands from the repository root:

```bash
cd "/Users/milanrabrenovic/local/Hackatons/03 - Shadow MOC"
```

## Prerequisites

- Node.js `>=24.13.0` (the repository pins `24.14.0` in `.nvmrc`)
- npm `>=11.8.0`
- Google Chrome for `npm run test:e2e`
- Docker Desktop only for the Compose route
- Google Cloud CLI and authenticated Application Default Credentials only for later live-cloud work

Check the environment:

```bash
node --version
npm --version
npm run doctor
```

`npm run doctor` requires only Node/npm. Missing Docker and `gcloud` are warnings unless that workflow is requested:

```bash
npm run doctor -- --docker
npm run doctor -- --live
```

## Install dependencies

```bash
npm install
```

If your shell is not using Node 24, activate/install the version named in `.nvmrc` before installing. For example, with nvm:

```bash
nvm install
nvm use
npm install
```

## Fastest credential-free demo

```bash
npm run demo
```

Then open <http://localhost:3000>.

The server builds the React UI and starts the recorded runtime. In the UI:

1. Edit the unfamiliar evidence text or choose a supported document, then select **Investigate evidence**. **Load bundled sample** remains available as a secondary backup.
2. Review provenance/checksum, extracted changes, **Before -> Current Configuration**, graph path, citations, deterministic finding, and case.
3. Upload the prefilled fictional engineering-review text.
4. Confirm a new `SUPPORTED` finding revision moves the case to `AWAITING_HUMAN_APPROVAL`.
5. Approve closure as a human reviewer.

Stop the server with `Ctrl+C`.

## Development commands

```bash
# Build the production UI once, then run Fastify in watch mode on port 3000.
npm run build
npm run dev

# Run only the Vite UI development server (port printed by Vite).
# It does not replace the Fastify API; run `npm run dev` separately when API calls are needed.
npm run dev:ui -w @shadow-moc/web-api

# Run only the Fastify server after a build.
npm run start

# Run the private worker locally only after live Cloud variables/ADC are configured.
npm run dev:worker
```

## Test and quality gates

```bash
# TypeScript only
npm run typecheck

# Vitest suite once
npm test

# Vitest in watch mode
npm run test:watch

# Required local gate: typecheck + tests + production build
npm run verify

# Browser winning-scenario journey (uses installed Google Chrome)
npm run test:e2e

# Print the 36-case recorded evaluation report (default).
npm run evals

# Print the P1 24-case recorded report instead.
npm run evals -- p1-24-cases.json
```

The verified suite covers deterministic policy, asset-alias resolution, finding/case transitions, idempotency, manual-versus-demo ingestion equivalence, forbidden metadata, raw-fixture integrity, source-citation resolution, prompt-injection abstention, and exclusion of evaluation data from the Docker image. `npm run test:e2e` starts or reuses the recorded server and executes the unfamiliar-input → evidence → human-closure journey in Google Chrome. `npm run evals` is a recorded-adapter report, not a live Gemini score.

Generate the post-freeze multimodal challenge inputs only when their source needs to change:

```bash
python3 scripts/generate-live-challenge-docs.py
```

The committed outputs are in `output/pdf/` and `output/images/`. They are excluded from production container builds.

## Docker recorded demo

```bash
docker compose up --build
```

Open <http://localhost:3000>. Stop containers with `Ctrl+C`; add `-d` only when you deliberately want detached execution. This path uses `SHADOW_MOC_MODE=recorded` and needs no credentials.

## API smoke test (recorded mode)

Start the app in one terminal:

```bash
npm run demo
```

In another terminal, create a run and submit unfamiliar text through the manual multipart endpoint:

```bash
RUN_ID="$(curl -sS -X POST http://localhost:3000/api/v1/runs \
  -H 'content-type: application/json' -d '{}' | node -pe 'JSON.parse(fs.readFileSync(0)).runId')"

curl -sS -X POST "http://localhost:3000/api/v1/runs/${RUN_ID}/artifacts" \
  -F 'text=P-18 was replaced with P-31 temporarily. LIC-204 setpoint changed from 82 to 94.' \
  -F 'filename=unseen-note.txt' \
  -F 'mimeType=text/plain' \
  -F 'sourceSystem=judge-note' \
  -F 'occurredAt=2026-08-13T10:00:00.000Z' \
  -F "idempotencyKey=manual-${RUN_ID}"

curl -sS "http://localhost:3000/api/v1/runs/${RUN_ID}"
```

The bundled backup remains:

```bash
curl -sS -X POST http://localhost:3000/api/v1/demo/scenarios/compound-change/run \
  -H 'content-type: application/json' \
  -d '{}'
```

Copy its returned `runId`, then inspect it:

```bash
curl -sS http://localhost:3000/api/v1/runs/REPLACE_WITH_RUN_ID
curl -sS http://localhost:3000/readyz
curl -sS http://localhost:3000/healthz
```

The guided endpoint must never accept expected-result metadata. For example, this must return `400`:

```bash
curl -i -X POST http://localhost:3000/api/v1/demo/scenarios/compound-change/run \
  -H 'content-type: application/json' \
  -d '{"expectedFinding":"CRITICAL_EVIDENCE_GAP"}'
```

Optional raw scenario variants use the same endpoint shape. These scenario names select fixture ordering only; they never enter envelopes, prompts, graph inputs, or policy inputs:

```bash
curl -sS -X POST http://localhost:3000/api/v1/demo/scenarios/benign-covered/run \
  -H 'content-type: application/json' \
  -d '{}'

curl -sS -X POST http://localhost:3000/api/v1/demo/scenarios/ambiguous-input/run \
  -H 'content-type: application/json' \
  -d '{}'
```

## Google Cloud bootstrap — explicit, not routine

> **Do not run these commands until the user has explicitly approved use of a specific billing-enabled Google Cloud project.**

Install `gcloud`, authenticate, choose the exact project, and inspect the bootstrap action:

```bash
gcloud init
gcloud auth application-default login
gcloud config set project YOUR_PROJECT_ID
npm run bootstrap:gcp -- --dry-run
```

Only after reviewing the output and receiving approval:

```bash
npm run bootstrap:gcp
```

This script creates `shadow-moc-free` only when absent, using Spanner `free-instance` in `regional-us-central1`, and creates `shadow-moc` Artifact Registry only when absent. It will not replace or delete an existing instance, refuses an existing paid instance unless `ALLOW_PAID_SPANNER=true` is explicitly supplied, and leaves the free instance outside Terraform.

### Terraform status

The live deployment source is ready to exercise but unverified. Do **not** run the following until the user has explicitly approved the selected project and reviewed the plan.

```bash
# After bootstrap:gcp has created the Artifact Registry repository.
export PROJECT_ID="YOUR_PROJECT_ID"
export REGION="us-central1"
export RELEASE="demo-$(date +%Y%m%d%H%M%S)"
export REGISTRY="${REGION}-docker.pkg.dev/${PROJECT_ID}/shadow-moc"
export JUDGE_ACCESS_CODE_SECRET_ID="shadow-moc-judge-access-code"
export SESSION_SECRET_ID="shadow-moc-session-secret"

# Create these two secrets and add their values in Secret Manager before Terraform.
# Do not put either secret value in tfvars, source control, or shell history.
gcloud secrets create "${JUDGE_ACCESS_CODE_SECRET_ID}" --replication-policy=automatic
gcloud secrets create "${SESSION_SECRET_ID}" --replication-policy=automatic

# Build the separate public API and private worker images. Neither image copies evals/.
gcloud builds submit --config=cloudbuild.api.yaml --substitutions=_IMAGE="${REGISTRY}/web-api:${RELEASE}"
gcloud builds submit --config=cloudbuild.worker.yaml --substitutions=_IMAGE="${REGISTRY}/worker:${RELEASE}"

terraform -chdir=infra/terraform init
terraform -chdir=infra/terraform plan \
  -var="project_id=${PROJECT_ID}" \
  -var="container_image=${REGISTRY}/web-api:${RELEASE}" \
  -var="worker_image=${REGISTRY}/worker:${RELEASE}" \
  -var="judge_access_code_secret_id=${JUDGE_ACCESS_CODE_SECRET_ID}" \
  -var="session_secret_id=${SESSION_SECRET_ID}"

# Apply only after reviewing the plan and receiving explicit approval.
terraform -chdir=infra/terraform apply \
  -var="project_id=${PROJECT_ID}" \
  -var="container_image=${REGISTRY}/web-api:${RELEASE}" \
  -var="worker_image=${REGISTRY}/worker:${RELEASE}" \
  -var="judge_access_code_secret_id=${JUDGE_ACCESS_CODE_SECRET_ID}" \
  -var="session_secret_id=${SESSION_SECRET_ID}"

# Seed the fictional baseline evidence after the database and bucket exist.
export GOOGLE_CLOUD_PROJECT="${PROJECT_ID}"
export SHADOW_MOC_ARTIFACT_BUCKET="${PROJECT_ID}-shadow-moc-artifacts"
npm run seed:gcp

terraform -chdir=infra/terraform output -raw public_url
```

The Cloud Run services use service identities; do not set `GOOGLE_APPLICATION_CREDENTIALS` in Cloud Run. Use `gcloud auth application-default login` only for local live development or the seed script.

### Optional P1 live integrations

Model Armor is disabled unless `SHADOW_MOC_MODEL_ARMOR_TEMPLATE` is a full template resource name. When configured, the worker screens untrusted artifact text before it reaches Gemini; an unavailable or failed screening call fails the message instead of bypassing the guard.

Google Chat is disabled unless Terraform receives the ID of an already-created Secret Manager secret containing a fixed incoming-webhook URL. Do not put webhook URLs in source control or accept them from demo/API clients.

```bash
terraform -chdir=infra/terraform plan \
  -var="project_id=${PROJECT_ID}" \
  -var="container_image=${REGISTRY}/web-api:${RELEASE}" \
  -var="worker_image=${REGISTRY}/worker:${RELEASE}" \
  -var="judge_access_code_secret_id=${JUDGE_ACCESS_CODE_SECRET_ID}" \
  -var="session_secret_id=${SESSION_SECRET_ID}" \
  -var="model_armor_template=projects/${PROJECT_ID}/locations/us-central1/templates/SHADOW_MOC_TEMPLATE" \
  -var="google_chat_webhook_secret_id=shadow-moc-google-chat-webhook"
```

### Live-cloud test commands

Once deployed, substitute the Terraform output into `LIVE_URL`, authenticate, and start a judge-owned run:

```bash
export LIVE_URL="https://REPLACE_WITH_CLOUD_RUN_URL"
curl -sS -c /tmp/shadow-moc-judge.cookies -X POST "${LIVE_URL}/api/v1/judge/session" \
  -H 'content-type: application/json' \
  -d '{"code":"REPLACE_WITH_JUDGE_CODE"}'

curl -sS -b /tmp/shadow-moc-judge.cookies -X POST "${LIVE_URL}/api/v1/runs" \
  -H 'content-type: application/json' -d '{}'
curl -sS "${LIVE_URL}/readyz"
```

Repeat the scenario ten times with fresh run IDs, record duration and output, and verify that every critical result has citations, a graph path, and deterministic rule IDs. Do not call the live system verified before this gate passes.

## Environment variables

Copy only when configuring a real environment; the recorded demo needs none:

```bash
cp .env.example .env
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `SHADOW_MOC_MODE` | `recorded` | Credential-free `recorded` mode is the verified local path. `live` runs only with complete Cloud configuration and never falls back. |
| `PORT` | `3000` | Fastify listen port. |
| `GOOGLE_CLOUD_PROJECT` | none | Target GCP project for future live adapters. |
| `GOOGLE_CLOUD_LOCATION` | `global` | Vertex/Google Cloud location setting. |
| `GOOGLE_GENAI_USE_VERTEXAI` | `TRUE` in Cloud Run | Selects Vertex AI for the live ADK model gateway. |
| `SHADOW_MOC_SPANNER_INSTANCE` | `shadow-moc-free` | Existing free Spanner instance name. |
| `SHADOW_MOC_SPANNER_DATABASE` | `shadow_moc` | Application database name. |
| `SHADOW_MOC_ARTIFACT_BUCKET` | none | Future Cloud Storage bucket. |
| `SHADOW_MOC_PUBSUB_TOPIC` | `shadow-moc-investigations` | Future investigation event topic. |
| `SHADOW_MOC_JUDGE_ACCESS_CODE` | unset live | Required live judge code; Terraform injects it from Secret Manager. |
| `SHADOW_MOC_SESSION_SECRET` | unset live | Required high-entropy cookie signing secret; Terraform injects it from Secret Manager. |
| `SHADOW_MOC_CUSTOM_SANDBOX_ENABLED` | `false` | Keep false until the P1 baseline drafting and sandbox-run gates are complete. |
| `SHADOW_MOC_ARTIFACT_REGION` | `us-central1` | Artifact Registry region used by `bootstrap:gcp`. |
| `SHADOW_MOC_ARTIFACT_REPOSITORY` | `shadow-moc` | Artifact Registry repository created only when absent. |
| `SHADOW_MOC_MODEL_ARMOR_TEMPLATE` | unset | Optional full Model Armor template resource. When set, live worker prompt screening fails closed. |
| `SHADOW_MOC_MODEL_ARMOR_LOCATION` | `us-central1` | Regional endpoint for the configured Model Armor template. |
| `SHADOW_MOC_GOOGLE_CHAT_WEBHOOK` | unset | Worker-only fixed Google Chat incoming webhook. In Cloud Run, inject it from Secret Manager rather than `.env`. |
| `ALLOW_PAID_SPANNER` | unset | Explicit emergency override only; never set by default. |

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `npm run doctor` says Node/npm failed | Activate Node 24.13+ and npm 11.8+; use `nvm install && nvm use` if applicable. |
| Browser shows “UI has not been built” | Run `npm run build`, then `npm run start` or `npm run dev`. |
| Port 3000 is busy | Stop the existing process or set another `PORT`, for example `PORT=3001 npm run demo`. |
| `SHADOW_MOC_MODE=live` fails immediately | Expected without all Cloud environment variables and Application Default Credentials. It must not fall back to recorded output. |
| Live page returns `401` for mutations | Start a judge session with the access code; baseline/public routes intentionally remain open. |
| Docker command fails | Install/start Docker Desktop, then rerun `docker compose up --build`. |
| GCP bootstrap fails | Confirm `gcloud` is installed, authenticated, project-selected, billing-enabled, and that the project’s single free Spanner instance has not already been deleted. |

## Documentation handoff rule

When any command, runtime prerequisite, environment variable, port, cloud workflow, or test gate changes, update this file in the same change. When current implementation/deployment state changes, also update [PROJECT_STATE.md](PROJECT_STATE.md) and append its handoff log.
