// Stripe webhook (TEST MODE). Verifies the signature, then mirrors the
// subscription into public.subscriptions. This is the only writer of that
// table, which is why RLS gives clients read access only.
import Stripe from 'npm:stripe@17';
import { adminClient } from '../_shared/admin.ts';
import { json } from '../_shared/cors.ts';

const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const whsec = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';

async function upsertFromSubscription(db: ReturnType<typeof adminClient>, sub: Stripe.Subscription) {
  const userId = sub.metadata.user_id;
  if (!userId) return;
  const active = sub.status === 'active' || sub.status === 'trialing';
  const periodEnd = sub.items.data[0]?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end;
  await db.from('subscriptions').upsert({
    user_id: userId,
    plan: active ? 'pro' : 'free',
    status: sub.status,
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!key.startsWith('sk_test_') || !whsec) return json({ error: 'payments_disabled' }, 503);

  const stripe = new Stripe(key);
  const signature = req.headers.get('stripe-signature') ?? '';
  const raw = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(raw, signature, whsec, undefined, Stripe.createSubtleCryptoProvider());
  } catch {
    return json({ error: 'invalid_signature' }, 400);
  }

  const db = adminClient();
  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.subscription) {
        const sub = await stripe.subscriptions.retrieve(String(s.subscription));
        await upsertFromSubscription(db, sub);
      }
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await upsertFromSubscription(db, event.data.object as Stripe.Subscription);
      break;
  }
  return json({ received: true });
});
