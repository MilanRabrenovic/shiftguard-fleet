import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";

const deploymentSource = readFileSync(
  new URL("../../scripts/deploy-shiftguard-fleet.py", import.meta.url),
  "utf8",
);

describe("ShiftGuard Agent Runtime deployment", () => {
  it("forces standard telemetry endpoints when Agent Gateway exposes a workload certificate", () => {
    expect(deploymentSource).toContain('"GOOGLE_API_USE_CLIENT_CERTIFICATE": "false"');
    expect(deploymentSource).toContain('"GOOGLE_API_USE_MTLS_ENDPOINT": "never"');
    expect(deploymentSource).toContain('"GOOGLE_CLOUD_AGENT_ENGINE_ENABLE_TELEMETRY": "true"');
  });
});
