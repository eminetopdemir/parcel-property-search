import { useEffect, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'

const Email = z.string().trim().email('Enter an email address like name@example.com')
/** Only same-site paths are allowed as a return target. */
const NextPath = z.string().regex(/^\/(?!\/)[\w\-/?=&%.,]*$/).catch('/')

export default function LoginPage() {
  const { userId } = useAuth()
  const [params] = useSearchParams()
  const next = NextPath.parse(params.get('next') ?? '/')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Sign in | Parcel'
  }, [])

  if (userId) return <Navigate to={next} replace />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = Email.safeParse(email)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the email address')
      document.getElementById('email')?.focus()
      return
    }
    setError(null)
    setState('sending')
    const { error: err } = await supabase.auth.signInWithOtp({
      email: parsed.data,
      options: { emailRedirectTo: `${window.location.origin}${next}` },
    })
    if (err) {
      setState('idle')
      setError(
        err.status === 429
          ? 'Too many sign-in emails were sent. Wait a minute and try again.'
          : 'The sign-in email could not be sent. Try again.',
      )
      return
    }
    setState('sent')
  }

  return (
    <div className="page flex justify-center py-12">
      <div className="w-full max-w-sm">
        <h1>Sign in</h1>
        {state === 'sent' ? (
          <div role="status" className="mt-4 space-y-3">
            <p>
              We sent a sign-in link to <strong>{email}</strong>. Open it on this device to continue.
            </p>
            <Button type="button" variant="outline" onClick={() => setState('idle')}>
              Use a different email
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-4 space-y-4">
            <p className="text-muted-foreground">We email you a link. No password needed.</p>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                aria-invalid={Boolean(error)}
                aria-describedby="email-error"
                onChange={(e) => setEmail(e.target.value)}
              />
              <p id="email-error" role="alert" className="min-h-5 text-sm text-destructive">
                {error}
              </p>
            </div>
            <Button type="submit" className="w-full" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending link' : 'Email me a sign-in link'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
