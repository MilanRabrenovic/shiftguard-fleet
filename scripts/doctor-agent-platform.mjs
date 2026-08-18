import {execFileSync} from "node:child_process";

const requiredVariables = ["GOOGLE_CLOUD_PROJECT", "AGENT_PLATFORM_REGION", "VERTEX_LOCATION", "REGISTRY_LOCATION", "GATEWAY_LOCATION", "FIRESTORE_LOCATION"];
const results = [];
const run = (binary, args) => {
  try {return execFileSync(binary, args, {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();}
  catch {return "";}
};

const gcloudVersion = run("gcloud", ["version", "--format=value(Google Cloud SDK)"]) || run("gcloud", ["version"]);
results.push({name: "Google Cloud CLI", ok: Boolean(gcloudVersion), detail: gcloudVersion.split("\n")[0] || "not installed"});
const activeAccount = gcloudVersion ? run("gcloud", ["auth", "list", "--filter=status:ACTIVE", "--format=value(account)"]) : "";
results.push({name: "Active gcloud account", ok: Boolean(activeAccount), detail: activeAccount || "none"});
const configuredProject = gcloudVersion ? run("gcloud", ["config", "get-value", "project"]) : "";

for (const name of requiredVariables) {
  const value = process.env[name]?.trim() ?? "";
  results.push({name, ok: Boolean(value), detail: value || "not set"});
}
const requestedProject = process.env.GOOGLE_CLOUD_PROJECT?.trim() ?? "";
results.push({name: "Configured project matches environment", ok: Boolean(requestedProject) && configuredProject === requestedProject, detail: configuredProject || "no gcloud project"});
const colocated = [process.env.AGENT_PLATFORM_REGION, process.env.REGISTRY_LOCATION, process.env.GATEWAY_LOCATION].filter(Boolean);
results.push({name: "Runtime/Registry/Gateway co-location candidate", ok: colocated.length === 3 && new Set(colocated).size === 1, detail: colocated.join(" / ") || "not configured"});

for (const result of results) console.log(`${result.ok ? "✓" : "✗"} ${result.name}: ${result.detail}`);
if (results.some((result) => !result.ok)) {
  console.error("\nPreflight is incomplete. This command is read-only and does not prove service availability or Fleet compliance.");
  process.exitCode = 1;
} else {
  console.log("\nLocal configuration is internally consistent. Next run read-only service/quota/location probes before any deployment.");
}
