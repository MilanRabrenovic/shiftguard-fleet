"""Deploy the smallest honest ShiftGuard Phase 0 Agent Runtime probe.

This deliberately excludes factory tools. Its only purpose is to prove that the
approved project can package a real ADK agent, deploy it with Agent Identity,
call Gemini through Vertex AI, and expose managed telemetry before the full
fleet is connected.
"""

from __future__ import annotations

import json
import os

import agentplatform
from agentplatform._genai.types.common import IdentityType
from google.adk.agents import Agent
from google.adk.models import Gemini
from google.genai import types


PROJECT_ID = os.environ.get("GOOGLE_CLOUD_PROJECT", "shadow-moc-hackathon")
RUNTIME_LOCATION = os.environ.get("AGENT_PLATFORM_REGION", "europe-west1")
MODEL_ID = os.environ.get("SHIFTGUARD_GEMINI_MODEL", "gemini-3.6-flash")
EXISTING_RESOURCE = os.environ.get("SHIFTGUARD_AGENT_RUNTIME_RESOURCE")
STAGING_BUCKET = os.environ.get(
    "SHIFTGUARD_AGENT_STAGING_BUCKET",
    "gs://shiftguard-agent-staging-757998470324",
)

probe_agent = Agent(
    name="shiftguard_phase0_probe",
    model=Gemini(
        model=MODEL_ID,
        retry_options=types.HttpRetryOptions(attempts=3),
    ),
    description="Minimal managed-runtime capability probe for ShiftGuard Fleet.",
    instruction=(
        "This is a deployment probe, not an incident responder. Reply with the "
        "marker SHIFTGUARD_RUNTIME_OK, the model identifier you were given, and "
        "one sentence confirming that no factory tool was available or called."
    ),
)

deployment_config = {
    "staging_bucket": STAGING_BUCKET,
    "requirements": [
        "google-adk==2.7.1",
        "google-cloud-aiplatform[agent_engines,adk]==1.164.0",
        "cloudpickle==3.1.2",
        "pydantic==2.13.4",
        "opentelemetry-instrumentation-google-genai>=0.4b0",
        "opentelemetry-instrumentation-sqlite3",
        "opentelemetry-exporter-gcp-logging",
        "opentelemetry-exporter-otlp-proto-grpc",
        "opentelemetry-instrumentation-vertexai>=2.0b0",
    ],
    "display_name": "ShiftGuard Phase 0 Runtime Probe",
    "description": (
        "Disposable ADK probe used to verify Agent Runtime, Agent Identity, "
        "Gemini execution, Registry visibility, and managed telemetry."
    ),
    "identity_type": IdentityType.AGENT_IDENTITY,
    "env_vars": {
        "GOOGLE_GENAI_USE_VERTEXAI": "TRUE",
        "GOOGLE_CLOUD_LOCATION": "global",
        "GOOGLE_CLOUD_AGENT_ENGINE_ENABLE_TELEMETRY": "true",
        "OTEL_SEMCONV_STABILITY_OPT_IN": "gen_ai_latest_experimental",
        # Keep prompt/response content out of the Phase 0 proof traces.
        "OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT": "NO_CONTENT",
        "ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS": "false",
        "OTEL_SERVICE_NAME": "shiftguard-phase0-probe",
    },
    "min_instances": 0,
    "max_instances": 1,
    "labels": {
        "product": "shiftguard",
        "purpose": "phase0-probe",
    },
}


def deploy_probe():
    """Create the probe once, or update the named probe without making a duplicate."""
    client = agentplatform.Client(project=PROJECT_ID, location=RUNTIME_LOCATION)
    if EXISTING_RESOURCE:
        return client.agent_engines.update(
            name=EXISTING_RESOURCE,
            agent=probe_agent,
            config=deployment_config,
        )
    return client.agent_engines.create(agent=probe_agent, config=deployment_config)


if __name__ == "__main__":
    remote_agent = deploy_probe()
    print(
        json.dumps(
            {
                "name": remote_agent.api_resource.name,
                "displayName": remote_agent.api_resource.display_name,
                "location": RUNTIME_LOCATION,
                "model": MODEL_ID,
                "identityType": "AGENT_IDENTITY",
                "operation": "update" if EXISTING_RESOURCE else "create",
            },
            indent=2,
        )
    )
