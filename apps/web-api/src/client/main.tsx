import React, { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Pulse as Activity } from "@phosphor-icons/react/dist/icons/Pulse";
import { ArrowsLeftRight } from "@phosphor-icons/react/dist/icons/ArrowsLeftRight";
import { Brain } from "@phosphor-icons/react/dist/icons/Brain";
import { ChartLine } from "@phosphor-icons/react/dist/icons/ChartLine";
import { CheckCircle } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { Cloud } from "@phosphor-icons/react/dist/icons/Cloud";
import { Cpu } from "@phosphor-icons/react/dist/icons/Cpu";
import { Gauge } from "@phosphor-icons/react/dist/icons/Gauge";
import { HardDrives } from "@phosphor-icons/react/dist/icons/HardDrives";
import { ListChecks } from "@phosphor-icons/react/dist/icons/ListChecks";
import { Play } from "@phosphor-icons/react/dist/icons/Play";
import { Robot } from "@phosphor-icons/react/dist/icons/Robot";
import { ShieldCheck } from "@phosphor-icons/react/dist/icons/ShieldCheck";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/icons/SlidersHorizontal";
import { Warning } from "@phosphor-icons/react/dist/icons/Warning";
import { Wrench } from "@phosphor-icons/react/dist/icons/Wrench";
import { X } from "@phosphor-icons/react/dist/icons/X";
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from "recharts";
import type {
  AgentExecution,
  CustomDisturbance,
  ScenarioControl,
  ScenarioRun,
  TelemetrySample,
} from "@shadow-moc/contracts";
import {
  RECOVERY_ENVELOPE,
  UCI_HYDRAULIC_CALIBRATION,
} from "@shadow-moc/domain/calibration";
import "./styles.css";

type AgentManifest = {
  agents: Array<{
    id: string;
    name: string;
    version: string;
    role: string;
    tools: string[];
  }>;
  registry: { kind: string; managedGoogleRegistry: boolean; note: string };
};
type IconComponent = React.ComponentType<{
  size?: number;
  weight?: "regular" | "bold" | "fill";
  className?: string;
}>;
const post = async <T,>(url: string, body?: unknown): Promise<T> => {
  const response = await fetch(
    url,
    body === undefined
      ? { method: "POST" }
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok)
    throw new Error(
      ((await response.json()) as { error?: string }).error ??
        `HTTP ${response.status}`,
    );
  return response.json() as Promise<T>;
};
const formatTime = (value: string): string =>
  new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const formatMeasurement = (
  value: number | undefined,
  maximumFractionDigits = 2,
): string =>
  value === undefined
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(value);
const formatDelta = (
  value: number | undefined,
  unit: string,
  fractionDigits = 1,
): string => {
  if (value === undefined) return "Waiting";
  if (Math.abs(value) < 0.05) return "No change";
  return `${value > 0 ? "+" : ""}${value.toFixed(fractionDigits)}${unit}`;
};
const titleCase = (value: string): string =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const latestExecution = (
  run: ScenarioRun | null,
  agent: string,
): AgentExecution | undefined =>
  [...(run?.executions ?? [])].reverse().find((item) => item.agent === agent);
const agentIcons: Record<string, IconComponent> = {
  incident_coordinator: Robot,
  process_investigator: ChartLine,
  recovery_planner: ListChecks,
  verification_agent: ShieldCheck,
};
const defaultCustom: CustomDisturbance = {
  coolingLossPercent: 45,
  flowRestrictionPercent: 15,
  pumpLeakagePercent: 8,
  valveLagMs: 120,
  loadIncreasePercent: 8,
  temperatureSensorBiasC: 0,
  processOnsetStep: 1,
  sensorOnsetStep: 3,
};
const scenarioDescriptions: Record<ScenarioControl["scenario"], string> = {
  COOLING_DEGRADATION:
    "Pressure, temperature, vibration and flow move outside their measured healthy bands.",
  SENSOR_CONFLICT:
    "One temperature channel disagrees with independent process evidence.",
  FLOW_RESTRICTION:
    "Pressure and flow decline while process heat accumulates.",
  PUMP_LEAKAGE:
    "Pressure declines while vibration and outlet temperature rise together.",
  VALVE_LAG:
    "Pressure and temperature respond late to changing process demand.",
  CUSTOM_COMPOSITE:
    "Combine bounded physical disturbances, operating load and sensor bias on your own timeline.",
};

type ReferenceBands = {
  healthy: readonly [number, number];
  degraded: readonly [number, number];
};
function TelemetryChart({
  samples,
  field,
  color,
  threshold,
  referenceBands,
}: {
  samples: TelemetrySample[];
  field: keyof TelemetrySample;
  color: string;
  threshold: number;
  referenceBands: ReferenceBands;
}) {
  const data = samples.map((sample, index) => ({
    index,
    value: Number(sample[field]),
  }));
  return (
    <div className="chartFrame" aria-label={`${String(field)} telemetry chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 6, right: 4, bottom: 2, left: 4 }}
        >
          <YAxis hide domain={["dataMin - 2", "dataMax + 2"]} />
          <ReferenceArea
            y1={referenceBands.healthy[0]}
            y2={referenceBands.healthy[1]}
            fill="#58d7aa"
            fillOpacity={0.12}
            ifOverflow="extendDomain"
          />
          <ReferenceArea
            y1={referenceBands.degraded[0]}
            y2={referenceBands.degraded[1]}
            fill="#f3aa3e"
            fillOpacity={0.13}
            ifOverflow="extendDomain"
          />
          <ReferenceLine y={threshold} stroke="#51656a" strokeDasharray="4 4" />
          <Tooltip
            contentStyle={{
              background: "#07161b",
              border: "1px solid #254149",
              borderRadius: 6,
              fontSize: 12,
            }}
            labelFormatter={() => "Simulated telemetry sample"}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2.2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function Metric({
  label,
  value,
  unit,
  samples,
  field,
  color,
  threshold,
  delta,
  referenceBands,
}: {
  label: string;
  value: string | number;
  unit: string;
  samples: TelemetrySample[];
  field: keyof TelemetrySample;
  color: string;
  threshold: number;
  delta: string;
  referenceBands: ReferenceBands;
}) {
  return (
    <article className="metricCard">
      <div className="metricHeader">
        <div>
          <span>{label}</span>
          <small>{unit}</small>
        </div>
        <strong>{value}</strong>
        <em style={{ color }}>{delta}</em>
      </div>
      <TelemetryChart
        samples={samples}
        field={field}
        color={color}
        threshold={threshold}
        referenceBands={referenceBands}
      />
    </article>
  );
}
function DisturbanceSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="disturbanceSlider">
      <span>
        {label}
        <b>
          {value}
          {unit}
        </b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

type FlowState =
  "healthy" | "boosted" | "warning" | "faulted" | "recovered" | "stopped";
function ProductionFlow({
  line,
  flowState,
  machineState = "healthy",
  machineLabel = "OK",
}: {
  line: "A" | "B";
  flowState: FlowState;
  machineState?: "healthy" | "warning" | "critical";
  machineLabel?: string;
}) {
  const machines = line === "A"
    ? ["A-01", "A-02", "A-03", "A-04", "A-05"]
    : ["B-01", "B-02", "B-03", "M-04", "B-05"];
  return (
    <div
      className={`machineRow flow-${flowState}`}
      aria-label={`Line ${line} material flow`}
    >
      {machines.map((machine, index) => (
        <Fragment key={`${line}-${machine}`}>
          <div
            className={`machineNode ${line === "B" && machine === "M-04" ? machineState : "healthy"}`}
          >
            {line === "B" &&
            machine === "M-04" &&
            machineState !== "healthy" ? (
              <Warning size={17} weight="fill" />
            ) : (
              <Cpu size={17} />
            )}
            <strong>{machine}</strong>
            <span>
              {line === "B" && machine === "M-04" ? machineLabel : "OK"}
            </span>
          </div>
          {index < machines.length - 1 && (
            <div
              className={`flowConnector ${(flowState === "faulted" && (index === 2 || index === 3)) || flowState === "stopped" ? "stopped" : ""}`}
              aria-hidden="true"
            >
              <i />
              <b />
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );
}

function App() {
  const [run, setRun] = useState<ScenarioRun | null>(null);
  const [agents, setAgents] = useState<AgentManifest | null>(null);
  const [controls, setControls] = useState<ScenarioControl>({
    scenario: "COOLING_DEGRADATION",
    driftStrength: "NOMINAL",
    firstResponse: "RESISTANT",
    speed: "FAST",
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stream = useRef<EventSource | null>(null);
  const drawer = useRef<HTMLElement | null>(null);
  const drawerOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    void fetch("/api/v1/public/agents", { cache: "no-store" })
      .then((response) => response.json())
      .then(setAgents);
    return () => stream.current?.close();
  }, []);
  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = (): HTMLElement[] =>
      [...(drawer.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ) ?? [])].filter((element) => !element.hasAttribute("hidden"));
    requestAnimationFrame(() => focusable()[0]?.focus());
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      if (!elements.length) return;
      const first = elements[0]!;
      const last = elements.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      requestAnimationFrame(() => drawerOpener.current?.focus());
    };
  }, [drawerOpen]);
  const openDrawer = (event?: React.SyntheticEvent<HTMLElement>): void => {
    drawerOpener.current = (event?.currentTarget as HTMLElement | undefined) ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setDrawerOpen(true);
  };
  const closeDrawer = (): void => setDrawerOpen(false);
  const start = async (): Promise<void> => {
    setBusy(true);
    setError("");
    stream.current?.close();
    try {
      const created = await post<ScenarioRun>(
        "/api/v1/scenario-runs",
        controls,
      );
      setRun(created);
      const source = new EventSource(
        `/api/v1/scenario-runs/${created.id}/stream`,
      );
      stream.current = source;
      source.onmessage = (event) =>
        setRun(JSON.parse(event.data) as ScenarioRun);
      source.onerror = () =>
        setError(
          "Live event stream interrupted. The backend workflow continues independently.",
        );
      await post(`/api/v1/scenario-runs/${created.id}/start`);
      setDrawerOpen(false);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not start scenario.",
      );
    } finally {
      setBusy(false);
    }
  };
  const prepareNewRun = (): void => {
    stream.current?.close();
    setRun(null);
    setError("");
    setDrawerOpen(true);
  };
  const selectScenario = (scenario: ScenarioControl["scenario"]): void =>
    setControls({
      ...controls,
      scenario,
      ...(scenario === "CUSTOM_COMPOSITE"
        ? { custom: controls.custom ?? defaultCustom }
        : {}),
    });
  const updateCustom = <K extends keyof CustomDisturbance>(
    key: K,
    value: CustomDisturbance[K],
  ): void =>
    setControls({
      ...controls,
      custom: { ...(controls.custom ?? defaultCustom), [key]: value },
    });
  const reviewPendingAction = async (
    decision: "approve" | "reject",
  ): Promise<void> => {
    const incident = run?.incident;
    const action = incident?.actions.find((item) => item.status === "PROPOSED");
    if (!incident || !action) return;
    setBusy(true);
    setError("");
    try {
      const updated = await post<ScenarioRun>(
        `/api/v1/incidents/${incident.id}/actions/${action.id}/${decision}`,
        decision === "approve"
          ? { approver: "Hackathon judge" }
          : { reviewer: "Hackathon judge" },
      );
      setRun(updated);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not record the human decision.",
      );
    } finally {
      setBusy(false);
    }
  };

  const latest = run?.telemetry.at(-1);
  const incident = run?.incident;
  const isRunning = run?.status === "RUNNING";
  const isAwaitingApproval = run?.status === "AWAITING_APPROVAL";
  const benignComplete = run?.status === "COMPLETED" && !incident;
  const isResolved = incident?.stage === "RESOLVED";
  const isEscalated = incident?.stage === "ESCALATED";
  const recovered = Boolean(run?.memories.length);
  const lastVerification = incident?.verifications.at(-1);
  const failedVerification = Boolean(
    lastVerification && lastVerification.result !== "RECOVERED",
  );
  const pendingAction = incident?.actions.find(
    (item) => item.status === "PROPOSED",
  );
  const conflictedEvidence = incident?.hypotheses[0]?.support === "CONFLICTED";
  const safeAbstention = Boolean(
    conflictedEvidence && isEscalated && !incident?.actions.length,
  );
  const supportingEvidenceCount = incident?.evidence.filter(
    (item) => item.direction === "SUPPORTS",
  ).length ?? 0;
  const contradictingEvidenceCount = incident?.evidence.filter(
    (item) => item.direction === "CONTRADICTS",
  ).length ?? 0;
  const driftVisible = latest
    ? latest.coolantPressure < RECOVERY_ENVELOPE.minimumPressure ||
      latest.outletTemperature > RECOVERY_ENVELOPE.maximumTemperature ||
      latest.vibration > RECOVERY_ENVELOPE.maximumVibration
    : false;
  const shutdownVerified = Boolean(
    incident?.actions.some(
      (action) =>
        action.status === "EXECUTED" &&
        incident.options.find((option) => option.id === action.optionId)
          ?.action === "CONTROLLED_SHUTDOWN",
    ) && isResolved,
  );
  const machineState = shutdownVerified
    ? "warning"
    : isResolved
      ? "healthy"
      : incident
        ? conflictedEvidence
          ? "warning"
          : "critical"
        : driftVisible
          ? "warning"
          : "healthy";
  const machineLabel = shutdownVerified
    ? "SAFE STOP"
    : machineState === "critical"
      ? isAwaitingApproval
        ? "HOLD"
        : isEscalated
          ? "ESCALATED"
          : "CRITICAL"
      : machineState === "warning"
        ? conflictedEvidence
          ? "CHECK"
          : "DRIFT"
        : "OK";
  const loadTransferred = Boolean(
    incident?.actions.some((action) => action.optionId === "option-shift"),
  );
  const lineBFlowState: FlowState = shutdownVerified
    ? "stopped"
    : safeAbstention
      ? "healthy"
    : isResolved
      ? "recovered"
      : machineState === "critical"
        ? "faulted"
        : machineState === "warning"
          ? "warning"
          : "healthy";
  const flowStatusLabel = shutdownVerified
    ? "Line B safely stopped after human approval"
    : safeAbstention
      ? "Production flow unchanged · inspect M-04 sensor"
    : loadTransferred
      ? "18% load transferred to Line A · flow rerouted"
      : lineBFlowState === "faulted"
        ? "Line B flow interrupted at M-04"
        : lineBFlowState === "warning"
          ? "Line B flow degrading near M-04"
          : "Autonomous material flow active";
  const health = shutdownVerified
    ? 88
    : isResolved
      ? 96
      : safeAbstention
        ? 96
        : incident
          ? Math.max(12, 100 - incident.processDeviationIndex)
          : driftVisible
            ? 78
            : 98;
  const activeAgent = [...(run?.executions ?? [])]
    .reverse()
    .find((execution) => execution.status === "RUNNING")?.agent;
  const workflowFailed = run?.status === "FAILED";
  const workflowFailure = [...(run?.audit ?? [])]
    .reverse()
    .find((entry) => entry.title === "Workflow failed");
  const timeline = useMemo(() => (run?.audit ?? []).slice(-10), [run?.audit]);
  const before = run?.telemetry.reduce<TelemetrySample | undefined>(
    (lowest, sample) =>
      !lowest || sample.coolantPressure < lowest.coolantPressure
        ? sample
        : lowest,
    undefined,
  );
  const currentStage = incident
    ? recovered
      ? "Recovery verified"
      : isAwaitingApproval
        ? "Human decision required"
        : safeAbstention
          ? "Safe abstention"
        : isEscalated
          ? "Escalated to human"
          : titleCase(incident.stage)
    : benignComplete
      ? "No incident created"
      : isRunning
        ? "Monitoring"
        : "Ready";
  const resultTitle = shutdownVerified
    ? "Safe shutdown verified"
    : recovered
      ? "Recovered"
      : isAwaitingApproval
        ? "Awaiting human approval"
        : safeAbstention
          ? "Human sensor inspection required"
        : isEscalated
          ? "Human intervention required"
          : lastVerification?.result === "PARTIAL"
            ? "Stabilized, not recovered"
            : failedVerification
              ? "Attempt rejected"
              : benignComplete
                ? "No action required"
                : "Awaiting intervention";
  const investigatorExecution = latestExecution(run, "process_investigator");
  const investigatorComplete = investigatorExecution?.status === "COMPLETED";
  const incidentTitle = incident
    ? investigatorComplete && incident.hypotheses[0]?.cause
      ? `Supported hypothesis: ${incident.hypotheses[0].cause}`
      : "Process drift detected on M-04"
    : benignComplete
      ? "No actionable deviation"
      : "No active incident";
  const plannerDecisions = incident?.plannerDecisions ?? [];
  const currentPlannerDecision = plannerDecisions.at(-1);
  const selectedOption = incident?.options.find(
    (option) =>
      option.id === currentPlannerDecision?.recommendation.selectedOptionId,
  );
  const currentAction = incident?.actions.at(-1);
  const currentActionIndex = currentAction
    ? incident?.actions.findIndex((action) => action.id === currentAction.id) ?? -1
    : -1;
  const currentActionVerification =
    currentActionIndex >= 0 ? incident?.verifications[currentActionIndex] : undefined;
  const plannerEvidenceLabels = currentPlannerDecision
    ? [...new Set(currentPlannerDecision.recommendation.evidenceIds.map((id) =>
        incident?.evidence.find((item) => item.id === id)?.label ?? "Persisted incident evidence",
      ))]
    : [];
  const plannerMemoryLabels = currentPlannerDecision
    ? [...new Set(currentPlannerDecision.recommendation.memoryIds.map((id) => {
        const memory = run?.retrievedMemories.find((item) => item.id === id);
        return memory ? `${memory.cause} · previous action: ${memory.intervention}` : "Verified M-04 incident";
      }))]
    : [];
  const completedVerification = incident?.verifications.some(
    (verification) => verification.result === "RECOVERED",
  );
  const hasFailedVerification = incident?.verifications.some(
    (verification) =>
      verification.result === "FAILED" || verification.result === "PARTIAL",
  );
  const replanningStarted =
    plannerDecisions.length > 1 || incident?.stage === "REPLANNING";
  const macroStages = [
    { id: "detected", label: "Detected", reached: Boolean(incident) },
    {
      id: "investigating",
      label: "Investigating",
      reached: Boolean(incident?.assignedAgents.includes("process_investigator")),
    },
    {
      id: "planning",
      label: "Planning",
      reached: Boolean(currentPlannerDecision),
    },
    {
      id: "acting",
      label: "Acting",
      reached: Boolean(currentAction),
    },
    {
      id: "verifying",
      label: "Verifying",
      reached: Boolean(incident?.verifications.length),
    },
  ];
  const activeMacroIndex = !incident
    ? -1
    : completedVerification || incident.verifications.length
      ? 4
      : currentAction
        ? 3
        : currentPlannerDecision
          ? 2
          : incident.assignedAgents.includes("process_investigator")
            ? 1
            : 0;
  const journeyEvents = [
    { label: "Incident created", visible: Boolean(incident), tone: "complete" },
    {
      label: "Memory retrieved",
      visible: Boolean(run?.retrievedMemories.length),
      tone: "memory",
    },
    {
      label: "Investigator completed",
      visible: investigatorComplete,
      tone: "complete",
    },
    {
      label: "Investigation failed safely",
      visible: workflowFailed,
      tone: "failed",
    },
    {
      label: "Conflicting evidence",
      visible: safeAbstention,
      tone: "abstained",
    },
    {
      label: "Production action withheld",
      visible: safeAbstention,
      tone: "abstained",
    },
    {
      label: "Calibration work order created",
      visible: safeAbstention && Boolean(run?.workOrders.length),
      tone: "abstained",
    },
    {
      label: "Planner selected",
      visible: Boolean(currentPlannerDecision),
      tone: "selected",
    },
    {
      label: "Policy approved",
      visible: currentPlannerDecision?.policyResult === "ALLOWED",
      tone: "approved",
    },
    {
      label: "First action executed",
      visible: incident?.actions.some((action) => action.status === "EXECUTED") ?? false,
      tone: "complete",
    },
    {
      label: "Recovery not verified",
      visible: Boolean(hasFailedVerification),
      tone: "failed",
    },
    { label: "Replanning", visible: replanningStarted, tone: "replanning" },
    {
      label: "Second action executed",
      visible: (incident?.actions.filter((action) => action.status === "EXECUTED").length ?? 0) > 1,
      tone: "complete",
    },
    {
      label: "Recovery verified",
      visible: Boolean(completedVerification),
      tone: "recovered",
    },
  ];
  const pressureAbnormal = Boolean(
    latest && latest.coolantPressure < RECOVERY_ENVELOPE.minimumPressure,
  );
  const temperatureAbnormal = Boolean(
    latest && latest.outletTemperature > RECOVERY_ENVELOPE.maximumTemperature,
  );
  const vibrationAbnormal = Boolean(
    latest && latest.vibration > RECOVERY_ENVELOPE.maximumVibration,
  );
  const custom = controls.custom ?? defaultCustom;

  return (
    <div className="appShell">
      <header className="commandHeader">
        <div className="brandLockup">
          <span className="brandMark">
            <ShieldCheck size={24} weight="fill" />
          </span>
          <div>
            <strong>ShiftGuard Fleet</strong>
            <small>Autonomous factory recovery</small>
          </div>
        </div>
        <div className="headerSignals">
          <div className="signal">
            <span>AUTONOMOUS MODE</span>
            <strong className="good">
              ON <i />
            </strong>
          </div>
          <div className="signal health">
            <span>MONITORED PROCESS HEALTH</span>
            <strong>{health}%</strong>
            <small>
              {safeAbstention
                ? "Process stable · sensor check"
                : health > 90
                  ? "Good"
                  : health > 60
                    ? "Degraded"
                    : "Critical"}
            </small>
          </div>
          <div
            className={`signal incidentSignal ${safeAbstention ? "attention" : incident && !isResolved ? "alarm" : ""}`}
          >
            <span>{isResolved ? "LAST INCIDENT" : "ACTIVE INCIDENT"}</span>
            <strong>{incident?.id ?? "NONE"}</strong>
            <small>{incident ? incidentTitle : "No active incident"}</small>
          </div>
          <div className="signal cloudSignal">
            <span>GOOGLE CLOUD STATUS</span>
            <strong>
              <Cloud size={16} />{" "}
              {!agents
                ? "Checking…"
                : agents.registry.managedGoogleRegistry
                  ? "Managed live"
                  : "Local proof"}
            </strong>
            <small>
              {!agents
                ? "Verifying deployment proof"
                : agents.registry.managedGoogleRegistry
                  ? "Agent Runtime + Registry"
                  : "Managed services not claimed"}
            </small>
          </div>
        </div>
        <button
          className="demoButton"
          onClick={openDrawer}
          disabled={isRunning}
        >
          <SlidersHorizontal size={18} />
          {isRunning ? `SCENARIO RUNNING · ${controls.speed === "FAST" ? "4×" : "1×"}` : "RUN DEMO SCENARIO"}
        </button>
      </header>
      <span className="srOnly" aria-live="polite" aria-atomic="true">
        Response stage: {currentStage}
      </span>
      <main className="commandCanvas">
        {error && (
          <div className="errorBanner">
            <Warning size={18} />
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss error">
              <X size={16} />
            </button>
          </div>
        )}
        <section className="upperGrid">
          <article className="panel factoryPanel">
            <div className="panelHead">
              <div>
                <span>FACTORY DIGITAL TWIN</span>
                <strong>Northstar Components Plant</strong>
              </div>
              <em>
                <i /> Live · P0 monitored asset: Line B · M-04
              </em>
            </div>
            <div className="productionLine">
              <header>
                <strong>LINE A</strong>
                <span>Precision assembly</span>
                <b>{latest?.lineAThroughput ?? 72}% load</b>
              </header>
              <ProductionFlow
                line="A"
                flowState={loadTransferred ? "boosted" : "healthy"}
              />
            </div>
            <div className="productionLine">
              <header>
                <strong>LINE B</strong>
                <span>Thermal processing</span>
                <b>{latest?.lineBThroughput ?? 100}% load</b>
              </header>
              <ProductionFlow
                line="B"
                flowState={lineBFlowState}
                machineState={machineState}
                machineLabel={machineLabel}
              />
            </div>
            <div className="factoryLegend">
              <span>
                <i className="ok" /> Flowing
              </span>
              <span>
                <i className="warn" /> Degraded
              </span>
              <span>
                <i className="crit" /> Interrupted
              </span>
              <strong>{flowStatusLabel}</strong>
            </div>
          </article>
          <article
            className={`panel incidentHero ${safeAbstention ? "abstention" : incident && !isResolved ? "critical" : isResolved ? "recovered" : ""}`}
          >
            <div className="panelHead">
              <div>
                <span>
                  {isResolved
                    ? "RECOVERY RESULT"
                    : isAwaitingApproval
                      ? "HUMAN DECISION REQUIRED"
                      : safeAbstention
                        ? "SAFE ABSTENTION"
                      : isEscalated
                        ? "ESCALATED INCIDENT"
                        : benignComplete
                          ? "RUN RESULT"
                          : "ACTIVE INCIDENT"}
                </span>
                <strong>{incidentTitle}</strong>
              </div>
              {incident && (
                <em>
                  {isResolved
                    ? "VERIFIED"
                    : isAwaitingApproval
                      ? "APPROVAL"
                      : safeAbstention
                        ? "HUMAN INSPECTION"
                      : isEscalated
                        ? "ESCALATED"
                        : "CRITICAL"}
                </em>
              )}
            </div>
            {incident ? (
              <>
                <p className="machineContext">
                  Machine M-04 <b>•</b> Line B — Thermal processing
                </p>
                <div className="deviationHero">
                  <div>
                    <span>PROCESS DEVIATION INDEX</span>
                    <strong>
                      {incident.processDeviationIndex}
                      <small>/100</small>
                    </strong>
                    <em>
                      {isResolved
                        ? "Recovered"
                        : safeAbstention
                          ? "Not used for action"
                        : isEscalated
                          ? "Escalated"
                          : isAwaitingApproval
                            ? "On hold"
                            : "Critical"}
                    </em>
                  </div>
                  <div>
                    <span>
                      {safeAbstention
                        ? "SENSOR CROSS-CHECK"
                        : isResolved
                          ? "ORIGINAL THRESHOLD PROJECTION"
                          : "THRESHOLD PROJECTION"}
                    </span>
                    <strong>
                      {safeAbstention
                        ? `${supportingEvidenceCount} vs ${contradictingEvidenceCount}`
                        : incident.projectedThresholdMinutes
                          ? `${incident.projectedThresholdMinutes}m`
                          : "—"}
                    </strong>
                    <small>
                      {safeAbstention
                        ? "supporting vs contradicting signals"
                        : isResolved
                          ? "before recovery · simulated time"
                          : "simulated operating time"}
                    </small>
                  </div>
                </div>
                <p className="incidentSummary">
                  {isAwaitingApproval
                    ? `${pendingAction?.label ?? "The proposed action"} requires an authorized human decision before any mutation.`
                    : workflowFailed
                      ? "Managed investigation failed closed before planning or action. No digital-twin mutation occurred; start a new run to retry."
                    : safeAbstention
                      ? "Independent process signals do not confirm equipment degradation. Production remains unchanged while a human inspects the primary sensor."
                    : isEscalated
                      ? "Autonomous recovery stopped. A human work order is open and no unverified outcome entered trusted memory."
                      : lastVerification && !recovered
                        ? lastVerification.summary
                        : incident.summary}
                </p>
                {failedVerification &&
                  !recovered &&
                  !isEscalated &&
                  !isAwaitingApproval && (
                    <div className="failureCallout">
                      <Warning size={20} weight="fill" />
                      <div>
                        <strong>
                          {lastVerification?.result === "PARTIAL"
                            ? "STABILIZED — NOT RECOVERED"
                            : "RECOVERY NOT VERIFIED"}
                        </strong>
                        <span>
                          The Coordinator may replan only while an unused
                          bounded attempt remains.
                        </span>
                      </div>
                    </div>
                  )}
                {workflowFailed && (
                  <div className="failureCallout">
                    <Warning size={20} weight="fill" />
                    <div>
                      <strong>MANAGED INVESTIGATION UNAVAILABLE</strong>
                      <span>
                        The workflow stopped safely before policy authorization or tool execution.
                        Use Run demo scenario to start a fresh run.
                      </span>
                      {workflowFailure?.detail ? (
                        <small title={workflowFailure.detail}>Runtime failure recorded in the audit trail.</small>
                      ) : null}
                    </div>
                  </div>
                )}
                {safeAbstention && (
                  <div className="abstentionCallout">
                    <ShieldCheck size={20} weight="fill" />
                    <div>
                      <strong>PRODUCTION ACTION WITHHELD</strong>
                      <span>
                        Conflicting evidence did not justify changing the process.
                        A calibration work order was created instead.
                      </span>
                    </div>
                  </div>
                )}
                {safeAbstention && incident.evidence.length > 0 && (
                  <div className="conflictEvidenceSummary">
                    <strong>Why action was withheld</strong>
                    <div>
                      {incident.evidence.slice(0, 3).map((item) => (
                        <span key={item.id}>
                          <b className={item.direction.toLowerCase()}>{item.direction}</b>
                          {item.label}: {item.value}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {isEscalated && !safeAbstention && (
                  <div className="failureCallout">
                    <Warning size={20} weight="fill" />
                    <div>
                      <strong>HUMAN RESPONSE REQUIRED</strong>
                      <span>
                        The agent fleet stopped rather than claiming a recovery
                        it could not verify.
                      </span>
                    </div>
                  </div>
                )}
                {recovered && (
                  <div className="successCallout">
                    <CheckCircle size={22} weight="fill" />
                    <div>
                      <strong>RECOVERY VERIFIED</strong>
                      <span>
                        Every cause-specific criterion and the post-action trend
                        passed deterministic verification.
                      </span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="healthyState">
                <ShieldCheck size={46} />
                <strong>
                  {benignComplete
                    ? "No intervention required"
                    : "Autonomous monitoring active"}
                </strong>
                <p>
                  {benignComplete
                    ? "The composed conditions remained below the correlated incident threshold. No agent action or work order was created."
                    : "ShiftGuard is watching multiple hydraulic and operating signals for correlated drift."}
                </p>
                <button onClick={openDrawer}>
                  <Play size={17} weight="fill" /> Run demo scenario
                </button>
              </div>
            )}
          </article>
          <article className="panel journeyPanel">
            <div className="panelHead">
              <div>
                <span>AUTONOMOUS RESPONSE JOURNEY</span>
                <strong>{currentStage}</strong>
              </div>
              <em>
                <i /> Live
              </em>
            </div>
            <div className="journeyBody">
              <ol className="macroJourney" aria-label="Incident response stages">
                {macroStages.map((stage, index) => (
                  <li
                    className={`${stage.reached ? "reached" : ""} ${activeMacroIndex === index ? "active" : ""}`}
                    key={stage.id}
                  >
                    <b>{index + 1}</b>
                    <span>{stage.label}</span>
                  </li>
                ))}
              </ol>
              <div className="journeyEvents">
                {journeyEvents.filter((event) => event.visible).length ? (
                  journeyEvents
                    .filter((event) => event.visible)
                    .map((event) => (
                      <span className={`journeyEvent ${event.tone}`} key={event.label}>
                        {event.label}
                      </span>
                    ))
                ) : (
                  <div className="journeyStandby">
                    <Activity size={22} />
                    <span>No active incident</span>
                    <small>Agents standing by. Detection requires no prompt.</small>
                  </div>
                )}
              </div>
              {timeline.length > 0 && (
                <details className="technicalTrace">
                  <summary>View detailed audit events</summary>
                  <div className="traceList">
                    {timeline.map((event) => (
                      <div className={`traceEvent ${event.type.toLowerCase()}`} key={event.id}>
                        <time>{formatTime(event.timestamp)}</time>
                        <i />
                        <div>
                          <strong>{event.title}</strong>
                          <span>{event.detail}</span>
                        </div>
                        <em>{event.type}</em>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </article>
        </section>
        <section className="telemetrySection">
          <div className="sectionTitle">
            <Activity size={17} />
            <span>LIVE DIGITAL-TWIN TELEMETRY · M-04 (LINE B)</span>
            <em>{run?.telemetry.length ?? 0} samples</em>
          </div>
          <div className="metricGrid">
            <Metric
              label="COOLANT PRESSURE"
              value={formatMeasurement(latest?.coolantPressure, 2)}
              unit="bar"
              samples={run?.telemetry ?? []}
              field="coolantPressure"
              color={pressureAbnormal ? "#ff5e61" : "#58d7aa"}
              threshold={RECOVERY_ENVELOPE.minimumPressure}
              referenceBands={{
                healthy:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.healthy.pressure,
                degraded:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.reducedCooling
                    .pressure,
              }}
              delta={formatDelta(
                latest ? latest.coolantPressure - 100 : undefined,
                " bar",
              )}
            />
            <Metric
              label="OUTLET TEMPERATURE"
              value={formatMeasurement(latest?.outletTemperature, 1)}
              unit="°C"
              samples={run?.telemetry ?? []}
              field="outletTemperature"
              color={temperatureAbnormal ? "#ff5e61" : "#58d7aa"}
              threshold={RECOVERY_ENVELOPE.maximumTemperature}
              referenceBands={{
                healthy:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.healthy.temperature,
                degraded:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.reducedCooling
                    .temperature,
              }}
              delta={formatDelta(
                latest ? latest.outletTemperature - 68 : undefined,
                "°C",
              )}
            />
            <Metric
              label="MOTOR VIBRATION"
              value={formatMeasurement(latest?.vibration, 2)}
              unit="mm/s RMS"
              samples={run?.telemetry ?? []}
              field="vibration"
              color={vibrationAbnormal ? "#ff5e61" : "#58d7aa"}
              threshold={RECOVERY_ENVELOPE.maximumVibration}
              referenceBands={{
                healthy:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.healthy.vibration,
                degraded:
                  UCI_HYDRAULIC_CALIBRATION.referenceBands.reducedCooling
                    .vibration,
              }}
              delta={formatDelta(
                latest ? latest.vibration - 2.2 : undefined,
                " mm/s",
              )}
            />
          </div>
          <div className="calibrationProof">
            <HardDrives size={19} />
            <div>
              <span>MEASURED REFERENCE</span>
              <strong>
                UCI hydraulic test rig · 2,205 measured operating cycles
              </strong>
            </div>
            <div className="bandLegend">
              <span>
                <i className="healthyBand" /> Measured healthy band
              </span>
              <span>
                <i className="degradedBand" /> Measured degraded-cooling band
              </span>
              <span>
                <i className="simulatedLine" /> Current digital twin
              </span>
            </div>
            <em>
              Reference bands are ratio-mapped from isolated cooler-condition
              cycles. Intervention outcomes remain simulated.
            </em>
          </div>
        </section>
        <section className="decisionSection" aria-label="Autonomous decision boundary">
          <div className="sectionTitle">
            <ShieldCheck size={19} />
            <span>WHO DECIDES, WHO AUTHORIZES, WHAT EXECUTES</span>
          </div>
          <div className="decisionGrid">
            <article className={`panel decisionCard plannerCard ${currentPlannerDecision ? "active" : "standby"}`}>
              <div className="decisionHeader">
                <span className="decisionNumber">01</span>
                <div>
                  <span>GEMINI PLANNER</span>
                  <strong>Recommends one bounded option</strong>
                </div>
                <Brain size={24} />
              </div>
              {currentPlannerDecision && selectedOption ? (
                <div className="decisionBody">
                  <em className="decisionStatus selected">PLANNER SELECTED</em>
                  <small className="decisionAttempt">
                    PLANNER DECISION · ATTEMPT {currentPlannerDecision.attempt}
                  </small>
                  <h3>{selectedOption.label}</h3>
                  <p>{currentPlannerDecision.recommendation.rationale}</p>
                  <dl className="decisionFacts">
                    <div><dt>Attempt</dt><dd>{currentPlannerDecision.attempt}</dd></div>
                    <div><dt>Evidence used</dt><dd>{plannerEvidenceLabels.join(" · ") || "Current telemetry"}</dd></div>
                    <div><dt>Verified history</dt><dd>{plannerMemoryLabels.join(" · ") || "Not required"}</dd></div>
                  </dl>
                  {currentPlannerDecision.recommendation.rejectedOptions.length > 0 && (
                    <details className="rejectedOptions">
                      <summary>Why other options ranked lower</summary>
                      {currentPlannerDecision.recommendation.rejectedOptions.map((item) => (
                        <p key={item.optionId}><b>{item.optionId}</b> — {item.reason}</p>
                      ))}
                    </details>
                  )}
                </div>
              ) : (
                <div className={`compactStandby ${safeAbstention ? "abstained" : workflowFailed ? "failed" : ""}`}>
                  <span>{safeAbstention ? "Not invoked" : workflowFailed ? "Not invoked — investigation failed" : "Waiting for investigation"}</span>
                  <small>
                    {safeAbstention
                      ? "Conflicting evidence did not justify a production intervention."
                      : workflowFailed
                        ? "No recovery option was selected and no action reached policy."
                      : "Eligible options appear only after evidence is collected."}
                  </small>
                </div>
              )}
              {incident?.options.length ? (
                <div className="optionStrip">
                  {incident.options.map((option) => {
                    const selectedAttempt = plannerDecisions.find(
                      (decision) => decision.recommendation.selectedOptionId === option.id,
                    );
                    const selectedActionIndex = incident.actions.findIndex(
                      (action) => action.optionId === option.id,
                    );
                    const optionVerification =
                      selectedActionIndex >= 0
                        ? incident.verifications[selectedActionIndex]
                        : undefined;
                    const optionState = optionVerification?.result === "RECOVERED"
                      ? "RECOVERED"
                      : optionVerification
                        ? optionVerification.result
                        : selectedAttempt?.id === currentPlannerDecision?.id
                          ? "SELECTED"
                          : selectedAttempt
                            ? "ATTEMPTED"
                            : "AVAILABLE";
                    return (
                      <span className={optionState.toLowerCase()} key={option.id}>
                        <b>{optionState}</b>
                        {option.label}
                      </span>
                    );
                  })}
                </div>
              ) : null}
            </article>

            <article className={`panel decisionCard policyCard ${currentPlannerDecision?.policyResult ? "active" : "standby"}`}>
              <div className="decisionHeader">
                <span className="decisionNumber">02</span>
                <div>
                  <span>DETERMINISTIC POLICY</span>
                  <strong>Authorizes or blocks execution</strong>
                </div>
                <ShieldCheck size={24} />
              </div>
              {currentPlannerDecision?.policyResult ? (
                <div className="decisionBody">
                  <em className={`decisionStatus ${currentPlannerDecision.policyResult.toLowerCase()}`}>
                    {currentPlannerDecision.policyResult === "ALLOWED"
                      ? "APPROVED FOR AUTONOMOUS EXECUTION"
                      : currentPlannerDecision.policyResult === "REQUIRES_APPROVAL"
                        ? "HUMAN APPROVAL REQUIRED"
                        : "EXECUTION REJECTED"}
                  </em>
                  <h3>{selectedOption?.label ?? "Planner recommendation"}</h3>
                  <ul className="policyChecks">
                    <li><CheckCircle size={16} weight="fill" /> Operating envelope checked</li>
                    <li><CheckCircle size={16} weight="fill" /> Identity and incident version checked</li>
                    <li><CheckCircle size={16} weight="fill" /> Risk, idempotency and rollback checked</li>
                  </ul>
                  <small className="boundaryNote">Gemini cannot approve its own recommendation.</small>
                </div>
              ) : (
                <div className={`compactStandby ${safeAbstention ? "abstained" : workflowFailed ? "failed" : ""}`}>
                  <span>{safeAbstention ? "Authorization not requested" : workflowFailed ? "Authorization not reached" : "No recommendation to authorize"}</span>
                  <small>
                    {safeAbstention
                      ? "No Planner recommendation was created, so policy correctly remained closed."
                      : workflowFailed
                        ? "The fail-closed investigation produced no recommendation to authorize."
                      : "Policy runs only after a validated Planner selection."}
                  </small>
                </div>
              )}
              {pendingAction && (
                <div className="approvalCard">
                  <div>
                    <Warning size={20} weight="fill" />
                    <span>
                      <strong>Human authorization required</strong>
                      <small>{pendingAction.label} cannot execute until a person decides.</small>
                    </span>
                  </div>
                  <div>
                    <button disabled={busy} onClick={() => void reviewPendingAction("reject")}>Reject & escalate</button>
                    <button disabled={busy} onClick={() => void reviewPendingAction("approve")}>Approve action</button>
                  </div>
                </div>
              )}
            </article>

            <article className={`panel decisionCard executionCard ${currentAction ? "active" : "standby"}`}>
              <div className="decisionHeader">
                <span className="decisionNumber">03</span>
                <div>
                  <span>GOVERNED TOOL EXECUTION</span>
                  <strong>Mutates only the digital twin</strong>
                </div>
                <Wrench size={24} />
              </div>
              {currentAction ? (
                <div className="decisionBody">
                  <em className={`decisionStatus ${currentAction.status.toLowerCase()}`}>{currentAction.status}</em>
                  <h3>{currentAction.label}</h3>
                  <dl className="decisionFacts">
                    <div><dt>Target</dt><dd>Machine M-04</dd></div>
                    <div><dt>Risk</dt><dd>{titleCase(currentAction.risk)}</dd></div>
                    <div><dt>Executed</dt><dd>{currentAction.executedAt ? formatTime(currentAction.executedAt) : "Awaiting authorization"}</dd></div>
                    <div><dt>Rollback</dt><dd>{currentAction.rollback ? "Available" : "Not applicable"}</dd></div>
                  </dl>
                  {currentActionVerification && (
                    <div className={`executionOutcome ${currentActionVerification.result.toLowerCase()}`}>
                      <b>{currentActionVerification.result === "RECOVERED" ? "RECOVERY VERIFIED" : "RECOVERY NOT VERIFIED"}</b>
                      <span>{currentActionVerification.summary}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className={`compactStandby ${safeAbstention ? "abstained" : workflowFailed ? "failed" : ""}`}>
                  <span>{safeAbstention ? "Production unchanged" : workflowFailed ? "No action reached execution" : "No action executed"}</span>
                  <small>
                    {safeAbstention
                      ? "Governed tools remained locked because current evidence was contradictory."
                      : workflowFailed
                        ? "Tools remained locked after the managed investigation failure."
                      : "Tools remain locked until deterministic authorization."}
                  </small>
                </div>
              )}
            </article>
          </div>
        </section>

        <section className="supportGrid">
          <article className="panel agentFleetPanel">
            <div className="panelHead">
              <div>
                <span>AGENT FLEET</span>
                <strong>Specialists with bounded tools</strong>
              </div>
              <em>
                {agents?.registry.managedGoogleRegistry
                  ? "Google Agent Registry · one fleet"
                  : "Local manifest · not Agent Registry"}
              </em>
            </div>
            <div className="agentCards">
              {agents?.agents.map((agent) => {
                const execution = latestExecution(run, agent.id);
                const Icon = agentIcons[agent.id] ?? Robot;
                const status =
                  activeAgent === agent.id
                    ? "WORKING"
                    : execution?.status === "FAILED"
                      ? "FAILED"
                    : execution?.status === "COMPLETED"
                      ? "COMPLETE"
                      : safeAbstention &&
                          (agent.id === "recovery_planner" ||
                            agent.id === "verification_agent")
                        ? "SKIPPED"
                      : incident
                        ? "WAITING"
                        : "IDLE";
                const conciseSummary = agent.id === "incident_coordinator"
                  ? execution?.status === "COMPLETED"
                    ? "Delegated the next bounded specialist from persisted incident state."
                    : execution?.status === "FAILED"
                      ? "Managed delegation failed closed; no recovery action was authorized."
                    : agent.role
                  : agent.id === "process_investigator"
                    ? execution?.status === "COMPLETED"
                      ? `Supported ${incident?.hypotheses[0]?.cause ?? "a process hypothesis"} from ${incident?.evidence.length ?? 0} current evidence signals and verified history.`
                      : execution?.status === "FAILED"
                        ? "Managed investigation failed closed before diagnosis or recovery planning."
                      : agent.role
                    : agent.id === "recovery_planner"
                      ? currentPlannerDecision && selectedOption
                        ? `Selected ${selectedOption.label} for attempt ${currentPlannerDecision.attempt}; deterministic policy decides whether it may execute.`
                        : safeAbstention
                          ? "Not invoked because contradictory evidence did not justify production action."
                          : agent.role
                      : lastVerification
                        ? `Independently measured ${titleCase(lastVerification.result)} against the recovery envelope.`
                        : safeAbstention
                          ? "Not invoked because no production action was executed."
                          : agent.role;
                return (
                  <div
                    className={`agentCard ${status.toLowerCase()}`}
                    key={agent.id}
                  >
                    <Icon size={24} />
                    <div>
                      <strong>{agent.name}</strong>
                      <span>{conciseSummary}</span>
                    </div>
                    <em>{status}</em>
                    <small>{agent.tools.length} bounded tools</small>
                  </div>
                );
              })}
            </div>
          </article>
          <article className={`panel resultPanel ${safeAbstention ? "abstention" : ""}`}>
            <div className="panelHead">
              <div>
                <span>{safeAbstention ? "OBSERVED SENSOR COMPARISON" : "MEASURED RESULT"}</span>
                <strong>{resultTitle}</strong>
              </div>
              {recovered || benignComplete ? (
                <CheckCircle size={22} weight="fill" />
              ) : isEscalated || isAwaitingApproval ? (
                <Warning size={22} weight="fill" />
              ) : (
                <Gauge size={22} />
              )}
            </div>
            <div className="beforeAfter">
              <div>
                <span>BEFORE</span>
                <strong>{formatMeasurement(before?.coolantPressure, 2)} bar</strong>
                <small>
                  {formatMeasurement(before?.outletTemperature, 1)}°C ·{" "}
                  {formatMeasurement(before?.vibration, 2)} mm/s
                </small>
              </div>
              <ArrowsLeftRight size={22} />
              <div className={recovered || benignComplete ? "after" : ""}>
                <span>CURRENT</span>
                <strong>{formatMeasurement(latest?.coolantPressure, 2)} bar</strong>
                <small>
                  {formatMeasurement(latest?.outletTemperature, 1)}°C ·{" "}
                  {formatMeasurement(latest?.vibration, 2)} mm/s
                </small>
              </div>
            </div>
            {incident?.verifications.map((verification) => (
              <div
                className={`verificationRow ${verification.result.toLowerCase()}`}
                key={verification.attempt}
              >
                <strong>
                  {verification.result === "RECOVERED"
                    ? "RECOVERY VERIFIED"
                    : verification.result === "PARTIAL"
                      ? "STABILIZED — NOT RECOVERED"
                      : "RECOVERY NOT VERIFIED"}{" "}
                  · ATTEMPT {verification.attempt}
                </strong>
                <span>{verification.summary}</span>
              </div>
            ))}
          </article>
        </section>
        <section className="bottomGrid">
          <article className="panel evidencePanel">
            <div className="panelHead">
              <div>
                <span>EVIDENCE SNAPSHOT</span>
                <strong>Supporting and contradicting signals</strong>
              </div>
              <HardDrives size={19} />
            </div>
            <div className="evidenceTiles">
              {incident?.evidence.length ? (
                incident.evidence.slice(0, 4).map((item) => (
                  <div key={item.id}>
                    <em className={item.direction.toLowerCase()}>
                      {item.direction}
                    </em>
                    <strong>{item.label}</strong>
                    <span>{item.value}</span>
                    <small>{item.source}</small>
                  </div>
                ))
              ) : (
                <div className="emptyState">
                  Evidence appears when the Investigator is delegated.
                </div>
              )}
            </div>
          </article>
          <article className="panel workOrderPanel">
            <div className="panelHead">
              <div>
                <span>MAINTENANCE WORK ORDER</span>
                <strong>{run?.workOrders[0]?.id ?? "Not generated"}</strong>
              </div>
              <Wrench size={20} />
            </div>
            <p>
              {run?.workOrders[0]?.summary ??
                "A work order is created only after a defensible operational need is established."}
            </p>
            {run?.workOrders[0] && (
              <div className="workMeta">
                <span>
                  Priority <b>{run.workOrders[0].priority}</b>
                </span>
                <span>
                  Status <b>{run.workOrders[0].status}</b>
                </span>
                <span>
                  Asset <b>M-04 hydraulic system</b>
                </span>
              </div>
            )}
          </article>
          <article className="panel memoryPanel">
            <div className="panelHead">
              <div>
                <span>TRUSTED MEMORY · VERIFIED ONLY</span>
                <strong>
                  {run?.memories[0]
                    ? "Verified learning promoted"
                    : run?.retrievedMemories.length
                      ? "Historical evidence retrieved"
                      : "Unverified hypotheses stay out"}
                </strong>
              </div>
              <Brain size={20} />
            </div>
            {run?.retrievedMemories.map((memory) => (
              <div className="memoryEntry retrieved" key={memory.id}>
                <Brain size={19} />
                <div>
                  <em>
                    {memory.source === "MEMORY_BANK"
                      ? "Google Memory Bank · retrieved before investigation"
                      : "Recorded fixture · retrieved before investigation"}
                  </em>
                  <strong>Verified M-04 incident</strong>
                  <span>{memory.cause}</span>
                  <small>Previous verified action: {memory.intervention}</small>
                  <small>
                    Matched facts: {memory.matchedFacts.join(" · ")}
                  </small>
                </div>
              </div>
            ))}
            {run?.memories[0] ? (
              <div className="memoryEntry promoted">
                <CheckCircle size={19} weight="fill" />
                <div>
                  <strong>{incident?.id} · promoted after verification</strong>
                  <span>{run.memories[0].intervention}</span>
                  <small>{run.memories[0].outcome}</small>
                </div>
              </div>
            ) : (
              <p>
                Only independently verified, resolved incidents may become
                institutional memory.
              </p>
            )}
          </article>
        </section>
      </main>
      {drawerOpen && (
        <div
          className="drawerBackdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) closeDrawer();
          }}
        >
          <aside
            ref={drawer}
            className={`demoDrawer ${controls.scenario === "CUSTOM_COMPOSITE" ? "wide" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="scenario-drawer-title"
          >
            <header>
              <div>
                <span>RUN DEMO SCENARIO</span>
                <strong id="scenario-drawer-title">Inject operating conditions</strong>
              </div>
              <button
                onClick={closeDrawer}
                aria-label="Close demo controls"
              >
                <X size={20} />
              </button>
            </header>
            <p className="drawerIntro">
              Choose a tested preset or combine bounded physical conditions.
              After you start, ShiftGuard detects and handles any resulting
              incident autonomously. The runtime never receives a diagnosis,
              expected result, or preferred action.
            </p>
            <label>
              Operating condition
              <select
                value={controls.scenario}
                onChange={(event) =>
                  selectScenario(
                    event.target.value as ScenarioControl["scenario"],
                  )
                }
              >
                <option value="COOLING_DEGRADATION">Thermal-hydraulic drift</option>
                <option value="SENSOR_CONFLICT">
                  Conflicting temperature readings
                </option>
                <option value="FLOW_RESTRICTION">
                  Pressure-flow disturbance
                </option>
                <option value="PUMP_LEAKAGE">Pressure loss with rising vibration</option>
                <option value="VALVE_LAG">
                  Delayed hydraulic response
                </option>
                <option value="CUSTOM_COMPOSITE">
                  Custom operating conditions
                </option>
              </select>
            </label>
            <p className="scenarioBrief">
              {scenarioDescriptions[controls.scenario]}
            </p>
            {controls.scenario === "CUSTOM_COMPOSITE" && (
              <section className="customComposer">
                <div className="composerHeading">
                  <div>
                    <span>JUDGE-SUPPLIED CONDITIONS</span>
                    <strong>Build an unfamiliar combination</strong>
                  </div>
                  <em>Bounded digital twin</em>
                </div>
                <div className="disturbanceGrid">
                  <DisturbanceSlider
                    label="Cooling efficiency loss"
                    value={custom.coolingLossPercent}
                    min={0}
                    max={97}
                    unit="%"
                    onChange={(value) =>
                      updateCustom("coolingLossPercent", value)
                    }
                  />
                  <DisturbanceSlider
                    label="Flow restriction"
                    value={custom.flowRestrictionPercent}
                    min={0}
                    max={40}
                    unit="%"
                    onChange={(value) =>
                      updateCustom("flowRestrictionPercent", value)
                    }
                  />
                  <DisturbanceSlider
                    label="Pump leakage"
                    value={custom.pumpLeakagePercent}
                    min={0}
                    max={40}
                    unit="%"
                    onChange={(value) =>
                      updateCustom("pumpLeakagePercent", value)
                    }
                  />
                  <DisturbanceSlider
                    label="Valve response lag"
                    value={custom.valveLagMs}
                    min={0}
                    max={600}
                    step={20}
                    unit=" ms"
                    onChange={(value) => updateCustom("valveLagMs", value)}
                  />
                  <DisturbanceSlider
                    label="Production-load increase"
                    value={custom.loadIncreasePercent}
                    min={0}
                    max={25}
                    unit="%"
                    onChange={(value) =>
                      updateCustom("loadIncreasePercent", value)
                    }
                  />
                  <DisturbanceSlider
                    label="Primary sensor bias"
                    value={custom.temperatureSensorBiasC}
                    min={0}
                    max={25}
                    unit="°C"
                    onChange={(value) =>
                      updateCustom("temperatureSensorBiasC", value)
                    }
                  />
                </div>
                <div className="onsetGrid">
                  <label>
                    Process change begins
                    <select
                      value={custom.processOnsetStep}
                      onChange={(event) =>
                        updateCustom(
                          "processOnsetStep",
                          Number(event.target.value),
                        )
                      }
                    >
                      {[1, 2, 3, 4].map((step) => (
                        <option value={step} key={step}>
                          Simulation step {step}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sensor bias begins
                    <select
                      value={custom.sensorOnsetStep}
                      onChange={(event) =>
                        updateCustom(
                          "sensorOnsetStep",
                          Number(event.target.value),
                        )
                      }
                    >
                      {[1, 2, 3, 4].map((step) => (
                        <option value={step} key={step}>
                          Simulation step {step}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="timelinePreview">
                  <span>
                    <b>0</b> Healthy baseline
                  </span>
                  <i />
                  <span>
                    <b>{custom.processOnsetStep}</b> Physical changes begin
                  </span>
                  <i />
                  <span>
                    <b>{custom.sensorOnsetStep}</b> Sensor bias begins
                  </span>
                  <i />
                  <span>
                    <b>4</b> Detector evaluates evidence
                  </span>
                </div>
              </section>
            )}
            <fieldset>
              <legend>Overall disturbance strength</legend>
              <div className="segmented">
                {(["MILD", "NOMINAL", "SEVERE"] as const).map((value) => (
                  <button
                    className={
                      controls.driftStrength === value ? "selected" : ""
                    }
                    onClick={() =>
                      setControls({ ...controls, driftStrength: value })
                    }
                    key={value}
                  >
                    {titleCase(value)}
                  </button>
                ))}
              </div>
            </fieldset>
            <details className="advancedControls">
              <summary>Advanced digital-twin response</summary>
              <fieldset>
                <legend>Low-impact recovery reserve</legend>
                <div className="responseChoices">
                <button
                  className={
                    controls.firstResponse === "RESPONSIVE" ? "selected" : ""
                  }
                  onClick={() =>
                    setControls({ ...controls, firstResponse: "RESPONSIVE" })
                  }
                >
                  <CheckCircle size={18} /> Available reserve
                  <small>
                    The simulated process has more capacity to absorb a bounded,
                    reversible adjustment.
                  </small>
                </button>
                <button
                  className={
                    controls.firstResponse === "RESISTANT" ? "selected" : ""
                  }
                  onClick={() =>
                    setControls({ ...controls, firstResponse: "RESISTANT" })
                  }
                >
                  <Warning size={18} /> Constrained reserve
                  <small>
                    The simulated process responds less strongly to a bounded,
                    reversible adjustment.
                  </small>
                </button>
                </div>
                <p className="advancedNote">
                  This changes physical response only. It does not provide a
                  diagnosis, preferred action or expected result to the agents.
                </p>
              </fieldset>
            </details>
            <label>
              Simulation speed
              <select
                value={controls.speed}
                onChange={(event) =>
                  setControls({
                    ...controls,
                    speed: event.target.value as ScenarioControl["speed"],
                  })
                }
              >
                <option value="NORMAL">1× — normal</option>
                <option value="FAST">4× — demo</option>
              </select>
            </label>
            <div className="integrityNote">
              <ShieldCheck size={20} />
              <div>
                <strong>Demo integrity</strong>
                <span>
                  Only raw simulator inputs enter the runtime. Detection,
                  diagnosis, abstention and recovery are derived downstream.
                </span>
              </div>
            </div>
            <button
              className="startScenario"
              disabled={busy || isRunning}
              onClick={() => void start()}
            >
              <Play size={19} weight="fill" />
              {busy ? "Starting…" : "Start scenario"}
            </button>
            {run && !isRunning && (
              <button className="secondaryAction" onClick={prepareNewRun}>
                Reset command center
              </button>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
