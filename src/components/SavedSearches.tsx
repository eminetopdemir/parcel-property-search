import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/States'
import { Button, buttonVariants } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/hooks/useAuth'
import {
  createSavedSearch,
  deleteSavedSearch,
  listNotifications,
  listSavedSearches,
  markNotificationsRead,
  setSavedSearchNotify,
} from '@/lib/api'
import { cleanFilters, describeFilters, filtersToParams, SearchFilters } from '@/lib/filters'
import type { SavedSearch } from '@/lib/types'
import { relativeTime, shortDate } from '@/lib/time'

const FREE_LIMIT = 3

/** Stored filters are validated again before they are used. */
function filtersOf(s: SavedSearch) {
  const parsed = SearchFilters.safeParse(s.filters)
  return parsed.success ? cleanFilters(parsed.data) : SearchFilters.parse({})
}

export function SavedSearches() {
  const qc = useQueryClient()
  const { plan } = useAuth()
  const q = useQuery({ queryKey: ['saved-searches'], queryFn: listSavedSearches })

  const toggle = useMutation({
    mutationFn: ({ id, notify }: { id: string; notify: boolean }) => setSavedSearchNotify(id, notify),
    onMutate: async ({ id, notify }) => {
      await qc.cancelQueries({ queryKey: ['saved-searches'] })
      const prev = qc.getQueryData<SavedSearch[]>(['saved-searches'])
      qc.setQueryData<SavedSearch[]>(['saved-searches'], (rows) => rows?.map((r) => (r.id === id ? { ...r, notify } : r)))
      return { prev }
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(['saved-searches'], ctx?.prev)
      toast.error(e.message)
    },
  })

  const remove = useMutation({
    mutationFn: (s: SavedSearch) => deleteSavedSearch(s.id),
    onSuccess: (_d, s) => {
      qc.invalidateQueries({ queryKey: ['saved-searches'] })
      toast('Search deleted', {
        description: s.name,
        action: {
          label: 'Undo',
          onClick: () =>
            createSavedSearch({ name: s.name, filters: filtersOf(s), notify: s.notify })
              .then(() => qc.invalidateQueries({ queryKey: ['saved-searches'] }))
              .catch((e: Error) => toast.error(e.message)),
        },
      })
    },
    onError: (e) => toast.error(e.message),
  })

  if (q.isPending) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading saved searches">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    )
  }
  if (q.isError) return <ErrorState title="Saved searches did not load" detail={q.error.message} onRetry={() => q.refetch()} />

  const rows = q.data
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {plan === 'pro'
          ? `${rows.length} saved. Pro has no limit.`
          : `${rows.length} of ${FREE_LIMIT} saved searches on the free plan.`}{' '}
        {plan !== 'pro' && rows.length >= FREE_LIMIT && (
          <Link to="/account" className="text-foreground underline">
            Upgrade for unlimited
          </Link>
        )}
      </p>

      {rows.length === 0 ? (
        <EmptyState
          title="No saved searches yet"
          action={
            <Link to="/" className={buttonVariants()}>
              Start a search
            </Link>
          }
        >
          Set the filters you care about, then choose Save search. We check for new matches every 15 minutes.
        </EmptyState>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((s) => {
            const f = filtersOf(s)
            return (
              <li key={s.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <Link to={`/?${filtersToParams(f).toString()}`} className="font-medium underline-offset-4 hover:underline">
                    {s.name}
                  </Link>
                  <p className="truncate text-sm text-muted-foreground">
                    {describeFilters(f) === s.name
                      ? `Saved ${shortDate(s.created_at)}`
                      : `${describeFilters(f)}, saved ${shortDate(s.created_at)}`}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-2 font-normal">
                    <Switch
                      checked={s.notify}
                      onCheckedChange={(notify) => toggle.mutate({ id: s.id, notify })}
                      aria-label={`Notify me about ${s.name}`}
                    />
                    Notify me
                  </Label>
                  <Button type="button" variant="outline" onClick={() => remove.mutate(s)} disabled={remove.isPending}>
                    Delete
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function NotificationsList() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => listNotifications(50) })
  const unread = (q.data ?? []).filter((n) => !n.read_at)
  const mark = useMutation({
    mutationFn: () => markNotificationsRead(unread.map((n) => n.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (e) => toast.error(e.message),
  })

  if (q.isPending) return <Skeleton className="h-24 w-full" />
  if (q.isError) return <ErrorState title="Notifications did not load" detail={q.error.message} onRetry={() => q.refetch()} />
  if (q.data.length === 0) {
    return (
      <EmptyState title="No notifications yet">
        When a saved search with alerts on gets a new match or a price drop, it appears here. Email delivery is not
        connected in this demo.
      </EmptyState>
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{unread.length} unread</p>
        {unread.length > 0 && (
          <Button type="button" variant="outline" onClick={() => mark.mutate()} disabled={mark.isPending}>
            Mark all as read
          </Button>
        )}
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {q.data.map((n) => (
          <li key={n.id}>
            <Link
              to={n.listing_id ? `/listing/${n.listing_id}` : '/'}
              className="flex flex-col gap-0.5 px-4 py-3 transition-colors hover:bg-secondary sm:flex-row sm:items-baseline sm:gap-4"
            >
              <span className={`min-w-0 flex-1 ${n.read_at ? '' : 'font-medium'}`}>{n.title}</span>
              <span className="text-sm text-muted-foreground sm:max-w-[50%] sm:truncate">{n.body}</span>
              <span className="text-xs text-muted-foreground">{relativeTime(n.created_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
