import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, PageLoading } from '@/components/States'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { paymentsEnabled, startCheckout } from '@/lib/api'

export default function AccountPage() {
  const { userId, email, plan, role, loading } = useAuth()
  const [params] = useSearchParams()
  const enabled = useQuery({ queryKey: ['payments-enabled'], queryFn: paymentsEnabled, staleTime: Infinity })

  useEffect(() => {
    document.title = 'Account | Parcel'
  }, [])

  const checkout = useMutation({
    mutationFn: startCheckout,
    onSuccess: (url) => window.location.assign(url),
    onError: (e) => toast.error(e.message),
  })

  if (loading) return <PageLoading />
  if (!userId) {
    return (
      <div className="page py-10">
        <EmptyState
          title="Sign in to manage your plan"
          action={
            <Link to="/login?next=/account" className={buttonVariants()}>
              Sign in with email
            </Link>
          }
        />
      </div>
    )
  }

  const status = params.get('checkout')

  return (
    <div className="page max-w-3xl py-6">
      <h1>Account</h1>
      <p className="mt-1 text-muted-foreground">
        {email}, {role === 'admin' ? 'admin' : 'member'}
      </p>

      {status === 'success' && (
        <Alert className="mt-4">
          <AlertTitle>Payment received</AlertTitle>
          <AlertDescription>Your plan updates as soon as Stripe confirms the subscription, usually within seconds.</AlertDescription>
        </Alert>
      )}
      {status === 'cancelled' && (
        <Alert className="mt-4">
          <AlertTitle>Checkout cancelled</AlertTitle>
          <AlertDescription>Nothing was charged.</AlertDescription>
        </Alert>
      )}

      <section aria-labelledby="plans-title" className="mt-6">
        <h2 id="plans-title">Plan</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <Plan
            name="Free"
            price="$0"
            current={plan === 'free'}
            points={['3 saved searches', 'Alerts on every saved search', 'Full search and map']}
          />
          <Plan
            name="Pro"
            price="$9 a month"
            current={plan === 'pro'}
            points={['Unlimited saved searches', 'Alerts on every saved search', 'Full search and map']}
            action={
              plan === 'pro' ? null : enabled.data ? (
                <Button type="button" onClick={() => checkout.mutate()} disabled={checkout.isPending}>
                  {checkout.isPending ? 'Opening checkout' : 'Upgrade to Pro'}
                </Button>
              ) : (
                <Button type="button" disabled aria-describedby="demo-payments">
                  Upgrade to Pro
                </Button>
              )
            }
          />
        </div>
        {enabled.isSuccess && !enabled.data && (
          <Alert id="demo-payments" className="mt-4">
            <AlertTitle>Demo mode: payments disabled</AlertTitle>
            <AlertDescription>
              No Stripe test keys are set on this deployment. The checkout and webhook code is in place; add
              STRIPE_SECRET_KEY, STRIPE_PRICE_ID and STRIPE_WEBHOOK_SECRET to the Edge Function secrets to turn it on.
            </AlertDescription>
          </Alert>
        )}
        {enabled.data && (
          <p className="mt-3 text-sm text-muted-foreground">
            Stripe test mode. Use card 4242 4242 4242 4242 with any future date and any CVC. No real money moves.
          </p>
        )}
      </section>
    </div>
  )
}

function Plan({
  name,
  price,
  points,
  current,
  action,
}: {
  name: string
  price: string
  points: string[]
  current: boolean
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col rounded-xl border bg-card p-5">
      <h3 className="text-lg">{name}</h3>
      <p className="mt-1 font-heading text-2xl font-bold tabular">{price}</p>
      <ul className="mt-3 flex-1 space-y-1 text-sm">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <div className="mt-4">{current ? <p className="text-sm font-medium">Your current plan</p> : action}</div>
    </div>
  )
}
