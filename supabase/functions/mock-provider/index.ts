// A stand-in for a paid third-party listings API. Fictional data only.
//
//   GET /mock-provider?updated_since=<ISO>&cursor=<opaque>&limit=<1..500>
//   Header: x-provider-key: <PROVIDER_API_KEY>
//
// Behaves like a real provider: API key, 300-800 ms latency, a rate limit of
// RATE_LIMIT_PER_MIN calls per minute (429 + Retry-After), and keyset
// pagination over (updated_at, id).
import { z } from 'npm:zod@3';
import { adminClient, safeEqual } from '../_shared/admin.ts';
import { corsHeaders, json } from '../_shared/cors.ts';

const RATE_LIMIT_PER_MIN = Number(Deno.env.get('PROVIDER_RATE_LIMIT_PER_MIN') ?? '30');
const API_KEY = Deno.env.get('PROVIDER_API_KEY') ?? 'demo-provider-key';

const Query = z.object({
  updated_since: z.string().datetime({ offset: true }).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

const Cursor = z.object({ u: z.string(), id: z.string() });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);

  if (!safeEqual(req.headers.get('x-provider-key') ?? '', API_KEY)) {
    return json({ error: 'invalid_api_key' }, 401);
  }

  const db = adminClient();
  const url = new URL(req.url);
  const parsed = Query.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return json({ error: 'invalid_query', issues: parsed.error.issues }, 400);
  const { updated_since, limit } = parsed.data;

  let cursor: z.infer<typeof Cursor> | undefined;
  if (parsed.data.cursor) {
    try {
      cursor = Cursor.parse(JSON.parse(atob(parsed.data.cursor)));
    } catch {
      return json({ error: 'invalid_cursor' }, 400);
    }
  }

  // Rate limit, counted in the database so it holds across function instances.
  const { data: recent, error: rlErr } = await db.rpc('provider_log_call', { p_endpoint: 'listings', p_limit: RATE_LIMIT_PER_MIN });
  if (rlErr) return json({ error: 'provider_unavailable' }, 503);
  if ((recent as number) >= RATE_LIMIT_PER_MIN) {
    return json({ error: 'rate_limited', limit_per_minute: RATE_LIMIT_PER_MIN }, 429, { 'Retry-After': '20' });
  }

  // Artificial latency, like a slow upstream.
  await sleep(300 + Math.random() * 500);

  let q = db
    .from('provider_listings')
    .select('external_id, payload, updated_at')
    .order('updated_at', { ascending: true })
    .order('external_id', { ascending: true })
    .limit(limit + 1);

  if (cursor) {
    q = q.or(`updated_at.gt."${cursor.u}",and(updated_at.eq."${cursor.u}",external_id.gt."${cursor.id}")`);
  } else if (updated_since) {
    q = q.gt('updated_at', updated_since);
  }

  const { data, error } = await q;
  if (error) return json({ error: 'provider_unavailable' }, 503);

  const hasMore = data.length > limit;
  const page = data.slice(0, limit);
  const last = page.at(-1);

  return json({
    data: page.map((r) => ({ ...r.payload, updated_at: r.updated_at })),
    next_cursor: hasMore && last ? btoa(JSON.stringify({ u: last.updated_at, id: last.external_id })) : null,
    count: page.length,
  }, 200, {
    'X-RateLimit-Limit': String(RATE_LIMIT_PER_MIN),
    'X-RateLimit-Remaining': String(Math.max(0, RATE_LIMIT_PER_MIN - (recent as number) - 1)),
  });
});
