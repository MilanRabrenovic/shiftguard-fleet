import {readFile} from "node:fs/promises";
import type {FindingState} from "@shadow-moc/contracts";
import {RecordedRuntime} from "../apps/web-api/src/runtime.js";

type EvaluationCase = {
  id: string;
  class: "critical" | "benign" | "ambiguous";
  expectedState: FindingState;
  events: Array<{sourceSystem: string; text: string}>;
};

const filename = process.argv[2] ?? "p2-36-cases.json";
const cases = JSON.parse(await readFile(new URL(`../evals/${filename}`, import.meta.url), "utf8")) as EvaluationCase[];
const rows: Array<{id: string; class: string; expected: string; actual: string; pass: boolean}> = [];

for (const scenario of cases) {
  const runtime = new RecordedRuntime();
  for (const [index, event] of scenario.events.entries()) {
    await runtime.ingest({
      tenantId: "northstar",
      runId: scenario.id,
      sourceSystem: event.sourceSystem,
      occurredAt: `2026-08-12T14:${String(index).padStart(2, "0")}:00.000Z`,
      filename: `${scenario.id}-${index}.txt`,
      mimeType: "text/plain",
      text: event.text,
      idempotencyKey: `${scenario.id}-${index}`
    });
  }
  await runtime.drain();
  const summary = await runtime.getRunSummary(scenario.id);
  const actual = summary.finding?.state ?? `${summary.runOutcome ?? "NO_OUTCOME"} (NO_FINDING)`;
  const pass = scenario.expectedState === "UNDETERMINED"
    ? summary.finding?.state === "UNDETERMINED" || summary.runOutcome === "MORE_INFORMATION_REQUIRED"
    : summary.finding?.state === scenario.expectedState;
  rows.push({id: scenario.id, class: scenario.class, expected: scenario.expectedState, actual, pass});
}

console.table(rows);
const passed = rows.filter((row) => row.pass).length;
console.log(`${passed}/${rows.length} recorded evaluation cases passed (${((passed / rows.length) * 100).toFixed(1)}%).`);
if (passed !== rows.length) process.exitCode = 1;
