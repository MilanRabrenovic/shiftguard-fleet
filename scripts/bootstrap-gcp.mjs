import {execFileSync} from "node:child_process";

const instance = process.env.SHADOW_MOC_SPANNER_INSTANCE ?? "shadow-moc-free";
const regionConfig = process.env.SHADOW_MOC_SPANNER_CONFIG ?? "regional-us-central1";
const artifactRegion = process.env.SHADOW_MOC_ARTIFACT_REGION ?? "us-central1";
const artifactRepository = process.env.SHADOW_MOC_ARTIFACT_REPOSITORY ?? "shadow-moc";
const dryRun = process.argv.includes("--dry-run");
const run = (args) => execFileSync("gcloud", args, {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();

let projectId;
try {
  projectId = run(["config", "get-value", "project"]);
} catch {
  throw new Error("gcloud is required. Install it, run `gcloud init`, then try again.");
}
if (!projectId || projectId === "(unset)") throw new Error("Select a Google Cloud project with `gcloud config set project PROJECT_ID`.");

const billing = run(["billing", "projects", "describe", projectId, "--format=value(billingEnabled)"]);
if (billing !== "True") throw new Error("Cloud Billing must be enabled before a free Spanner instance can be created.");

console.log(`Using project ${projectId}. Checking free Spanner instance ${instance}.`);
let existing = "";
try {
  existing = run(["spanner", "instances", "describe", instance, "--format=value(instanceType)"]);
} catch {
  existing = "";
}

if (existing) {
  if (existing !== "FREE_INSTANCE" && process.env.ALLOW_PAID_SPANNER !== "true") {
    throw new Error(`Existing instance ${instance} is ${existing}. Refusing paid Spanner without ALLOW_PAID_SPANNER=true.`);
  }
  console.log(`Instance ${instance} already exists (${existing}); it will not be changed.`);
}

const enableArgs = ["services", "enable", "spanner.googleapis.com", "run.googleapis.com", "pubsub.googleapis.com", "storage.googleapis.com", "aiplatform.googleapis.com", "modelarmor.googleapis.com", "artifactregistry.googleapis.com", "cloudbuild.googleapis.com", "secretmanager.googleapis.com"];
const createArgs = ["spanner", "instances", "create", instance, `--config=${regionConfig}`, "--instance-type=free-instance", "--description=Shadow MOC Hackathon free instance"];
const artifactArgs = ["artifacts", "repositories", "create", artifactRepository, "--repository-format=docker", `--location=${artifactRegion}`, "--description=Shadow MOC containers"];
if (dryRun) {
  console.log(`Would run: gcloud ${enableArgs.join(" ")}`);
  if (!existing) console.log(`Would run: gcloud ${createArgs.join(" ")}`);
  console.log(`Would run when the repository is absent: gcloud ${artifactArgs.join(" ")}`);
  process.exit(0);
}

run(enableArgs);
if (!existing) run(createArgs);
try {
  run(["artifacts", "repositories", "describe", artifactRepository, `--location=${artifactRegion}`]);
} catch {
  run(artifactArgs);
}
console.log(`${existing ? "Retained" : "Created"} free Spanner instance ${instance}. It is intentionally not managed by Terraform.`);
