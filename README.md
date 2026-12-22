# Parcel: Property Search

A property search app built on React 18, TypeScript, Vite, Tailwind, shadcn/ui and Supabase. It is a portfolio demo. Every listing, address and price is fictional, and no real data provider is called.

It shows how to keep search fast and API costs low when listing data comes from a paid third-party provider. Parcel syncs only changed records every 15 minutes, answers searches from indexed Postgres tables, and caches popular results for 60 seconds. A panel on screen shows the query time, the cache result and the provider calls saved.

Live demo: https://parcel-property-search.vercel.app

## What it does

- Search 5,000 listings by city (typo tolerant), keywords, price, beds, baths, property type and status, or by dragging the map and searching that area.
- Results load in pages using keyset pagination. Filters live in the URL, so any search can be shared.
- A Performance panel shows the query time, whether the result came from the cache, and the provider API calls saved today.
- The listing page has key facts, a price history chart, a mortgage calculator and a generated SVG placeholder in place of photos.
- Sign in with an email magic link. Signed-in users can save searches and turn on alerts. A notifications bell shows new matches and price drops.
- Admins get a dashboard with sync runs, provider API usage and user counts. Row Level Security enforces the role, not just the UI.
- Stripe test mode runs a Pro plan with unlimited saved searches. Without Stripe keys, the app shows "Demo mode: payments disabled" and everything else keeps working.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React app<br/>Vite + shadcn/ui]
  end

  subgraph Supabase
    Auth[Auth<br/>magic link]
    DB[(Postgres<br/>listings, indexes,<br/>search_cache, RLS)]
    RPC[[search_listings RPC]]
    Cron[pg_cron<br/>every 15 min]
    Sync[Edge Function<br/>sync-listings]
    Notify[Edge Function<br/>notify-saved-searches]
    Mock[Edge Function<br/>mock-provider]
    Checkout[Edge Functions<br/>create-checkout,<br/>stripe-webhook]
  end

  Stripe[(Stripe<br/>test mode)]

  UI -- sign in --> Auth
  UI -- search --> RPC --> DB
  UI -- saved searches,<br/>notifications --> DB
  Cron -- pg_net HTTP --> Sync
  Sync -- "only records changed since<br/>the checkpoint" --> Mock
  Sync -- upsert + log run --> DB
  Sync --> Notify --> DB
  UI --> Checkout <--> Stripe
  Checkout -- subscription --> DB
```

`mock-provider` stands in for a paid listings API. It requires an API key, adds 300 to 800 ms of latency, allows 30 calls a minute (returning `429` with `Retry-After` after that) and paginates over `(updated_at, id)`. Its raw records are deliberately messy (`"$425,000"`, `"1,850 sqft"`, status codes, `"lat,lng"` strings), so the sync job has real normalization to do.

## How sync and caching keep search fast and costs low

The browser never talks to the provider. Searches run against our own copy of the data in Postgres.

1. **Incremental sync.** Every 15 minutes, `pg_cron` calls `sync-listings`. The job reads the checkpoint (the newest provider `updated_at` it has seen) and asks only for records changed after it. It validates each record with zod, normalizes it, upserts in batches, then moves the checkpoint. If a run stops partway, the checkpoint stays put, so nothing is skipped.
2. **Indexes that match the queries.** The schema has btree indexes on price, beds, baths and status, composite indexes that match each sort order for keyset pagination, a GIN index on a weighted `tsvector` for keywords, a `pg_trgm` GIN index on city for typo tolerance, and a GiST index on `point(lng, lat)` for map-area search. The map search needs no PostGIS.
3. **Keyset pagination.** The client sends back the last row's sort value and id, and the next page is an index range scan. Page 50 costs the same as page 1.
4. **Search cache.** Results are stored in `search_cache` for 60 seconds, keyed by an md5 of the normalized filters. Equal searches (the same filters in any order, empty fields dropped) share one entry.

Measured on the local stack, from `sync_runs` and `search_log`:

| What | Provider calls | Rows | Time |
| --- | --- | --- | --- |
| First sync, empty database | 10 | 5,000 | 7.3 s |
| Incremental sync after one round of market activity | 1 | 71 | 0.7 s |
| Search from Postgres, average over 14 cache misses | 0 | | 13.1 ms |
| Search from the cache, average over 10 hits | 0 | | 0.5 ms |

In steady state the sync makes about one call every 15 minutes, which is 96 provider calls a day, however many people search. If every search went straight to the provider, each one would cost at least one call and wait 300 to 800 ms for it. The Performance panel and the admin dashboard show the live figures, and "API calls saved today" is today's searches minus today's provider calls.

## Row Level Security

RLS is on for every table in `public`. A table with RLS on and no policy is closed to the `anon` and `authenticated` roles, so only the service role (Edge Functions) and `SECURITY DEFINER` functions can use it. Roles are read from `profiles`, never from anything the client sends. Each policy is explained in [`supabase/migrations/20261222000003_rls.sql`](supabase/migrations/20261222000003_rls.sql).

| Table | Anonymous | Signed-in user | Admin | Written by |
| --- | --- | --- | --- | --- |
| `listings`, `price_history` | read | read | read | sync job only |
| `profiles` | none | own row | all rows | auth trigger; roles set with SQL |
| `saved_searches` | none | own rows: read, create (3 on Free, unlimited on Pro), update, delete | own rows | the user |
| `notifications` | none | own rows: read, change `read_at` only | own rows | notify job only |
| `subscriptions` | none | own row: read | all rows: read | Stripe webhook only |
| `sync_runs`, `sync_checkpoint`, `provider_api_calls`, `search_log` | none | none | read | sync job, search RPC |
| `provider_listings`, `search_cache` | none | none | none | mock provider, search RPC |

The free-plan limit is part of the insert policy, so a direct API call cannot get around it. `tests/rls.test.ts` checks these rules with two real users: someone else's searches can't be read or changed, the plan limit holds, users can't make themselves admin or grant themselves Pro, admin tables return nothing to normal users, and listings can't be written from the client.

## Run it locally

You need Node 20+, Docker and the Supabase CLI (installed as a dev dependency).

```bash
npm install
npx supabase start                         # Postgres, Auth, Edge runtime, Mailpit
cp supabase/functions/.env.example supabase/functions/.env
# set CRON_SECRET in that file to a long random string
npx supabase functions serve --env-file supabase/functions/.env   # keep running

# in another terminal
npx supabase status -o env                 # copy API_URL and ANON_KEY
cp .env.example .env.local                 # paste them as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
npm run seed                               # first sync, one round of market activity, second sync
npm run dev                                # http://127.0.0.1:5173
```

Magic-link emails land in Mailpit at http://127.0.0.1:54324. To make yourself an admin, sign in once and then run:

```bash
ADMIN_EMAIL=you@example.com npm run seed
```

Tests:

```bash
npm test            # filter, URL and mortgage logic (Vitest)
npm run test:rls    # RLS policies with two test users, against the local stack
npm run typecheck
```

## Deploy

The frontend goes on Vercel (free plan) and the backend on a free Supabase project.

1. **Supabase project.** Create a project, then link and push the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
2. **Edge Functions.** Set the secrets and deploy:
   ```bash
   npx supabase secrets set CRON_SECRET=<long random string> PROVIDER_API_KEY=<any string> SITE_URL=https://<your-app>.vercel.app
   npx supabase functions deploy
   ```
3. **Schedule.** In the SQL editor, store the two values `pg_cron` needs in Vault:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret('<the same CRON_SECRET>', 'cron_secret');
   ```
   The cron jobs are created by the migrations. Run the first sync now rather than waiting 15 minutes:
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co CRON_SECRET=<secret> DATABASE_URL=<connection string> npm run seed
   ```
4. **Auth.** Under Authentication, URL Configuration, set the Site URL to the Vercel address and add it to the redirect URLs. The built-in email sender is rate limited, which is enough for a demo.
5. **Vercel.** Import the GitHub repository and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The build command is `npm run build`, the output directory is `dist`, and `vercel.json` rewrites every route to `index.html`.
6. **Stripe (optional, test mode only).** Create a product with a monthly price in test mode, add a webhook endpoint at `https://<ref>.supabase.co/functions/v1/stripe-webhook` for `checkout.session.completed` and `customer.subscription.*`, then run:
   ```bash
   npx supabase secrets set STRIPE_SECRET_KEY=sk_test_... STRIPE_PRICE_ID=price_... STRIPE_WEBHOOK_SECRET=whsec_...
   ```
   The functions refuse any key that does not start with `sk_test_`.

## Project layout

```
src/
  pages/          Search, Listing, Dashboard (saved searches or admin), Account, Login
  components/     filter panel, results list, map, performance panel, charts, shadcn/ui primitives
  lib/            zod schemas for filters, the API layer, the mortgage maths
supabase/
  migrations/     schema, indexes, RLS, search RPC, mock provider data, notifications, cron
  functions/      mock-provider, sync-listings, notify-saved-searches, create-checkout, stripe-webhook
tests/            RLS tests
scripts/          seed and test helpers
```

## Not included

- Email delivery for alerts is stubbed. `notify-saved-searches` records what it would send and has a `TODO(email)` where a provider such as Resend would go.
- Listing photos are generated SVG placeholders. No stock photography is used.
- Map tiles come from OpenStreetMap under its tile usage policy. A production app would use a paid tile provider.

Portfolio demo with fictional data.
