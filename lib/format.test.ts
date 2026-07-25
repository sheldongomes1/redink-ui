// Contract tests for the deterministic formatting primitives (ADR-18 post-gate
// rule: everything that touches verified content must be pure and testable).
import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  formatFeatureValue,
  formatPercent,
  formatRatio,
  humanizeFeature,
  isDollarItem,
  isPercentFeature,
  missingLabel,
} from './format';

describe('formatRatio', () => {
  it('renders 3 significant figures without trailing-zero padding', () => {
    expect(formatRatio(0.9130305917222399)).toBe('0.913');
    expect(formatRatio(-0.5343633538029784)).toBe('-0.534');
    expect(formatRatio(2.1)).toBe('2.1');
    expect(formatRatio(12.3456)).toBe('12.3');
  });
  it('handles zero and non-finite input', () => {
    expect(formatRatio(0)).toBe('0');
    expect(formatRatio(-0)).toBe('0');
    expect(formatRatio(NaN)).toBe('—');
  });
});

describe('formatPercent', () => {
  it('renders a fraction as a 1-decimal percentage', () => {
    expect(formatPercent(0.055)).toBe('5.5%');
    expect(formatPercent(-0.032)).toBe('-3.2%');
    expect(formatPercent(0)).toBe('0.0%');
  });
});

describe('formatCurrency', () => {
  it('picks the correct unit with the right precision', () => {
    expect(formatCurrency(567_100_000)).toBe('$567.1M');
    expect(formatCurrency(3_680_000_000)).toBe('$3.68B');
    expect(formatCurrency(1_230_000_000)).toBe('$1.23B');
    expect(formatCurrency(-45_200)).toBe('-$45.2K');
    expect(formatCurrency(730)).toBe('$730');
    expect(formatCurrency(2_500_000_000_000)).toBe('$2.50T');
  });
});

describe('isPercentFeature', () => {
  it('matches *_yoy, *_growth, *_margin only', () => {
    expect(isPercentFeature('net_margin')).toBe(true);
    expect(isPercentFeature('revenue_yoy_growth')).toBe(true);
    expect(isPercentFeature('assets_yoy_growth')).toBe(true);
    expect(isPercentFeature('debt_to_assets')).toBe(false);
    expect(isPercentFeature('ocf_to_net_income')).toBe(false);
  });
});

describe('isDollarItem', () => {
  it('recognises known line items and magnitude ≥ 1e6', () => {
    expect(isDollarItem('total_debt')).toBe(true);
    expect(isDollarItem('mystery_item', 12_000_000)).toBe(true);
    expect(isDollarItem('net_margin', 0.2)).toBe(false);
  });
});

describe('formatFeatureValue', () => {
  it('routes by feature name and magnitude', () => {
    expect(formatFeatureValue('net_margin', 0.055)).toBe('5.5%');
    expect(formatFeatureValue('debt_to_assets', 0.9130305917222399)).toBe('0.913');
    expect(formatFeatureValue('total_debt', 3_680_000_000)).toBe('$3.68B');
    expect(formatFeatureValue('ocf_to_net_income', 0.95)).toBe('0.95');
  });
  it('labels a null from its status, never "0"/"null"', () => {
    expect(formatFeatureValue('net_margin', null, 'period_not_filed')).toBe('not filed');
    expect(formatFeatureValue('net_margin', null, 'feature_missing')).toBe('unavailable');
    expect(formatFeatureValue('net_margin', null)).toBe('unavailable');
  });
});

describe('missingLabel', () => {
  it('maps statuses to plain absence text', () => {
    expect(missingLabel('period_not_filed')).toBe('not filed');
    expect(missingLabel('filing_not_found')).toBe('not filed');
    expect(missingLabel('section_absent')).toBe('unavailable');
    expect(missingLabel(undefined)).toBe('unavailable');
  });
});

describe('humanizeFeature', () => {
  it('sentence-cases and upper-cases known acronyms', () => {
    expect(humanizeFeature('net_margin')).toBe('Net margin');
    expect(humanizeFeature('ocf_to_net_income')).toBe('OCF to net income');
    expect(humanizeFeature('revenue_yoy_growth')).toBe('Revenue YoY growth');
    expect(humanizeFeature('debt_to_assets')).toBe('Debt to assets');
    expect(humanizeFeature('z_net_margin')).toBe('Net margin');
    expect(humanizeFeature('')).toBe('');
  });
});
