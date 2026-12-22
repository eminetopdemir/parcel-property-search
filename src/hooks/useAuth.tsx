import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'

const Profile = z.object({ id: z.string(), email: z.string(), role: z.enum(['user', 'admin']) })
const Subscription = z.object({ plan: z.enum(['free', 'pro']), status: z.string(), current_period_end: z.string().nullable() })

type AuthState = {
  session: Session | null
  loading: boolean
  userId: string | null
  email: string | null
  role: 'user' | 'admin' | null
  plan: 'free' | 'pro'
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  // The role comes from the profiles table (protected by RLS), never from the client.
  const profile = useQuery({
    queryKey: ['profile', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('id, email, role').eq('id', userId!).single()
      if (error) throw error
      return Profile.parse(data)
    },
  })

  const subscription = useQuery({
    queryKey: ['subscription', userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subscriptions')
        .select('plan, status, current_period_end')
        .eq('user_id', userId!)
        .maybeSingle()
      if (error) throw error
      return data ? Subscription.parse(data) : null
    },
  })

  const value: AuthState = {
    session,
    loading: loading || (Boolean(userId) && profile.isLoading),
    userId,
    email: session?.user.email ?? null,
    role: profile.data?.role ?? null,
    plan: subscription.data?.plan === 'pro' && ['active', 'trialing'].includes(subscription.data.status) ? 'pro' : 'free',
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
