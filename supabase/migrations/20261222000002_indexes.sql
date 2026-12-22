-- Indexes that keep search fast at 5,000+ rows and well beyond.

-- Plain btree indexes for the range/equality filters.
create index listings_price_idx  on public.listings (price);
create index listings_beds_idx   on public.listings (beds);
create index listings_baths_idx  on public.listings (baths);
create index listings_status_idx on public.listings (status);

-- Composite indexes that match the keyset-pagination ORDER BY clauses,
-- so "next page" is an index range scan instead of OFFSET + sort.
create index listings_status_price_id_idx  on public.listings (status, price, id);
create index listings_status_listed_id_idx on public.listings (status, listed_at desc, id desc);

-- Full-text search over address, city and description.
create index listings_search_tsv_idx on public.listings using gin (search_tsv);

-- Typo-tolerant city search ("Pheonix" still finds "Phoenix").
create index listings_city_trgm_idx on public.listings using gin (city extensions.gin_trgm_ops);

-- Map area search: a GiST index on a point expression lets
-- "point <@ box" bounding-box queries use the index. No PostGIS needed.
create index listings_location_idx on public.listings using gist (point(lng, lat));

-- Supporting indexes
create index listings_provider_updated_idx on public.listings (provider_updated_at);
create index price_history_listing_idx     on public.price_history (listing_id, changed_at);
create index provider_listings_updated_idx on public.provider_listings (updated_at, external_id);
create index provider_api_calls_time_idx   on public.provider_api_calls (called_at);
create index search_cache_expires_idx      on public.search_cache (expires_at);
create index search_log_time_idx           on public.search_log (created_at);
create index sync_runs_started_idx         on public.sync_runs (started_at desc);
create index saved_searches_user_idx       on public.saved_searches (user_id);
create index notifications_user_idx        on public.notifications (user_id, created_at desc);
