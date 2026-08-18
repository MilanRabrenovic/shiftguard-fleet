# Shadow MOC — Four-minute demo script

## 0:00–0:25 — The point

“A single operational change can look routine. Then another change arrives, and the configuration on the plant floor no longer matches the configuration in the approved safety review. Shadow MOC does not predict accidents or certify equipment; it identifies that evidence gap so a human can review it.”

## 0:25–1:05 — First operational change

Paste or upload a judge-authored maintenance record saying P-18 was replaced temporarily with P-31. Point out its `Judge supplied` badge, SHA-256 checksum, source citation, and `REVIEW_REQUIRED` result. This is deliberate: one changed detail alone has not yet created the compounded evidence gap.

State that manual and sample inputs use the same ingestion path. No expected severity, scenario label, missing-MOC hint, or resolution hint enters runtime processing.

## 1:05–1:50 — A second change changes the picture

Without selecting **New run**, submit a later PLC audit changing LIC-204 from 82 to 94. Show that the page now says **Add to this run** and that the evidence timeline contains both independent records.

## 1:50–2:35 — Accumulated configuration and deterministic evidence gap

Show **Before -> Current Configuration** first, then the timeline and evidence relationship path. Explain that Gemini extracts cited facts, deterministic code reconstructs the combined state by `occurredAt`, Spanner Graph finds affected assumptions, and deterministic policy chooses the finding. Highlight PHA-014: P-18 at 82. Show `CRITICAL_EVIDENCE_GAP`, its explicit rules, missing evidence, source citation, and review case. Do not call it a danger probability or claim the equipment is unsafe.

## 2:35–3:25 — Untagged evidence recomputation

Upload the engineering review as ordinary text. It is not labelled as resolving the case. Show the new immutable `SUPPORTED` finding revision and `AWAITING_HUMAN_APPROVAL` case status.

## 3:25–4:00 — Human control and architecture

Approve the case as the human reviewer, then show the closed case remains visible. Mention public API -> Storage -> Pub/Sub -> private worker -> ADK/Gemini -> Spanner Graph -> deterministic policy. Close with the 36-case recorded report and clearly separate it from hosted live-validation proof.

## Judge integrity question

If asked, “Is this scripted?” answer exactly:

> The button only streams synthetic operational data. It uses the same ingestion and investigation pipeline as externally submitted events, and the expected outcome is never provided to the agent.

Do not mention Novi Sad or suggest the system could have predicted or prevented a real incident.
