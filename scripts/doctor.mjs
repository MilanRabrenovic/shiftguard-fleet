import {execFileSync} from "node:child_process";

const [major, minor] = process.versions.node.split(".").map(Number);
const requireDocker = process.argv.includes("--docker");
const requireCloud = process.argv.includes("--live");
let npmVersion = process.env.npm_config_user_agent?.match(/npm\/(\d+\.\d+\.\d+)/)?.[1];
if (!npmVersion) {
  try {
    npmVersion = execFileSync("npm", ["--version"], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}).trim();
  } catch {
    npmVersion = undefined;
  }
}
const checks = [];
checks.push({name: "Node.js >= 24.13", ok: major > 24 || (major === 24 && minor >= 13), actual: process.version, required: true});
const [npmMajor = 0, npmMinor = 0] = (npmVersion ?? "0.0.0").split(".").map(Number);
checks.push({name: "npm >= 11.8", ok: npmMajor > 11 || (npmMajor === 11 && npmMinor >= 8), actual: npmVersion ?? "not found", required: true});

for (const binary of ["docker", "gcloud"]) {
  try {
    const actual = execFileSync(binary, ["--version"], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}).split("\n")[0];
    checks.push({name: `${binary} available`, ok: true, actual, required: binary === "docker" ? requireDocker : requireCloud});
  } catch {
    checks.push({name: `${binary} available`, ok: false, actual: "not found", required: binary === "docker" ? requireDocker : requireCloud});
  }
}

for (const check of checks) console.log(`${check.ok ? "✓" : check.required ? "✗" : "!"} ${check.name}: ${check.actual}${!check.ok && !check.required ? " (optional for this command)" : ""}`);
if (checks.some((check) => check.required && !check.ok)) {
  console.error("\nRecorded mode requires Node/npm. Add --docker for Compose checks or --live for Google Cloud checks.");
  process.exitCode = 1;
}
