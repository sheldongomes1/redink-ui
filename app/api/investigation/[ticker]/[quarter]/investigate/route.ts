import { NextResponse } from 'next/server';
import type { InvestigateRequestBody, InvestigationResult } from '@/types/redink';

export const dynamic = 'force-dynamic';

// 5b — live deep-dive proxy. Forwards one branch to the Python investigator
// service (scoring-pipeline service/investigator_api.py), which runs the full
// audited loop (generator + tools + grounding judge) on that branch's predicate
// and returns the terminal state + verdict + evidence DTO.
//
// Env vars (set in .env.local / Vercel):
//   INVESTIGATOR_SERVICE_URL — base URL of the Python service, e.g.
//     http://localhost:8080 (local uvicorn) or the Cloud Run URL.
//   INVESTIGATOR_API_TOKEN   — optional shared secret; must match the value set
//     on the Python service (sent as X-Api-Token).
//
// Deep-dives make real Opus+Sonnet calls. The proxy timeout MUST outlast the
// service's own wall-clock cap (run_branch max_seconds=240) or it guillotines
// investigations mid-flight (observed: 504 at 120s on a ~150s PANW run). Nested
// timers must be ordered: service cap (240) < proxy (250) < Cloud Run req (300).
// The Python service itself caps concurrency (429 when busy).
const TIMEOUT_MS = 250_000;

export async function POST(
  req: Request,
  { params }: { params: { ticker: string; quarter: string } }
) {
  const { ticker, quarter } = params;
  const serviceUrl = process.env.INVESTIGATOR_SERVICE_URL;

  if (!serviceUrl) {
    return NextResponse.json(
      { error: 'Live deep-dive not configured (INVESTIGATOR_SERVICE_URL is unset)' },
      { status: 503 }
    );
  }

  let body: InvestigateRequestBody;
  try {
    body = (await req.json()) as InvestigateRequestBody;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON' }, { status: 400 });
  }
  if (!body?.branch_id || !body?.predicate || !body?.report_date) {
    return NextResponse.json(
      { error: 'branch_id, predicate and report_date are required' },
      { status: 400 }
    );
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (process.env.INVESTIGATOR_API_TOKEN) {
      headers['X-Api-Token'] = process.env.INVESTIGATOR_API_TOKEN;
    }
    const upstream = await fetch(`${serviceUrl.replace(/\/$/, '')}/investigate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...body,
        ticker: (body.ticker || ticker).toUpperCase(),
        calendar_quarter: body.calendar_quarter ?? quarter,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });

    const json = await upstream.json();
    if (!upstream.ok) {
      const detail = typeof json?.detail === 'string' ? json.detail : 'Investigation failed';
      // 429 (investigator busy) passes through so the UI can say "try again shortly".
      return NextResponse.json({ error: detail }, { status: upstream.status });
    }
    return NextResponse.json({ data: json as InvestigationResult });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    console.error(`[/api/investigation/${ticker}/${quarter}/investigate] failed:`, err);
    return NextResponse.json(
      {
        error: timedOut
          ? 'Investigation timed out (deep-dives can take up to a minute — try again)'
          : 'Investigator service unreachable',
      },
      { status: timedOut ? 504 : 502 }
    );
  }
}
