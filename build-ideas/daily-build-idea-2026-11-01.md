# daily-build-idea — 2026-11-01 (05:00 EST run)

## KB scan
- Read `~/workspace/user/github/sheldon-ai-work.md` (12 public repos + 3 private;
  KB last scanned 2026-10-26).
- Prior pitches Oct 2–31 reviewed; nothing repeated. Most recent anchors:
  Oct 28 coherence-gate (Proposer–Reflector harness), Oct 29 redink-ui
  (credential-free investigate agent), Oct 30 ProductMangementOS (A2A
  coworker), Oct 31 portfolio-brief-gate (enforced cross-model judge).
  redink-ui last chosen Oct 29, but today's idea is a different slice of
  the same repo — the Oct 29 pitch was an agent INSIDE the app
  investigating a flag (and flagged the credential boundary); today's is
  an agent OUTSIDE the app verifying what the screen shows, which
  sidesteps that boundary rather than reusing the investigation.
- Cloned `sheldongomes1/redink-ui` (depth 1) to verify anchor facts today.

## Anchor chosen: redink-ui (RedInk analyst UI)
Repo facts (verified in clone today):
- `app/app/page.tsx` — analyst list page; "Explain the numbers" button
  (~line 895) opens `ExplainModal` (~line 1013).
- `app/api/explain/[ticker]/[quarter]/route.ts` — GET reads ONE
  authoritative `score_explanation` row from
  `qqq-anomaly-lab.qqq_finance.score_explanation` via parameterized
  query; comment is explicit: "Do NOT recompute any of these values in
  the UI — the pipeline is the source of truth."
- `app/ExplainModal.tsx` — renders that row (pillar contributions,
  tiers). No agent anywhere in the app runtime (confirmed Oct 29).
- Test coverage today is unit-only: `package.json` test script is
  `vitest run`, and the only test file is `utils.test.js` (186 lines).
  No Playwright/Cypress/browser test, no e2e harness anywhere in the
  repo (grep: none).
- Ripe gap confirmed: the pipeline is the source of truth and the UI
  renders it, but nothing ever checks that what the analyst actually
  SEES on screen matches the BigQuery row. A rendering bug, stale
  cache, wrong row mapping, or broken modal would pass every existing
  test and ship a wrong number to the analyst — the exact failure an
  eval-first stack should catch at the presentation layer.

## 7-day release scan (Oct 25–Nov 1, via web search today)
- Gemini API changelog, Oct 30, 2026: **Computer Use generally
  available (GA)** across the Interactions and GenerateContent APIs.
  Honest caveat: the entry is a status change, not new mechanics —
  same screenshot loop, same developer-supplied executor (e.g.
  Playwright), paid-tier token billing, built-in safety policies with
  `require_confirmation` / blocked actions and optional screenshot
  scanning for hidden instructions. GA removes the preview-stability
  objection; that is precisely what makes it buildable today.
- Gemini API changelog, Oct 27, 2026: **Gemini API CLI (`gemini-api`)
  beta** — stateless, zero-dependency client for coding agents,
  scripts, and CI pipelines, running on the Interactions API,
  including Gemini managed agents. A natural CI runner for the harness.
- Gemini API changelog, Oct 26, 2026: Generate Content API storage on
  by default for new paid-tier projects (`store=true`), matching the
  Interactions API — the harness's runs are logged by default, which
  fits the repo's receipts habit.
- Below the bar / not used: Gemini 4 Carbon (announced Oct 28,
  Fairwind cyber-defenders only, no public model ID or date — same
  caveat as Oct 31); Genie 4 (announced Oct 27, research preview for
  trusted testers, no API access or pricing); DeepMind "Economics of
  Intelligence" essay (Oct 29, coordination-beats-competence argument
  — supports multi-agent thinking generally, not a buildable feature).
- The 00:03 EDT Nov 1 monitor run independently noted Computer Use GA
  as already-alerted, consistent with the above.

## Candidates (ranked)
1. CHOSEN — redink-ui: Computer Use browser-level eval harness.
   Depends on actual repo code: the explain route's exact BQ query is
   the comparison truth, ExplainModal is the rendered surface under
   test, vitest-only coverage is the gap, and the WBD Q2 2022 score-100
   demo is the seed golden case. Novel twist is Computer Use as an
   EVAL tool, not a user-facing agent — new to his stack.
2. scoring-pipeline: Step 4 narrative divergence as a Gemini Managed
   Agent on the Interactions API (sandboxed, credentials proxied on
   outbound calls, per Wotherspoon's SEC-filings managed-agent demo).
   Passed over: too close to Oct 19 (single ADK divergence agent) and
   Oct 22 (multi-sub-agent arbiter) — the divergence slot has had two
   pitches in 10 days, and the managed-agent delta reads as a rehost.
3. qqq-anomaly-lab: managed-agent ingestion chain over EDGAR filings
   (three single-purpose agents passing files, fresh context each).
   Passed over: adjacent to Oct 24's peer-audit pitch, and the
   credential-proxy angle was already the core of Oct 29's redink-ui
   pitch.
4. pm-confessional: run `eval-thresholds` through the `gemini-api`
   CLI in CI. Passed over: a runner swap, not a new capability; the
   Oct 25 auction pitch already owns pm-confessional's frontier slot.
5. skill-gate: cite Interactions API stored-request logs in receipts.
   Passed over: garnish — storage-on-by-default is a logging default,
   not a verification improvement.

## Chosen idea (ranked #1 of 5 candidates)
Title: [build] Put a Computer Use agent on the analyst UI: a browser-level eval that checks what the analyst actually sees against BigQuery

## Issue draft (saved, NOT filed — hard rule 2026-10-18)
- Title: `[build] Put a Computer Use agent on the analyst UI: a browser-level eval that checks what the analyst actually sees against BigQuery`
- Labels: muse + build
- Target repo: sheldongomes1/redink-ui (the idea's own repo)
- Body sections: Pitched (2026-11-01), Where, What, Novel aspect,
  Why it matters, Smallest next step — full text in the chat message below.

## Chat message delivered (via run result; filing NOT attempted)
**Build idea for today** — Put a Computer Use agent on the analyst UI: a browser-level eval that checks what the analyst actually sees against BigQuery.
- Where: redink-ui — new `evals/computer-use/` harness: `run.ts` (a Computer Use agent on the Interactions API driving the app in a real browser via a developer-supplied Playwright executor), `cases.json` (seeded with the WBD Q2 2022 score-100 demo plus a handful of other ticker/quarters), and `report.ts` (binary PASS/FAIL per case, screenshot saved as evidence on FAIL). The comparison truth is the existing `app/api/explain/[ticker]/[quarter]/route.ts` query against `qqq-anomaly-lab.qqq_finance.score_explanation` — read by the harness, never by the UI agent, so no service-account credentials sit in the app process.
- What: Today redink-ui's tests are unit-only (vitest, `utils.test.js`) — nothing checks the rendered screen. The harness opens the app, picks a filing, clicks "Explain the numbers", reads the rendered conviction score, tier, and pillar contributions out of the ExplainModal, and compares them field-for-field against the BigQuery row. Any mismatch is a FAIL with the screenshot attached; a match is a PASS. The agent is read-only by policy: it never touches feedback or comments, and Computer Use's built-in confirmation/blocking stays on for anything beyond navigation and opening the modal.
- Novel aspect: Computer Use, GA on Oct 30 across the Interactions and GenerateContent APIs, used as an eval harness rather than a user-facing agent — the first browser-driving agent in his stack, and the first eval that covers the presentation layer instead of the pipeline. The stateful Interactions session carries the multi-step navigation (list → filing → modal) as one session, and the Oct 27 `gemini-api` CLI beta gives it a zero-dependency CI runner. This is also the deliberate inverse of Oct 29's pitch: instead of putting an agent inside the API route that holds the service-account JSON, the agent sits outside the app and only looks at the screen.
- Why it matters: The frontier lesson is that evals have to cover the layer the human actually trusts — the screen, not just the pipeline behind it — and a wrong number shown to an analyst is a wrong number no matter how correct the BigQuery row is. To a Google hiring manager it reads as: he took a tool that went GA two days ago and pointed it at his own product's weakest verification seam, in his own binary PASS/FAIL style, with screenshots as receipts.
- Smallest next step: One case, one assertion — run the harness against a local `next dev` for WBD Q2 2022 and assert the rendered score reads 100, matching the BigQuery row. If that one screen-to-truth check passes, the harness exists and the case list grows from there.
GitHub issue draft saved — it'll be filed on your next tap.
