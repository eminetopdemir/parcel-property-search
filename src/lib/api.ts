import { z } from 'zod'
import { SearchFilters, toRpcPayload, type Cursor } from './filters'
import { supabase } from './supabase'
import {
  Listing,
  Notification,
  PerformanceStats,
  SavedSearch,
  SearchResult,
  type SavedSearch as SavedSearchT,
} from './types'

/** Turns Supabase/PostgREST errors into one plain sentence for the UI. */
export class ApiError extends Error {}
function fail(context: string, error: { message: string; code?: string } | null): never {
  if (error?.code === '42501' || /row-level security/i.test(error?.message ?? '')) {
    throw new ApiError(`${context}: your account is not allowed to do this.`)
  }
  throw new ApiError(`${context}: ${error?.message ?? 'unknown error'}`)
}

export async function searchListings(filters: SearchFilters, cursor?: Cursor | null) {
  const valid = SearchFilters.parse(filters)
  const started = performance.now()
  const { data, error } = await supabase.rpc('search_listings', { filters: toRpcPayload(valid, cursor) })
  if (error) fail('Search failed', error)
  return { ...SearchResult.parse(data), round_trip_ms: Math.round(performance.now() - started) }
}

export async function getListing(id: string) {
  const safeId = z.string().regex(/^PRV-\d{6}$/).parse(id)
  const { data, error } = await supabase
    .from('listings')
    .select('id, address, city, state, zip, lat, lng, price, beds, baths, sqft, property_type, status, description, listed_at, provider_updated_at, synced_at')
    .eq('id', safeId)
    .maybeSingle()
  if (error) fail('Could not load the listing', error)
  return data ? Listing.parse(data) : null
}

export async function getPriceHistory(id: string) {
  const { data, error } = await supabase
    .from('price_history')
    .select('price, changed_at')
    .eq('listing_id', id)
    .order('changed_at')
  if (error) fail('Could not load price history', error)
  return z.array(z.object({ price: z.number(), changed_at: z.string() })).parse(data)
}

export async function getPerformanceStats() {
  const { data, error } = await supabase.rpc('performance_stats')
  if (error) fail('Could not load performance figures', error)
  return PerformanceStats.parse(data)
}

// Saved searches ------------------------------------------------------------

export const NewSavedSearch = z.object({
  name: z.string().trim().min(1, 'Give the search a name').max(80, 'Keep the name under 80 characters'),
  filters: SearchFilters,
  notify: z.boolean(),
})

export async function listSavedSearches(): Promise<SavedSearchT[]> {
  const { data, error } = await supabase
    .from('saved_searches')
    .select('id, name, filters, notify, created_at')
    .order('created_at', { ascending: false })
  if (error) fail('Could not load saved searches', error)
  return z.array(SavedSearch).parse(data)
}

export async function createSavedSearch(input: z.input<typeof NewSavedSearch>) {
  const v = NewSavedSearch.parse(input)
  const { filters } = v
  const { error } = await supabase.from('saved_searches').insert({ name: v.name, filters, notify: v.notify })
  if (error) {
    // The plan limit is enforced by an RLS policy, so a refused insert means "limit reached".
    if (error.code === '42501') throw new ApiError('The free plan holds 3 saved searches. Delete one or upgrade to Pro.')
    fail('Could not save the search', error)
  }
}

export async function setSavedSearchNotify(id: string, notify: boolean) {
  const { error } = await supabase.from('saved_searches').update({ notify }).eq('id', z.string().uuid().parse(id))
  if (error) fail('Could not update the search', error)
}

export async function deleteSavedSearch(id: string) {
  const { error } = await supabase.from('saved_searches').delete().eq('id', z.string().uuid().parse(id))
  if (error) fail('Could not delete the search', error)
}

// Notifications ---------------------------------------------------------------

export async function listNotifications(limit = 30) {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, kind, title, body, listing_id, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail('Could not load notifications', error)
  return z.array(Notification).parse(data)
}

export async function markNotificationsRead(ids: string[]) {
  if (!ids.length) return
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .in('id', z.array(z.string().uuid()).parse(ids))
  if (error) fail('Could not mark notifications as read', error)
}

// Admin -----------------------------------------------------------------------

export const SyncRun = z.object({
  id: z.number(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  status: z.enum(['running', 'ok', 'error']),
  api_calls: z.number(),
  rate_limited: z.number(),
  rows_fetched: z.number(),
  rows_upserted: z.number(),
  notifications: z.number(),
  duration_ms: z.number().nullable(),
  error: z.string().nullable(),
})
export type SyncRun = z.infer<typeof SyncRun>

export async function listSyncRuns(limit = 25) {
  const { data, error } = await supabase
    .from('sync_runs')
    .select('id, started_at, finished_at, status, api_calls, rate_limited, rows_fetched, rows_upserted, notifications, duration_ms, error')
    .order('started_at', { ascending: false })
    .limit(limit)
  if (error) fail('Could not load sync runs', error)
  return z.array(SyncRun).parse(data)
}

export async function getAdminCounts() {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const [users, admins, pro, calls, limited] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
    supabase.from('subscriptions').select('user_id', { count: 'exact', head: true }).eq('plan', 'pro'),
    supabase.from('provider_api_calls').select('id', { count: 'exact', head: true }).gte('called_at', since),
    supabase.from('provider_api_calls').select('id', { count: 'exact', head: true }).gte('called_at', since).eq('status', 429),
  ])
  for (const r of [users, admins, pro, calls, limited]) if (r.error) fail('Could not load admin figures', r.error)
  return {
    users: users.count ?? 0,
    admins: admins.count ?? 0,
    pro: pro.count ?? 0,
    providerCalls24h: calls.count ?? 0,
    rateLimited24h: limited.count ?? 0,
  }
}

export async function runSyncNow() {
  const { data, error } = await supabase.functions.invoke('sync-listings', { body: {} })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx?.status === 409) throw new ApiError('A sync is already running. Try again in a minute.')
    if (ctx?.status === 403) throw new ApiError('Only admins can start a sync.')
    throw new ApiError('The sync did not finish. See the latest run below for the error.')
  }
  return z
    .object({ api_calls: z.number(), rows_fetched: z.number(), rows_upserted: z.number(), duration_ms: z.number() })
    .parse(data)
}

// Billing ---------------------------------------------------------------------

export async function paymentsEnabled(): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('create-checkout', { body: { action: 'status' } })
  if (error) return false
  return z.object({ enabled: z.boolean() }).parse(data).enabled
}

export async function startCheckout(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-checkout', { body: { action: 'checkout' } })
  if (error) throw new ApiError('Checkout could not start. Payments may be disabled in this demo.')
  return z.object({ url: z.string().url() }).parse(data).url
}
