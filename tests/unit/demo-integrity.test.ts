import {readdir, readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {describe, expect, it} from "vitest";
import {demoRunRequestSchema} from "@shadow-moc/contracts";

const forbidden = /expectedFinding|expectedSeverity|dangerous|missingMoc|resolvesCase|expectedPolicyRule/i;

describe("demo integrity", () => {
  it("accepts only a run ID at the guided-demo boundary", () => {
    expect(demoRunRequestSchema.safeParse({runId: "guest"}).success).toBe(true);
    expect(demoRunRequestSchema.safeParse({runId: "guest", expectedFinding: "CRITICAL_EVIDENCE_GAP"}).success).toBe(false);
    expect(demoRunRequestSchema.safeParse({dangerous: true}).success).toBe(false);
  });

  it("keeps raw runtime fixtures free of expected-outcome hints", async () => {
    const fixtureDirectory = resolve(import.meta.dirname, "../../fixtures/northstar/runtime");
    const filenames = await readdir(fixtureDirectory);
    for (const filename of filenames) {
      const contents = await readFile(resolve(fixtureDirectory, filename), "utf8");
      expect(contents).not.toMatch(forbidden);
    }
  });

  it("does not copy evaluation expectations into production images", async () => {
    for (const filename of ["Dockerfile", "Dockerfile.worker"]) {
      const dockerfile = await readFile(resolve(import.meta.dirname, `../../${filename}`), "utf8");
      expect(dockerfile).not.toMatch(/COPY\s+evals/i);
      expect(dockerfile).not.toMatch(/COPY\s+\.\s+\./i);
    }
  });
});
