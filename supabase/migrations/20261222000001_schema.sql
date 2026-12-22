-- Parcel: core schema.
-- Everything here is fictional demo data. No real provider is involved.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  role        text not null default 'user' check (role in ('user', 'admin')),
  created_at  timestamptz not null default now()
);

-- Create a profile row for every new auth user.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- The fake "third-party provider". It owns its own table and is only reachable
-- through the mock-provider Edge Function, like a paid API would be.
-- ---------------------------------------------------------------------------
create table public.provider_listings (
  external_id  text primary key,
  payload      jsonb not null,           -- raw, un-normalized provider record
  updated_at   timestamptz not null default now()
);

create table public.provider_api_calls (
  id          bigint generated always as identity primary key,
  called_at   timestamptz not null default now(),
  endpoint    text not null,
  status      int not null
);

-- ---------------------------------------------------------------------------
-- Our normalized copy of the provider data
-- ---------------------------------------------------------------------------
create table public.listings (
  id            text primary key,          -- provider external_id
  address       text not null,
  city          text not null,
  state         char(2) not null,
  zip           char(5) not null,
  lat           double precision not null,
  lng           double precision not null,
  price         integer not null check (price > 0),
  beds          smallint not null check (beds >= 0),
  baths         numeric(3, 1) not null check (baths >= 0),
  sqft          integer not null check (sqft > 0),
  property_type text not null check (property_type in ('house', 'condo', 'townhouse', 'multi_family', 'land')),
  status        text not null check (status in ('active', 'pending', 'sold')),
  description   text not null default '',
  listed_at     timestamptz not null,
  provider_updated_at timestamptz not null,
  synced_at     timestamptz not null default now(),
  search_tsv    tsvector generated always as (
    setweight(to_tsvector('english', coalesce(address, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(city, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B')
  ) stored
);

create table public.price_history (
  id          bigint generated always as identity primary key,
  listing_id  text not null references public.listings (id) on delete cascade,
  price       integer not null,
  changed_at  timestamptz not null default now()
);

-- Record every price change (and the first price) automatically.
create function public.track_price_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.price is distinct from old.price then
    insert into public.price_history (listing_id, price, changed_at)
    values (new.id, new.price, new.provider_updated_at);
  end if;
  return new;
end;
$$;

create trigger listings_price_history
  after insert or update of price on public.listings
  for each row execute function public.track_price_change();

-- ---------------------------------------------------------------------------
-- Sync bookkeeping
-- ---------------------------------------------------------------------------
create table public.sync_checkpoint (
  id               smallint primary key default 1 check (id = 1),
  last_updated_at  timestamptz not null default 'epoch'
);
insert into public.sync_checkpoint (id) values (1);

create table public.sync_runs (
  id               bigint generated always as identity primary key,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'running' check (status in ('running', 'ok', 'error')),
  checkpoint_from  timestamptz,
  checkpoint_to    timestamptz,
  api_calls        int not null default 0,
  rate_limited     int not null default 0,
  rows_fetched     int not null default 0,
  rows_upserted    int not null default 0,
  notifications    int not null default 0,
  duration_ms      int,
  error            text
);

-- ---------------------------------------------------------------------------
-- Search cache + log (written only by the search RPC)
-- ---------------------------------------------------------------------------
create table public.search_cache (
  key         text primary key,              -- md5 of the normalized filters
  filters     jsonb not null,
  result      jsonb not null,
  hits        int not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table public.search_log (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  cache_hit   boolean not null,
  query_ms    numeric(10, 2) not null
);

-- ---------------------------------------------------------------------------
-- User features
-- ---------------------------------------------------------------------------
create table public.saved_searches (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name              text not null check (char_length(name) between 1 and 80),
  filters           jsonb not null,
  notify            boolean not null default true,
  created_at        timestamptz not null default now(),
  last_checked_at   timestamptz not null default now()
);

create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  saved_search_id  uuid references public.saved_searches (id) on delete cascade,
  listing_id       text references public.listings (id) on delete cascade,
  kind             text not null check (kind in ('new_match', 'price_drop', 'status_change')),
  title            text not null,
  body             text not null default '',
  read_at          timestamptz,
  emailed_at       timestamptz,
  listing_version  timestamptz,               -- provider_updated_at that triggered it
  created_at       timestamptz not null default now(),
  -- one notification per search, listing, kind and listing version
  unique (saved_search_id, listing_id, kind, listing_version)
);

create table public.subscriptions (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  plan                    text not null default 'free' check (plan in ('free', 'pro')),
  status                  text not null default 'inactive',
  stripe_customer_id      text,
  stripe_subscription_id  text,
  current_period_end      timestamptz,
  updated_at              timestamptz not null default now()
);
