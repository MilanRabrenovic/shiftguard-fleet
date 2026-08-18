"""ShiftGuard's live ADK fleet.

This module is never imported by recorded mode. A live deployment must provide
an authenticated tool gateway and pass the managed-service verification gate.
"""

import json
import os
import urllib.request
from typing import Any

from google.adk.agents import Agent
from google.adk.apps import App
from google.adk.models import Gemini
from google.genai import types

MODEL = os.getenv("SHIFTGUARD_GEMINI_MODEL", "gemini-3.6-flash")
TOOL_GATEWAY = os.getenv("SHIFTGUARD_TOOL_GATEWAY_URL", "").rstrip("/")


def _gateway(path: str, payload: dict[str, Any], agent: str) -> dict[str, Any]:
    """Call the governed private tool gateway; fail closed when unconfigured."""
    if not TOOL_GATEWAY:
        raise RuntimeError("SHIFTGUARD_TOOL_GATEWAY_URL is required; no recorded fallback is allowed.")
    request = urllib.request.Request(
        f"{TOOL_GATEWAY}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json", "x-shiftguard-agent": agent},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read().decode("utf-8"))


def get_incident_evidence(run_id: str, incident_id: str) -> dict[str, Any]:
    """Read telemetry, baselines, changes, history and verified memories for an incident."""
    return _gateway("/internal/tools/get-incident-evidence", {"runId": run_id, "incidentId": incident_id}, "process_investigator")


def simulate_intervention(run_id: str, incident_id: str, action: str, amount: float | None = None) -> dict[str, Any]:
    """Simulate a recovery option without mutating the digital twin."""
    return _gateway("/internal/tools/simulate-intervention", {"runId": run_id, "incidentId": incident_id, "action": action, "amount": amount}, "recovery_planner")


def request_policy_action(run_id: str, incident_id: str, action: str, amount: float | None, idempotency_key: str, expected_version: int) -> dict[str, Any]:
    """Request a mutation through deterministic identity, state, envelope and policy checks."""
    return _gateway("/internal/tools/request-action", {"runId": run_id, "incidentId": incident_id, "action": action, "amount": amount, "idempotencyKey": idempotency_key, "expectedVersion": expected_version}, "recovery_planner")


def get_verification_window(run_id: str, incident_id: str, attempt: int) -> dict[str, Any]:
    """Read post-action telemetry and deterministic recovery-envelope calculations."""
    return _gateway("/internal/tools/get-verification-window", {"runId": run_id, "incidentId": incident_id, "attempt": attempt}, "verification_agent")


model = Gemini(model=MODEL, retry_options=types.HttpRetryOptions(attempts=3))

process_investigator = Agent(
    name="process_investigator",
    model=model,
    description="Builds structured evidence and competing hypotheses from factory records.",
    instruction=(
        "Investigate only the incident you are given. Use get_incident_evidence. "
        "Return evidence for and against each hypothesis. Never request a mutation, "
        "invent machine identifiers, or convert qualitative support into a danger probability."
    ),
    tools=[get_incident_evidence],
)

recovery_planner = Agent(
    name="recovery_planner",
    model=model,
    description="Compares recovery strategies and requests bounded actions through policy.",
    instruction=(
        "Compare at least two cause-compatible recovery options using simulate_intervention. Available "
        "bounded actions include REDUCE_THROUGHPUT, SHIFT_LOAD, OPEN_COOLANT_BYPASS, "
        "SWITCH_BACKUP_PUMP, RESET_VALVE_CONTROLLER, and CONTROLLED_SHUTDOWN. You may request "
        "an action only through request_policy_action. The deterministic gateway is authoritative. "
        "Never describe a rejected or approval-pending action as executed. A partial response is evidence "
        "for replanning, not proof of recovery."
    ),
    tools=[simulate_intervention, request_policy_action],
)

verification_agent = Agent(
    name="verification_agent",
    model=model,
    description="Independently evaluates post-action telemetry against recovery criteria.",
    instruction=(
        "Use get_verification_window. Report RECOVERED, PARTIAL, FAILED, or INCONCLUSIVE "
        "from the supplied deterministic criteria. You cannot close an incident or promote memory."
    ),
    tools=[get_verification_window],
)

root_agent = Agent(
    name="shiftguard_incident_coordinator",
    model=model,
    description="Routes autonomous factory incident work to bounded specialists.",
    instruction=(
        "Own a maximum of two recovery attempts. Delegate investigation when evidence is needed, "
        "planning only after evidence exists, and verification only after a policy-authorized action. "
        "If verification fails or is partial, replan once using the measured response. If an action needs "
        "human approval, stop and wait. Escalate rather than loop or bypass policy. "
        "Scenario names and expected outcomes are never valid operational evidence."
    ),
    sub_agents=[process_investigator, recovery_planner, verification_agent],
)

app = App(root_agent=root_agent, name="app")
