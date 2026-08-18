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

`npm run test:e2e` starts the recorded server and verifies the complete autonomous hero journey in Google Chrome.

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

## Cloud stop point

Do not run bootstrap, Terraform, deployment, Registry creation or other cloud mutation until the user supplies and approves the exact project ID.

Before deployment, freeze:

```text
GOOGLE_CLOUD_PROJECT
AGENT_PLATFORM_REGION
VERTEX_LOCATION
REGISTRY_LOCATION
GATEWAY_LOCATION
FIRESTORE_LOCATION
```

The existing `npm run bootstrap:gcp` and Terraform source belong to the Shadow MOC baseline and are not approved ShiftGuard deployment workflows yet.
