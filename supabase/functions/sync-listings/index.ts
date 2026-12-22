// Incremental sync from the (mock) provider into public.listings.
//
// 1. Read the checkpoint (the newest provider updated_at we have seen).
// 2. Page through only the records changed since then.
// 3. Validate + normalize each record, upsert in batches.
// 4. Move the checkpoint forward, trigger saved-search notifications.
// 5. Log the run (rows fetched, API calls made, duration) in sync_runs.
//
// Callers: pg_cron (x-cron-secret header) or a signed-in admin ("Run sync now").
import { adminClient, safeEqual } from '../_shared/admin.ts';
import { corsHeaders, json } from '../_shared/cors.ts';
import { normalizeListing, ProviderListing } from '../_shared/normalize.ts';

const PAGE_SIZE = 500;
const MAX_CALLS_PER_RUN = 40;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function authorize(req: Request, db: ReturnType<typeof adminClient>): Promise<boolean> {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const given = req.headers.get('x-cron-secret');
  if (cronSecret && given && safeEqual(given, cronSecret)) return true;

  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token) return false;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return false;
  const { data: profile } = await db.from('profiles').select('role').eq('id', data.user.id).single();
  return profile?.role === 'admin';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const db = adminClient();
  if (!(await authorize(req, db))) return json({ error: 'forbidden' }, 403);

  // Only one run at a time. A run older than 10 minutes is treated as dead.
  const { data: running } = await db
    .from('sync_runs').select('id')
    .eq('status', 'running')
    .gt('started_at', new Date(Date.now() - 10 * 60_000).toISOString())
    .limit(1);
  if (running?.length) return json({ error: 'sync_already_running' }, 409);

  const started = performance.now();
  const { data: cp } = await db.from('sync_checkpoint').select('last_updated_at').eq('id', 1).single();
  const since: string = cp?.last_updated_at ?? '1970-01-01T00:00:00Z';

  const { data: run, error: runErr } = await db
    .from('sync_runs').insert({ checkpoint_from: since }).select('id').single();
  if (runErr || !run) return json({ error: 'could_not_start_run' }, 500);

  const providerUrl = Deno.env.get('PROVIDER_URL') ?? `${Deno.env.get('SUPABASE_URL')}/functions/v1/mock-provider`;
  const providerKey = Deno.env.get('PROVIDER_API_KEY') ?? 'demo-provider-key';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  let apiCalls = 0, rateLimited = 0, fetched = 0, upserted = 0, invalid = 0;
  let newest = since;
  let cursor: string | null = null;

  try {
    do {
      if (apiCalls >= MAX_CALLS_PER_RUN) break; // budget guard: the rest waits for the next run

      const url = new URL(providerUrl);
      url.searchParams.set('limit', String(PAGE_SIZE));
      if (cursor) url.searchParams.set('cursor', cursor);
      else url.searchParams.set('updated_since', since);

      apiCalls++;
      const res = await fetch(url, {
        headers: { 'x-provider-key': providerKey, Authorization: `Bearer ${anon}`, apikey: anon },
      });

      if (res.status === 429) {
        rateLimited++;
        const wait = Number(res.headers.get('Retry-After') ?? '20');
        if (rateLimited > 3) throw new Error('provider rate limit: giving up for this run');
        await sleep(Math.min(wait, 30) * 1000);
        continue; // same cursor, try again
      }
      if (!res.ok) throw new Error(`provider returned ${res.status}`);

      const body = await res.json() as { data: unknown[]; next_cursor: string | null };
      fetched += body.data.length;

      const rows = [];
      for (const item of body.data) {
        const parsed = ProviderListing.safeParse(item);
        if (!parsed.success) { invalid++; continue; }
        rows.push(normalizeListing(parsed.data));
        const u = (item as { updated_at: string }).updated_at;
        if (u > newest) newest = u;
      }

      if (rows.length) {
        const { error } = await db.from('listings').upsert(rows, { onConflict: 'id' });
        if (error) throw new Error(`upsert failed: ${error.message}`);
        upserted += rows.length;
      }

      cursor = body.next_cursor;
    } while (cursor);

    // Only move the checkpoint when every page was processed.
    if (!cursor && newest !== since) {
      await db.from('sync_checkpoint').update({ last_updated_at: newest }).eq('id', 1);
    }

    // Compare what changed with saved searches.
    let notifications = 0;
    if (upserted > 0) {
      const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/notify-saved-searches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': Deno.env.get('CRON_SECRET') ?? '',
          Authorization: `Bearer ${anon}`,
          apikey: anon,
        },
        body: JSON.stringify({ since }),
      });
      if (res.ok) notifications = (await res.json()).created ?? 0;
    }

    const duration = Math.round(performance.now() - started);
    await db.from('sync_runs').update({
      status: 'ok', finished_at: new Date().toISOString(), checkpoint_to: newest,
      api_calls: apiCalls, rate_limited: rateLimited, rows_fetched: fetched,
      rows_upserted: upserted, notifications, duration_ms: duration,
      error: invalid ? `${invalid} invalid records skipped` : null,
    }).eq('id', run.id);

    return json({ ok: true, api_calls: apiCalls, rows_fetched: fetched, rows_upserted: upserted, invalid, notifications, duration_ms: duration, partial: Boolean(cursor) });
  } catch (e) {
    const duration = Math.round(performance.now() - started);
    await db.from('sync_runs').update({
      status: 'error', finished_at: new Date().toISOString(), api_calls: apiCalls,
      rate_limited: rateLimited, rows_fetched: fetched, rows_upserted: upserted,
      duration_ms: duration, error: String(e instanceof Error ? e.message : e).slice(0, 500),
    }).eq('id', run.id);
    return json({ ok: false, error: 'sync_failed' }, 500);
  }
});
