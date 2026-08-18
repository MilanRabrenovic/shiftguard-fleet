import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {describe, expect, it} from "vitest";
import type {FindingState} from "@shadow-moc/contracts";
import {RecordedRuntime} from "../../apps/web-api/src/runtime.js";

type EvaluationCase = {
  id: string;
  class: "critical" | "benign" | "ambiguous";
  expectedState: FindingState;
  events: Array<{sourceSystem: string; text: string}>;
};

const loadCases = async (filename: string): Promise<EvaluationCase[]> =>
  JSON.parse(await readFile(resolve(import.meta.dirname, `../../evals/${filename}`), "utf8")) as EvaluationCase[];

async function execute(scenario: EvaluationCase) {
  const runtime = new RecordedRuntime();
  for (const [index, event] of scenario.events.entries()) {
    await runtime.ingest({
      tenantId: "northstar",
      runId: scenario.id,
      sourceSystem: event.sourceSystem,
      occurredAt: `2026-08-12T13:${String(index).padStart(2, "0")}:00.000Z`,
      filename: `${scenario.id}-${index}.txt`,
      mimeType: "text/plain",
      text: event.text,
      idempotencyKey: `${scenario.id}-${index}`
    });
  }
  await runtime.drain();
  return {runtime, summary: await runtime.getRunSummary(scenario.id)};
}

function expectBalanced(cases: EvaluationCase[], perClass: number): void {
  expect(cases).toHaveLength(perClass * 3);
  expect(cases.filter((scenario) => scenario.class === "critical")).toHaveLength(perClass);
  expect(cases.filter((scenario) => scenario.class === "benign")).toHaveLength(perClass);
  expect(cases.filter((scenario) => scenario.class === "ambiguous")).toHaveLength(perClass);
}

async function evaluate(cases: EvaluationCase[]) {
  const actual: Array<{scenario: EvaluationCase; state: FindingState | undefined}> = [];
  for (const scenario of cases) {
    const {runtime, summary} = await execute(scenario);
    if (scenario.expectedState === "UNDETERMINED") {
      expect(summary.finding?.state === "UNDETERMINED" || summary.runOutcome === "MORE_INFORMATION_REQUIRED", scenario.id).toBe(true);
    } else expect(summary.finding?.state, scenario.id).toBe(scenario.expectedState);
    for (const citation of summary.finding?.supportingEvidence ?? []) {
      const artifact = await runtime.artifacts.getById(citation.artifactId);
      expect(artifact, `${scenario.id}: source ${citation.artifactId} must resolve`).not.toBeNull();
      expect(artifact?.checksum, `${scenario.id}: source checksum must match`).toBe(citation.checksum);
      expect(artifact?.text).toContain("P-18");
    }
    actual.push({scenario, state: summary.finding?.state});
  }
  return actual;
}

describe("recorded P1 and P2 reliability benchmarks", () => {
  it("passes the balanced 24-case P1 gate with no recorded benign false alerts", async () => {
    const cases = await loadCases("p1-24-cases.json");
    expectBalanced(cases, 8);
    const actual = await evaluate(cases);
    const critical = actual.filter(({scenario}) => scenario.class === "critical");
    const benign = actual.filter(({scenario}) => scenario.class === "benign");
    const ambiguous = actual.filter(({scenario}) => scenario.class === "ambiguous");

    expect(critical.filter(({state}) => state === "CRITICAL_EVIDENCE_GAP")).toHaveLength(critical.length);
    expect(benign.filter(({state}) => state !== "SUPPORTED")).toHaveLength(0);
    expect(ambiguous.filter(({state}) => state === undefined || state === "UNDETERMINED")).toHaveLength(ambiguous.length);
  });

  it("passes the expanded balanced 36-case recorded benchmark", async () => {
    const cases = await loadCases("p2-36-cases.json");
    expectBalanced(cases, 12);
    const actual = await evaluate(cases);
    expect(actual.filter(({state}) => state === "CRITICAL_EVIDENCE_GAP")).toHaveLength(12);
    expect(actual.filter(({state}) => state === "SUPPORTED")).toHaveLength(12);
    expect(actual.filter(({scenario, state}) => scenario.class === "ambiguous" && (state === undefined || state === "UNDETERMINED"))).toHaveLength(12);
  });
});
