// Starts a Stripe Checkout session (TEST MODE) for the Pro plan.
//
// POST { action: "status" }   -> { enabled: boolean }  (no auth needed)
// POST { action: "checkout" } -> { url }                (signed-in user)
//
// With no STRIPE_SECRET_KEY / STRIPE_PRICE_ID set, payments are disabled and
// the app shows "Demo mode: payments disabled". Live keys are refused.
import Stripe from 'npm:stripe@17';
import { z } from 'npm:zod@3';
import { adminClient } from '../_shared/admin.ts';
import { corsHeaders, json } from '../_shared/cors.ts';

const Body = z.object({ action: z.enum(['status', 'checkout']) });

const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const priceId = Deno.env.get('STRIPE_PRICE_ID') ?? '';
const siteUrl = Deno.env.get('SITE_URL') ?? 'http://127.0.0.1:5173';
const enabled = key.startsWith('sk_test_') && priceId.startsWith('price_');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'invalid_body' }, 400);
  if (parsed.data.action === 'status') return json({ enabled });
  if (!enabled) return json({ error: 'payments_disabled' }, 503);

  const db = adminClient();
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const { data: auth } = await db.auth.getUser(token);
  if (!auth.user) return json({ error: 'unauthorized' }, 401);

  const stripe = new Stripe(key);
  const { data: sub } = await db.from('subscriptions').select('stripe_customer_id').eq('user_id', auth.user.id).maybeSingle();

  let customer = sub?.stripe_customer_id ?? undefined;
  if (!customer) {
    const c = await stripe.customers.create({ email: auth.user.email, metadata: { user_id: auth.user.id } });
    customer = c.id;
    await db.from('subscriptions').upsert({ user_id: auth.user.id, stripe_customer_id: customer, updated_at: new Date().toISOString() });
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: auth.user.id,
    subscription_data: { metadata: { user_id: auth.user.id } },
    success_url: `${siteUrl}/account?checkout=success`,
    cancel_url: `${siteUrl}/account?checkout=cancelled`,
  });

  return json({ url: session.url });
});
