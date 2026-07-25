// Deterministic, locale-independent value formatting for the investigation UI.
//
// Pure functions only — no React, no DOM, no locale/`toLocaleString` (which
// varies by runtime). This is the single source of truth for how a verified DTO
// number becomes an on-screen string, so it is exhaustively unit-tested in
// format.test.ts. It exists because of the ADR-18 post-gate rule: once the
// grounding judge has verified the evidence, ONLY deterministic code may touch
// content — never a model — so every transform must be pinned and testable.
//
// Formatting contract (all asserted in format.test.ts):
//   formatRatio(0.9130305917222399)              -> "0.913"   (3 significant figures)
//   formatRatio(-0.5343633538029784)             -> "-0.534"
//   formatRatio(2.1)                             -> "2.1"
//   formatPercent(0.055)                         -> "5.5%"
//   formatPercent(-0.032)                        -> "-3.2%"
//   formatCurrency(567_100_000)                  -> "$567.1M"    (M/K: 1 decimal)
//   formatCurrency(3_680_000_000)                -> "$3.68B"     (B/T: 2 decimals)
//   formatCurrency(1_230_000_000)                -> "$1.23B"
//   formatCurrency(-45_200)                      -> "-$45.2K"
//   formatCurrency(730)                          -> "$730"
//   humanizeFeature("net_margin")                -> "Net margin"
//   humanizeFeature("ocf_to_net_income")         -> "OCF to net income"
//   humanizeFeature("revenue_yoy_growth")        -> "Revenue YoY growth"
//   formatFeatureValue("net_margin", 0.055)      -> "5.5%"       (name implies %)
//   formatFeatureValue("debt_to_assets", 0.913…) -> "0.913"      (plain ratio)
//   formatFeatureValue("total_debt", 3.68e9)     -> "$3.68B"     (currency scale)
//   formatFeatureValue("x", null, "period_not_filed") -> "not filed"
//   formatFeatureValue("x", null, "feature_missing")  -> "unavailable"
//
// Note on currency precision: the brief's illustrative examples were internally
// inconsistent ("$1,121.7M" and "$3.68B" cannot come from one unit rule). We use
// a single, consistent threshold — Millions below 1e9, Billions at/above — so an
// analyst comparing line items reads the same unit discipline everywhere. B/T
// carry 2 decimals (matches "$3.68B" and gives statement-grade precision); M/K
// carry 1 decimal (matches "$567.1M"). Thousands grouping is applied within the
// integer part for robustness even though it is unreachable in the M band.

// ── currency-scale line items ────────────────────────────────────────────────
// The balance_sheet_items tool returns raw-dollar line items; everything else the
// metric tools return is an engineered ratio. Magnitude is the fallback for a key
// we do not recognize: real ratios live near ±10, dollar items in the millions.
const DOLLAR_ITEMS = new Set([
  'accounts_receivable',
  'accounts_payable',
  'inventory',
  'content_assets',
  'total_debt',
  'cash_and_equivalents',
  'deferred_revenue',
]);

/** True when a feature is a currency-scale line item (known name, or |value| ≥ 1e6). */
export function isDollarItem(feature: string, value: number | null = null): boolean {
  if (DOLLAR_ITEMS.has(feature)) return true;
  return value !== null && Number.isFinite(value) && Math.abs(value) >= 1e6;
}

/** True when the feature NAME implies a percent-like value (*_yoy, *_growth, *_margin). */
export function isPercentFeature(feature: string): boolean {
  return /(?:^|_)(?:yoy|growth|margin)(?:$|_)/i.test(feature);
}

// ── number primitives ────────────────────────────────────────────────────────

/** Deterministic thousands grouping for an integer string ("1234567" -> "1,234,567"). */
function groupThousands(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Ratios/decimals to 3 significant figures, rendered plainly (no trailing-zero
 * padding, no scientific notation for the ranges we see). 0.9130305917222399 →
 * "0.913"; 2.1 → "2.1"; -0.5343633538029784 → "-0.534".
 */
export function formatRatio(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const rounded = Number(value.toPrecision(3));
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return String(rounded);
}

/**
 * Percent-like value (stored as a fraction) to 1 decimal: 0.055 → "5.5%",
 * -0.032 → "-3.2%".
 */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * Currency-scale value with the correct unit. B/T carry 2 decimals, M/K carry 1,
 * sub-thousand renders whole. Sign leads the '$': -45_200 → "-$45.2K".
 */
export function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const scaled = (n: number, unit: string, decimals: number): string => {
    const [int, frac] = n.toFixed(decimals).split('.');
    const body = frac ? `${groupThousands(int)}.${frac}` : groupThousands(int);
    return `${sign}$${body}${unit}`;
  };
  if (abs >= 1e12) return scaled(abs / 1e12, 'T', 2);
  if (abs >= 1e9) return scaled(abs / 1e9, 'B', 2);
  if (abs >= 1e6) return scaled(abs / 1e6, 'M', 1);
  if (abs >= 1e3) return scaled(abs / 1e3, 'K', 1);
  return `${sign}$${groupThousands(abs.toFixed(0))}`;
}

// ── missing-value labels ─────────────────────────────────────────────────────
// A null value is never rendered as "null" or "0" — it is labelled from the
// evidence item's own status so the analyst knows WHY it is blank.
const MISSING_TEXT: Record<string, string> = {
  period_not_filed: 'not filed',
  filing_not_found: 'not filed',
  feature_missing: 'unavailable',
  section_absent: 'unavailable',
};

export function missingLabel(status?: string): string {
  return (status && MISSING_TEXT[status]) || 'unavailable';
}

// ── dispatch ─────────────────────────────────────────────────────────────────

/**
 * The one entry point the UI calls for any evidence/driver value: routes by
 * feature name and magnitude (percent → currency → plain ratio), and renders a
 * null as a status-aware label ("not filed" / "unavailable"), never "0"/"null".
 */
export function formatFeatureValue(
  feature: string,
  value: number | null,
  status?: string,
): string {
  if (value === null || !Number.isFinite(value)) return missingLabel(status);
  if (isPercentFeature(feature)) return formatPercent(value);
  if (isDollarItem(feature, value)) return formatCurrency(value);
  return formatRatio(value);
}

// ── feature-name humanization ────────────────────────────────────────────────
// net_margin → "Net margin", ocf_to_net_income → "OCF to net income". Acronyms
// are upper-cased; the rest is lower-cased; the whole string is sentence-cased.
const ACRONYMS: Record<string, string> = {
  ocf: 'OCF',
  yoy: 'YoY',
  roe: 'ROE',
  roa: 'ROA',
  iqr: 'IQR',
  mda: 'MD&A',
  dsri: 'DSRI',
  gmi: 'GMI',
  aqi: 'AQI',
  sgi: 'SGI',
  depi: 'DEPI',
  sgai: 'SGAI',
  tata: 'TATA',
  lvgi: 'LVGI',
};

export function humanizeFeature(feature: string): string {
  if (!feature) return '';
  // Drop BigQuery-safe prefixes ("f_"/"z_") that leak from column names.
  const stripped = feature.replace(/^(?:f_|z_)/, '');
  const words = stripped.split('_').map((w) => {
    const lower = w.toLowerCase();
    return ACRONYMS[lower] ?? lower;
  });
  const joined = words.join(' ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}
