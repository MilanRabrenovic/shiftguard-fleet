import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {describe, expect, it} from "vitest";
import {RecordedRuntime} from "../../apps/web-api/src/runtime.js";

type EvaluationCase = {
  id: string;
  class: "critical" | "benign" | "ambiguous";
  expectedState: string;
  events: Array<{sourceSystem: string; text: string}>;
};

const cases = JSON.parse(await readFile(resolve(import.meta.dirname, "../../evals/p0-cases.json"), "utf8")) as EvaluationCase[];

describe("P0 twelve-case recorded reliability benchmark", () => {
  it("contains four critical, four covered, and four intentionally ambiguous cases", () => {
    expect(cases).toHaveLength(12);
    expect(cases.filter((item) => item.class === "critical")).toHaveLength(4);
    expect(cases.filter((item) => item.class === "benign")).toHaveLength(4);
    expect(cases.filter((item) => item.class === "ambiguous")).toHaveLength(4);
  });

  it.each(cases)("returns the expected bounded state for $id", async (scenario) => {
    const runtime = new RecordedRuntime();
    for (const [index, event] of scenario.events.entries()) {
      await runtime.ingest({
        tenantId: "northstar",
        runId: scenario.id,
        sourceSystem: event.sourceSystem,
        occurredAt: `2026-08-12T08:${String(index).padStart(2, "0")}:00.000Z`,
        filename: `${scenario.id}-${index}.txt`,
        mimeType: "text/plain",
        text: event.text,
        idempotencyKey: `${scenario.id}-${index}`
      });
    }
    await runtime.drain();
    const summary = await runtime.getRunSummary(scenario.id);
    if (scenario.expectedState === "UNDETERMINED") {
      expect(["UNDETERMINED", undefined]).toContain(summary.finding?.state);
      expect(summary.finding?.state === "UNDETERMINED" || summary.runOutcome === "MORE_INFORMATION_REQUIRED").toBe(true);
    } else expect(summary.finding?.state).toBe(scenario.expectedState);
  });
});
