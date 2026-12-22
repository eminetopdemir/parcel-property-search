import { describe, expect, it } from 'vitest'
import {
  cleanFilters,
  compactMoney,
  describeFilters,
  filtersToParams,
  paramsToFilters,
  SearchFilters,
  toRpcPayload,
} from './filters'
import { mortgage } from './mortgage'

describe('SearchFilters', () => {
  it('applies defaults', () => {
    expect(SearchFilters.parse({})).toEqual({ status: 'active', sort: 'newest' })
  })

  it('coerces numbers from strings and upper-cases the state', () => {
    const f = SearchFilters.parse({ min_price: '250000', min_beds: '3', state: 'tx' })
    expect(f).toMatchObject({ min_price: 250000, min_beds: 3, state: 'TX' })
  })

  it('rejects a minimum price above the maximum', () => {
    const r = SearchFilters.safeParse({ min_price: 500000, max_price: 400000 })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.path).toEqual(['max_price'])
  })

  it('rejects unknown property types and statuses', () => {
    expect(SearchFilters.safeParse({ types: ['castle'] }).success).toBe(false)
    expect(SearchFilters.safeParse({ status: 'deleted' }).success).toBe(false)
  })

  it('rejects a bounding box with swapped corners', () => {
    const r = SearchFilters.safeParse({ bbox: { west: -97, south: 31, east: -98, north: 30 } })
    expect(r.success).toBe(false)
  })

  it('caps free-text length', () => {
    expect(SearchFilters.safeParse({ q: 'x'.repeat(121) }).success).toBe(false)
  })
})

describe('cleanFilters', () => {
  it('drops empty values and sorts arrays so equal searches share a cache key', () => {
    const a = cleanFilters(SearchFilters.parse({ q: '', types: ['land', 'condo'], city: undefined }))
    const b = cleanFilters(SearchFilters.parse({ types: ['condo', 'land'] }))
    expect(a).toEqual(b)
    expect(JSON.stringify(toRpcPayload(a))).toBe(JSON.stringify(toRpcPayload(b)))
  })
})

describe('URL round trip', () => {
  it('restores the same filters from the query string', () => {
    const f = SearchFilters.parse({
      city: 'Denver',
      q: 'garage',
      min_price: 300000,
      max_price: 750000,
      min_beds: 3,
      min_baths: 2,
      types: ['townhouse', 'house'],
      status: 'pending',
      sort: 'price_asc',
      bbox: { west: -105.1, south: 39.6, east: -104.8, north: 39.9 },
    })
    expect(paramsToFilters(filtersToParams(f))).toEqual(cleanFilters(f))
  })

  it('keeps defaults out of the URL', () => {
    expect(filtersToParams(SearchFilters.parse({})).toString()).toBe('')
  })

  it('drops invalid fields instead of throwing', () => {
    const f = paramsToFilters(new URLSearchParams('city=austin&beds=99&sort=sideways&type=house,castle'))
    expect(f).toEqual({ city: 'austin', status: 'active', sort: 'newest' })
  })
})

describe('keyset payload', () => {
  it('adds the cursor and limit, never an offset', () => {
    const p = toRpcPayload(SearchFilters.parse({ sort: 'price_asc' }), { v: 249000, id: 'PRV-002994' }, 24)
    expect(p).toEqual({ status: 'active', sort: 'price_asc', limit: 24, cursor: { v: 249000, id: 'PRV-002994' } })
    expect(p).not.toHaveProperty('offset')
  })
})

describe('labels', () => {
  it('describes a search in plain words', () => {
    expect(describeFilters(SearchFilters.parse({ city: 'salt lake city', state: 'UT', min_beds: 3, max_price: 600000 }))).toBe(
      'Homes in Salt Lake City, UT with 3+ beds under $600k',
    )
    expect(describeFilters(SearchFilters.parse({ types: ['condo'] }))).toBe('Condos')
  })

  it('formats compact prices', () => {
    expect(compactMoney(425000)).toBe('$425k')
    expect(compactMoney(1250000)).toBe('$1.25M')
    expect(compactMoney(2000000)).toBe('$2M')
  })
})

describe('mortgage', () => {
  it('matches the standard amortization formula', () => {
    // 400k loan, 6% for 30 years: 2,398.20 a month
    const m = mortgage({ price: 500000, downPaymentPct: 20, ratePct: 6, years: 30, taxPct: 0, insurancePerYear: 0 })
    expect(m.loan).toBe(400000)
    expect(m.principalAndInterest).toBe(2398)
  })

  it('handles a zero interest rate and a full cash purchase', () => {
    expect(mortgage({ price: 360000, downPaymentPct: 0, ratePct: 0, years: 30, taxPct: 0, insurancePerYear: 0 }).total).toBe(1000)
    expect(mortgage({ price: 360000, downPaymentPct: 100, ratePct: 6, years: 30, taxPct: 0, insurancePerYear: 0 }).total).toBe(0)
  })

  it('rejects out-of-range input', () => {
    expect(() => mortgage({ price: 300000, downPaymentPct: 120, ratePct: 6, years: 30 })).toThrow()
  })
})
