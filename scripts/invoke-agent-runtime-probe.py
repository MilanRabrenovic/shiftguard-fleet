"""Invoke the deployed Phase 0 probe and print only auditable, safe fields."""

from __future__ import annotations

import json
import os

import agentplatform


PROJECT_ID = os.environ.get("GOOGLE_CLOUD_PROJECT", "shadow-moc-hackathon")
RUNTIME_LOCATION = os.environ.get("AGENT_PLATFORM_REGION", "europe-west1")
RESOURCE_NAME = os.environ["SHIFTGUARD_AGENT_RUNTIME_RESOURCE"]
PROBE_MESSAGE = os.environ.get(
    "SHIFTGUARD_AGENT_RUNTIME_PROBE_MESSAGE",
    "Run the ShiftGuard Phase 0 capability check now.",
)
PROBE_USER_ID = os.environ.get("SHIFTGUARD_AGENT_RUNTIME_PROBE_USER", "shiftguard-phase0")


def main() -> None:
    client = agentplatform.Client(project=PROJECT_ID, location=RUNTIME_LOCATION)
    remote_agent = client.agent_engines.get(name=RESOURCE_NAME)
    results: list[dict[str, object]] = []

    for event in remote_agent.stream_query(
        user_id=PROBE_USER_ID,
        message=PROBE_MESSAGE,
    ):
        content = event.get("content") or {}
        text_parts = [
            part["text"]
            for part in content.get("parts", [])
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ]
        if text_parts:
            results.append(
                {
                    "author": event.get("author"),
                    "invocationId": event.get("invocation_id"),
                    "modelVersion": event.get("metadata", {}).get("model_version"),
                    "text": "\n".join(text_parts),
                }
            )

    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
