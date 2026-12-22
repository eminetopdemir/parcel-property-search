// Compares listings changed since `since` with every saved search that has
// "notify me" on, and writes rows to public.notifications. The matching runs
// in SQL (notify_saved_search_matches) so it uses the same filter logic as
// search_listings.
import { z } from 'npm:zod@3';
import { adminClient, safeEqual } from '../_shared/admin.ts';
import { corsHeaders, json } from '../_shared/cors.ts';

const Body = z.object({ since: z.string().datetime({ offset: true }) });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || !safeEqual(req.headers.get('x-cron-secret') ?? '', secret)) {
    return json({ error: 'forbidden' }, 403);
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);

  const db = adminClient();
  const { data: created, error } = await db.rpc('notify_saved_search_matches', { since: parsed.data.since });
  if (error) return json({ error: 'match_failed' }, 500);

  // Email delivery is stubbed.
  // TODO(email): send a digest per user with Resend/Postmark, then set
  // notifications.emailed_at. Until then we only record what would be sent.
  const { data: pending } = await db
    .from('notifications').select('id, user_id')
    .is('emailed_at', null).gte('created_at', new Date(Date.now() - 60 * 60_000).toISOString());
  const users = new Set((pending ?? []).map((n) => n.user_id));
  console.log(`[notify] ${created} new notifications; email stub would notify ${users.size} users`);

  return json({ created, email: { status: 'stubbed', would_notify_users: users.size } });
});
