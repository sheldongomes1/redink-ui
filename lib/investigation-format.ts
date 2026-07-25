// Deterministic formatting for the deep-dive investigation UI (ADR-18 post-gate
// rule): after the grounding gate, ONLY deterministic code may touch content —
// never a model. Everything here is a pure function over the verified DTO:
// number formatting, q/q + y/y deltas, evidence grouping, terminal-state labels,
// and the humanized step-feed wording. Unit-tested in investigation-format.test.ts.

import type {
  InvestigationEvidence,
  InvestigationResult,
  InvestigationStreamEvent,
  MetricEvidence,
} from '../types/redink';
import {
  formatCurrency,
  formatFeatureValue,
  formatRatio,
  isDollarItem,
} from './format';

// ── value formatting ─────────────────────────────────────────────────────────
// Number formatting is owned by lib/format.ts (single source of truth, ADR-18
// post-gate rule). These re-exports keep the investigation-specific call sites
// stable while delegating the actual rendering to the tested primitives.
export { formatRatio, isDollarItem };
export { formatCurrency as formatDollars };

/**
 * Render one evidence/driver value. Percent-like features render as %, currency-
 * scale items as $…M/B, everything else as a 3-sig-fig ratio; a null renders as a
 * status-aware absence label ("not filed" / "unavailable"), never "0"/"null".
 */
export function formatMetricValue(
  feature: string,
  value: number | null,
  status?: string,
): string {
  return formatFeatureValue(feature, value, status);
}

// ── q/q and y/y deltas ───────────────────────────────────────────────────────

export interface MetricDeltas {
  qoq: string | null; // e.g. "+35.7% q/q" (dollars) or "+0.40 q/q" (ratios)
  yoy: string | null;
}

function pct(latest: number, prior: number): string | null {
  if (prior === 0) return null; // undefined base — show nothing rather than lie
  return `${(((latest - prior) / Math.abs(prior)) * 100 >= 0 ? '+' : '')}${(((latest - prior) / Math.abs(prior)) * 100).toFixed(1)}%`;
}

function pts(latest: number, prior: number): string {
  const d = latest - prior;
  return `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;
}

/**
 * Deterministic q/q and y/y deltas per feature, computed only from prior-period
 * values that exist in the evidence payload. q/q = the immediately preceding
 * resolved period present; y/y = a resolved period 320–410 days earlier (a
 * fiscal year within filing-calendar slack). Dollars delta as %, ratios in points.
 */
export function computeDeltas(evidence: InvestigationEvidence[]): Map<string, MetricDeltas> {
  const byFeature = new Map<string, { date: string; value: number }[]>();
  for (const e of evidence) {
    if (e.kind !== 'metric' || e.status !== 'found' || e.value === null) continue;
    const list = byFeature.get(e.feature) ?? [];
    if (!list.some((p) => p.date === e.resolved_report_date)) {
      list.push({ date: e.resolved_report_date, value: e.value });
    }
    byFeature.set(e.feature, list);
  }
  const out = new Map<string, MetricDeltas>();
  for (const [feature, points] of byFeature) {
    points.sort((a, b) => a.date.localeCompare(b.date));
    if (points.length < 2) continue;
    const latest = points[points.length - 1];
    const prior = points[points.length - 2];
    const latestMs = Date.parse(latest.date);
    const yearAgo = points.find((p) => {
      const days = (latestMs - Date.parse(p.date)) / 86_400_000;
      return days >= 320 && days <= 410;
    });
    const dollar = isDollarItem(feature, latest.value);
    const render = (l: number, p: number): string | null =>
      dollar ? pct(l, p) : pts(l, p);
    const qoqBody = prior.date !== latest.date ? render(latest.value, prior.value) : null;
    const yoyBody = yearAgo ? render(latest.value, yearAgo.value) : null;
    out.set(feature, {
      qoq: qoqBody !== null ? `${qoqBody} q/q` : null,
      yoy: yoyBody !== null ? `${yoyBody} y/y` : null,
    });
  }
  return out;
}

// ── evidence grouping ────────────────────────────────────────────────────────

export type EvidenceGroupName = 'Features' | 'Balance sheet' | 'Filing text';

export function groupEvidence(
  evidence: InvestigationEvidence[]
): { name: EvidenceGroupName; items: InvestigationEvidence[] }[] {
  const groups: Record<EvidenceGroupName, InvestigationEvidence[]> = {
    Features: [],
    'Balance sheet': [],
    'Filing text': [],
  };
  for (const e of evidence) {
    if (e.kind === 'narrative') groups['Filing text'].push(e);
    else if (isDollarItem(e.feature, e.value)) groups['Balance sheet'].push(e);
    else groups.Features.push(e);
  }
  return (Object.keys(groups) as EvidenceGroupName[])
    .filter((name) => groups[name].length > 0)
    .map((name) => ({ name, items: groups[name] }));
}

/** Short excerpt of a narrative passage; the full text sits behind an expander. */
export function excerpt(passage: string, maxChars = 220): string {
  if (passage.length <= maxChars) return passage;
  const cut = passage.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 120 ? lastSpace : maxChars)}…`;
}

// ── terminal-state labels ────────────────────────────────────────────────────

/**
 * Plain-language mapping of (terminal state × judge confirm) — resolved is split
 * by confirm because "confirmed" and "ruled out" read opposite to a human even
 * though both are RESOLVED to the engine (ADR-11).
 */
export function stateLabel(
  status: InvestigationResult['status'],
  confirm: 'confirmed' | 'refuted' | 'indeterminate' | null | undefined
): string {
  switch (status) {
    case 'resolved':
      if (confirm === 'refuted') return 'Hypothesis ruled out';
      if (confirm === 'confirmed') return 'Hypothesis confirmed';
      return 'Resolved';
    case 'inconclusive':
      return 'Evidence inconclusive';
    case 'abandoned':
      return 'Could not be verified';
    case 'capped':
      return 'Stopped at budget limit';
    default:
      return String(status);
  }
}

// ── step-feed wording (SSE) ──────────────────────────────────────────────────

const TOOL_LABEL: Record<string, string> = {
  feature_history: 'Checking metric history',
  balance_sheet_items: 'Checking balance sheet items',
  narrative_sections: "Reading the filing's narrative",
  submit_findings: 'Preparing final findings',
};

const SECTION_LABEL: Record<string, string> = {
  mdna: 'MD&A',
  md_a: 'MD&A',
  risk_factors: 'Risk Factors',
  liquidity: 'Liquidity',
  legal_proceedings: 'Legal Proceedings',
  controls_procedures: 'Controls & Procedures',
  quantitative_qualitative: 'Market Risk',
};

/** Human label for a filing section key: "mdna" → "MD&A", else title-cased. */
export function humanizeSection(section: string): string {
  const known = SECTION_LABEL[section];
  if (known) return known;
  return section
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** -1 → "previous quarter", +2 → "2 quarters ahead" — anchored, since the SSE
 * event carries the model's REQUEST (anchor + offset), never the resolved date. */
export function offsetPhrase(offset: number, anchor: string | null): string {
  let body: string;
  if (offset === 0) body = "the filing's own quarter";
  else if (offset === -1) body = 'previous quarter';
  else if (offset === 1) body = 'next quarter';
  else if (offset < 0) body = `${-offset} quarters back`;
  else body = `${offset} quarters ahead`;
  return anchor ? `${body} (from ${anchor})` : body;
}

/**
 * Parse the engine's compact tool summary — "name: a, b @ 2025-06-30 (-1q)" —
 * back into its parts. Purely syntactic; returns nulls for anything absent.
 */
export function parseToolSummary(summary: string): {
  name: string;
  subjects: string[];
  anchor: string | null;
  offset: number | null;
} {
  const [name, ...rest] = summary.split(':');
  const detail = rest.join(':').trim();
  const anchorMatch = detail.match(/@ (\d{4}-\d{2}-\d{2})/);
  const offsetMatch = detail.match(/\(([+-]\d+)q\)/);
  const subjectPart = detail.split('@')[0].trim();
  const subjects = subjectPart
    ? subjectPart.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  return {
    name: name.trim(),
    subjects,
    anchor: anchorMatch ? anchorMatch[1] : null,
    offset: offsetMatch ? parseInt(offsetMatch[1], 10) : null,
  };
}

/** Humanize one `tool` event line, e.g.
 * "Checking balance sheet items: total debt, inventory — previous quarter (from 2025-06-30)". */
export function humanizeToolLine(name: string, summary: string): string {
  const label = TOOL_LABEL[name] ?? name.replace(/_/g, ' ');
  const parsed = parseToolSummary(summary);
  const subjects = parsed.subjects.map((s) => {
    const plusMore = s.match(/^\(\+(\d+) more\)$/);
    if (plusMore) return `+${plusMore[1]} more`;
    return SECTION_LABEL[s] ?? s.replace(/_/g, ' ');
  });
  const parts: string[] = [];
  if (subjects.length) parts.push(subjects.join(', '));
  if (parsed.offset !== null || parsed.anchor) {
    parts.push(offsetPhrase(parsed.offset ?? 0, parsed.anchor));
  }
  return parts.length ? `${label}: ${parts.join(' — ')}` : label;
}

const STATUS_PHRASE: Record<string, string> = {
  found: 'found',
  feature_missing: 'metric unavailable for this period',
  period_not_filed: 'period not filed yet',
  section_absent: 'section not present in this filing',
  filing_not_found: 'no filing text found',
};

/** Humanize a `tool_result` status set. Mixed found+missing reads as
 * "some metrics unavailable for this period" instead of "feature_missing; found". */
export function humanizeResultStatus(status: string): { text: string; allFound: boolean } {
  const statuses = status.split(';').map((s) => s.trim()).filter(Boolean);
  const allFound = statuses.length > 0 && statuses.every((s) => s === 'found');
  if (allFound) return { text: 'data found', allFound };
  if (statuses.includes('found')) {
    if (statuses.some((s) => s === 'feature_missing' || s === 'period_not_filed')) {
      return { text: 'some metrics unavailable for this period', allFound: false };
    }
    return { text: 'some items unavailable', allFound: false };
  }
  const phrases = statuses.map((s) => STATUS_PHRASE[s] ?? s.replace(/_/g, ' '));
  return { text: phrases.join('; '), allFound: false };
}

export type LiveStepTone = 'active' | 'ok' | 'warn';
export interface HumanStep {
  text: string;
  tone: LiveStepTone;
}

/**
 * One human-readable line per streamed event — deterministic wording only, no
 * truncation and no reordering (each event maps to at most one line, in order).
 */
export function humanizeStep(ev: InvestigationStreamEvent): HumanStep | null {
  switch (ev.type) {
    case 'turn':
      return { text: `Turn ${ev.n} — investigator deciding its next move…`, tone: 'active' };
    case 'tool':
      return { text: humanizeToolLine(ev.name, ev.summary), tone: 'active' };
    case 'tool_result': {
      const { text, allFound } = humanizeResultStatus(ev.status);
      const label = TOOL_LABEL[ev.name] ?? ev.name.replace(/_/g, ' ');
      return {
        text: `${allFound ? '✓' : '•'} ${label}: ${text}`,
        tone: allFound ? 'ok' : 'warn',
      };
    }
    case 'grounding':
      if (ev.status === 'checking') {
        return {
          text: `Grounding check — verifying ${ev.facts} fact${ev.facts === 1 ? '' : 's'} against source…`,
          tone: 'active',
        };
      }
      if (ev.status === 'verified') {
        return { text: `✓ Grounding verified (${ev.facts} fact${ev.facts === 1 ? '' : 's'})`, tone: 'ok' };
      }
      return {
        text: `✗ Grounding failed${ev.reasons.length ? ` — ${ev.reasons.join(', ')}` : ''} — sent back for repair`,
        tone: 'warn',
      };
    case 'verdict': {
      const status = ev.status.replace(/_/g, ' ');
      return {
        text: `Verdict: ${status}${ev.trusted ? '' : ' — not grounding-verified'}`,
        tone: ev.trusted ? 'ok' : 'warn',
      };
    }
    default:
      return null; // 'result' and 'error' are handled by the caller, not rendered as steps
  }
}
