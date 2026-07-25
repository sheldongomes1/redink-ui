import { NextResponse } from 'next/server';
import { runQuery } from '@/lib/bigquery';
import type { InvestigationBranchRow } from '@/types/redink';

export const dynamic = 'force-dynamic';

// The pre-computed disambiguation-graph roots for one flagged filing:
// the N competing hypotheses the Agentic Investigator proposed (scoring-pipeline
// Step 10 → investigation_branches). Read-only; the live deep-dive per branch is
// the separate 5b service.
const QUERY = `
  SELECT
    ib.ticker,
    FORMAT_DATE('%Y-%m-%d', ib.report_date) AS report_date,
    ib.calendar_quarter, ib.conviction_tier,
    ib.branch_id, ib.hypothesis, ib.rationale, ib.predicate,
    ib.status, ib.model, ib.prompt_version
  FROM \`qqq-anomaly-lab.qqq_finance.investigation_branches\` ib
  WHERE ib.ticker = @ticker
    AND ib.calendar_quarter = @calendar_quarter
  ORDER BY ib.branch_id
`;

export async function GET(
  _req: Request,
  { params }: { params: { ticker: string; quarter: string } }
) {
  const { ticker, quarter } = params;

  if (!ticker || !quarter) {
    return NextResponse.json({ error: 'ticker and quarter are required' }, { status: 400 });
  }

  try {
    const rows = await runQuery<InvestigationBranchRow>(QUERY, {
      ticker: ticker.toUpperCase(),
      calendar_quarter: quarter,
    });
    // Empty is a valid state (only ALERT/FLAG filings have branches) — return [].
    return NextResponse.json({ data: rows });
  } catch (err) {
    console.error(`[/api/investigation/${ticker}/${quarter}] BQ query failed:`, err);
    return NextResponse.json(
      { error: 'Failed to load investigation branches' },
      { status: 500 }
    );
  }
}
