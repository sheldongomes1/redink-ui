'use client';

// Disambiguation graph (5a + 5b) — renders the pre-computed competing hypotheses
// for a flagged filing from /api/investigation (the steering surface the Agentic
// Investigator batch produced, scoring-pipeline Step 10), and wires each branch's
// "Investigate" button to the 5b live deep-dive: POST /api/investigation/.../
// investigate → Python investigator service → run_branch (generator + tools +
// grounding judge) → terminal state + verdict + evidence rendered inline.

import { useEffect, useState } from 'react';
import type {
  InvestigationBranchRow,
  InvestigationEvidence,
  InvestigationResult,
  InvestigationStreamEvent,
} from '@/types/redink';
import {
  computeDeltas,
  excerpt,
  formatMetricValue,
  humanizeSection,
  humanizeStep,
  stateLabel,
} from '@/lib/investigation-format';
import { humanizeFeature } from '@/lib/format';

const ACCENT = '#635bff';         // indigo — matches the statistical-pillar token
const INK = '#1a1a2e';
const MUTED = '#6b7280';
const BORDER = '#e5e7eb';

// Terminal-state palette for the deep-dive result pill.
const STATUS_STYLE: Record<
  InvestigationResult['status'],
  { color: string; background: string; label: string }
> = {
  resolved:     { color: '#047857', background: '#ecfdf5', label: 'RESOLVED' },
  inconclusive: { color: '#b45309', background: '#fffbeb', label: 'INCONCLUSIVE' },
  abandoned:    { color: '#dc2626', background: '#fef2f2', label: 'ABANDONED' },
  capped:       { color: '#4b5563', background: '#f3f4f6', label: 'BUDGET CAPPED' },
};

// ── live step stream (SSE) ───────────────────────────────────────────────────
// One human-readable line per streamed event, so the ~150s deep-dive reads as
// work happening instead of a dead spinner. Wording is DETERMINISTIC (post-gate
// rule: no model touches content after the grounding gate) and lives in
// lib/investigation-format.ts: tool names → plain English, offsets →
// "previous quarter (from 2025-06-30)", mixed result statuses → "some metrics
// unavailable for this period". Events are never truncated or reordered — each
// maps to at most one line, in arrival order.

type LiveStep = { text: string; tone: 'active' | 'ok' | 'warn' };

function stepFromEvent(ev: InvestigationStreamEvent): LiveStep | null {
  return humanizeStep(ev);
}

const STEP_TONE: Record<LiveStep['tone'], string> = {
  active: INK,
  ok: '#047857',
  warn: '#b45309',
};

function LiveStepList({ steps }: { steps: LiveStep[] }) {
  if (steps.length === 0) return null;
  return (
    <ol
      aria-live="polite"
      aria-label="Investigation progress"
      style={{
        margin: '8px 0 0',
        padding: '8px 12px',
        listStyle: 'none',
        background: '#f9fafb',
        border: `1px solid ${BORDER}`,
        borderRadius: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
      }}
    >
      {steps.map((s, i) => {
        const isLast = i === steps.length - 1;
        return (
          <li
            key={i}
            style={{
              fontSize: 12,
              lineHeight: 1.5,
              fontFamily: s.text.startsWith('→') ? 'ui-monospace, monospace' : undefined,
              color: isLast && s.tone === 'active' ? ACCENT : STEP_TONE[s.tone],
              fontWeight: isLast ? 600 : 400,
            }}
          >
            {s.text}
            {isLast && s.tone === 'active' ? ' ⋯' : ''}
          </li>
        );
      })}
    </ol>
  );
}

function MetricLine({
  e,
  deltas,
}: {
  e: Extract<InvestigationEvidence, { kind: 'metric' }>;
  deltas: ReturnType<typeof computeDeltas>;
}) {
  const d = deltas.get(e.feature);
  return (
    <>
      <span style={{ fontWeight: 600, color: INK }}>{humanizeFeature(e.feature)}</span>
      {' @ '}
      <span style={{ color: MUTED }}>{e.resolved_report_date}</span>
      {': '}
      {e.status === 'found' ? (
        <strong>{formatMetricValue(e.feature, e.value)}</strong>
      ) : (
        <em style={{ color: MUTED }}>{formatMetricValue(e.feature, null, e.status)}</em>
      )}
      {d && (d.qoq || d.yoy) ? (
        <span style={{ color: MUTED }}>
          {' '}({[d.qoq, d.yoy].filter(Boolean).join(', ')})
        </span>
      ) : null}
      {e.fiscal_periods_skipped ? (
        <span style={{ color: '#b45309' }}>
          {' '}(crossed {e.fiscal_periods_skipped} fiscal year-end{e.fiscal_periods_skipped > 1 ? 's' : ''})
        </span>
      ) : null}
    </>
  );
}

function NarrativeLine({ e }: { e: Extract<InvestigationEvidence, { kind: 'narrative' }> }) {
  const [expanded, setExpanded] = useState(false);
  const full = e.status === 'found' && e.passage ? e.passage : null;
  const short = full ? excerpt(full) : null;
  const truncated = full !== null && short !== full;
  return (
    <>
      <span style={{ fontWeight: 600, color: INK }}>{humanizeSection(e.section)}</span>
      {': '}
      {full ? (
        <>
          <span style={{ color: MUTED }}>&ldquo;{expanded ? full : short}&rdquo;</span>
          {truncated && (
            <button
              type="button"
              onClick={() => setExpanded((x) => !x)}
              style={{
                marginLeft: 6, fontSize: 11, color: ACCENT, background: 'none',
                border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline',
              }}
            >
              {expanded ? 'show less' : 'show full passage'}
            </button>
          )}
        </>
      ) : (
        <em style={{ color: MUTED }}>{e.status.replace(/_/g, ' ')}</em>
      )}
    </>
  );
}

function EvidenceRow({
  e,
  deltas,
}: {
  e: InvestigationEvidence;
  deltas: ReturnType<typeof computeDeltas>;
}) {
  return (
    <li style={{ fontSize: 12, color: INK, lineHeight: 1.5 }}>
      {e.kind === 'metric' ? <MetricLine e={e} deltas={deltas} /> : <NarrativeLine e={e} />}
    </li>
  );
}

// The evidence list can hold 10–20 items. The verdict card carries the conclusion,
// so evidence is progressive disclosure: a preview of the first ~5 metric rows and
// the first narrative passage, with the remainder behind one "Show all N" toggle.
const METRIC_PREVIEW = 5;

function EvidenceList({ evidence }: { evidence: InvestigationEvidence[] }) {
  if (evidence.length === 0) return null;
  const deltas = computeDeltas(evidence);
  const metrics = evidence.filter((e) => e.kind === 'metric');
  const narratives = evidence.filter((e) => e.kind === 'narrative');

  const previewMetrics = metrics.slice(0, METRIC_PREVIEW);
  const restMetrics = metrics.slice(METRIC_PREVIEW);
  const firstNarrative = narratives[0];
  const restNarratives = narratives.slice(1);
  const hiddenCount = restMetrics.length + restNarratives.length;

  const listStyle = {
    margin: '6px 0 0',
    paddingLeft: 18,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  };

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, letterSpacing: 0.4 }}>
        EVIDENCE ({evidence.length})
      </div>

      {previewMetrics.length > 0 && (
        <>
          <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600, color: '#4b5563' }}>
            Metrics
          </div>
          <ul style={listStyle}>
            {previewMetrics.map((e, i) => (
              <EvidenceRow key={`m${i}`} e={e} deltas={deltas} />
            ))}
          </ul>
        </>
      )}

      {firstNarrative && (
        <>
          <div style={{ marginTop: 8, fontSize: 11, fontWeight: 600, color: '#4b5563' }}>
            Filing text
          </div>
          <ul style={listStyle}>
            <EvidenceRow e={firstNarrative} deltas={deltas} />
          </ul>
        </>
      )}

      {hiddenCount > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ fontSize: 12, fontWeight: 600, color: ACCENT, cursor: 'pointer' }}>
            Show all {evidence.length} evidence items
          </summary>
          {restMetrics.length > 0 && (
            <ul style={listStyle}>
              {restMetrics.map((e, i) => (
                <EvidenceRow key={`rm${i}`} e={e} deltas={deltas} />
              ))}
            </ul>
          )}
          {restNarratives.length > 0 && (
            <ul style={listStyle}>
              {restNarratives.map((e, i) => (
                <EvidenceRow key={`rn${i}`} e={e} deltas={deltas} />
              ))}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}

// State-specific "this is not a verified finding" treatment. Abandoned = the
// grounding gate rejected the answer; capped = the loop ran out of budget with
// partial findings; anything else untrusted reads as inconclusive.
function UntrustedBanner({ status }: { status: InvestigationResult['status'] }) {
  const cfg =
    status === 'capped'
      ? {
          bg: '#f3f4f6',
          border: '#d1d5db',
          fg: '#374151',
          title: 'Budget exhausted — partial findings.',
          body: 'The investigation hit its step/time budget before reaching a clean conclusion. Treat the findings below as partial, not settled.',
        }
      : status === 'abandoned'
        ? {
            bg: '#fef2f2',
            border: '#fecaca',
            fg: '#991b1b',
            title: 'Not grounding-verified.',
            body: 'The grounding check could not verify this answer against source. Treat the text below as a draft, not a finding.',
          }
        : {
            bg: '#fffbeb',
            border: '#fde68a',
            fg: '#92400e',
            title: 'Inconclusive.',
            body: 'The investigation did not reach a verified conclusion. Treat the text below as partial context, not a finding.',
          };
  return (
    <div style={{ margin: '8px 0 0', padding: '8px 12px', background: cfg.bg,
      border: `1px solid ${cfg.border}`, borderRadius: 6, fontSize: 12, color: cfg.fg, lineHeight: 1.5 }}>
      &#9888; <strong>{cfg.title}</strong> {cfg.body}
    </div>
  );
}

// ADR-19 judge notes: informational style notes (can be 10–30, deduped across
// votes). Collapsed by default, never failure-coloured, and never allowed to
// out-shout the verdict or Limitations — first 12, then "show all".
const JUDGE_NOTES_PREVIEW = 12;

function JudgeNotes({ advisories }: { advisories: string[] }) {
  const [showAll, setShowAll] = useState(false);
  if (advisories.length === 0) return null;
  const shown = showAll ? advisories : advisories.slice(0, JUDGE_NOTES_PREVIEW);
  const hidden = advisories.length - shown.length;
  return (
    <details style={{ marginTop: 8 }}>
      <summary style={{ fontSize: 12, fontWeight: 600, color: '#0369a1', cursor: 'pointer' }}>
        Judge notes ({advisories.length})
      </summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {shown.map((a, i) => (
          <li key={i} style={{ fontSize: 12, color: '#075985', lineHeight: 1.5 }}>{a}</li>
        ))}
      </ul>
      {advisories.length > JUDGE_NOTES_PREVIEW && (
        <button
          type="button"
          onClick={() => setShowAll((x) => !x)}
          style={{ marginTop: 4, fontSize: 11, color: ACCENT, background: 'none', border: 'none',
            padding: 0, cursor: 'pointer', textDecoration: 'underline' }}
        >
          {showAll ? 'show fewer' : `show all ${advisories.length} (${hidden} more)`}
        </button>
      )}
    </details>
  );
}

function DeepDiveResult({ result, steps }: { result: InvestigationResult; steps: LiveStep[] }) {
  const s = STATUS_STYLE[result.status] ?? STATUS_STYLE.inconclusive;
  const v = result.verdict;
  // ADR-19 advisories may ride on the result or the verdict — same list.
  const advisories = result.advisories ?? v?.advisories ?? [];
  const caveats = result.caveats ?? [];
  const keyEvidence = result.key_evidence ?? [];
  return (
    <div
      style={{
        marginTop: 10,
        borderTop: `1px dashed ${BORDER}`,
        paddingTop: 10,
      }}
    >
      {/* ── Verdict card: VERIFIED structured fields only (ADR-18) ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: 0.5,
            color: s.color,
            background: s.background,
            borderRadius: 4,
            padding: '2px 8px',
          }}
          title={s.label}
        >
          {stateLabel(result.status, v?.confirm).toUpperCase()}
        </span>
        {v && (
          <span style={{ fontSize: 11.5, color: MUTED }}>
            judge: {v.grounded ? 'grounded' : 'not grounded'}
            {v.confirm ? ` · ${v.confirm}` : ''}
          </span>
        )}
        <span style={{ fontSize: 11.5, color: '#9ca3af' }}>
          {result.tool_calls} tool call{result.tool_calls === 1 ? '' : 's'} ·{' '}
          {result.iterations} turn{result.iterations === 1 ? '' : 's'} ·{' '}
          {Math.round(result.elapsed_seconds)}s
        </span>
      </div>

      {result.trusted === false && <UntrustedBanner status={result.status} />}

      {result.verdict_sentence ? (
        <>
          <p style={{ margin: '10px 0 0', fontSize: 14, fontWeight: 600, color: INK, lineHeight: 1.5 }}>
            {result.verdict_sentence}
          </p>
          {result.rationale && (
            <p style={{ margin: '6px 0 0', fontSize: 12.5, color: INK, lineHeight: 1.55 }}>
              {result.rationale}
            </p>
          )}
        </>
      ) : (
        // Pre-ADR-18 service (no structured findings): fall back to the prose answer.
        <p style={{ margin: '8px 0 0', fontSize: 12.5, color: INK, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
          {result.final_text || <em style={{ color: MUTED }}>No closing answer returned.</em>}
        </p>
      )}

      {keyEvidence.length > 0 && (
        <div style={{ margin: '10px 0 0' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, letterSpacing: 0.4 }}>
            KEY EVIDENCE (verified against source)
          </div>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {keyEvidence.map((k, i) => (
              <li key={i} style={{ fontSize: 12, color: INK, lineHeight: 1.5 }}>
                <span style={{ fontWeight: 600 }}>{humanizeFeature(k.feature)}</span>
                {': '}
                <strong>{formatMetricValue(k.feature, k.value)}</strong>{' '}
                <span style={{ color: MUTED }}>
                  ({k.ticker}, {k.report_date}
                  {k.period_offset ? `, ${k.period_offset > 0 ? '+' : ''}${k.period_offset}q` : ''})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Claims of absence / limitations — a visually distinct block so the analyst
          reads what the investigation could NOT establish, not just what it did. */}
      {caveats.length > 0 && (
        <div style={{ margin: '10px 0 0', padding: '8px 12px', background: '#fafaf9',
          border: `1px solid ${BORDER}`, borderLeft: '3px solid #d6d3d1', borderRadius: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#57534e', letterSpacing: 0.4 }}>
            LIMITATIONS
          </div>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {caveats.map((c, i) => (
              <li key={i} style={{ fontSize: 12, color: '#57534e', lineHeight: 1.5 }}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      <EvidenceList evidence={result.evidence} />

      {v?.reasoning && (
        <p style={{ margin: '8px 0 0', fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
          <strong style={{ color: '#4b5563' }}>Judge&rsquo;s reasoning:</strong> {v.reasoning}
        </p>
      )}

      {/* ADR-19: judge notes are informational — collapsed by default and never
          styled as failure, so they can't compete with the verdict or Limitations. */}
      <JudgeNotes advisories={advisories} />

      {/* The generator's prose is an AUDIT attachment (ADR-18: demoted, not deleted). */}
      {result.verdict_sentence && result.final_text ? (
        <details style={{ marginTop: 10 }}>
          <summary style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', cursor: 'pointer' }}>
            Full transcript note
          </summary>
          <p style={{ margin: '6px 0 0', fontSize: 12.5, color: MUTED, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
            {result.final_text}
          </p>
        </details>
      ) : null}

      {/* The live step feed stays available after completion, collapsed. */}
      {steps.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ fontSize: 12, fontWeight: 600, color: '#4b5563', cursor: 'pointer' }}>
            Show investigation steps ({steps.length})
          </summary>
          <LiveStepList steps={steps} />
        </details>
      )}
    </div>
  );
}

export default function InvestigationGraph({
  ticker,
  quarter,
}: {
  ticker: string;
  quarter: string;
}) {
  const [branches, setBranches] = useState<InvestigationBranchRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 5b deep-dive state, keyed by branch_id. One investigation at a time — each
  // click is a real Opus+Sonnet run (~10-60s), so no parallel fan-out from the UI.
  const [results, setResults] = useState<Record<string, InvestigationResult>>({});
  const [diveErrors, setDiveErrors] = useState<Record<string, string>>({});
  const [investigating, setInvestigating] = useState<string | null>(null);
  // Live step stream per branch — the growing "what the investigator is doing
  // right now" list rendered while the deep-dive runs.
  const [liveSteps, setLiveSteps] = useState<Record<string, LiveStep[]>>({});

  useEffect(() => {
    let live = true;
    setBranches(null);
    setError(null);
    setResults({});
    setDiveErrors({});
    setInvestigating(null);
    setLiveSteps({});
    fetch(`/api/investigation/${ticker}/${quarter}`)
      .then((r) => r.json())
      .then((json) => {
        if (!live) return;
        if (json.error) setError(json.error);
        else setBranches(json.data as InvestigationBranchRow[]);
      })
      .catch(() => live && setError('Failed to load investigation branches'));
    return () => {
      live = false;
    };
  }, [ticker, quarter]);

  function requestBody(b: InvestigationBranchRow): string {
    return JSON.stringify({
      ticker: b.ticker,
      report_date: b.report_date,
      calendar_quarter: b.calendar_quarter,
      branch_id: b.branch_id,
      hypothesis: b.hypothesis,
      rationale: b.rationale,
      predicate: b.predicate,
    });
  }

  function setDiveError(branchId: string, message: string) {
    setDiveErrors((prev) => ({ ...prev, [branchId]: message }));
  }

  // The streaming path: POST to the stream route, read SSE frames off the body,
  // grow the live step list as events arrive, and land the final {type:'result'}
  // frame exactly where the blocking path would have. Returns:
  //   'done'        — result (or a server-reported error) received; nothing more to do
  //   'fallback'    — streaming unavailable BEFORE any event; caller runs the blocking POST
  //   'interrupted' — stream died mid-investigation; do NOT re-run (the server-side
  //                   run is still burning tokens and an instant retry would 429)
  async function investigateStreaming(
    b: InvestigationBranchRow
  ): Promise<'done' | 'fallback' | 'interrupted'> {
    let sawEvent = false;
    try {
      const res = await fetch(`/api/investigation/${ticker}/${quarter}/investigate/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody(b),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !res.body || !contentType.includes('text/event-stream')) {
        // 404/405/501 = stream route/endpoint not deployed yet → silent fallback.
        if (res.status === 404 || res.status === 405 || res.status === 501) return 'fallback';
        // Anything else (401/422/429/503) would fail the blocking path identically —
        // surface it instead of paying for a second doomed run.
        let message = 'Investigation failed';
        try {
          const json = await res.json();
          if (json?.error) message = json.error;
        } catch {
          return 'fallback'; // not even a JSON error → treat as "streaming unavailable"
        }
        setDiveError(b.branch_id, message);
        return 'done';
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      // Events arrive every few seconds (one per loop step), so a plain setState
      // per event is well under any re-render budget — no throttling needed.
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sep: number;
        while ((sep = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue; // skip ": keep-alive" comments
            let ev: InvestigationStreamEvent;
            try {
              ev = JSON.parse(line.slice(5).trim()) as InvestigationStreamEvent;
            } catch {
              continue;
            }
            sawEvent = true;
            if (ev.type === 'result') {
              const { type: _type, ...dto } = ev;
              setResults((prev) => ({ ...prev, [b.branch_id]: dto as InvestigationResult }));
              return 'done';
            }
            if (ev.type === 'error') {
              setDiveError(b.branch_id, ev.detail);
              return 'done';
            }
            const step = stepFromEvent(ev);
            if (step) {
              setLiveSteps((prev) => ({
                ...prev,
                [b.branch_id]: [...(prev[b.branch_id] ?? []), step],
              }));
            }
          }
        }
      }
      // Stream closed without a result frame.
      return sawEvent ? 'interrupted' : 'fallback';
    } catch {
      return sawEvent ? 'interrupted' : 'fallback';
    }
  }

  // The original blocking path — kept intact as the fallback when streaming
  // isn't available, so nothing regresses.
  async function investigateBlocking(b: InvestigationBranchRow) {
    try {
      const res = await fetch(`/api/investigation/${ticker}/${quarter}/investigate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody(b),
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        setDiveError(b.branch_id, json.error || 'Investigation failed');
      } else {
        setResults((prev) => ({ ...prev, [b.branch_id]: json.data as InvestigationResult }));
      }
    } catch {
      setDiveError(b.branch_id, 'Investigation failed — the deep-dive service may be unreachable');
    }
  }

  async function investigate(b: InvestigationBranchRow) {
    if (investigating) return;
    setInvestigating(b.branch_id);
    setDiveErrors((prev) => {
      const next = { ...prev };
      delete next[b.branch_id];
      return next;
    });
    setLiveSteps((prev) => ({ ...prev, [b.branch_id]: [] }));
    try {
      const outcome = await investigateStreaming(b);
      if (outcome === 'fallback') {
        await investigateBlocking(b);
      } else if (outcome === 'interrupted') {
        setDiveError(
          b.branch_id,
          'The live stream was interrupted mid-investigation — wait a moment, then try again'
        );
      }
    } finally {
      setInvestigating(null);
    }
  }

  if (error) {
    return <p style={{ color: MUTED, fontSize: 13 }}>Investigation unavailable: {error}</p>;
  }
  if (branches === null) {
    return <p style={{ color: MUTED, fontSize: 13 }}>Loading hypotheses…</p>;
  }
  if (branches.length === 0) {
    return (
      <p style={{ color: MUTED, fontSize: 13 }}>
        No investigation branches for this filing (only ALERT/FLAG filings are fanned out).
      </p>
    );
  }

  return (
    <section style={{ marginTop: 8 }}>
      <header style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: INK }}>
          Why is this flagged? — {branches.length} competing hypotheses
        </h3>
        <p style={{ margin: '4px 0 0', fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
          The investigator doesn&rsquo;t guess one cause — it lays out the plausible explanations so
          you steer. Pick the one worth chasing; a focused deep-dive runs on that branch.
        </p>
      </header>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {branches.map((b) => {
          const isRunning = investigating === b.branch_id;
          const otherRunning = investigating !== null && !isRunning;
          const result = results[b.branch_id];
          const diveError = diveErrors[b.branch_id];
          return (
            <article
              key={b.branch_id}
              style={{
                border: `1px solid ${BORDER}`,
                borderLeft: `3px solid ${ACCENT}`,
                borderRadius: 8,
                padding: '12px 14px',
                background: '#fff',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span
                  style={{
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: 11,
                    fontWeight: 700,
                    color: ACCENT,
                    background: '#eef0ff',
                    borderRadius: 4,
                    padding: '1px 6px',
                  }}
                >
                  {b.branch_id}
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: INK, lineHeight: 1.45 }}>
                  {b.hypothesis}
                </span>
              </div>

              <p style={{ margin: '8px 0 0', fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
                <strong style={{ color: '#4b5563' }}>Why plausible:</strong> {b.rationale}
              </p>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: INK, lineHeight: 1.5 }}>
                <strong style={{ color: ACCENT }}>Would test:</strong> {b.predicate}
              </p>

              {!result && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    disabled={isRunning || otherRunning}
                    onClick={() => investigate(b)}
                    title={
                      otherRunning
                        ? 'Another branch is being investigated — one deep-dive at a time'
                        : 'Run the live deep-dive on this branch (takes 10–60s)'
                    }
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: isRunning || otherRunning ? MUTED : '#fff',
                      background: isRunning || otherRunning ? '#f3f4f6' : ACCENT,
                      border: `1px solid ${isRunning || otherRunning ? BORDER : ACCENT}`,
                      borderRadius: 6,
                      padding: '5px 12px',
                      cursor: isRunning || otherRunning ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {isRunning ? 'Investigating…' : 'Investigate this branch →'}
                  </button>
                  {isRunning && (
                    <span style={{ marginLeft: 10, fontSize: 12, color: MUTED }}>
                      {(liveSteps[b.branch_id]?.length ?? 0) === 0
                        ? 'Starting the deep-dive — tools + grounding judge. First step lands in a few seconds…'
                        : 'Live — each step appears as the investigator works.'}
                    </span>
                  )}
                  {isRunning && <LiveStepList steps={liveSteps[b.branch_id] ?? []} />}
                  {diveError && !isRunning && (
                    <p style={{ margin: '6px 0 0', fontSize: 12, color: '#dc2626' }}>
                      {diveError}
                    </p>
                  )}
                </div>
              )}

              {result && <DeepDiveResult result={result} steps={liveSteps[b.branch_id] ?? []} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}
