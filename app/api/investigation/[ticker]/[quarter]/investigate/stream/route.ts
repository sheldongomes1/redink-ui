import { NextResponse } from 'next/server';
import type { InvestigateRequestBody } from '@/types/redink';

export const dynamic = 'force-dynamic';

// 5b — STREAMING deep-dive proxy (sibling of ../route.ts, which stays as the
// non-streaming fallback). EventSource can't POST or set headers, so the client
// uses fetch + ReadableStream; this route does the server-to-server POST to the
// Python service's /investigate/stream (adding X-Api-Token) and pipes the SSE
// body straight back untouched.
//
// Nested-timeout ordering (same discipline as the sibling route): the service's
// wall-clock cap (run_branch max_seconds=240) < this proxy's 250s < Cloud Run's
// 300s request timeout. AbortSignal.timeout() bounds the WHOLE stream read, so
// a wedged upstream can't hold the pipe open forever; the service's 10s SSE
// heartbeats keep intermediaries from calling a quiet investigation dead.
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
    const upstream = await fetch(`${serviceUrl.replace(/\/$/, '')}/investigate/stream`, {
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

    if (!upstream.ok || !upstream.body) {
      // Pre-stream rejections (401/422/429/503) arrive as FastAPI JSON — surface
      // them as the same {error} shape the non-streaming route returns, so the
      // client can decide to fall back or report.
      let detail = 'Investigation failed';
      try {
        const json = await upstream.json();
        if (typeof json?.detail === 'string') detail = json.detail;
      } catch {
        // non-JSON error body — keep the generic message
      }
      return NextResponse.json({ error: detail }, { status: upstream.ok ? 502 : upstream.status });
    }

    // Pipe the SSE body through verbatim — no buffering, no re-framing.
    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    console.error(`[/api/investigation/${ticker}/${quarter}/investigate/stream] failed:`, err);
    return NextResponse.json(
      {
        error: timedOut
          ? 'Investigation timed out (deep-dives can take a few minutes — try again)'
          : 'Investigator service unreachable',
      },
      { status: timedOut ? 504 : 502 }
    );
  }
}
