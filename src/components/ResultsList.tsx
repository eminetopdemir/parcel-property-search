import { Link } from 'react-router-dom'
import { ListingThumb } from '@/components/ListingThumb'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { money, TYPE_LABEL } from '@/lib/filters'
import type { ListingRow } from '@/lib/types'

/** The results ledger: one row per listing, price in tabular figures on the right. */
export function ResultsList({
  rows,
  onHover,
}: {
  rows: ListingRow[]
  onHover: (id: string | null) => void
}) {
  return (
    <ol className="divide-y rounded-xl border bg-card" aria-label="Search results">
      {rows.map((r) => (
        <li key={r.id}>
          <Link
            to={`/listing/${r.id}`}
            className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 transition-colors hover:bg-secondary sm:grid-cols-[96px_minmax(0,1fr)_auto] sm:gap-4"
            onMouseEnter={() => onHover(r.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(r.id)}
            onBlur={() => onHover(null)}
          >
            <ListingThumb id={r.id} type={r.property_type} className="aspect-[4/3] w-full rounded-md" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.address}</span>
              <span className="block truncate text-sm text-muted-foreground">
                {r.city}, {r.state} {r.zip}
              </span>
              <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground tabular">
                {r.property_type === 'land' ? (
                  <span>{TYPE_LABEL.land}</span>
                ) : (
                  <>
                    <span>{r.beds} bd</span>
                    <span>{r.baths} ba</span>
                  </>
                )}
                <span>{r.sqft.toLocaleString('en-US')} sqft</span>
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className="font-heading text-base font-bold tabular sm:text-lg">{money(r.price)}</span>
              {r.status !== 'active' && (
                <Badge variant="secondary">{r.status === 'pending' ? 'Pending' : 'Sold'}</Badge>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  )
}

export function ResultsSkeleton() {
  return (
    <div className="divide-y rounded-xl border bg-card" role="status" aria-label="Loading results">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 sm:grid-cols-[96px_minmax(0,1fr)_auto] sm:gap-4">
          <Skeleton className="aspect-[4/3] w-full rounded-md" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  )
}
