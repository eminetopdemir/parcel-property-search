import { z } from 'zod'

export const PROPERTY_TYPES = ['house', 'condo', 'townhouse', 'multi_family', 'land'] as const
export const STATUSES = ['active', 'pending', 'sold', 'any'] as const
export const SORTS = ['newest', 'price_asc', 'price_desc'] as const

export type PropertyType = (typeof PROPERTY_TYPES)[number]

export const TYPE_LABEL: Record<PropertyType, string> = {
  house: 'House',
  condo: 'Condo',
  townhouse: 'Townhouse',
  multi_family: 'Multi-family',
  land: 'Land',
}
export const SORT_LABEL: Record<(typeof SORTS)[number], string> = {
  newest: 'Newest',
  price_asc: 'Price, low to high',
  price_desc: 'Price, high to low',
}
export const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  active: 'For sale',
  pending: 'Pending',
  sold: 'Sold',
  any: 'Any status',
}

const amount = z.coerce.number().int().min(0).max(100_000_000)

export const BBox = z
  .object({
    west: z.number().min(-180).max(180),
    south: z.number().min(-90).max(90),
    east: z.number().min(-180).max(180),
    north: z.number().min(-90).max(90),
  })
  .refine((b) => b.west < b.east && b.south < b.north, 'Bounding box corners are reversed')
export type BBox = z.infer<typeof BBox>

/** Every search input, validated before it reaches the database. */
export const SearchFilters = z
  .object({
    q: z.string().trim().max(120).optional(),
    city: z.string().trim().max(60).optional(),
    state: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, 'Use a two-letter state code')
      .transform((s) => s.toUpperCase())
      .optional(),
    min_price: amount.optional(),
    max_price: amount.optional(),
    min_beds: z.coerce.number().int().min(0).max(10).optional(),
    min_baths: z.coerce.number().min(0).max(10).optional(),
    types: z.array(z.enum(PROPERTY_TYPES)).max(PROPERTY_TYPES.length).optional(),
    status: z.enum(STATUSES).default('active'),
    sort: z.enum(SORTS).default('newest'),
    bbox: BBox.optional(),
  })
  .refine((f) => f.min_price === undefined || f.max_price === undefined || f.min_price <= f.max_price, {
    message: 'Minimum price is higher than maximum price',
    path: ['max_price'],
  })
export type SearchFilters = z.infer<typeof SearchFilters>

export const Cursor = z.object({ v: z.union([z.string(), z.number()]), id: z.string() })
export type Cursor = z.infer<typeof Cursor>

/** Drops empty values and sorts arrays, so equal searches look equal (and share a cache entry). */
export function cleanFilters(f: SearchFilters): SearchFilters {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v) && v.length === 0) continue
    out[k] = Array.isArray(v) ? [...v].sort() : v
  }
  return out as SearchFilters
}

/** Filters to URL query string, so a search can be shared, bookmarked and restored. */
export function filtersToParams(f: SearchFilters): URLSearchParams {
  const p = new URLSearchParams()
  const c = cleanFilters(f)
  if (c.q) p.set('q', c.q)
  if (c.city) p.set('city', c.city)
  if (c.state) p.set('state', c.state)
  if (c.min_price !== undefined) p.set('min', String(c.min_price))
  if (c.max_price !== undefined) p.set('max', String(c.max_price))
  if (c.min_beds) p.set('beds', String(c.min_beds))
  if (c.min_baths) p.set('baths', String(c.min_baths))
  if (c.types?.length) p.set('type', c.types.join(','))
  if (c.status && c.status !== 'active') p.set('status', c.status)
  if (c.sort && c.sort !== 'newest') p.set('sort', c.sort)
  if (c.bbox) {
    p.set('bbox', [c.bbox.west, c.bbox.south, c.bbox.east, c.bbox.north].map((n) => n.toFixed(4)).join(','))
  }
  return p
}

/** URL query string to filters. Invalid fields are dropped, never thrown. */
export function paramsToFilters(p: URLSearchParams): SearchFilters {
  const box = p.get('bbox')?.split(',').map(Number)
  const raw: Record<string, unknown> = {
    q: p.get('q') ?? undefined,
    city: p.get('city') ?? undefined,
    state: p.get('state') ?? undefined,
    min_price: p.get('min') ?? undefined,
    max_price: p.get('max') ?? undefined,
    min_beds: p.get('beds') ?? undefined,
    min_baths: p.get('baths') ?? undefined,
    types: p.get('type')?.split(',').filter(Boolean),
    status: p.get('status') ?? undefined,
    sort: p.get('sort') ?? undefined,
    bbox:
      box && box.length === 4 && box.every(Number.isFinite)
        ? { west: box[0], south: box[1], east: box[2], north: box[3] }
        : undefined,
  }
  const parsed = SearchFilters.safeParse(raw)
  if (parsed.success) return cleanFilters(parsed.data)

  // Keep the valid fields, drop the broken ones.
  const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])))
  const kept = Object.fromEntries(Object.entries(raw).filter(([k]) => !bad.has(k)))
  const retry = SearchFilters.safeParse(kept)
  return retry.success ? cleanFilters(retry.data) : SearchFilters.parse({})
}

/** Payload for the search_listings RPC. */
export function toRpcPayload(f: SearchFilters, cursor?: Cursor | null, limit = 24) {
  return { ...cleanFilters(f), limit, ...(cursor ? { cursor } : {}) }
}

export function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

export function compactMoney(n: number): string {
  if (n >= 1_000_000) return `$${Number((n / 1_000_000).toFixed(2))}M`
  if (n >= 1_000) return `$${Math.round(n / 1_000)}k`
  return `$${n}`
}

export function money(n: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
}

/** Short human summary, used as the default saved-search name. */
export function describeFilters(f: SearchFilters): string {
  const parts: string[] = []
  const only = f.types?.length === 1 ? f.types[0] : undefined
  parts.push(only ? `${TYPE_LABEL[only]}s` : 'Homes')
  if (f.city) parts.push(`in ${titleCase(f.city)}${f.state ? `, ${f.state}` : ''}`)
  else if (f.state) parts.push(`in ${f.state}`)
  else if (f.bbox) parts.push('in a map area')
  if (f.min_beds) parts.push(`with ${f.min_beds}+ beds`)
  if (f.max_price !== undefined) parts.push(`under ${compactMoney(f.max_price)}`)
  else if (f.min_price !== undefined) parts.push(`over ${compactMoney(f.min_price)}`)
  if (f.q) parts.push(`matching "${f.q}"`)
  return parts.join(' ').slice(0, 80)
}
