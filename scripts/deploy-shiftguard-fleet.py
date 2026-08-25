"""Create or update the real ShiftGuard four-specialist ADK fleet."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import agentplatform
import cloudpickle
from agentplatform._genai.types.common import IdentityType
from vertexai import agent_engines

PROJECT_ID = os.environ.get("GOOGLE_CLOUD_PROJECT", "shadow-moc-hackathon")
RUNTIME_LOCATION = os.environ.get("AGENT_PLATFORM_REGION", "europe-west1")
EXISTING_RESOURCE = os.environ.get("SHIFTGUARD_AGENT_RUNTIME_RESOURCE")
TOOL_GATEWAY_URL = os.environ["SHIFTGUARD_TOOL_GATEWAY_URL"].rstrip("/")
AGENT_GATEWAY_RESOURCE = os.environ.get("SHIFTGUARD_AGENT_GATEWAY_RESOURCE")
AGENT_INGRESS_GATEWAY_RESOURCE = os.environ.get("SHIFTGUARD_AGENT_INGRESS_GATEWAY_RESOURCE")
AGENT_GATEWAY_CA_B64 = os.environ.get("SHIFTGUARD_AGENT_GATEWAY_CA_B64")
TOOL_INVOKER_SERVICE_ACCOUNT = os.environ.get("SHIFTGUARD_TOOL_INVOKER_SERVICE_ACCOUNT")
STAGING_BUCKET = os.environ.get("SHIFTGUARD_AGENT_STAGING_BUCKET", "gs://shiftguard-agent-staging-757998470324")
AGENT_PACKAGE = str(Path(__file__).resolve().parents[1] / "apps" / "agent-runtime" / "app")

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "agent-runtime"))
import app.agent as agent_module  # noqa: E402

# Runtime must carry our tool functions with the serialized agent rather than
# attempting to import this repository-only module from PyPI.
cloudpickle.register_pickle_by_value(agent_module)
root_agent = agent_module.root_agent
runtime_app = agent_engines.AdkApp(agent=root_agent, enable_tracing=True)

deployment_config = {
    "staging_bucket": STAGING_BUCKET,
    "requirements": [
        "google-adk==2.7.1",
        "google-auth>=2.40.0",
        "google-cloud-aiplatform[agent_engines,adk]==1.164.0",
        "cloudpickle==3.1.2",
        "certifi>=2025.0.0",
        "pydantic==2.13.4",
        "opentelemetry-instrumentation-google-genai>=0.4b0",
        "opentelemetry-instrumentation-sqlite3",
        "opentelemetry-exporter-gcp-logging",
        "opentelemetry-exporter-otlp-proto-grpc",
        "opentelemetry-instrumentation-vertexai>=2.0b0",
    ],
    "extra_packages": [AGENT_PACKAGE],
    "display_name": "ShiftGuard Fleet",
    "description": "One managed Coordinator with three bounded ADK specialists for synthetic factory recovery.",
    "identity_type": IdentityType.AGENT_IDENTITY,
    "env_vars": {
        "GOOGLE_GENAI_USE_VERTEXAI": "TRUE",
        "GOOGLE_CLOUD_LOCATION": "global",
        # Agent Gateway provides a workload certificate, which makes Google
        # client libraries' default `auto` mode select mTLS endpoints. Agent
        # Runtime's startup telemetry probe does not require client-certificate
        # authentication and intermittently failed its TLS handshake against
        # telemetry.mtls.googleapis.com. Keep TLS verification enabled while
        # forcing the standard Google API endpoints.
        "GOOGLE_API_USE_CLIENT_CERTIFICATE": "false",
        "GOOGLE_API_USE_MTLS_ENDPOINT": "never",
        "SHIFTGUARD_GEMINI_MODEL": os.environ.get("SHIFTGUARD_GEMINI_MODEL", "gemini-3.5-flash-lite"),
        "SHIFTGUARD_GEMINI_FAST_MODEL": os.environ.get("SHIFTGUARD_GEMINI_FAST_MODEL", "gemini-3.5-flash-lite"),
        "SHIFTGUARD_TOOL_GATEWAY_URL": TOOL_GATEWAY_URL,
        "GOOGLE_CLOUD_AGENT_ENGINE_ENABLE_TELEMETRY": "true",
        "OTEL_SEMCONV_STABILITY_OPT_IN": "gen_ai_latest_experimental",
        "OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT": "NO_CONTENT",
        "ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS": "false",
        "OTEL_SERVICE_NAME": "shiftguard-fleet",
    },
    "min_instances": 0,
    "max_instances": 2,
    "labels": {"product": "shiftguard", "purpose": "live-fleet"},
}

if AGENT_GATEWAY_RESOURCE or AGENT_INGRESS_GATEWAY_RESOURCE:
    gateway_config = {}
    if AGENT_GATEWAY_RESOURCE:
        gateway_config["agent_to_anywhere_config"] = {"agent_gateway": AGENT_GATEWAY_RESOURCE}
    if AGENT_INGRESS_GATEWAY_RESOURCE:
        gateway_config["client_to_agent_config"] = {"agent_gateway": AGENT_INGRESS_GATEWAY_RESOURCE}
    deployment_config["agent_gateway_config"] = gateway_config

if AGENT_GATEWAY_RESOURCE:
    # Explicitly approved for this Runtime only. The specialists must place a
    # short-lived Agent Identity token in the Authorization header when they
    # invoke the private Cloud Run tool service through Agent Gateway. Google's
    # default token-binding policy rejects that documented pattern with 401.
    deployment_config["env_vars"]["GOOGLE_API_PREVENT_AGENT_TOKEN_SHARING_FOR_GCP_SERVICES"] = "false"
if AGENT_GATEWAY_CA_B64:
    deployment_config["env_vars"]["SHIFTGUARD_AGENT_GATEWAY_CA_B64"] = AGENT_GATEWAY_CA_B64
if TOOL_INVOKER_SERVICE_ACCOUNT:
    deployment_config["env_vars"]["SHIFTGUARD_TOOL_INVOKER_SERVICE_ACCOUNT"] = TOOL_INVOKER_SERVICE_ACCOUNT


def deploy():
    client = agentplatform.Client(project=PROJECT_ID, location=RUNTIME_LOCATION)
    if EXISTING_RESOURCE:
        return client.agent_engines.update(name=EXISTING_RESOURCE, agent=runtime_app, config=deployment_config)
    return client.agent_engines.create(agent=runtime_app, config=deployment_config)


if __name__ == "__main__":
    remote = deploy()
    print(json.dumps({
        "name": remote.api_resource.name,
        "displayName": remote.api_resource.display_name,
        "location": RUNTIME_LOCATION,
        "identityType": "AGENT_IDENTITY",
        "topology": "one registered fleet with three internal specialists",
        "operation": "update" if EXISTING_RESOURCE else "create",
    }, indent=2))
