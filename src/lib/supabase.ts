import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

const Env = z.object({
  VITE_SUPABASE_URL: z.string().url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(20),
})

const env = Env.safeParse(import.meta.env)

/** True when the app was built without Supabase settings. The UI shows a setup notice. */
export const missingConfig = !env.success

export const supabase = createClient(
  env.success ? env.data.VITE_SUPABASE_URL : 'http://127.0.0.1:54321',
  env.success ? env.data.VITE_SUPABASE_ANON_KEY : 'missing-anon-key-placeholder',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } },
)
