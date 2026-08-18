import {useEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {Background, BaseEdge, Controls, EdgeLabelRenderer, getBezierPath, Position, ReactFlow, type Edge as FlowEdge, type EdgeProps, type Node as FlowNode} from "@xyflow/react";
import type {
  Artifact,
  ConfigurationSnapshot,
  FindingRevision,
  InformationalObservation,
  Investigation,
  InvestigationStep,
  OperationalChange,
  RawEventEnvelope,
  ReviewCase,
  RunOutcome
} from "@shadow-moc/contracts";
import "@xyflow/react/dist/style.css";
import "./styles.css";

type RunSummary = {
  mode: "recorded" | "live";
  runId: string;
  runOutcome: RunOutcome | null;
  finding: FindingRevision | null;
  reviewCase: ReviewCase | null;
  events: RawEventEnvelope[];
  artifacts: Artifact[];
  changes: OperationalChange[];
  observations: InformationalObservation[];
  configurationSnapshot: ConfigurationSnapshot | null;
  investigation: Investigation | null;
  investigationSteps: InvestigationStep[];
};

type PublicStatus = {mode: "recorded" | "live"; liveEvidenceLab: boolean; judgeCodeRequired: boolean; customSandboxesEnabled: boolean};
type Baseline = {
  tenantId: string;
  name: string;
  assets: Array<{id: string; displayName: string; aliases: string[]}>;
  assumption: {id: string; title: string; predicates: Array<{predicateId: string; subjectId: string; property: string; expectedValues: string[]}>} | null;
};

const engineeringReview = `Engineering Review ER-205

This review covers temporary pump P-31 operating on Northstar Line 3 with LIC-204 setpoint 94. The reviewed configuration replaces the previous P-18 / 82 operating configuration for the documented temporary period.

Approved by: Process Safety Lead
Effective: 2026-08-12`;

const humanize = (value: string | null | undefined): string => value ? value.replaceAll("_", " ").toLowerCase().replace(/^./, (letter) => letter.toUpperCase()) : "—";
const statusTone = (status?: string | null): string => {
  if (status === "CRITICAL_EVIDENCE_GAP" || status === "PROCESSING_FAILED") return "critical";
  if (["REVIEW_REQUIRED", "EVIDENCE_REQUESTED", "MORE_INFORMATION_REQUIRED", "UNDETERMINED"].includes(status ?? "")) return "review";
  if (["SUPPORTED", "AWAITING_HUMAN_APPROVAL", "CLOSED", "NO_RELEVANT_CHANGE"].includes(status ?? "")) return "supported";
  return "neutral";
};

const responseError = async (response: Response, fallback: string): Promise<string> => {
  try {
    const body = await response.json() as {error?: unknown};
    return typeof body.error === "string" ? body.error : fallback;
  } catch { return fallback; }
};

const describeRelationship = (relationship: string): string => ({
  AFFECTS: "Changes",
  COVERED_BY: "Reviewed in",
  ASSUMES: "Approved for"
}[relationship] ?? relationship.replaceAll("_", " "));

const describeGraphNode = (node: string): string => ({
  "P-31": "Pump P-31",
  "Operating configuration": "Current operating configuration",
  "PHA-014 reviewed configuration": "PHA-014 safety review",
  "assumption_p18_lic204_82": "Approved setup: P-18 / LIC-204 at 82"
}[node] ?? node);

const humanizeCoverage = (value: string | null | undefined): string => ({
  MATCHES_CURRENT_CONFIGURATION: "Matches approved setup",
  STALE: "Does not match current setup",
  COVERED_BY_MOC: "Covered by approved change review",
  MISSING: "Required evidence is missing",
  UNKNOWN: "Evidence status is unknown"
}[value ?? ""] ?? humanize(value));

const explainPolicyRule = (rule: string): string => ({
  COMPOUND_CONFIGURATION_OUTSIDE_EVIDENCE: "Two reviewed details changed",
  MOC_COVERAGE_REQUIRED: "An approved change review is required",
  ASSUMPTION_PREDICATE_CHANGED: "A reviewed detail changed",
  ENGINEERING_REVIEW_COVERS_CONFIGURATION: "Engineering review covers this setup",
  CURRENT_CONFIGURATION_MATCHES_BASELINE: "Current setup matches the approved review",
  ENTITY_IDENTITY_REQUIRED: "Equipment identity needs confirmation",
  BASELINE_CONTEXT_REQUIRED: "Baseline context is needed",
  CONTRADICTORY_CURRENT_CONFIGURATION: "Conflicting information needs correction"
}[rule] ?? humanize(rule));

/**
 * SVG edge labels are constrained by the small gaps between nodes and can be
 * clipped behind a node after React Flow rescales. Render the relationship as
 * an HTML label above the canvas instead, so it stays centered and legible.
 */
function DependencyEdge({id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, data}: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath({sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition});
  const relationship = typeof data?.relationship === "string" ? describeRelationship(data.relationship) : "Changes";
  return <>
    <BaseEdge id={id} path={path} markerEnd={markerEnd} />
    <EdgeLabelRenderer>
      <div className="dependencyEdgeLabel nodrag nopan" style={{transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`}}>
        {relationship}
      </div>
    </EdgeLabelRenderer>
  </>;
}

const dependencyEdgeTypes = {dependency: DependencyEdge};

const northstarPathLayout = [
  {x: 58, y: 26, sourcePosition: Position.Right, targetPosition: Position.Left},
  {x: 338, y: 26, sourcePosition: Position.Bottom, targetPosition: Position.Left},
  {x: 338, y: 146, sourcePosition: Position.Left, targetPosition: Position.Top},
  {x: 58, y: 146, sourcePosition: Position.Right, targetPosition: Position.Right}
] as const;

function App() {
  const [publicStatus, setPublicStatus] = useState<PublicStatus | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [showAccess, setShowAccess] = useState(false);
  const [judgeCode, setJudgeCode] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceSystem, setSourceSystem] = useState("maintenance-note");
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 16));
  const [evidenceText, setEvidenceText] = useState("P-18 was replaced with P-31 temporarily. LIC-204 setpoint changed from 82 to 94.");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState("");
  const [caseEvidence, setCaseEvidence] = useState(engineeringReview);
  const [caseEvidenceFile, setCaseEvidenceFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const caseFileInput = useRef<HTMLInputElement>(null);

  const refreshPublic = async () => {
    const [statusResponse, baselineResponse, sessionResponse] = await Promise.all([
      fetch("/api/v1/public/status"), fetch("/api/v1/public/northstar"), fetch("/api/v1/judge/session")
    ]);
    if (statusResponse.ok) setPublicStatus(await statusResponse.json() as PublicStatus);
    if (baselineResponse.ok) setBaseline(await baselineResponse.json() as Baseline);
    if (sessionResponse.ok) setAuthenticated((await sessionResponse.json() as {authenticated: boolean}).authenticated);
  };

  useEffect(() => { void refreshPublic(); }, []);

  useEffect(() => {
    if (!runId) return;
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      const response = await fetch(`/api/v1/runs/${encodeURIComponent(runId)}`);
      if (response.status === 401) { setAuthenticated(false); setShowAccess(true); return; }
      if (!response.ok || !active) return;
      const next = await response.json() as RunSummary;
      if (!active) return;
      setSummary(next);
      // Continue only while the worker has work to report. Recreating React
      // Flow from identical completed snapshots caused visible graph flicker.
      if (next.investigation?.status === "QUEUED" || next.investigation?.status === "RUNNING") {
        timer = window.setTimeout(() => void refresh(), 800);
      }
    };
    void refresh();
    return () => { active = false; if (timer) window.clearTimeout(timer); };
  }, [runId, refreshNonce]);

  const requireAccess = (): boolean => {
    if (!publicStatus?.judgeCodeRequired || authenticated) return true;
    setShowAccess(true);
    return false;
  };

  const authenticate = async () => {
    setBusy(true); setError(null);
    const response = await fetch("/api/v1/judge/session", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({code: judgeCode})});
    setBusy(false);
    if (!response.ok) { setError(await responseError(response, "The judge code was not accepted.")); return; }
    setAuthenticated(true); setShowAccess(false); setJudgeCode("");
  };

  const createRun = async (): Promise<string> => {
    const response = await fetch("/api/v1/runs", {method: "POST", headers: {"content-type": "application/json"}, body: "{}"});
    if (!response.ok) throw new Error(await responseError(response, "Could not create an isolated run."));
    return (await response.json() as {runId: string}).runId;
  };

  const submitEvidence = async () => {
    if (!requireAccess()) return;
    if (!selectedFile && !evidenceText.trim()) { setError("Paste evidence or choose a supported file."); return; }
    setBusy(true); setError(null);
    try {
      const targetRun = runId ?? await createRun();
      const data = new FormData();
      if (selectedFile) data.append("file", selectedFile);
      else {
        data.append("text", evidenceText.trim());
        // Pasted prose is always text. Source-system selection describes provenance;
        // it must not make non-JSON bytes pretend to be application/json.
        data.append("filename", "judge-input.txt");
        data.append("mimeType", "text/plain");
      }
      data.append("sourceSystem", sourceSystem);
      data.append("occurredAt", new Date(occurredAt).toISOString());
      data.append("idempotencyKey", crypto.randomUUID());
      if (correctionTarget) data.append("supersedesEventId", correctionTarget);
      const response = await fetch(`/api/v1/runs/${encodeURIComponent(targetRun)}/artifacts`, {method: "POST", body: data});
      if (!response.ok) throw new Error(await responseError(response, "The artifact could not be submitted."));
      setRunId(targetRun); setSummary(null); setRefreshNonce((version) => version + 1); setSelectedFile(null); setCorrectionTarget("");
      if (fileInput.current) fileInput.current.value = "";
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Evidence submission failed."); }
    finally { setBusy(false); }
  };

  const loadSample = async () => {
    if (!requireAccess()) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/v1/demo/scenarios/compound-change/run", {method: "POST", headers: {"content-type": "application/json"}, body: "{}"});
      if (!response.ok) throw new Error(await responseError(response, "Sample evidence could not be submitted."));
      setRunId((await response.json() as {runId: string}).runId); setSummary(null); setRefreshNonce((version) => version + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Sample run failed."); }
    finally { setBusy(false); }
  };

  const uploadCaseEvidence = async () => {
    if (!summary?.reviewCase) return;
    setBusy(true); setError(null);
    const data = new FormData();
    if (caseEvidenceFile) data.append("file", caseEvidenceFile);
    else {
      data.append("text", caseEvidence);
      data.append("filename", "engineering-review.txt");
      data.append("mimeType", "text/plain");
    }
    data.append("sourceSystem", "engineering");
    data.append("occurredAt", new Date().toISOString());
    data.append("purpose", "ENGINEERING_EVIDENCE");
    data.append("idempotencyKey", crypto.randomUUID());
    const response = await fetch(`/api/v1/cases/${summary.reviewCase.id}/evidence`, {method: "POST", body: data});
    setBusy(false);
    if (!response.ok) setError(await responseError(response, "Engineering evidence could not be submitted."));
    else {
      setSummary(null);
      setRefreshNonce((version) => version + 1);
      setCaseEvidenceFile(null);
      if (caseFileInput.current) caseFileInput.current.value = "";
    }
  };

  const approve = async () => {
    if (!summary?.reviewCase) return;
    setBusy(true); setError(null);
    const response = await fetch(`/api/v1/cases/${summary.reviewCase.id}/approve`, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({approver: "Judge / Process Safety Lead"})});
    setBusy(false);
    if (!response.ok) setError(await responseError(response, "The case cannot close yet."));
    else setRefreshNonce((version) => version + 1);
  };

  const reset = async () => {
    if (runId && publicStatus?.mode === "recorded") await fetch("/api/v1/demo/reset", {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({runId})});
    setRunId(null); setSummary(null); setError(null);
  };

  const activeDependencyPath = summary?.finding?.dependencyPath;
  const flowKey = summary?.finding && activeDependencyPath ? `${summary.finding.id}:${activeDependencyPath.nodes.join("|")}:${activeDependencyPath.edges.join("|")}` : "no-dependency-path";
  const flow = useMemo(() => {
    const labels = summary?.finding?.dependencyPath?.nodes ?? [];
    const nodes: FlowNode[] = labels.map((label, index) => {
      const position = northstarPathLayout[index] ?? {x: 58 + (index % 2) * 280, y: 26 + Math.floor(index / 2) * 120, sourcePosition: Position.Bottom, targetPosition: Position.Top};
      return {id: `${index}-${label}`, position: {x: position.x, y: position.y}, data: {label: describeGraphNode(label)}, sourcePosition: position.sourcePosition, targetPosition: position.targetPosition, draggable: false, selectable: false, className: "evidenceFlowNode"};
    });
    const edges: FlowEdge[] = labels.slice(0, -1).map((_label, index) => ({id: `edge-${index}`, type: "dependency", source: nodes[index]!.id, target: nodes[index + 1]!.id, data: {relationship: summary?.finding?.dependencyPath?.edges[index] ?? "AFFECTS"}, animated: true, selectable: false}));
    return {nodes, edges};
  }, [flowKey]);

  const observedOrder = useMemo(() => [...(summary?.events ?? [])].sort((a, b) => a.observedAt.localeCompare(b.observedAt)).map((event) => event.eventId), [summary]);
  const baselineFacts = summary?.configurationSnapshot?.baselineFacts ?? [];
  const currentFacts = summary?.configurationSnapshot?.currentFacts ?? [];
  const configRows = useMemo(() => {
    const keys = new Set([...baselineFacts, ...currentFacts].map((fact) => `${fact.subjectId}:${fact.property}`));
    return [...keys].map((key) => ({
      key,
      baseline: baselineFacts.find((fact) => `${fact.subjectId}:${fact.property}` === key),
      current: currentFacts.find((fact) => `${fact.subjectId}:${fact.property}` === key) ?? baselineFacts.find((fact) => `${fact.subjectId}:${fact.property}` === key),
      delta: summary?.configurationSnapshot?.deltas.find((item) => `${item.subjectId}:${item.property}` === key)
    }));
  }, [baselineFacts, currentFacts, summary?.configurationSnapshot?.deltas]);

  return <main className="shell">
    <header className="topbar">
      <div className="brand"><span className="brandMark">S</span><div><h1>Shadow MOC</h1><p>Evidence-expiry investigator</p></div></div>
      <div className={`mode ${publicStatus?.mode === "live" ? "live" : "recorded"}`}><span className="pulse" />{publicStatus?.mode === "live" ? "LIVE GEMINI · GOOGLE CLOUD" : "RECORDED DEMO MODE"}</div>
    </header>

    <section className="hero">
      <div>
        <p className="eyebrow">Northstar Bottling · Line 3</p>
        <h2>When reality changes, yesterday’s safety evidence may no longer apply.</h2>
        <p>One change can look routine. Then another arrives. Shadow MOC rebuilds the combined current setup and checks whether the approved safety review still describes reality. It asks a human to review an evidence gap; it does not predict accidents.</p>
      </div>
      <div className="heroProof"><strong>WHEN DRIFT BUILDS QUIETLY</strong><span>One change can look routine</span><i>→</i><span>Another can change the whole setup</span><i>→</i><span>Humans review the evidence gap</span></div>
    </section>

    <section className="baselineStrip">
      <div><p className="eyebrow">Known plant setup</p><h3>{baseline?.name ?? "Loading Northstar…"}</h3></div>
      {(baseline?.assets ?? []).map((asset) => <div className="assetChip" key={asset.id}><strong>{asset.id}</strong><span>{asset.displayName}</span><small>{asset.aliases.join(" · ")}</small></div>)}
      <div className="assumptionChip"><strong>PHA-014</strong><span>Safety review: P-18 · LIC-204 at 82</span><small>Approved baseline</small></div>
    </section>

    <section className="lab panel">
      <div className="sectionHeading"><div><p className="eyebrow">Live Evidence Lab</p><h3>Track how separate changes accumulate</h3></div><span className="safeNote">Synthetic, non-sensitive data only</span></div>
      <div className="labGrid">
        <div className="inputColumn">
          <div className="fieldRow">
            <label>Source system<select value={sourceSystem} onChange={(event) => setSourceSystem(event.target.value)}><option value="maintenance-note">Maintenance / CMMS</option><option value="plc-audit">PLC audit / JSON</option><option value="procurement">Procurement</option><option value="engineering">Engineering</option><option value="other">Other</option></select></label>
            <label>Occurred at<input type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} /></label>
          </div>
          <label>Paste evidence<textarea value={evidenceText} disabled={Boolean(selectedFile)} onChange={(event) => setEvidenceText(event.target.value)} placeholder="Describe what changed, using wording the system has never seen…" /></label>
          <div className="or"><span>or attach real evidence</span></div>
          <label className="dropzone"><input ref={fileInput} type="file" accept=".txt,.md,.json,.pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)} /><strong>{selectedFile?.name ?? "Choose PDF, document image, JSON, or text"}</strong><span>One artifact · 4 MB maximum</span></label>
          {summary?.events.length ? <label>Correction target (optional)<select value={correctionTarget} onChange={(event) => setCorrectionTarget(event.target.value)}><option value="">Not a correction</option>{summary.events.map((event) => <option key={event.eventId} value={event.eventId}>{event.sourceSystem} · {new Date(event.occurredAt).toLocaleString()}</option>)}</select></label> : null}
          <div className="actionRow"><button className="primary" disabled={busy} onClick={() => void submitEvidence()}>{busy ? "Working…" : runId ? "Add to this run" : "Investigate evidence"}</button><button className="secondary" disabled={busy} onClick={() => void loadSample()}>Load bundled sample</button>{runId && <button className="ghost" onClick={() => void reset()}>New run</button>}</div>
          {runId && <p className="runHint">This run has {summary?.events.length ?? 0} submitted event{summary?.events.length === 1 ? "" : "s"}. Add the next change here; select <strong>New run</strong> only to start a separate investigation.</p>}
        </div>
        <div className="labPromise">
          <p className="eyebrow">What the judge can verify</p>
          <ol><li><b>01</b><span>Add a routine change, then add the next change to the same run.</span></li><li><b>02</b><span>Uploaded bytes receive a checksum; the system extracts cited facts.</span></li><li><b>03</b><span>Operational time—not upload order—rebuilds the combined current reality.</span></li><li><b>04</b><span>An evidence relationship path shows which safety review is affected.</span></li></ol>
        </div>
      </div>
    </section>

    {error && <div className="error" role="alert">{error}</div>}

    {runId && <>
      <section className="metrics">
        <Metric label="Processing result" value={humanize(summary?.runOutcome ?? "PROCESSING")} tone={statusTone(summary?.runOutcome)} />
        <Metric label="Review result" value={humanize(summary?.finding?.state ?? "NO FINDING")} tone={statusTone(summary?.finding?.state)} />
        <Metric label="Evidence" value={`${summary?.events.length ?? 0} artifact${summary?.events.length === 1 ? "" : "s"}`} />
        <Metric label="Human review" value={humanize(summary?.reviewCase?.status ?? "NO CASE")} tone={statusTone(summary?.reviewCase?.status)} />
      </section>

      <section className="panel configurationPanel">
        <div className="sectionHeading"><div><p className="eyebrow">Primary decision view</p><h3>Approved before → Current reality</h3></div><span className={`coverage ${statusTone(summary?.configurationSnapshot?.coverage)}`}>{humanizeCoverage(summary?.configurationSnapshot?.coverage ?? "RECONSTRUCTING")}</span></div>
        <div className="configurationTable">
          <div className="configurationHead"><span>Operating detail</span><span>Approved before</span><span></span><span>Current reality</span><span>Evidence status</span></div>
          {configRows.map((row) => <div className="configurationRow" key={row.key}><strong>{row.key.replace(":", " · ")}</strong><span>{row.baseline?.value ?? "Not configured"}</span><i>→</i><span className={row.delta ? "changedValue" : ""}>{row.current?.value ?? "Unknown"}</span><em className={statusTone(row.delta?.coverage)}>{humanizeCoverage(row.delta?.coverage ?? "MATCHES_CURRENT_CONFIGURATION")}</em></div>)}
          {configRows.length === 0 && <div className="awaiting">No plant setup change was found. A document that only identifies equipment stays informational and creates no safety case.</div>}
          <div className="configurationRow coverageRow"><strong>Safety review</strong><span>PHA-014</span><i>→</i><span>{humanizeCoverage(summary?.configurationSnapshot?.coverage)}</span><em className={statusTone(summary?.configurationSnapshot?.coverage)}>{summary?.finding?.policyRuleIds.map(explainPolicyRule).join(" · ") || "No policy finding"}</em></div>
        </div>
      </section>

      <section className="contentGrid">
        <article className="panel">
          <div className="sectionHeading"><div><p className="eyebrow">Submitted evidence</p><h3>Evidence timeline</h3></div></div>
          <ol className="eventTimeline">{(summary?.events ?? []).map((event, index) => {
            const artifact = summary?.artifacts.find((item) => item.uri === event.artifactUri);
            const late = observedOrder.indexOf(event.eventId) !== index;
            const superseded = summary?.configurationSnapshot?.supersededEventIds.includes(event.eventId);
            return <li key={event.eventId}><div className="eventTime"><strong>{new Date(event.occurredAt).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}</strong><span>occurred</span></div><div><strong>{event.sourceSystem}</strong><p>Observed {new Date(event.observedAt).toLocaleTimeString()} · {event.mimeType}</p><div className="miniBadges">{artifact && <span className={artifact.provenance === "BUNDLED_SAMPLE" ? "bundled" : "judge"}>{artifact.provenance === "BUNDLED_SAMPLE" ? "Bundled sample" : "Judge supplied"}</span>}{late && <span>Late arrival</span>}{event.supersedesEventId && <span>Correction</span>}{superseded && <span>Superseded</span>}</div>{artifact && <a href={`/api/v1/artifacts/${artifact.id}/content`} target="_blank" rel="noreferrer">Open source · {artifact.checksum.slice(0, 12)}</a>}</div></li>;
          })}</ol>
        </article>

        <article className="panel">
          <div className="sectionHeading"><div><p className="eyebrow">What the system found</p><h3>Changes and observations</h3></div></div>
          <div className="factList">{(summary?.changes ?? []).map((change) => <div className="factCard" key={change.changeId}><span>{humanize(change.kind)}</span><strong>{change.assetIds.join(" · ")}</strong><p>{Object.entries(change.before).map(([key, value]) => `${key}: ${value}`).join(", ") || "—"} <i>→</i> {Object.entries(change.after).map(([key, value]) => `${key}: ${value}`).join(", ") || "—"}</p>{change.entityResolutions.map((resolution) => <small key={resolution.rawMention}>{resolution.rawMention} → {resolution.resolvedAssetId ?? "unresolved"} ({humanize(resolution.method)})</small>)}</div>)}{(summary?.observations ?? []).map((observation) => <div className="factCard observation" key={observation.observationId}><span>Informational observation</span><strong>{observation.subjectIds.join(" · ") || "Document metadata"}</strong><p>{observation.summary}</p></div>)}{!summary?.changes.length && !summary?.observations.length && <p className="awaiting">Gemini or the recorded extractor is interpreting the artifact…</p>}</div>
        </article>
      </section>

      <section className="contentGrid">
        <article className="panel graphPanel"><div className="sectionHeading"><div><p className="eyebrow">Evidence relationship path</p><h3>Why the safety review is affected</h3></div></div>{flow.nodes.length ? <><div className="graph"><ReactFlow key={flowKey} nodes={flow.nodes} edges={flow.edges} edgeTypes={dependencyEdgeTypes} fitView fitViewOptions={{padding: 0.14, maxZoom: 1}} nodesConnectable={false} nodesDraggable={false} elementsSelectable={false} proOptions={{hideAttribution: true}}><Background color="#2b454b" gap={18} size={1}/><Controls showInteractive={false}/></ReactFlow></div><p className="graphHint">This path connects the changed equipment to the earlier safety review. Technical detail: live mode stores this relationship in Spanner Graph.</p></> : <p className="awaiting">No evidence relationship path could be established for this input.</p>}</article>
        <article className="panel findingPanel"><div className="sectionHeading"><div><p className="eyebrow">Review decision</p><h3>{humanize(summary?.finding?.state ?? summary?.runOutcome)}</h3></div>{summary?.finding && <span className={`coverage ${statusTone(summary.finding.state)}`}>{humanize(summary.finding.state)}</span>}</div><p className="explanation">{summary?.finding?.explanation ?? (summary?.runOutcome === "NO_RELEVANT_CHANGE" ? "The artifact was retained, but it did not assert a plant setup change that affects a known safety review. No finding or case was created." : summary?.runOutcome === "MORE_INFORMATION_REQUIRED" ? "The system needs more information before it can connect this change to the known plant setup and safety review." : "Investigation is still running.")}</p>{summary?.finding?.supportingEvidence.map((citation) => <a className="citation" key={`${citation.artifactId}-${citation.location}`} href={`/api/v1/artifacts/${citation.artifactId}/content`} target="_blank" rel="noreferrer"><strong>{citation.location}</strong><span>{citation.excerpt}</span></a>)}{summary?.finding?.missingEvidence.map((item) => <p className="missing" key={item}>{item}</p>)}</article>
      </section>

      <section className="contentGrid">
        <article className="panel tracePanel"><div className="sectionHeading"><div><p className="eyebrow">Technical details</p><h3>How this result was processed</h3></div></div><ol className="trace">{(summary?.investigationSteps ?? []).map((step) => <li key={step.id}><span className={step.executor.toLowerCase()}>{step.executor}</span><div><strong>{step.name}</strong><p>{step.detail}</p><small>{step.model ?? "No model"} · {new Date(step.occurredAt).toLocaleTimeString()}</small></div></li>)}{!summary?.investigationSteps.length && <li><div><strong>Waiting for the private worker…</strong></div></li>}</ol></article>
        <article className="panel casePanel"><div className="sectionHeading"><div><p className="eyebrow">Human control</p><h3>Review case</h3></div>{summary?.reviewCase && <span className={`coverage ${statusTone(summary.reviewCase.status)}`}>{humanize(summary.reviewCase.status)}</span>}</div>{summary?.reviewCase ? <>{["EVIDENCE_REQUESTED", "EVIDENCE_RECEIVED"].includes(summary.reviewCase.status) && <><p className="explanation">Upload untagged engineering evidence. Text, PDF, or document images use the same ingestion path and cannot close the case.</p><textarea disabled={Boolean(caseEvidenceFile)} value={caseEvidence} onChange={(event) => setCaseEvidence(event.target.value)}/><label className="compactDropzone"><input ref={caseFileInput} type="file" accept=".txt,.md,.json,.pdf,.jpg,.jpeg,.png,.webp" onChange={(event) => setCaseEvidenceFile(event.target.files?.[0] ?? null)} /><strong>{caseEvidenceFile?.name ?? "Or attach engineering evidence"}</strong><span>PDF, image, JSON, or text · 4 MB max</span></label><button className="primary full" disabled={busy || (!caseEvidenceFile && !caseEvidence.trim())} onClick={() => void uploadCaseEvidence()}>Upload and recompute</button></>}{summary.reviewCase.status === "AWAITING_HUMAN_APPROVAL" && <><p className="explanation">Evidence coverage is supported. A human must still approve closure.</p><button className="primary full" disabled={busy} onClick={() => void approve()}>Approve case closure</button></>}{summary.reviewCase.status === "CLOSED" && <p className="success">Closed by {summary.reviewCase.approvedBy}.</p>}</> : <p className="awaiting">No case was created. Irrelevant documentary information stays informational rather than becoming a false alert.</p>}</article>
      </section>
    </>}

    <footer><span>Shadow MOC is review assistance—not accident prediction or safety certification.</span><span>Expected outcomes never enter runtime images or prompts.</span></footer>

    {showAccess && <div className="modalBackdrop"><div className="accessModal" role="dialog" aria-modal="true" aria-labelledby="access-title"><button className="modalClose" onClick={() => setShowAccess(false)}>×</button><p className="eyebrow">Live processing access</p><h3 id="access-title">Enter the judge access code</h3><p>The Northstar baseline is public. A code is requested only before live Gemini processing to protect upload costs and isolate judge runs.</p><input type="password" autoFocus value={judgeCode} onChange={(event) => setJudgeCode(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void authenticate(); }} placeholder="Judge access code"/><button className="primary full" disabled={busy} onClick={() => void authenticate()}>Unlock Live Evidence Lab</button></div></div>}
  </main>;
}

function Metric({label, value, tone = "neutral"}: {label: string; value: string; tone?: string}) {
  return <article className="metric"><p>{label}</p><strong className={tone}>{value}</strong></article>;
}

createRoot(document.getElementById("root")!).render(<App/>);
