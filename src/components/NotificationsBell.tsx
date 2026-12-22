import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { listNotifications, markNotificationsRead } from '@/lib/api'
import { relativeTime } from '@/lib/time'

export function NotificationsBell() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => listNotifications(20), refetchInterval: 60_000 })
  const unread = (q.data ?? []).filter((n) => !n.read_at)

  const markRead = useMutation({
    mutationFn: () => markNotificationsRead(unread.map((n) => n.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })

  const label = unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'

  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" aria-label={label} className="relative" />}>
        <BellIcon aria-hidden />
        {unread.length > 0 && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[11px] leading-4 font-medium text-primary-foreground tabular"
          >
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-base">Notifications</h2>
          {unread.length > 0 && (
            <Button type="button" variant="link" size="sm" className="px-0" onClick={() => markRead.mutate()} disabled={markRead.isPending}>
              Mark all as read
            </Button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {q.isLoading && (
            <div className="space-y-3 p-4" role="status" aria-label="Loading notifications">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          )}
          {q.isError && <p className="p-4 text-sm">Notifications could not load. They will retry in a minute.</p>}
          {q.data?.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">
              Nothing yet. Turn on alerts for a saved search and new matches show up here after the next sync.
            </p>
          )}
          <ul>
            {q.data?.map((n) => (
              <li key={n.id} className="border-b last:border-0">
                <Link
                  to={n.listing_id ? `/listing/${n.listing_id}` : '/dashboard'}
                  className="block px-4 py-3 transition-colors hover:bg-secondary"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={n.read_at ? 'text-sm' : 'text-sm font-medium'}>{n.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(n.created_at)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  )
}
