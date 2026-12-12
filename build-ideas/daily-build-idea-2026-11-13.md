# daily-build-idea — 2026-11-13 (05:00 EST run)

## KB scan
- Read `~/workspace/user/github/sheldon-ai-work.md` (KB last scanned
  2026-11-09; surface-ledger ADRs to 0026, 220 tests, Vertex AI notes
  90% first-pass, 18/18 verified).
- Prior pitches Oct 2–Nov 12 reviewed; nothing repeated. Most recent
  anchors: Nov 3 surface-ledger, Nov 4 signal-intelligence-system,
  Nov 5 + Nov 8 scoring-pipeline, Nov 6 skill-gate, Nov 7
  pm-confessional, Nov 9 qqq-anomaly-lab, Nov 10 coherence-gate,
  Nov 11 qqq-eval-suite, Nov 12 portfolio-brief-gate. **redink-ui
  rested 12 days** (last used Nov 1) — longest rest in the inventory.

## Anchor chosen: redink-ui (analyst UI, RedInk stack)
Repo facts (verified in a fresh read-only clone today):
- Next.js 14 / React 18. `app/api/explain/[ticker]/[quarter]/route.ts`
  reads the authoritative `score_explanation` BigQuery row
  (conviction_score, conviction_tier, pillar_contributions, the three
  pillars) with the comment "Do NOT recompute any of these values in
  the UI — the pipeline is the source of truth."
- `app/ExplainModal.tsx` — "Explain the numbers" modal: a static,
  read-only render of that row. `app/ChallengeModal.tsx` also exists.
- `types/redink.ts`: `explanation_brief`, top_driver_1–3 with values,
  `ScoreExplanation` with `explanation_version`.
- Grep confirms NO chat / Q&A / "ask" surface anywhere in the app —
  the analyst can read the explanation but cannot interrogate it.

## 7-day release scan (Nov 6–13, memory + web search today)
- **A2UI 1.0 stable (Nov 11)** — THE hook. Open generative-UI
  protocol: the agent sends declarative UI (components from a catalog
  the client implements) and the app renders it with its own native
  components; the agent never sends code, anything invented outside
  the catalog is blocked client-side. 1.0 adds bidirectional function
  calls (renderer ↔ agent) and accessibility support. React renderer
  `@a2ui/react` + `@a2ui/web_core` (`<A2UISurface>`, `MessageProcessor`,
  `useA2UI()` hook); ADK backend via `ag_ui_adk`; CopilotKit
  integration; Gemini Notebook uses it. Caveat found in the wild:
  `@a2ui/react` defines a custom element on load, so under Next.js it
  must load client-only (`dynamic(..., { ssr: false })`). Sources:
  a2ui.org docs via ai-tldr.dev, Google Developers Blog Oct 29,
  dev.to 1.0-vs-0.9 walkthrough (Nov 12).
- **Gemini 4 Hydrogen (Nov 12)** — fast everyday tier, $1.50/$7.50
  per 1M in/out, 1M context, thinking levels low/medium/high/xhigh,
  free tier on the Gemini API — the cheap fast model to run the
  A2UI agent on. Nothing newer overnight (news search Nov 13
  surfaces only Hydrogen coverage).
- Carbon GA (Nov 10) used Nov 11; Decisions API (Nov 11) used Nov 12.

## Candidates (ranked)
1. CHOSEN — redink-ui: A2UI 1.0 "Ask why" panel. Depends on actual
   repo facts: the static read-only ExplainModal, the authoritative
   score_explanation row + "pipeline is source of truth" rule, the
   existing pillar/driver/explanation_brief types, the absence of any
   Q&A surface, and Next.js 14/React 18 (the renderer + SSR caveat
   are concrete, not generic). No other repo has a read-only
   explanation modal waiting for an interrogation layer.
2. surface-ledger: Gemini 4 Hydrogen bakeoff for the AI commit-note
   generator (Gemini 3 Flash via Vertex, 90% first-pass, 18/18
   verified; re-run the 18-note golden set through the deterministic
   verifier across Hydrogen thinking levels). Passed over: third
   consecutive model-swap idea (Nov 11 Carbon judge leg, Nov 12
   Decisions judge). Kept for a later run.
3. signal-intelligence-system: Decision 1 as a third ADR-024 bakeoff
   entrant. Still blocked on the Nov 4 Jev promotion-gate draft
   landing, and the TypeSafe-Jev vs Sheldon's-Jev identity question
   is unverified — do not assert it.
4. scoring-pipeline: Hydrogen for the narrative-divergence pillar.
   Passed over: used Nov 5 and Nov 8; divergence code uncommitted,
   so exact-file grounding is weaker.
5. pm-confessional Dec 1 threshold re-derivation (HIGH 0.70 / LOW
   0.45) via `scripts/src/eval-thresholds.ts`. Deferred an 8th time
   as a re-measurement, not a new capability. Still owed before Dec 1.

## Chosen idea (ranked #1 of 5 candidates)
Title: [build] Ask why: an A2UI 1.0 "why is this flagged?" panel in redink-ui

## Issue draft (saved, NOT filed — hard rule 2026-10-18)
- Title: `[build] Ask why: an A2UI 1.0 "why is this flagged?" panel in redink-ui`
- Labels: muse + build
- Target repo: sheldongomes1/redink-ui (the idea's own repo)
- Body sections: Pitched (2026-11-13), Where, What, Novel aspect,
  Why it matters, Smallest next step — full text in the chat message below.

## Chat message delivered (via run result; filing NOT attempted)
**Build idea for today** — Ask why: an A2UI 1.0 "why is this flagged?" panel in redink-ui.
- Where: redink-ui — new `app/api/ask/route.ts` (ADK agent on Gemini 4 Hydrogen, with a BigQuery tool over the `score_explanation` table and filing evidence) plus new `app/AskWhyPanel.tsx` rendering the agent's A2UI 1.0 surfaces with `@a2ui/react` + `@a2ui/web_core`, loaded client-only via `dynamic(..., { ssr: false })` (the renderer defines a custom element and can't SSR), wired into `app/ExplainModal.tsx` next to the existing read-only "Explain the numbers" modal. The catalog is redink-ui's own components: pillar breakdown, driver table, filing excerpt, SEC link.
- What: Today the analyst gets a static read-only modal of the score explanation — she can read it but can't interrogate it. Now she asks "why is the narrative pillar driving this score?" and the agent answers with a composed UI surface — pillar chart, driver rows, verbatim filing excerpt — instead of a paragraph of prose. A2UI 1.0's bidirectional function calls let her click a driver inside the generated surface and the agent drills in, and the agent can only draw from the catalog: anything it invents outside it is blocked client-side before it reaches the screen. The agent runs on Hydrogen ($1.50/$7.50 per 1M, free tier, thinking levels to trade depth for speed).
- Novel aspect: generative UI — the model returns UI as data, not text — with Sheldon's own eval discipline in front of it: every number in a generated surface is reconciled deterministically against the authoritative `score_explanation` BigQuery row before render, and a surface whose numbers don't match is rejected, not shown. The route file already states the rule ("Do NOT recompute any of these values in the UI — the pipeline is the source of truth"); this extends it to UI the model composes. That's receipts applied to generative UI, and the pattern Gemini Notebook itself ships.
- Why it matters: The analyst interrogates a flag instead of reading a static modal — and to a Google hiring manager it reads as: he took the protocol Google stabilized two days ago, put his own eval gate in front of it, and shipped the UI pattern Gemini Notebook uses.
- Smallest next step: `npm install @a2ui/react @a2ui/web_core`, register one catalog entry mapping the existing pillar-breakdown component, and have the agent answer one canned question — "show the pillar contributions for WBD Q2 2022" — as a surface, verifying the numbers reconcile with the BigQuery row before rendering. One reconciled surface proves the leg; the drill-in function calls and the full question set wrap it.
GitHub issue draft saved — it'll be filed on your next tap.

## Open follow-ups carried forward
- pm-confessional Dec 1 threshold re-derivation (HIGH 0.70 / LOW
  0.45 + confidence bands) via `scripts/src/eval-thresholds.ts` — still
  owed before Dec 1; deferred as a pitch eight times (Nov 4, 5, 6, 7,
  8, 11, 12, 13) as a re-measurement, not a new capability.
- signal-intelligence-system: Decision 1 as a third ADR-024 bakeoff
  entrant becomes live once the Nov 4 Jev promotion-gate draft lands;
  verify first whether TypeSafe's Jev 1.14 relates to Sheldon's own
  labeler "Jev" — unverified, do not assert identity.
- surface-ledger + Hydrogen bakeoff for AI commit notes kept as a
  candidate for a later run (rested 10 days; the deterministic
  verifier makes it a clean experiment).
- Nov 11's qqq-eval-suite Carbon judge leg, Nov 12's
  portfolio-brief-gate Decisions judge, and Nov 1's redink-ui
  Computer Use browser eval remain drafts, not landed code. Note the
  distinction for the "isn't this done already" check: Nov 8's
  scoring-pipeline idea was a natural-language-to-SQL query agent over
  BigQuery; today's is generative UI rendering inside redink-ui —
  different mechanism, different repo.
