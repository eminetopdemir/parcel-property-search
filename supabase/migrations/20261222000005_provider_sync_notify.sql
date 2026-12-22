-- The mock provider's data, its simulated market activity, the notification
-- matcher, and the pg_cron schedule.

-- ---------------------------------------------------------------------------
-- Deterministic pseudo-random numbers, so the fake data is stable.
-- ---------------------------------------------------------------------------
create function public.provider_rand(n bigint, salt text)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select ((('x' || substr(md5(n::text || ':' || salt), 1, 8))::bit(32)::bigint) & 2147483647)::double precision / 2147483648.0;
$$;

-- Builds one raw provider record. The format is deliberately messy
-- (prices as "$425,000", "1,850 sqft", status codes, "lat,lng" strings)
-- so the sync job has real normalization work to do.
create function public.provider_make_listing(n bigint, modified timestamptz)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  cities constant text[][] := array[
    ['Austin','tx','30.2672','-97.7431','1.00','787'], ['Denver','co','39.7392','-104.9903','1.10','802'],
    ['Phoenix','az','33.4484','-112.0740','0.85','850'], ['Seattle','wa','47.6062','-122.3321','1.50','981'],
    ['Portland','or','45.5152','-122.6784','1.10','972'], ['Nashville','tn','36.1627','-86.7816','0.95','372'],
    ['Raleigh','nc','35.7796','-78.6382','0.90','276'], ['Charlotte','nc','35.2271','-80.8431','0.85','282'],
    ['Atlanta','ga','33.7490','-84.3880','0.90','303'], ['Tampa','fl','27.9506','-82.4572','0.95','336'],
    ['Orlando','fl','28.5383','-81.3792','0.90','328'], ['Miami','fl','25.7617','-80.1918','1.30','331'],
    ['Boston','ma','42.3601','-71.0589','1.60','021'], ['Chicago','il','41.8781','-87.6298','0.95','606'],
    ['Minneapolis','mn','44.9778','-93.2650','0.85','554'], ['Kansas City','mo','39.0997','-94.5786','0.70','641'],
    ['Columbus','oh','39.9612','-82.9988','0.70','432'], ['Pittsburgh','pa','40.4406','-79.9959','0.65','152'],
    ['Salt Lake City','ut','40.7608','-111.8910','1.05','841'], ['Boise','id','43.6150','-116.2023','0.90','837'],
    ['San Diego','ca','32.7157','-117.1611','1.90','921'], ['Sacramento','ca','38.5816','-121.4944','1.20','958'],
    ['Las Vegas','nv','36.1699','-115.1398','0.90','891'], ['Albuquerque','nm','35.0844','-106.6504','0.70','871'],
    ['Dallas','tx','32.7767','-96.7970','0.90','752'], ['Houston','tx','29.7604','-95.3698','0.80','770'],
    ['San Antonio','tx','29.4241','-98.4936','0.70','782'], ['Madison','wi','43.0731','-89.4012','0.85','537'],
    ['Richmond','va','37.5407','-77.4360','0.85','232'], ['Savannah','ga','32.0809','-81.0912','0.80','314']];
  streets constant text[] := array['Oak','Maple','Cedar','Pine','Elm','Willow','Birch','Juniper','Aspen','Magnolia',
    'Laurel','Hawthorne','Sycamore','Chestnut','Spruce','Linden','Cypress','Alder','Poplar','Hickory',
    'Lake','River','Park','Hill','Meadow','Ridge','Sunset','Harbor','Grove','Mill'];
  suffixes constant text[] := array['St','Ave','Rd','Ln','Dr','Ct','Way','Pl','Blvd','Ter'];
  kinds constant text[] := array['SFR','CONDO','TH','MF','LAND'];
  c int; k text; r double precision; beds int; baths numeric; sqft int; price int; base int;
  lat double precision; lng double precision; mls text; listed timestamptz; feat text;
begin
  c := 1 + floor(public.provider_rand(n, 'city') * 30)::int;
  r := public.provider_rand(n, 'kind');
  k := case when r < 0.55 then 'SFR' when r < 0.73 then 'CONDO' when r < 0.87 then 'TH' when r < 0.95 then 'MF' else 'LAND' end;

  if k = 'LAND' then
    beds := 0; baths := 0;
    sqft := 4000 + floor(public.provider_rand(n, 'sqft') * 40000)::int;
    base := 90000 + floor(public.provider_rand(n, 'base') * 160000)::int;
  else
    beds := case k when 'CONDO' then 1 + floor(public.provider_rand(n, 'beds') * 3)::int
                   when 'MF'    then 4 + floor(public.provider_rand(n, 'beds') * 5)::int
                   else 2 + floor(public.provider_rand(n, 'beds') * 4)::int end;
    baths := round(greatest(1, beds - 1 + round((public.provider_rand(n, 'baths') * 2)::numeric) / 2), 1);
    sqft := (beds * 420 + 350 + floor(public.provider_rand(n, 'sqft') * 900))::int;
    base := (sqft * (165 + public.provider_rand(n, 'ppsf') * 140))::int;
  end if;
  price := (round(base * cities[c][5]::numeric / 1000) * 1000)::int;

  lat := cities[c][3]::float8 + (public.provider_rand(n, 'lat') - 0.5) * 0.24;
  lng := cities[c][4]::float8 + (public.provider_rand(n, 'lng') - 0.5) * 0.30;
  r := public.provider_rand(n, 'status');
  mls := case when r < 0.80 then 'A' when r < 0.92 then 'P' else 'S' end;
  listed := modified - make_interval(days => 3 + floor(public.provider_rand(n, 'listed') * 170)::int);
  feat := (array['a renovated kitchen','a fenced backyard','vaulted ceilings','a two-car garage','new windows',
                 'a covered patio','hardwood floors throughout','a finished basement','solar panels','a corner lot',
                 'walk-in closets','an open floor plan'])[1 + floor(public.provider_rand(n, 'feat') * 12)::int];

  return jsonb_build_object(
    'listingId', 'PRV-' || lpad(n::text, 6, '0'),
    'addr', jsonb_build_object(
      'line1',  (100 + floor(public.provider_rand(n, 'num') * 9800)::int)::text || ' '
                || streets[1 + floor(public.provider_rand(n, 'street') * 30)::int] || ' '
                || suffixes[1 + floor(public.provider_rand(n, 'suffix') * 10)::int],
      'city',   cities[c][1],
      'st',     cities[c][2],
      'postal', (cities[c][6] || lpad(floor(public.provider_rand(n, 'zip') * 99)::int::text, 2, '0'))::int),
    'geo',        round(lat::numeric, 5)::text || ',' || round(lng::numeric, 5)::text,
    'askingPrice', '$' || to_char(price, 'FM999,999,999'),
    'bedrooms',   beds::text,
    'bathrooms',  baths::text,
    'livingArea', to_char(sqft, 'FM999,999') || case when k = 'LAND' then ' sqft lot' else ' sqft' end,
    'kind',       k,
    'mlsStatus',  mls,
    'remarks',    case k
                    when 'LAND' then 'Buildable lot in ' || cities[c][1] || ' with utilities at the street.'
                    when 'CONDO' then 'Bright ' || beds || '-bedroom condo in ' || cities[c][1] || ' with ' || feat || '.'
                    when 'MF' then beds || '-bedroom multi-family property in ' || cities[c][1] || ', separately metered, with ' || feat || '.'
                    else beds || '-bedroom ' || case k when 'TH' then 'townhouse' else 'home' end || ' in ' || cities[c][1] || ' with ' || feat || '.'
                  end,
    'listDate',   to_char(listed, 'YYYY-MM-DD'),
    'modified',   to_char(modified at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end;
$$;

-- Fill the provider with 5,000 listings (idempotent).
insert into public.provider_listings (external_id, payload, updated_at)
select 'PRV-' || lpad(n::text, 6, '0'),
       public.provider_make_listing(n, now() - make_interval(mins => floor(public.provider_rand(n, 'mod') * 43200)::int)),
       now() - make_interval(mins => floor(public.provider_rand(n, 'mod') * 43200)::int)
  from generate_series(1, 5000) n
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Simulated market activity on the provider side: every run, ~1% of listings
-- change price or status and a few new ones appear. This is what gives the
-- incremental sync something to pick up.
-- ---------------------------------------------------------------------------
create function public.provider_simulate_activity()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int; added int := 0; next_n bigint; i int;
begin
  with picked as (
    select external_id, payload,
           random() as r,
           replace(replace(payload->>'askingPrice', '$', ''), ',', '')::int as price
      from public.provider_listings
     where random() < 0.012
  )
  update public.provider_listings p
     set payload = case
           when picked.r < 0.7 then   -- price change, mostly cuts
             jsonb_set(p.payload, '{askingPrice}', to_jsonb('$' || to_char(
               (round(picked.price * (0.93 + random() * 0.10) / 1000) * 1000)::int, 'FM999,999,999')))
           when p.payload->>'mlsStatus' = 'A' then jsonb_set(p.payload, '{mlsStatus}', '"P"')
           when p.payload->>'mlsStatus' = 'P' then jsonb_set(p.payload, '{mlsStatus}', '"S"')
           else jsonb_set(p.payload, '{mlsStatus}', '"A"')
         end || jsonb_build_object('modified', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
         updated_at = now()
    from picked
   where p.external_id = picked.external_id;
  get diagnostics changed = row_count;

  select coalesce(max(substr(external_id, 5)::bigint), 0) into next_n from public.provider_listings;
  for i in 1 .. (3 + floor(random() * 6))::int loop
    insert into public.provider_listings (external_id, payload, updated_at)
    values ('PRV-' || lpad((next_n + i)::text, 6, '0'), public.provider_make_listing(next_n + i, now()), now());
    added := added + 1;
  end loop;

  return jsonb_build_object('changed', changed, 'added', added);
end;
$$;

revoke all on function public.provider_simulate_activity() from public, anon, authenticated;

-- Rate-limit helper for the mock provider: counts successful calls in the
-- last minute, logs this call as 200 or 429, and returns the earlier count.
create function public.provider_log_call(p_endpoint text, p_limit int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare n int;
begin
  select count(*) into n from public.provider_api_calls
   where called_at > now() - interval '60 seconds' and status = 200;
  insert into public.provider_api_calls (endpoint, status)
  values (p_endpoint, case when n >= p_limit then 429 else 200 end);
  return n;
end;
$$;
revoke all on function public.provider_log_call(text, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Notification matcher: compares listings changed since `since` with every
-- saved search that has notify = true. One row per (search, listing, kind,
-- listing version), so re-running is harmless.
-- ---------------------------------------------------------------------------
create function public.notify_saved_search_matches(since timestamptz)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare inserted int;
begin
  with changed as (
    select l.id,
           (select ph.price from price_history ph
             where ph.listing_id = l.id and ph.changed_at < l.provider_updated_at
             order by ph.changed_at desc limit 1) as prev_price
      from listings l
     where l.provider_updated_at > since
  ), candidates as (
    select s.id as search_id, s.user_id, s.name, l.id, l.address, l.city, l.price,
           l.provider_updated_at, c.prev_price,
           case when c.prev_price is null then 'new_match'
                when l.price < c.prev_price then 'price_drop' end as kind
      from changed c
      join listings l on l.id = c.id
      join saved_searches s on s.notify and public.listing_matches(l, s.filters)
  ), ins as (
    insert into notifications (user_id, saved_search_id, listing_id, kind, title, body, listing_version)
    select user_id, search_id, id, kind,
           case kind when 'new_match' then 'New match for "' || name || '"'
                     else 'Price drop for "' || name || '"' end,
           address || ', ' || city || ' — $' || to_char(price, 'FM999,999,999')
             || case when kind = 'price_drop' then ' (was $' || to_char(prev_price, 'FM999,999,999') || ')' else '' end,
           provider_updated_at
      from candidates
     where kind is not null
    on conflict do nothing
    returning 1
  )
  select count(*) into inserted from ins;

  update saved_searches set last_checked_at = now() where notify;
  return inserted;
end;
$$;
revoke all on function public.notify_saved_search_matches(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scheduling. The sync job is an Edge Function, so pg_cron calls it over
-- HTTP with pg_net. URL and secret live in Supabase Vault (see README):
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<random string>', 'cron_secret');
-- ---------------------------------------------------------------------------
create function public.invoke_sync_listings()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare url text; secret text;
begin
  select decrypted_secret into url    from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if url is null or secret is null then
    raise notice 'sync skipped: project_url / cron_secret not set in vault';
    return null;
  end if;
  return net.http_post(
    url     := url || '/functions/v1/sync-listings',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body    := '{}'::jsonb,
    timeout_milliseconds := 120000);
end;
$$;
revoke all on function public.invoke_sync_listings() from public, anon, authenticated;

select cron.schedule('provider-market-activity', '*/15 * * * *', $$select public.provider_simulate_activity()$$);
select cron.schedule('sync-listings',            '2-59/15 * * * *', $$select public.invoke_sync_listings()$$);
select cron.schedule('search-cache-cleanup',     '17 * * * *', $$delete from public.search_cache where expires_at < now() - interval '1 hour'$$);
select cron.schedule('provider-calls-cleanup',   '23 3 * * *', $$delete from public.provider_api_calls where called_at < now() - interval '30 days'$$);
