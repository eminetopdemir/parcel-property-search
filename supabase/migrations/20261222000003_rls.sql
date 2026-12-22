-- Row Level Security for every table.
--
-- Principles
--   * RLS is ON for every table in the public schema, including internal ones.
--     A table with RLS on and no policy is closed to anon/authenticated and
--     only reachable by the service role (Edge Functions) or SECURITY DEFINER
--     functions. That is how the provider, cache and checkpoint tables work.
--   * Roles are read from public.profiles, never from client-supplied JWT
--     claims, and a user can never change their own role.
--   * The UI hides admin screens, but that is cosmetic: the policies below are
--     what actually stops a normal user from reading admin data.

-- ---------------------------------------------------------------------------
-- Helpers. SECURITY DEFINER so they can read profiles/subscriptions without
-- recursing into the policies that call them.
-- ---------------------------------------------------------------------------
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create function public.is_pro(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions
    where user_id = uid and plan = 'pro' and status in ('active', 'trialing')
  );
$$;

-- Free plan: 3 saved searches. Pro: unlimited.
create function public.can_create_saved_search(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_pro(uid)
      or (select count(*) from public.saved_searches where user_id = uid) < 3;
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_pro(uuid) from public;
revoke all on function public.can_create_saved_search(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_pro(uuid) to authenticated;
grant execute on function public.can_create_saved_search(uuid) to authenticated;

alter table public.profiles            enable row level security;
alter table public.provider_listings   enable row level security;
alter table public.provider_api_calls  enable row level security;
alter table public.listings            enable row level security;
alter table public.price_history       enable row level security;
alter table public.sync_checkpoint     enable row level security;
alter table public.sync_runs           enable row level security;
alter table public.search_cache        enable row level security;
alter table public.search_log          enable row level security;
alter table public.saved_searches      enable row level security;
alter table public.notifications       enable row level security;
alter table public.subscriptions       enable row level security;

-- profiles ------------------------------------------------------------------
-- A user reads their own profile. Admins read every profile (user counts).
create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: admins read all"
  on public.profiles for select to authenticated
  using ((select public.is_admin()));

-- No UPDATE/INSERT/DELETE policy: profiles are created by the auth trigger
-- and roles are granted with SQL by an operator. A user cannot promote
-- themselves to admin, because there is no policy that allows the write.

-- listings / price_history ----------------------------------------------------
-- Listings are public marketing data: anyone, signed in or not, can read.
-- Writes come only from the sync function (service role).
create policy "listings: public read"
  on public.listings for select to anon, authenticated
  using (true);

create policy "price_history: public read"
  on public.price_history for select to anon, authenticated
  using (true);

-- sync_runs / sync_checkpoint / provider_api_calls / search_log -------------
-- Operational data. Only admins can read it; nobody writes from the client.
create policy "sync_runs: admins read"
  on public.sync_runs for select to authenticated
  using ((select public.is_admin()));

create policy "sync_checkpoint: admins read"
  on public.sync_checkpoint for select to authenticated
  using ((select public.is_admin()));

create policy "provider_api_calls: admins read"
  on public.provider_api_calls for select to authenticated
  using ((select public.is_admin()));

create policy "search_log: admins read"
  on public.search_log for select to authenticated
  using ((select public.is_admin()));

-- provider_listings, search_cache: no policies at all. Closed to clients.

-- saved_searches --------------------------------------------------------------
-- Each user sees and edits only their own rows.
create policy "saved_searches: read own"
  on public.saved_searches for select to authenticated
  using (user_id = (select auth.uid()));

-- Insert: must be your own row, and the plan limit is enforced here in the
-- database, so calling the API directly cannot bypass the free-plan cap.
create policy "saved_searches: insert own within plan limit"
  on public.saved_searches for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.can_create_saved_search((select auth.uid()))
  );

create policy "saved_searches: update own"
  on public.saved_searches for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "saved_searches: delete own"
  on public.saved_searches for delete to authenticated
  using (user_id = (select auth.uid()));

-- notifications ---------------------------------------------------------------
-- Users read and mark-as-read their own notifications. Rows are created by
-- the notify function (service role), never by the client.
create policy "notifications: read own"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications: update own"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Only the read_at column may be changed by the client.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- subscriptions ---------------------------------------------------------------
-- Users read their own plan; admins read all. Only the Stripe webhook
-- (service role) writes, so nobody can grant themselves Pro.
create policy "subscriptions: read own"
  on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

create policy "subscriptions: admins read all"
  on public.subscriptions for select to authenticated
  using ((select public.is_admin()));
