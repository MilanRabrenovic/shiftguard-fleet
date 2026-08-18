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

## Hosted live deployment

Current resources:

```text
Public app       https://shiftguard-api-gv4pc65ieq-ew.a.run.app
Private tools    https://shiftguard-operations-gv4pc65ieq-ew.a.run.app
Agent Runtime    projects/757998470324/locations/europe-west1/reasoningEngines/1012527063879385088
Egress Gateway   projects/shadow-moc-hackathon/locations/europe-west1/agentGateways/shiftguard-egress
Ingress Gateway  projects/shadow-moc-hackathon/locations/europe-west1/agentGateways/shiftguard-ingress
Firestore        projects/shadow-moc-hackathon/databases/shiftguard
Cloud Tasks      projects/shadow-moc-hackathon/locations/europe-west1/queues/shiftguard-simulation
```

Health verification:

```bash
curl -fsS https://shiftguard-api-gv4pc65ieq-ew.a.run.app/readyz
curl -fsS https://shiftguard-api-gv4pc65ieq-ew.a.run.app/api/v1/public/status
```

Runtime, dual Gateway binding, Memory Bank, a governed tool-level Cloud Trace, enforced egress IAP and live ingress Model Armor request-only screening have passed verification. Safe ADK traffic returns HTTP 200 and poisoned input returns a real Model Armor HTTP 403 verdict. The uninterrupted 10+2 hosted matrix passed 12/12 with p95 71.7 seconds on 2026-08-18.

Run the sequential hosted release matrix (10 resistant-cooling hero runs, sensor-conflict abstention and responsive valve recovery):

```bash
PATH="/Users/milanrabrenovic/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH" \
  npm run test:hosted-reliability
```

The command checks live mode, the four-minute limit, all four managed specialists, failed-first/recovered-second verification, idempotency, work-order and verified-memory promotion, abstention without mutation, a one-attempt alternate recovery and forbidden runtime metadata leakage. It runs sequentially with a 30-second quota cooldown between runs and may take 30–45 minutes. Override only for controlled diagnostics with `SHIFTGUARD_RELIABILITY_COOLDOWN_MS`.

Live poisoned-document probe (requires ADC and Node 24 on `PATH`):

```bash
export GOOGLE_CLOUD_PROJECT=shadow-moc-hackathon
export SHADOW_MOC_MODEL_ARMOR_LOCATION=europe-west1
export SHADOW_MOC_MODEL_ARMOR_TEMPLATE=projects/shadow-moc-hackathon/locations/europe-west1/templates/shiftguard-prompt-guard
npm run probe:model-armor
```

End-to-end Agent Gateway ingress proof (one safe ADK request plus one expected Model Armor block):

```bash
export GOOGLE_CLOUD_PROJECT=shadow-moc-hackathon
export AGENT_PLATFORM_REGION=europe-west1
export SHIFTGUARD_AGENT_RUNTIME_RESOURCE=projects/757998470324/locations/europe-west1/reasoningEngines/1012527063879385088
npm run probe:agent-gateway-ingress
```

Expected output contains safe HTTP `200`, poisoned HTTP `403`, `blockedByModelArmor: true`, and two trace IDs for Cloud Logging correlation.

The expected result is `allowed: false`. Model Armor CRUD commands must target the regional endpoint explicitly because gcloud 580 otherwise selected the US regional endpoint on this machine:

```bash
CLOUDSDK_API_ENDPOINT_OVERRIDES_MODELARMOR=https://modelarmor.europe-west1.rep.googleapis.com/ \
  /usr/local/share/google-cloud-sdk/bin/gcloud model-armor templates describe shiftguard-prompt-guard \
  --project=shadow-moc-hackathon --location=europe-west1
```

## Cloud stop point

Do not run bootstrap, Terraform, deployment, Registry creation or other cloud mutation until the user supplies and approves the exact project ID.

The approved project is `shadow-moc-hackathon`. Authentication, application Terraform, Firestore, Pub/Sub, Cloud Tasks, Cloud Run, the full ADK fleet and persistent `shiftguard-egress`/`shiftguard-ingress` Gateways in `europe-west1` were completed on 2026-08-18. The keyless tool-invoker identity and endpoint-scoped IAM Credentials registration are also live. IAP is enforced on egress with endpoint-scoped authorization; do not return it to dry-run or broaden the allowlist without separate explicit approval. The user explicitly approved and the Runtime now carries `GOOGLE_API_PREVENT_AGENT_TOKEN_SHARING_FOR_GCP_SERVICES=False`; do not apply that setting to any other workload. The regional Model Armor template, separate egress/ingress content policies and documented service-agent roles are live; the temporary human admin role has been removed. Do not change either matcher or the screening boundary without separate explicit approval.

Before deployment, freeze:

```text
GOOGLE_CLOUD_PROJECT
AGENT_PLATFORM_REGION
VERTEX_LOCATION
REGISTRY_LOCATION
GATEWAY_LOCATION
FIRESTORE_LOCATION
```

The existing `npm run bootstrap:gcp` and `infra/terraform` source belong to the Shadow MOC baseline. Do not use them for ShiftGuard. ShiftGuard infrastructure lives under `infra/shiftguard/terraform`, is applied in `shadow-moc-hackathon`, remains guarded by `allow_apply=true`, and never references the legacy `shadow-moc-free` Spanner instance.

## Phase 0 managed Agent Runtime probe

The local Homebrew link may not expose `gcloud` on `PATH`; the installed executable is currently:

```bash
/usr/local/share/google-cloud-sdk/bin/gcloud --version
```

The probe uses an ignored temporary Python 3.12 environment. Recreate it if absent:

```bash
python3.12 -m venv tmp/agent-runtime-venv
tmp/agent-runtime-venv/bin/pip install -e apps/agent-runtime
```

The existing managed probe is:

```text
projects/757998470324/locations/europe-west1/reasoningEngines/1012527063879385088
```

Invoke it without creating a resource:

```bash
GOOGLE_CLOUD_PROJECT=shadow-moc-hackathon \
AGENT_PLATFORM_REGION=europe-west1 \
SHIFTGUARD_AGENT_RUNTIME_RESOURCE=projects/757998470324/locations/europe-west1/reasoningEngines/1012527063879385088 \
tmp/agent-runtime-venv/bin/python scripts/invoke-agent-runtime-probe.py
```

Verify the real Registry entry and managed logs:

```bash
/usr/local/share/google-cloud-sdk/bin/gcloud agent-registry agents list \
  --project=shadow-moc-hackathon \
  --location=europe-west1 \
  --filter="displayName:'ShiftGuard'"

/usr/local/share/google-cloud-sdk/bin/gcloud logging read \
  'SEARCH("1012527063879385088")' \
  --project=shadow-moc-hackathon \
  --freshness=30m \
  --limit=30
```

`scripts/deploy-agent-runtime-probe.py` creates a new resource only when `SHIFTGUARD_AGENT_RUNTIME_RESOURCE` is absent. Supplying that variable updates the named probe in place. Do not run create/update without explicit cloud-mutation approval.
