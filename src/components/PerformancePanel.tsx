import { useQuery } from '@tanstack/react-query'
import { getPerformanceStats } from '@/lib/api'
import { relativeTime } from '@/lib/time'

type Last = { query_ms: number; cache_hit: boolean; round_trip_ms: number } | undefined

/**
 * Shows what the backend did for the current search, and what the sync + cache
 * saved today. Figures come straight from the RPC and from sync_runs.
 */
export function PerformancePanel({ last }: { last: Last }) {
  const stats = useQuery({ queryKey: ['performance', last?.query_ms], queryFn: getPerformanceStats })

  return (
    <section aria-labelledby="perf-title" className="rounded-xl border bg-card px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="perf-title" className="text-sm">
          Performance
        </h2>
        {stats.data?.last_sync && (
          <p className="text-xs text-muted-foreground">
            Last sync {relativeTime(stats.data.last_sync)}, {stats.data.listings_total.toLocaleString('en-US')} listings
          </p>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <Figure label="Query time" value={last ? `${formatMs(last.query_ms)}` : undefined} />
        <Figure
          label="Cache"
          value={last ? (last.cache_hit ? 'Hit' : 'Miss') : undefined}
          hint={last ? (last.cache_hit ? 'from search_cache' : 'cached for 60 s') : undefined}
        />
        <Figure label="Round trip" value={last ? `${last.round_trip_ms} ms` : undefined} />
        <Figure
          label="API calls saved today"
          value={stats.data ? stats.data.api_calls_saved_today.toLocaleString('en-US') : undefined}
          hint={
            stats.data
              ? `${stats.data.searches_today.toLocaleString('en-US')} searches, ${stats.data.provider_calls_today} calls`
              : undefined
          }
        />
      </dl>
      {stats.isError && <p className="mt-2 text-xs text-muted-foreground">Daily figures could not load.</p>}
    </section>
  )
}

function formatMs(ms: number) {
  return ms < 10 ? `${ms.toFixed(2)} ms` : `${Math.round(ms)} ms`
}

function Figure({ label, value, hint }: { label: string; value?: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-heading text-lg font-bold tabular">{value ?? <span className="text-muted-foreground">-</span>}</dd>
      {hint && <dd className="truncate text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}
