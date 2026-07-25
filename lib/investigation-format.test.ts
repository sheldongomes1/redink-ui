// Deterministic-formatting tests (ADR-18 post-gate rule: only deterministic code
// touches content after the grounding gate — so all of it must be unit-testable).
import { describe, expect, it } from 'vitest';
import {
  computeDeltas,
  excerpt,
  formatDollars,
  formatMetricValue,
  formatRatio,
  groupEvidence,
  humanizeResultStatus,
  humanizeStep,
  humanizeToolLine,
  offsetPhrase,
  parseToolSummary,
  stateLabel,
} from './investigation-format';
import type { InvestigationEvidence } from '../types/redink';

describe('value formatting', () => {
  it('formats balance-sheet dollars as $567.1M style', () => {
    expect(formatDollars(567_100_000)).toBe('$567.1M');
    expect(formatDollars(1_230_000_000)).toBe('$1.23B');
    expect(formatDollars(-45_200)).toBe('-$45.2K');
    expect(formatDollars(730)).toBe('$730');
  });

  it('formats ratios to 3 significant figures', () => {
    expect(formatRatio(-0.5343633538029784)).toBe('-0.534');
    expect(formatRatio(2.1)).toBe('2.1');
  });

  it('routes known line items to dollars and ratios to decimals', () => {
    expect(formatMetricValue('accounts_receivable', 567_100_000)).toBe('$567.1M');
    expect(formatMetricValue('ocf_to_net_income', 0.95)).toBe('0.95');
    // null renders as a status-aware absence label, never "0"/"null"/"—"
    expect(formatMetricValue('ocf_to_net_income', null, 'feature_missing')).toBe('unavailable');
    // magnitude fallback: an unknown key in the millions is a dollar amount
    expect(formatMetricValue('mystery_item', 12_000_000)).toBe('$12.0M');
  });
});

function metric(
  feature: string,
  date: string,
  value: number | null,
  status: 'found' | 'feature_missing' = 'found'
): InvestigationEvidence {
  return { kind: 'metric', feature, status, value, resolved_report_date: date };
}

describe('computeDeltas', () => {
  it('computes q/q and y/y where prior periods exist (ratio → points)', () => {
    const deltas = computeDeltas([
      metric('ocf_to_net_income', '2024-06-30', 0.80),
      metric('ocf_to_net_income', '2025-03-31', 0.55),
      metric('ocf_to_net_income', '2025-06-30', 0.95),
    ]);
    const d = deltas.get('ocf_to_net_income')!;
    expect(d.qoq).toBe('+0.40 q/q');
    expect(d.yoy).toBe('+0.15 y/y');
  });

  it('computes dollar deltas as percentages', () => {
    const deltas = computeDeltas([
      metric('total_debt', '2025-03-31', 1_000_000_000),
      metric('total_debt', '2025-06-30', 1_357_000_000),
    ]);
    expect(deltas.get('total_debt')!.qoq).toBe('+35.7% q/q');
    expect(deltas.get('total_debt')!.yoy).toBeNull();
  });

  it('returns nothing for single-period features or missing values', () => {
    const deltas = computeDeltas([
      metric('net_margin', '2025-06-30', 0.2),
      metric('accrual_ratio', '2025-06-30', null, 'feature_missing'),
    ]);
    expect(deltas.size).toBe(0);
  });
});

describe('groupEvidence', () => {
  it('groups by source: features / balance sheet / filing text', () => {
    const groups = groupEvidence([
      metric('ocf_to_net_income', '2025-06-30', 0.95),
      metric('accounts_receivable', '2025-06-30', 500_000_000),
      { kind: 'narrative', section: 'mdna', status: 'found', passage: 'text' },
    ]);
    expect(groups.map((g) => g.name)).toEqual(['Features', 'Balance sheet', 'Filing text']);
    expect(groups.map((g) => g.items.length)).toEqual([1, 1, 1]);
  });

  it('omits empty groups', () => {
    const groups = groupEvidence([metric('net_margin', '2025-06-30', 0.2)]);
    expect(groups.map((g) => g.name)).toEqual(['Features']);
  });
});

describe('excerpt', () => {
  it('passes short passages through and truncates long ones on a word boundary', () => {
    expect(excerpt('short passage')).toBe('short passage');
    const long = 'word '.repeat(100).trim();
    const cut = excerpt(long);
    expect(cut.length).toBeLessThan(long.length);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('stateLabel', () => {
  it('maps terminal states to plain language, splitting resolved by confirm', () => {
    expect(stateLabel('resolved', 'confirmed')).toBe('Hypothesis confirmed');
    expect(stateLabel('resolved', 'refuted')).toBe('Hypothesis ruled out');
    expect(stateLabel('inconclusive', 'indeterminate')).toBe('Evidence inconclusive');
    expect(stateLabel('abandoned', null)).toBe('Could not be verified');
    expect(stateLabel('capped', null)).toBe('Stopped at budget limit');
  });
});

describe('step-feed wording', () => {
  it('parses the engine tool summary format', () => {
    expect(parseToolSummary('feature_history: ocf_to_net_income, net_margin @ 2025-06-30 (-1q)')).toEqual({
      name: 'feature_history',
      subjects: ['ocf_to_net_income', 'net_margin'],
      anchor: '2025-06-30',
      offset: -1,
    });
    expect(parseToolSummary('narrative_sections: mdna @ 2025-06-30')).toEqual({
      name: 'narrative_sections',
      subjects: ['mdna'],
      anchor: '2025-06-30',
      offset: null,
    });
  });

  it('renders offsets in previous/next-quarter style', () => {
    expect(offsetPhrase(-1, '2025-03-31')).toBe('previous quarter (from 2025-03-31)');
    expect(offsetPhrase(1, null)).toBe('next quarter');
    expect(offsetPhrase(0, null)).toBe("the filing's own quarter");
    expect(offsetPhrase(-4, '2023-04-30')).toBe('4 quarters back (from 2023-04-30)');
  });

  it('humanizes tool lines to plain English', () => {
    expect(
      humanizeToolLine('balance_sheet_items', 'balance_sheet_items: total_debt, inventory @ 2025-06-30 (-1q)')
    ).toBe('Checking balance sheet items: total debt, inventory — previous quarter (from 2025-06-30)');
    expect(humanizeToolLine('narrative_sections', 'narrative_sections: mdna @ 2025-06-30')).toBe(
      "Reading the filing's narrative: MD&A — the filing's own quarter (from 2025-06-30)"
    );
  });

  it('reads mixed tool results as "some metrics unavailable"', () => {
    expect(humanizeResultStatus('feature_missing; found')).toEqual({
      text: 'some metrics unavailable for this period',
      allFound: false,
    });
    expect(humanizeResultStatus('found')).toEqual({ text: 'data found', allFound: true });
    expect(humanizeResultStatus('period_not_filed').text).toBe('period not filed yet');
  });

  it('maps every event to at most one line and never reorders', () => {
    const events = [
      { type: 'turn', n: 1 },
      { type: 'tool', name: 'feature_history', summary: 'feature_history: net_margin @ 2025-06-30 (+1q)' },
      { type: 'tool_result', name: 'feature_history', status: 'found' },
      { type: 'grounding', status: 'checking', facts: 3 },
      { type: 'grounding', status: 'verified', facts: 3 },
      { type: 'verdict', status: 'resolved', trusted: true },
    ] as const;
    const lines = events.map((e) => humanizeStep(e as never));
    expect(lines.every((l) => l !== null)).toBe(true);
    expect(lines[1]!.text).toBe('Checking metric history: net margin — next quarter (from 2025-06-30)');
    expect(lines[5]!.text).toBe('Verdict: resolved');
  });

  it('flags an untrusted verdict', () => {
    const line = humanizeStep({ type: 'verdict', status: 'investigation_cap_reached', trusted: false } as never);
    expect(line!.text).toBe('Verdict: investigation cap reached — not grounding-verified');
    expect(line!.tone).toBe('warn');
  });
});
