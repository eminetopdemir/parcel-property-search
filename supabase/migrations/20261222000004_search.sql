-- Search: normalized filters, keyset pagination, short-TTL result cache.

-- ---------------------------------------------------------------------------
-- normalize_filters: keeps only known keys, clamps values and drops empties,
-- so equivalent searches produce the same cache key.
-- Note: greatest()/least() ignore NULLs, so every optional key is guarded
-- with CASE; otherwise a missing max_price would become 0.
-- ---------------------------------------------------------------------------
create function public.normalize_filters(f jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'q',         nullif(btrim(lower(f->>'q')), ''),
    'city',      nullif(btrim(lower(f->>'city')), ''),
    'state',     nullif(upper(btrim(f->>'state')), ''),
    'min_price', case when f ? 'min_price' then greatest(0, (f->>'min_price')::int) end,
    'max_price', case when f ? 'max_price' then greatest(0, (f->>'max_price')::int) end,
    'min_beds',  case when coalesce((f->>'min_beds')::int, 0) > 0 then least(10, (f->>'min_beds')::int) end,
    'min_baths', case when coalesce((f->>'min_baths')::numeric, 0) > 0 then least(10, (f->>'min_baths')::numeric) end,
    'types',     case when jsonb_typeof(f->'types') = 'array' and jsonb_array_length(f->'types') > 0
                      then (select jsonb_agg(t order by t) from jsonb_array_elements_text(f->'types') t) end,
    'status',    coalesce(nullif(f->>'status', ''), 'active'),
    'bbox',      case when jsonb_typeof(f->'bbox') = 'object' then f->'bbox' end,
    'sort',      coalesce(nullif(f->>'sort', ''), 'newest'),
    'limit',     least(50, greatest(1, coalesce((f->>'limit')::int, 24))),
    'cursor',    case when jsonb_typeof(f->'cursor') = 'object' then f->'cursor' end
  ));
$$;

-- ---------------------------------------------------------------------------
-- search_listings: the main RPC.
--   * Builds only the predicates that are actually set (dynamic SQL), so the
--     planner can pick the matching index for each search.
--   * Keyset pagination: the client sends back the last row's sort value and
--     id as `cursor`. No OFFSET, so page 50 costs the same as page 1.
--   * Results are cached for 60 s under md5(normalized filters).
-- SECURITY DEFINER because it writes search_cache/search_log, which clients
-- cannot touch directly. It only ever reads public listing columns.
-- ---------------------------------------------------------------------------
create function public.search_listings(filters jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  f        jsonb := public.normalize_filters(coalesce(filters, '{}'));
  k        text  := md5(f::text);
  t0       timestamptz := clock_timestamp();
  cached   jsonb;
  sql      text;
  where_   text[] := array[]::text[];
  order_   text;
  lim      int := (f->>'limit')::int;
  rows_    jsonb;
  next_    jsonb;
  ms       numeric;
  sort_    text := f->>'sort';
begin
  if sort_ not in ('newest', 'price_asc', 'price_desc') then
    raise exception 'invalid sort %', sort_ using errcode = '22023';
  end if;
  if (f->>'status') not in ('active', 'pending', 'sold', 'any') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  -- 1. cache
  update search_cache set hits = hits + 1
   where key = k and expires_at > now()
  returning result into cached;

  if cached is not null then
    ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 2);
    insert into search_log (cache_hit, query_ms) values (true, ms);
    return cached || jsonb_build_object('cache_hit', true, 'query_ms', ms);
  end if;

  -- 2. predicates (values are passed with USING $1 = f, never concatenated)
  if f->>'status' <> 'any' then where_ := array_append(where_, 'status = ($1->>''status'')'); end if;
  if f ? 'q'         then where_ := array_append(where_, 'search_tsv @@ websearch_to_tsquery(''english'', $1->>''q'')'); end if;
  if f ? 'city'      then where_ := array_append(where_, '(lower(city) % ($1->>''city'') or lower(city) like ($1->>''city'') || ''%'')'); end if;
  if f ? 'state'     then where_ := array_append(where_, 'state = ($1->>''state'')'); end if;
  if f ? 'min_price' then where_ := array_append(where_, 'price >= ($1->>''min_price'')::int'); end if;
  if f ? 'max_price' then where_ := array_append(where_, 'price <= ($1->>''max_price'')::int'); end if;
  if f ? 'min_beds'  then where_ := array_append(where_, 'beds >= ($1->>''min_beds'')::int'); end if;
  if f ? 'min_baths' then where_ := array_append(where_, 'baths >= ($1->>''min_baths'')::numeric'); end if;
  if f ? 'types'     then where_ := array_append(where_, 'property_type in (select jsonb_array_elements_text($1->''types''))'); end if;
  if f ? 'bbox' then
    where_ := array_append(where_, 'point(lng, lat) <@ box(point(($1->''bbox''->>''west'')::float8, ($1->''bbox''->>''south'')::float8), point(($1->''bbox''->>''east'')::float8, ($1->''bbox''->>''north'')::float8))');
  end if;

  -- 3. keyset cursor + order
  if sort_ = 'price_asc' then
    order_ := 'price asc, id asc';
    if f ? 'cursor' then where_ := array_append(where_, '(price, id) > ((($1->''cursor''->>''v''))::int, $1->''cursor''->>''id'')'); end if;
  elsif sort_ = 'price_desc' then
    order_ := 'price desc, id desc';
    if f ? 'cursor' then where_ := array_append(where_, '(price, id) < ((($1->''cursor''->>''v''))::int, $1->''cursor''->>''id'')'); end if;
  else
    order_ := 'listed_at desc, id desc';
    if f ? 'cursor' then where_ := array_append(where_, '(listed_at, id) < ((($1->''cursor''->>''v''))::timestamptz, $1->''cursor''->>''id'')'); end if;
  end if;

  sql := format(
    'select coalesce(jsonb_agg(to_jsonb(r) order by rn), ''[]'') from (
       select row_number() over (order by %s) as rn, id, address, city, state, zip, lat, lng, price, beds, baths,
              sqft, property_type, status, listed_at
         from listings %s
        order by %s
        limit %s) r',
    order_,
    case when cardinality(where_) > 0 then 'where ' || array_to_string(where_, ' and ') else '' end,
    order_,
    lim + 1);

  execute sql into rows_ using f;

  -- one extra row tells us whether there is a next page
  if jsonb_array_length(rows_) > lim then
    rows_ := rows_ - lim;
    next_ := jsonb_build_object(
      'v',  case when sort_ = 'newest' then rows_->(lim - 1)->>'listed_at' else rows_->(lim - 1)->>'price' end,
      'id', rows_->(lim - 1)->>'id');
  end if;

  ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 2);

  cached := jsonb_build_object('rows', rows_, 'next_cursor', next_, 'filters', f);
  insert into search_cache (key, filters, result, expires_at)
  values (k, f, cached, now() + interval '60 seconds')
  on conflict (key) do update
    set result = excluded.result, filters = excluded.filters,
        created_at = now(), expires_at = excluded.expires_at;

  insert into search_log (cache_hit, query_ms) values (false, ms);
  return cached || jsonb_build_object('cache_hit', false, 'query_ms', ms);
end;
$$;

revoke all on function public.search_listings(jsonb) from public;
grant execute on function public.search_listings(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- listing_matches: the same filter logic as search, for one row.
-- Used by the notification matcher; kept next to search_listings so the two
-- stay in step.
-- ---------------------------------------------------------------------------
create function public.listing_matches(l public.listings, filters jsonb)
returns boolean
language sql
stable
set search_path = public, extensions
as $$
  select
        ((s.nf->>'status') = 'any' or l.status = s.nf->>'status')
    and (not s.nf ? 'q'         or l.search_tsv @@ websearch_to_tsquery('english', s.nf->>'q'))
    and (not s.nf ? 'city'      or lower(l.city) % (s.nf->>'city') or lower(l.city) like (s.nf->>'city') || '%')
    and (not s.nf ? 'state'     or l.state = s.nf->>'state')
    and (not s.nf ? 'min_price' or l.price >= (s.nf->>'min_price')::int)
    and (not s.nf ? 'max_price' or l.price <= (s.nf->>'max_price')::int)
    and (not s.nf ? 'min_beds'  or l.beds  >= (s.nf->>'min_beds')::int)
    and (not s.nf ? 'min_baths' or l.baths >= (s.nf->>'min_baths')::numeric)
    and (not s.nf ? 'types'     or l.property_type in (select jsonb_array_elements_text(s.nf->'types')))
    and (not s.nf ? 'bbox'      or point(l.lng, l.lat) <@ box(
          point((s.nf->'bbox'->>'west')::float8, (s.nf->'bbox'->>'south')::float8),
          point((s.nf->'bbox'->>'east')::float8, (s.nf->'bbox'->>'north')::float8)))
  from (select public.normalize_filters(filters) as nf) s;
$$;

-- ---------------------------------------------------------------------------
-- performance_stats: numbers for the on-screen Performance panel.
-- "API calls saved" = searches answered from our own database today minus
-- the provider calls the sync job actually made today. Without the sync +
-- cache, every one of those searches would have been at least one paid call.
-- Aggregates only, so it is safe to expose to anonymous visitors.
-- ---------------------------------------------------------------------------
create function public.performance_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select count(*)                                   as searches,
           count(*) filter (where cache_hit)          as cache_hits,
           coalesce(round(avg(query_ms) filter (where not cache_hit), 2), 0) as avg_db_ms,
           coalesce(round(avg(query_ms) filter (where cache_hit), 2), 0)     as avg_cache_ms
      from public.search_log
     where created_at >= date_trunc('day', now())
  ), r as (
    select count(*)                         as runs,
           coalesce(sum(api_calls), 0)      as api_calls,
           coalesce(sum(rows_upserted), 0)  as rows_upserted,
           max(finished_at)                 as last_sync
      from public.sync_runs
     where started_at >= date_trunc('day', now()) and status = 'ok'
  )
  select jsonb_build_object(
    'searches_today',        s.searches,
    'cache_hits_today',      s.cache_hits,
    'avg_db_ms',             s.avg_db_ms,
    'avg_cache_ms',          s.avg_cache_ms,
    'sync_runs_today',       r.runs,
    'provider_calls_today',  r.api_calls,
    'rows_synced_today',     r.rows_upserted,
    'last_sync',             r.last_sync,
    'api_calls_saved_today', greatest(s.searches - r.api_calls, 0),
    'listings_total',        (select count(*) from public.listings)
  )
  from s, r;
$$;

revoke all on function public.performance_stats() from public;
grant execute on function public.performance_stats() to anon, authenticated;
