import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ListingThumb } from '@/components/ListingThumb'
import { MortgageCalculator } from '@/components/MortgageCalculator'
import { PriceHistoryChart } from '@/components/PriceHistoryChart'
import { EmptyState, ErrorState, PageLoading } from '@/components/States'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getListing, getPriceHistory } from '@/lib/api'
import { money, TYPE_LABEL } from '@/lib/filters'
import { relativeTime, shortDate } from '@/lib/time'

export default function ListingPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const validId = /^PRV-\d{6}$/.test(id)

  const listing = useQuery({ queryKey: ['listing', id], queryFn: () => getListing(id), enabled: validId })
  const prices = useQuery({ queryKey: ['price-history', id], queryFn: () => getPriceHistory(id), enabled: validId })

  useEffect(() => {
    if (listing.data) document.title = `${listing.data.address}, ${listing.data.city} | Parcel`
  }, [listing.data])

  if (!validId || listing.data === null) {
    return (
      <div className="page py-10">
        <EmptyState
          title="This listing does not exist"
          action={
            <Link to="/" className={buttonVariants({ variant: 'outline' })}>
              Back to search
            </Link>
          }
        >
          It may have been removed by the provider, or the link is incomplete.
        </EmptyState>
      </div>
    )
  }
  if (listing.isPending) return <PageLoading />
  if (listing.isError) {
    return (
      <div className="page py-10">
        <ErrorState title="The listing did not load" detail={listing.error.message} onRetry={() => listing.refetch()} />
      </div>
    )
  }

  const l = listing.data
  const pricePerSqft = Math.round(l.price / l.sqft)

  return (
    <article className="page py-6">
      <Button type="button" variant="link" className="mb-3 px-0" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        Back to results
      </Button>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <ListingThumb
            id={l.id}
            type={l.property_type}
            label={`Illustration of a ${TYPE_LABEL[l.property_type].toLowerCase()}, standing in for photos`}
            fit="meet"
            className="aspect-[16/9] w-full rounded-xl border bg-card"
          />

          <header className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="max-w-none text-3xl">{l.address}</h1>
              <p className="mt-1 text-muted-foreground">
                {l.city}, {l.state} {l.zip}
              </p>
            </div>
            <div className="text-right">
              <p className="font-heading text-3xl font-bold tabular">{money(l.price)}</p>
              <p className="text-sm text-muted-foreground tabular">{money(pricePerSqft)} per sqft</p>
            </div>
          </header>

          <section aria-labelledby="facts-title">
            <h2 id="facts-title" className="visually-hidden">
              Key facts
            </h2>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4">
              <Fact label="Status">
                {l.status === 'active' ? 'For sale' : <Badge variant="secondary">{l.status === 'pending' ? 'Pending' : 'Sold'}</Badge>}
              </Fact>
              <Fact label="Type">{TYPE_LABEL[l.property_type]}</Fact>
              {l.property_type !== 'land' && <Fact label="Bedrooms">{l.beds}</Fact>}
              {l.property_type !== 'land' && <Fact label="Bathrooms">{l.baths}</Fact>}
              <Fact label={l.property_type === 'land' ? 'Lot size' : 'Living area'}>{l.sqft.toLocaleString('en-US')} sqft</Fact>
              <Fact label="Listed">{shortDate(l.listed_at)}</Fact>
              <Fact label="Updated by provider">{relativeTime(l.provider_updated_at)}</Fact>
              <Fact label="Listing id">
                <span className="mono text-sm">{l.id}</span>
              </Fact>
            </dl>
          </section>

          {l.description && (
            <section aria-labelledby="about-title">
              <h2 id="about-title">About this property</h2>
              <p className="mt-2">{l.description}</p>
            </section>
          )}

          <section aria-labelledby="history-title" className="rounded-xl border bg-card p-5">
            <h2 id="history-title" className="mb-3">
              Price history
            </h2>
            {prices.isPending && <Skeleton className="h-48 w-full" />}
            {prices.isError && <ErrorState title="Price history did not load" onRetry={() => prices.refetch()} />}
            {prices.data && <PriceHistoryChart points={prices.data} currentPrice={l.price} />}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-[4.5rem] lg:self-start">
          <MortgageCalculator price={l.price} />
          <p className="text-sm text-muted-foreground">
            Last synced from the provider {relativeTime(l.synced_at)}. Photos are generated placeholders.
          </p>
        </aside>
      </div>
    </article>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular">{children}</dd>
    </div>
  )
}
