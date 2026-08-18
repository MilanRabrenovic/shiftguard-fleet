# ShiftGuard Fleet — Commands

Run from:

```bash
cd "/Users/milanrabrenovic/local/Hackatons/03 - Shadow MOC"
```

## Local demo

```bash
npm install
npm run demo
```

Open <http://localhost:3000>. Stop with `Ctrl+C`.

Docker alternative:

```bash
docker compose up --build
```

## Development

```bash
npm run build
npm run dev
```

The Fastify application uses port `3000`. Vite-only UI development remains:

```bash
npm run dev:ui -w @shadow-moc/web-api
```

## Verification

```bash
npm run typecheck
npm test
npm run build
npm run verify
npm run test:e2e
```

If the system shell is still on Node 20, use the bundled workspace runtime for release verification:

```bash
PATH="/Users/milanrabrenovic/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH" npm run verify
```

`npm run test:e2e` builds and starts an isolated recorded server on port `3100`, then verifies three Chrome journeys: failed-first-action/recovery, flow-restriction partial stabilization/replanning, and pump-leakage human approval. It does not reuse the development server on port `3000`.

## API smoke test

```bash
RUN_ID="$(curl -sS -X POST http://localhost:3000/api/v1/scenario-runs \
  -H 'content-type: application/json' \
  -d '{"scenario":"COOLING_DEGRADATION","driftStrength":"NOMINAL","firstResponse":"RESISTANT","speed":"FAST"}' \
  | node -pe 'JSON.parse(fs.readFileSync(0)).id')"

curl -sS -X POST "http://localhost:3000/api/v1/scenario-runs/${RUN_ID}/start"
curl -sS "http://localhost:3000/api/v1/scenario-runs/${RUN_ID}"
curl -sS http://localhost:3000/api/v1/public/status
```

Custom composite example (raw controls only):

```bash
curl -sS -X POST http://localhost:3000/api/v1/scenario-runs \
  -H 'content-type: application/json' \
  -d '{"scenario":"CUSTOM_COMPOSITE","driftStrength":"NOMINAL","firstResponse":"RESISTANT","speed":"FAST","custom":{"coolingLossPercent":25,"flowRestrictionPercent":32,"pumpLeakagePercent":0,"valveLagMs":0,"loadIncreasePercent":8,"temperatureSensorBiasC":0,"processOnsetStep":1,"sensorOnsetStep":2}}'
```

Valid custom ranges are enforced by the shared contract: cooling loss `0–97%`, flow restriction `0–40%`, pump leakage `0–40%`, valve lag `0–600 ms`, load increase `0–25%`, sensor bias `0–25 °C`, and onset steps `1–4`.

## Useful judge tests

- **Default cooling / Resistant:** first action fails; second action recovers.
- **Valve lag / Responsive:** controller reset can recover in one attempt.
- **Flow restriction / Resistant:** throughput reduction may partially stabilize; bypass must complete recovery.
- **Pump leakage / Resistant:** high-risk shutdown pauses for human approval; approve verifies a safe stopped state, reject escalates without mutation.
- **Conflicting temperature sensor:** no production mutation; calibration work order and human escalation.
- **Very mild custom composite:** no actionable deviation and no incident.

The page's **Approve action** and **Reject and escalate** controls exercise the persisted approval state. Trusted memory must appear only after a deterministic verified outcome.

## Python ADK source

The live fleet resides in `apps/agent-runtime`. It is deliberately disconnected from recorded mode.

```bash
cd apps/agent-runtime
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
agents-cli playground
```

Do not interpret local playground execution as Agent Runtime or Fleet compliance.

## Private Operations service

This service requires Application Default Credentials and a real Firestore project. It is not part of credential-free recorded mode.

```bash
GOOGLE_CLOUD_PROJECT="your-approved-project" npm run dev:operations
```

It serves `/healthz`, `/readyz` and the private `/internal/tools/*` endpoints on port `8080` by default. Cloud Run IAM is the service-level boundary; the application additionally limits each tool to its declared agent role.

## Read-only Agent Platform preflight

```bash
npm run doctor:agent-platform
```

The command checks local CLI/account/project/region consistency only. Passing it does not prove service availability or Fleet compliance.

## ShiftGuard Terraform validation

Run from `infra/shiftguard/terraform` after installing Terraform 1.7 or newer:

```bash
terraform init -backend=false
terraform fmt -recursive -check
terraform validate
```

This is separate from the legacy Terraform and never references `shadow-moc-free`. `terraform plan` and `terraform apply` remain prohibited until the exact project is approved. Apply also requires `allow_apply=true`.

## Cloud stop point

Do not run bootstrap, Terraform, deployment, Registry creation or other cloud mutation until the user supplies and approves the exact project ID.

The approved project is now `shadow-moc-hackathon`. Local authentication and read-only preflight passed on 2026-08-18. API enablement, resource creation, Terraform planning/apply and Agent Runtime deployment still require the next explicit approval.

Before deployment, freeze:

```text
GOOGLE_CLOUD_PROJECT
AGENT_PLATFORM_REGION
VERTEX_LOCATION
REGISTRY_LOCATION
GATEWAY_LOCATION
FIRESTORE_LOCATION
```

The existing `npm run bootstrap:gcp` and `infra/terraform` source belong to the Shadow MOC baseline. Do not use them for ShiftGuard. ShiftGuard infrastructure lives under `infra/shiftguard/terraform` and remains validation-only until resource-creation approval.
