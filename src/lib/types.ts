import { z } from 'zod'
import { PROPERTY_TYPES } from './filters'

export const ListingRow = z.object({
  id: z.string(),
  address: z.string(),
  city: z.string(),
  state: z.string(),
  zip: z.string(),
  lat: z.number(),
  lng: z.number(),
  price: z.number(),
  beds: z.number(),
  baths: z.coerce.number(),
  sqft: z.number(),
  property_type: z.enum(PROPERTY_TYPES),
  status: z.enum(['active', 'pending', 'sold']),
  listed_at: z.string(),
})
export type ListingRow = z.infer<typeof ListingRow>

export const Listing = ListingRow.extend({
  description: z.string(),
  provider_updated_at: z.string(),
  synced_at: z.string(),
})
export type Listing = z.infer<typeof Listing>

export const SearchResult = z.object({
  rows: z.array(ListingRow),
  next_cursor: z.object({ v: z.union([z.string(), z.number()]), id: z.string() }).nullable().optional(),
  cache_hit: z.boolean(),
  query_ms: z.coerce.number(),
})
export type SearchResult = z.infer<typeof SearchResult>

export const PerformanceStats = z.object({
  searches_today: z.number(),
  cache_hits_today: z.number(),
  avg_db_ms: z.coerce.number(),
  avg_cache_ms: z.coerce.number(),
  sync_runs_today: z.number(),
  provider_calls_today: z.number(),
  rows_synced_today: z.number(),
  last_sync: z.string().nullable(),
  api_calls_saved_today: z.number(),
  listings_total: z.number(),
})
export type PerformanceStats = z.infer<typeof PerformanceStats>

export const SavedSearch = z.object({
  id: z.string().uuid(),
  name: z.string(),
  filters: z.record(z.string(), z.unknown()),
  notify: z.boolean(),
  created_at: z.string(),
})
export type SavedSearch = z.infer<typeof SavedSearch>

export const Notification = z.object({
  id: z.string().uuid(),
  kind: z.enum(['new_match', 'price_drop', 'status_change']),
  title: z.string(),
  body: z.string(),
  listing_id: z.string().nullable(),
  read_at: z.string().nullable(),
  created_at: z.string(),
})
export type Notification = z.infer<typeof Notification>
