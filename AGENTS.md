# Shadow MOC — Working Agreement

Read this file, [README.md](README.md), [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md), [docs/COMMANDS.md](docs/COMMANDS.md), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing this repository.

## Product in one sentence

Shadow MOC identifies when an operational change makes previously approved safety evidence no longer applicable. It is a review-assistance system; it does **not** predict accidents or certify equipment as safe.

> Safety evidence should expire when the assumptions supporting it change.

## Non-negotiable boundaries

- Gemini may extract facts and explain evidence. Deterministic code alone selects a `FindingState`.
- A case never closes automatically. It may close only after a human approves a `SUPPORTED` finding revision.
- The guided demo injects raw fixtures through the same ingestion service as normal events. It must never send scenario labels, expected outcomes, danger flags, missing-MOC hints, or resolution hints to runtime code, prompts, policy inputs, or graph adapters.
- Runtime fixture files contain operational input only. Expected results belong only in `evals/`, which production images must not copy.
- Do not turn extraction confidence into a numeric risk or danger score.
- Do not claim that Shadow MOC would have predicted or prevented a real incident.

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

## Infrastructure guardrails

- Do not run `npm run bootstrap:gcp`, `terraform apply`, or any destructive Cloud command without the user's explicit confirmation and the intended Google Cloud project ID.
- The `shadow-moc-free` Spanner free instance is intentionally outside Terraform. Never delete, replace, upgrade, or recreate it. A deleted free instance cannot be recreated for free in the same project lifecycle.
- `ALLOW_PAID_SPANNER=true` is an explicit, user-approved override only. Never set it implicitly.
- Treat the current Cloud Run/Terraform code as incomplete until the live runtime checklist in `docs/PROJECT_STATE.md` is complete and verified in a real project.

## Implementation conventions

- TypeScript end-to-end, Node `>=24.13.0`, npm `>=11.8.0`, npm workspaces.
- Validate external/API data with the shared Zod contracts in `packages/contracts`.
- Keep production and recorded adapters behind domain interfaces; do not add mode checks to deterministic policy code.
- Findings and cases are separate state machines. Every recomputation creates a new immutable finding revision.
- Use synthetic English-only data. Do not introduce real industrial/customer data.

