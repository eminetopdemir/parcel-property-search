import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ErrorState } from '@/components/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { getAdminCounts, getPerformanceStats, listSyncRuns, runSyncNow } from '@/lib/api'
import { shortDateTime } from '@/lib/time'

/**
 * Admin-only figures. The page only renders for admins, but the protection is
 * in the database: sync_runs, provider_api_calls and other users' profiles are
 * readable only when is_admin() is true, so a normal account gets empty results.
 */
export function AdminDashboard() {
  const qc = useQueryClient()
  const counts = useQuery({ queryKey: ['admin-counts'], queryFn: getAdminCounts })
  const runs = useQuery({ queryKey: ['sync-runs'], queryFn: () => listSyncRuns(25), refetchInterval: 30_000 })
  const perf = useQuery({ queryKey: ['performance', 'admin'], queryFn: getPerformanceStats })

  const sync = useMutation({
    mutationFn: runSyncNow,
    onSuccess: (r) => {
      toast.success('Sync finished', {
        description: `${r.rows_upserted} listings updated with ${r.api_calls} provider calls in ${(r.duration_ms / 1000).toFixed(1)} s.`,
      })
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['sync-runs'] })
      qc.invalidateQueries({ queryKey: ['admin-counts'] })
      qc.invalidateQueries({ queryKey: ['performance'] })
    },
  })

  return (
    <div className="space-y-6">
      <section aria-labelledby="usage-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="usage-title">Usage</h2>
          <Button type="button" onClick={() => sync.mutate()} disabled={sync.isPending}>
            {sync.isPending ? 'Syncing' : 'Run sync now'}
          </Button>
        </div>
        {counts.isError ? (
          <div className="mt-3">
            <ErrorState title="Figures did not load" detail={counts.error.message} onRetry={() => counts.refetch()} />
          </div>
        ) : (
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-5">
            <Stat label="Users" value={counts.data?.users} />
            <Stat label="Pro subscribers" value={counts.data?.pro} />
            <Stat label="Provider calls, 24 h" value={counts.data?.providerCalls24h} />
            <Stat label="Rate limited, 24 h" value={counts.data?.rateLimited24h} />
            <Stat label="API calls saved today" value={perf.data?.api_calls_saved_today} />
          </dl>
        )}
        {perf.data && (
          <p className="mt-2 text-sm text-muted-foreground">
            Today: {perf.data.searches_today.toLocaleString('en-US')} searches answered from Postgres (
            {perf.data.cache_hits_today.toLocaleString('en-US')} from the cache) against{' '}
            {perf.data.provider_calls_today} calls to the provider across {perf.data.sync_runs_today} sync runs.
          </p>
        )}
      </section>

      <section aria-labelledby="runs-title">
        <h2 id="runs-title">Sync runs</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every 15 minutes the job asks the provider only for records changed since the last checkpoint.
        </p>
        <div className="mt-3">
          {runs.isPending && <Skeleton className="h-40 w-full" />}
          {runs.isError && <ErrorState title="Sync runs did not load" detail={runs.error.message} onRetry={() => runs.refetch()} />}
          {runs.data && runs.data.length === 0 && (
            <p className="text-sm text-muted-foreground">No runs yet. Start one with Run sync now.</p>
          )}
          {runs.data && runs.data.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Started</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Provider calls</TableHead>
                  <TableHead className="text-right">Rows fetched</TableHead>
                  <TableHead className="text-right">Alerts</TableHead>
                  <TableHead className="text-right">Duration</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.data.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{shortDateTime(r.started_at)}</TableCell>
                    <TableCell>
                      {r.status === 'ok' ? (
                        'Completed'
                      ) : r.status === 'running' ? (
                        <Badge variant="secondary">Running</Badge>
                      ) : (
                        <span title={r.error ?? undefined}>
                          <Badge variant="destructive">Failed</Badge>
                        </span>
                      )}
                      {r.rate_limited > 0 && (
                        <span className="ml-2 text-xs text-muted-foreground">{r.rate_limited} rate limited</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular">{r.api_calls}</TableCell>
                    <TableCell className="text-right tabular">{r.rows_fetched.toLocaleString('en-US')}</TableCell>
                    <TableCell className="text-right tabular">{r.notifications}</TableCell>
                    <TableCell className="text-right tabular">
                      {r.duration_ms === null ? '' : `${(r.duration_ms / 1000).toFixed(1)} s`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>
    </div>
  )
}

function Stat({ label, value }: { label: string; value?: number }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-heading text-2xl font-bold tabular">
        {value === undefined ? <Skeleton className="h-7 w-12" /> : value.toLocaleString('en-US')}
      </dd>
    </div>
  )
}
