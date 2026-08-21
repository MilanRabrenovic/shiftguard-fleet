import {scenarioRunSchema, type ScenarioRun} from "@shadow-moc/contracts";

const baseUrl = (process.env.SHIFTGUARD_HOSTED_URL ?? "https://shiftguard-api-gv4pc65ieq-ew.a.run.app").replace(/\/$/, "");
const timeoutMs = Number(process.env.SHIFTGUARD_MEMORY_PROOF_TIMEOUT_MS ?? 360_000);
const pollMs = 4_000;

const request = async (path: string, init?: RequestInit): Promise<unknown> => {
  const response = await fetch(`${baseUrl}${path}`, init);
  const body = await response.text();
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${body}`);
  return body ? JSON.parse(body) : null;
};

const runHero = async (label: string): Promise<ScenarioRun> => {
  const controls = {scenario: "COOLING_DEGRADATION", driftStrength: "NOMINAL", firstResponse: "RESISTANT", speed: "FAST"} as const;
  const created = scenarioRunSchema.parse(await request("/api/v1/scenario-runs", {
    method: "POST",
    headers: {"content-type": "application/json"},
    body: JSON.stringify(controls)
  }));
  console.log(`${label} created ${created.id}`);
  await request(`/api/v1/scenario-runs/${created.id}/start`, {method: "POST"});
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const run = scenarioRunSchema.parse(await request(`/api/v1/scenario-runs/${created.id}`));
    if (["COMPLETED", "FAILED", "AWAITING_APPROVAL"].includes(run.status)) {
      console.log(`${label} finished ${run.status}/${run.incident?.stage ?? "NO_INCIDENT"} in ${((Date.now() - startedAt) / 1_000).toFixed(1)}s`);
      return run;
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  throw new Error(`${label} timed out after ${timeoutMs / 1_000}s.`);
};

const assertResolved = (run: ScenarioRun, label: string): void => {
  if (run.mode !== "LIVE" || run.status !== "COMPLETED" || run.incident?.stage !== "RESOLVED") throw new Error(`${label} did not resolve live.`);
  if (run.incident.plannerDecisions.length !== 2 || run.incident.plannerDecisions.some((item) => item.validation !== "VALID" || item.policyResult !== "ALLOWED")) throw new Error(`${label} lacks two validated, policy-approved Planner decisions.`);
  if (run.incident.verifications.map((item) => item.result).join(",") !== "FAILED,RECOVERED") throw new Error(`${label} did not prove FAILED → RECOVERED.`);
  if (run.memories.length !== 1) throw new Error(`${label} did not promote exactly one verified memory.`);
};

const seed = await runHero("seed");
assertResolved(seed, "seed");
await new Promise((resolve) => setTimeout(resolve, 20_000));

const retrieval = await runHero("retrieval");
assertResolved(retrieval, "retrieval");
const managed = retrieval.retrievedMemories.filter((item) => item.source === "MEMORY_BANK");
if (!managed.length) throw new Error("Following run retrieved no Google Memory Bank record.");
const cited = new Set(retrieval.incident!.plannerDecisions.flatMap((item) => item.recommendation.memoryIds));
if (!managed.some((item) => cited.has(item.id))) throw new Error("Planner did not cite a retrieved Google Memory Bank record.");
const retrievalAudit = retrieval.audit.findIndex((item) => item.title === "Verified incident memory retrieved");
const investigatorAudit = retrieval.audit.findIndex((item) => item.title === "Process Investigator started");
if (retrievalAudit < 0 || investigatorAudit < 0 || retrievalAudit >= investigatorAudit) throw new Error("Memory retrieval was not persisted before Investigator execution.");

console.log(`SHIFTGUARD_MEMORY_PROOF ${JSON.stringify({
  seedRunId: seed.id,
  retrievalRunId: retrieval.id,
  retrievedMemoryIds: managed.map((item) => item.id),
  plannerCitedMemoryIds: [...cited],
  matchedFacts: managed.map((item) => item.matchedFacts),
  seedPromotedAfterRecovery: seed.audit.findIndex((item) => item.title === "Verified incident memory promoted") > seed.audit.findIndex((item) => item.title === "Recovery verified")
})}`);
