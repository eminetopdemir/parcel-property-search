import { useInfiniteQuery } from '@tanstack/react-query'
import { SlidersHorizontalIcon } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { countSecondary, FilterPanel } from '@/components/FilterPanel'
import { PerformancePanel } from '@/components/PerformancePanel'
import { ResultsList, ResultsSkeleton } from '@/components/ResultsList'
import { SaveSearchButton } from '@/components/SaveSearchDialog'
import { EmptyState, ErrorState } from '@/components/States'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ApiError, searchListings } from '@/lib/api'
import { filtersToParams, paramsToFilters, SORTS, SORT_LABEL, type SearchFilters } from '@/lib/filters'

const ResultsMap = lazy(() => import('@/components/ResultsMap').then((m) => ({ default: m.ResultsMap })))
const SORT_ITEMS = SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => paramsToFilters(params), [params])
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'map'>('list')
  const [filtersOpen, setFiltersOpen] = useState(false)

  useEffect(() => {
    document.title = 'Search homes | Parcel'
  }, [])

  // State lives in the URL: every change is shareable and survives a reload.
  const update = (next: SearchFilters) => setParams(filtersToParams(next))

  const query = useInfiniteQuery({
    queryKey: ['search', filtersToParams(filters).toString()],
    queryFn: ({ pageParam }) => searchListings(filters, pageParam),
    initialPageParam: null as null | { v: string | number; id: string },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  })

  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.rows) ?? [], [query.data])
  const lastPage = query.data?.pages.at(-1)
  const secondary = countSecondary(filters)

  return (
    <div className="page py-5">
      <h1 className="visually-hidden">Search homes</h1>
      <SearchBar
        key={`${filters.city ?? ''}|${filters.q ?? ''}`}
        filters={filters}
        onSubmit={(city, q) => update({ ...filters, city: city || undefined, q: q || undefined })}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* Desktop: filters in a popover. Phone: in a sheet. */}
        <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
          <PopoverTrigger render={<Button type="button" variant="outline" className="hidden sm:inline-flex" />}>
            <SlidersHorizontalIcon aria-hidden />
            {secondary ? `Filters (${secondary})` : 'Filters'}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[22rem]">
            <FilterPanel
              idPrefix="pop"
              value={filters}
              onApply={(f) => {
                update(f)
                setFiltersOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>
        <Sheet>
          <SheetTrigger render={<Button type="button" variant="outline" className="sm:hidden" />}>
            <SlidersHorizontalIcon aria-hidden />
            {secondary ? `Filters (${secondary})` : 'Filters'}
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-6">
              <FilterPanel idPrefix="sheet" value={filters} onApply={update} />
            </div>
          </SheetContent>
        </Sheet>

        <Label htmlFor="sort" className="visually-hidden">
          Sort
        </Label>
        <Select items={SORT_ITEMS} value={filters.sort ?? 'newest'} onValueChange={(v) => update({ ...filters, sort: v as SearchFilters['sort'] })}>
          <SelectTrigger id="sort" className="min-w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_ITEMS.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {filters.bbox && (
          <Button type="button" variant="ghost" onClick={() => update({ ...filters, bbox: undefined })}>
            Clear map area
          </Button>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Tabs value={view} onValueChange={(v) => setView(v as 'list' | 'map')} className="lg:hidden">
            <TabsList aria-label="Show results as">
              <TabsTrigger value="list">List</TabsTrigger>
              <TabsTrigger value="map">Map</TabsTrigger>
            </TabsList>
          </Tabs>
          <SaveSearchButton filters={filters} />
        </div>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Results" className={view === 'map' ? 'hidden space-y-3 lg:block' : 'space-y-3'}>
          <PerformancePanel last={lastPage} />

          {query.isPending && <ResultsSkeleton />}

          {query.isError && (
            <ErrorState
              title="Search did not complete"
              detail={query.error instanceof ApiError ? query.error.message : 'Check your connection and try again.'}
              onRetry={() => query.refetch()}
            />
          )}

          {query.isSuccess && rows.length === 0 && (
            <EmptyState
              title="No listings match these filters"
              action={
                <Button type="button" variant="outline" onClick={() => update({ status: 'active', sort: filters.sort ?? 'newest' })}>
                  Clear all filters
                </Button>
              }
            >
              Widen the price range, remove a property type, or zoom the map out.
            </EmptyState>
          )}

          {rows.length > 0 && (
            <>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Showing {rows.length} {rows.length === 1 ? 'listing' : 'listings'}
                {query.hasNextPage ? ', more below' : ''}
              </p>
              <ResultsList rows={rows} onHover={setHoveredId} />
              {query.hasNextPage && (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => query.fetchNextPage()}
                    disabled={query.isFetchingNextPage}
                  >
                    {query.isFetchingNextPage ? 'Loading more' : 'Show more listings'}
                  </Button>
                </div>
              )}
              {query.isFetchNextPageError && (
                <ErrorState title="The next page did not load" onRetry={() => query.fetchNextPage()} />
              )}
            </>
          )}
        </section>

        <section
          aria-label="Map"
          className={
            view === 'list'
              ? 'hidden lg:sticky lg:top-[4.5rem] lg:block lg:h-[calc(100dvh-6rem)]'
              : 'h-[70dvh] lg:sticky lg:top-[4.5rem] lg:h-[calc(100dvh-6rem)]'
          }
        >
          <Suspense fallback={<div className="h-full rounded-xl bg-secondary" />}>
            <ResultsMap
              rows={rows}
              bbox={filters.bbox}
              hoveredId={hoveredId}
              onSearchArea={(bbox) => update({ ...filters, bbox })}
              onClearArea={() => update({ ...filters, bbox: undefined })}
            />
          </Suspense>
        </section>
      </div>
    </div>
  )
}

function SearchBar({ filters, onSubmit }: { filters: SearchFilters; onSubmit: (city: string, q: string) => void }) {
  const [city, setCity] = useState(filters.city ?? '')
  const [q, setQ] = useState(filters.q ?? '')
  return (
    <form
      role="search"
      className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit(city.trim(), q.trim())
      }}
    >
      <div>
        <Label htmlFor="city" className="visually-hidden">
          City
        </Label>
        <Input
          id="city"
          name="city"
          autoComplete="address-level2"
          placeholder="City, for example Denver"
          value={city}
          maxLength={60}
          onChange={(e) => setCity(e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="q" className="visually-hidden">
          Keywords
        </Label>
        <Input
          id="q"
          name="q"
          type="search"
          autoComplete="off"
          placeholder="Keywords, for example garage or solar"
          value={q}
          maxLength={120}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <Button type="submit">Search</Button>
    </form>
  )
}
