#!/usr/bin/env bash
# Seed: the 5,000 fictional provider records are created by the migrations.
# This script fills our own `listings` table the honest way, by running the
# incremental sync once, then optionally simulates a round of market activity
# and syncs again so there is price history and a notification to look at.
#
#   SUPABASE_URL=http://127.0.0.1:54321 CRON_SECRET=... bash scripts/seed.sh
#   ADMIN_EMAIL=you@example.com DATABASE_URL=postgres://... bash scripts/seed.sh   # also promotes an admin
set -euo pipefail
: "${SUPABASE_URL:=http://127.0.0.1:54321}"
: "${CRON_SECRET:=$(grep -s '^CRON_SECRET=' supabase/functions/.env | cut -d= -f2)}"
: "${DATABASE_URL:=postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

sync() { curl -sS -X POST "$SUPABASE_URL/functions/v1/sync-listings" -H "x-cron-secret: $CRON_SECRET" -H 'Content-Type: application/json' -d '{}'; echo; }

echo "First sync (full, checkpoint at epoch):"; sync
echo "Simulating market activity:"; psql "$DATABASE_URL" -At -c "select public.provider_simulate_activity()"
echo "Incremental sync:"; sync

if [ -n "${ADMIN_EMAIL:-}" ]; then
  psql "$DATABASE_URL" -At -c "update public.profiles set role = 'admin' where email = '$(printf %s "$ADMIN_EMAIL" | sed "s/'/''/g")' returning email, role"
fi
