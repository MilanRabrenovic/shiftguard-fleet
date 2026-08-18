# ShiftGuard Terraform

This directory is the isolated ShiftGuard application infrastructure. It does not reference, modify, import, upgrade or delete the legacy `shadow-moc-free` Spanner instance.

It provisions the Firestore database, Pub/Sub topics, Cloud Tasks queue, service accounts, public API Cloud Run service, private Operations Cloud Run service and their minimum application IAM bindings. Agent Platform Runtime, Registry, Memory Bank, Identity, Gateway, Model Armor and Observability remain Phase 0 managed-service work and must be created only after their compatible regions and exact APIs are verified.

`allow_apply` defaults to `false`. An apply requires both `allow_apply=true` and explicit user approval of the exact billing-enabled project ID. Never store secret values in Terraform variables; the Cloud Run configuration references existing Secret Manager secret IDs.

Read-only validation:

```bash
terraform init -backend=false
terraform fmt -recursive -check
terraform validate
```

Do not run `terraform plan` or `terraform apply` until the stop point in `docs/COMMANDS.md` has been cleared.
