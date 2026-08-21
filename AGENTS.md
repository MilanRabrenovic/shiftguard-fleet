# ShiftGuard Fleet — Working Agreement

Read this file, [README.md](README.md), [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md), [docs/COMMANDS.md](docs/COMMANDS.md), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing this repository.

## Product in one sentence

ShiftGuard Fleet detects correlated factory-process drift, delegates investigation and recovery planning to bounded specialists, executes only deterministic policy-approved digital-twin actions, and independently verifies the result.

> Agentic where judgment is useful. Deterministic where safety matters.

## Non-negotiable boundaries

- Gemini/ADK may investigate, compare hypotheses, plan and explain. Deterministic code owns detection, action authorization, tool mutation, idempotency, incident transitions and recovery criteria.
- Autonomous mutations affect the synthetic digital twin only. Do not claim direct industrial control, safety certification or accident prevention.
- Scenario controls change simulator conditions only. Scenario IDs and expected outcomes must never enter agent prompts, policy inputs or tool decisions.
- Unverified hypotheses must never enter trusted Memory Bank state.
- Local descriptors are not Google Agent Registry records. Recorded adapters are not Agent Runtime, Memory Bank, Identity, Gateway, Model Armor or managed Observability.
- Technical fallbacks keep the product functional but never count as Fortified Enterprise Fleet compliance.

The full state machines, demo-integrity rules, and current gap list live in [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md).

## Required workflow for every future chat

1. Read the four documents linked above and inspect the relevant code before proposing a change.
2. Keep the recorded mode deterministic and credential-free. Never silently substitute recorded output for a live Gemini failure.
3. Make the smallest safe change that completes the requested scope. Preserve existing user changes.
4. Run the most relevant verification command from [docs/COMMANDS.md](docs/COMMANDS.md). Do not claim a command, deployment, or integration was verified when it was not.
5. Before handing off, update documentation:
   - Update `docs/PROJECT_STATE.md` for a changed capability, deployment state, known gap, test result, or next priority.
   - Update `docs/COMMANDS.md` when a command, prerequisite, port, environment variable, or deployment workflow changes.
   - Update `docs/ARCHITECTURE.md` when trust boundaries, data flow, adapters, or state-machine behavior changes.
   - Add a dated entry to the **Handoff log** in `docs/PROJECT_STATE.md` for material work. Keep entries factual and concise.
6. If documentation is already correct and no material state changed, say so in the handoff rather than making noise-only edits.

## Communication for future chats

Use the `caveman` skill in `lite` mode by default for user-facing commentary and final responses. Use normal detailed prose for security warnings, irreversible actions, deployment instructions, complex debugging conclusions, or whenever compression could create ambiguity.

## Infrastructure guardrails

- Do not run `npm run bootstrap:gcp`, `terraform apply`, or any destructive Cloud command without the user's explicit confirmation and the intended Google Cloud project ID.
- The `shadow-moc-free` Spanner free instance is intentionally outside Terraform. Never delete, replace, upgrade, or recreate it. A deleted free instance cannot be recreated for free in the same project lifecycle.
- `ALLOW_PAID_SPANNER=true` is an explicit, user-approved override only. Never set it implicitly.
- Treat the current Cloud Run/Terraform code as incomplete until the live runtime checklist in `docs/PROJECT_STATE.md` is complete and verified in a real project.

## Implementation conventions

- TypeScript end-to-end, Node `>=24.13.0`, npm `>=11.8.0`, npm workspaces.
- Validate external/API data with the shared Zod contracts in `packages/contracts`.
- Keep production and recorded adapters behind domain interfaces; do not add mode checks to deterministic policy code.
- Incident, action and verification state transitions remain deterministic and auditable.
- Use synthetic English-only data. Do not introduce real industrial/customer data.
