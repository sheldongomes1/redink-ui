# daily-build-idea — 2026-10-29 (05:00 EDT run)

## KB scan
- Read `~/workspace/user/github/sheldon-ai-work.md` (12 public repos + 3 private;
  KB last scanned 2026-10-26).
- Prior pitches Oct 2–28 reviewed; nothing repeated. Most recent anchors:
  Oct 22 scoring-pipeline (Deep Review arbiter), Oct 23 coherence-gate
  (Chrysalis chain of custody), Oct 24 qqq-anomaly-lab (SAT peer-audit),
  Oct 25 pm-confessional (retrieval auction), Oct 26 qqq-eval-suite
  (XYEval advice-robustness), Oct 27 skill-gate (sampling-fidelity),
  Oct 28 coherence-gate (Proposer–Reflector harness). portfolio-brief-gate
  last pitched Oct 21 (standing watchdog + memory profiles) — rested 8 days
  but considered and passed over (see candidates). redink-ui has NOT been a
  chosen anchor in the October run logs reviewed — freshest ripe anchor.
- Cloned `sheldongomes1/redink-ui` (depth 1) to verify anchor facts today.

## Anchor chosen: redink-ui (RedInk analyst UI)
Repo facts (verified in clone today):
- `app/api/explain/[ticker]/[quarter]/route.ts` — GET reads ONE authoritative
  `score_explanation` row from `qqq-anomaly-lab.qqq_finance.score_explanation`
  via parameterized query; comment is explicit: "Do NOT recompute any of these
  values in the UI — the pipeline is the source of truth."
- `app/ExplainModal.tsx` — read-only "Explain the numbers" modal rendering
  that row (pillar contributions, tiers). No investigation, no follow-up
  query, no agent anywhere in the app runtime: grep for agent/chat/sandbox
  hits only prompt docs (`docs/*-prompt.md`, "Context for the agent") and
  PostHog session tracking — no runtime agent code.
- `lib/bigquery.ts` — `getBQClient()` resolves credentials in-process:
  `GCP_SERVICE_ACCOUNT_JSON` env var (full service-account JSON) or ADC.
  Every API route that imports `runQuery` therefore runs WITH the
  service-account credentials in the same process as any model call that
  would be added there. No credential boundary exists today.
- `docs/analyst-actions-prompt.md` — an analyst-actions pipeline PROMPT
  (one LLM call per `filing_intelligence` row, anti-hallucination contract:
  cite only provided fields, never invent numbers, no trading signals),
  recommending Gemini 1.5 Pro or GPT-4o — a prompt doc, not a running agent,
  and its model recommendation is now two generations stale.
- `lib/feedback.ts` / `lib/comments.ts` — analyst feedback/comments exist,
  but nothing closes the loop into a deeper investigation of a flag.
- Ripe gap confirmed: the UI shows an analyst a score and its drivers and
  then stops. The next thing a real analyst does — pull prior quarters,
  re-read the MD&A passage, check whether the driver move is new — is
  entirely manual. And the naive way to automate it (drop an LLM agent into
  an API route that already holds the service-account JSON) hands model
  output the keys to BigQuery.

## 7-day release scan (Oct 22–29, via web search today)
- Agent Compute Engine (Google Cloud, announced Oct 22 at AGNTCon + MCPCon,
  San Jose; blog by Mehta/Bachman/Hutchins + engineering deep dive Oct 23):
  every agent session in its own hardware-isolated microVM (own guest
  kernel, Hyperdisk, root access), harness OUTSIDE the sandbox ("the brain
  never runs inside the hands"), sandbox holds ZERO credentials — outbound
  requests go through a local proxy to the Agent Gateway, which validates
  agent identity and swaps in the backend credential in flight; idle
  microVMs checkpoint to zero resources and resume from snapshots.
  Customer preview "in the coming months" — NOT yet usable directly.
  Open-source sibling Agent Substrate (GKE/Kubernetes, gVisor or Cloud
  Hypervisor) IS available today: Google cites 200,000-agent validation,
  500 activations/sec, <500 ms suspend/resume, ~10x density.
  Governance extensions alongside: Agent Gateway, Agent Registry, Agent
  Identity (SPIFFE), OpenTelemetry traces for model calls/tool calls/
  agent hops.
- Gemini 4 Carbon (announced Oct 28, per TechTimes 2026-10-29): sustained
  software-engineering / cyber-defense model, phased in via the Fairwind
  Program first, introductory API pricing $2/M input / $10/M output —
  NOT broadly available yet, so named only as a future model swap, not
  the build's dependency.
- Gemini 4 Argon (GA since Oct 13, model id `gemini-4-argon`): $2/$10
  introductory pricing through Nov 30, 2026, then $4/$20 — the build's
  model, GA and publicly priced today.
- Honesty note for the pitch: ACE itself is preview-gated, so today's idea
  implements ACE's PATTERN (harness/sandbox split, credential-free agent
  process, checkpointed sessions) on GA pieces — ADK + Cloud Run +
  BigQuery — rather than waiting for ACE. The pattern is the frontier
  lesson; the service is the validation, not a dependency.

## Candidates (ranked)
1. redink-ui credential-free "Investigate this filing" agent — CHOSEN.
   Anchor-specific (depends on ExplainModal's read-only row + bigquery.ts's
   in-process credentials + the analyst-actions anti-hallucination contract),
   implementable today (ADK, Cloud Run, BigQuery, Argon all GA), novel
   twist is the ACE harness/sandbox split itself, not a garnish.
2. portfolio-brief-gate: run the brief-drafting judge behind an ACE-style
   gateway (raw status updates are untrusted input; ex09-embedded-instruction
   already exists as a fixture). Passed over: the repo already treats
   injection as a case class, and Oct 21's watchdog pitch is close kin.
3. scoring-pipeline: ACE-split the missing Step 4 divergence agent.
   Passed over: pitched Oct 22 (Deep Review arbiter), too soon.
4. pm-confessional: checkpointed coach sessions (ACE suspend/resume for
   long Lenny's-podcast research threads). Passed over: Oct 25 pitch
   covered retrieval-market novelty; session persistence is a weaker gap
   than redink-ui's missing investigation loop.

## Chosen idea (ranked #1 of 4 candidates)
Title: [build] "Investigate this filing" — a credential-free deep-dive agent for redink-ui

## Issue draft (saved, NOT filed — hard rule 2026-10-18)
- Title: `[build] "Investigate this filing" — a credential-free deep-dive agent for redink-ui`
- Labels: muse + build
- Target repo: sheldongomes1/redink-ui (the idea's own repo)
- Body sections: Pitched (2026-10-29), Where, What, Novel aspect,
  Why it matters, Smallest next step — full text in the chat message below.

## Chat message delivered (via run result; filing NOT attempted)
**Build idea for today** — "Investigate this filing": a credential-free deep-dive agent for redink-ui.
- Where: redink-ui — new `app/api/investigate/[ticker]/[quarter]/route.ts`, new `lib/investigate/harness.ts` + `lib/investigate/executor.ts`, wired to a button in `app/ExplainModal.tsx` beside the existing read-only explanation. Only the executor imports `lib/bigquery.ts`.
- What: Today ExplainModal shows one `score_explanation` row and stops — the analyst still hand-pulls prior quarters and re-reads the MD&A passage. The agent closes that loop: given a ticker + quarter, it iteratively pulls prior-quarter driver rows, the cited MD&A passage, and pillar contributions through allow-listed parameterized queries, then drafts an investigation brief under the existing analyst-actions anti-hallucination contract (cite only returned fields, no invented numbers, no trading signals), running on Gemini 4 Argon.
- Novel aspect: Google's Oct 22 Agent Compute Engine pattern, built today on GA parts instead of waiting for its preview — the ADK agent (harness) runs in a process that never sees `GCP_SERVICE_ACCOUNT_JSON`; only the executor holds credentials and it runs nothing but allow-listed parameterized queries, i.e. the credential swap happens at the boundary, not inside the agent. Sessions checkpoint so an analyst can leave a long investigation and resume it — ACE's suspend/resume, plus an OpenTelemetry-style trace of every tool call into BigQuery, the pattern coherence-gate already proved with its trace sink.
- Why it matters: The frontier lesson is containment, not just prompting — an agent touching financial data and real credentials needs a harness/sandbox boundary, which is exactly the architecture Google just productized for Gemini agents. To a hiring manager it reads as: he shipped Google's newest agent-infra bet inside his own finance product, eval-first, instead of bolting a chatbot onto a scored filing.
- Smallest next step: Add the "Investigate" button stub in `app/ExplainModal.tsx` that POSTs ticker + quarter to the new route, and implement the executor first with a single allow-listed query (prior 4 quarters of driver z-scores) before wiring any model call.
GitHub issue draft saved — it'll be filed on your next tap.
