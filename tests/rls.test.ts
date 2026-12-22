/**
 * Row Level Security tests against a running Supabase (local by default).
 *
 *   npx supabase start && npm run test:rls
 *
 * Two throwaway users (alice, bob) are created with the service role, then
 * every check below runs with a normal signed-in client, exactly as the
 * browser would. Skipped when SUPABASE_SERVICE_ROLE_KEY is not set.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const anonKey = process.env.SUPABASE_ANON_KEY ?? ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const run = Boolean(anonKey && serviceKey)

const admin = run ? createClient(url, serviceKey, { auth: { persistSession: false } }) : (null as never)
const tag = randomUUID().slice(0, 8)
const users: { id: string; client: SupabaseClient }[] = []
let createdRunId: number | null = null

async function makeUser(name: string) {
  const email = `${name}-${tag}@example.test`
  const password = randomUUID() // throwaway, never leaves this process
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const client = createClient(url, anonKey, { auth: { persistSession: false } })
  const signIn = await client.auth.signInWithPassword({ email, password })
  if (signIn.error) throw signIn.error
  const u = { id: data.user.id, client }
  users.push(u)
  return u
}

describe.skipIf(!run)('row level security', () => {
  let alice: { id: string; client: SupabaseClient }
  let bob: { id: string; client: SupabaseClient }
  let aliceSearchId: string

  beforeAll(async () => {
    alice = await makeUser('alice')
    bob = await makeUser('bob')
    const { data, error } = await alice.client
      .from('saved_searches')
      .insert({ name: 'Alice in Austin', filters: { city: 'austin' } })
      .select('id')
      .single()
    if (error) throw error
    aliceSearchId = data.id
  })

  afterAll(async () => {
    if (createdRunId) await admin.from('sync_runs').delete().eq('id', createdRunId)
    for (const u of users) await admin.auth.admin.deleteUser(u.id)
  })

  it('a user reads only their own saved searches', async () => {
    const own = await alice.client.from('saved_searches').select('id')
    expect(own.data?.map((r) => r.id)).toEqual([aliceSearchId])
    const other = await bob.client.from('saved_searches').select('id').eq('id', aliceSearchId)
    expect(other.data).toEqual([])
  })

  it("a user cannot change or delete someone else's saved search", async () => {
    await bob.client.from('saved_searches').update({ name: 'hijacked' }).eq('id', aliceSearchId)
    await bob.client.from('saved_searches').delete().eq('id', aliceSearchId)
    const after = await admin.from('saved_searches').select('name').eq('id', aliceSearchId).single()
    expect(after.data?.name).toBe('Alice in Austin')
  })

  it('a user cannot create a saved search on behalf of someone else', async () => {
    const r = await bob.client.from('saved_searches').insert({ user_id: alice.id, name: 'x', filters: {} })
    expect(r.error?.code).toBe('42501')
  })

  it('the free plan stops at three saved searches, enforced in the database', async () => {
    for (const n of [1, 2, 3]) {
      const r = await bob.client.from('saved_searches').insert({ name: `B${n}`, filters: {} })
      expect(r.error).toBeNull()
    }
    const fourth = await bob.client.from('saved_searches').insert({ name: 'B4', filters: {} })
    expect(fourth.error?.code).toBe('42501')
  })

  it('a user cannot promote themselves to admin', async () => {
    await bob.client.from('profiles').update({ role: 'admin' }).eq('id', bob.id)
    const p = await admin.from('profiles').select('role').eq('id', bob.id).single()
    expect(p.data?.role).toBe('user')
  })

  it('a user cannot grant themselves Pro', async () => {
    const r = await bob.client.from('subscriptions').insert({ user_id: bob.id, plan: 'pro', status: 'active' })
    expect(r.error).not.toBeNull()
  })

  it('a user sees only their own notifications and can only change read_at', async () => {
    const { data: n } = await admin
      .from('notifications')
      .insert({ user_id: alice.id, kind: 'new_match', title: 'Test', body: '' })
      .select('id')
      .single()
    expect((await bob.client.from('notifications').select('id').eq('id', n!.id)).data).toEqual([])
    const write = await alice.client.from('notifications').update({ title: 'changed' }).eq('id', n!.id)
    expect(write.error).not.toBeNull()
    const read = await alice.client.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n!.id)
    expect(read.error).toBeNull()
  })

  it('admin-only tables return nothing to a normal user', async () => {
    for (const table of ['sync_runs', 'provider_api_calls', 'search_log', 'sync_checkpoint']) {
      const r = await bob.client.from(table).select('*').limit(1)
      expect(r.data, table).toEqual([])
    }
    const profiles = await bob.client.from('profiles').select('id')
    expect(profiles.data?.map((p) => p.id)).toEqual([bob.id])
  })

  it('an admin can read sync runs and every profile', async () => {
    await admin.from('profiles').update({ role: 'admin' }).eq('id', alice.id)
    const { data: run } = await admin.from('sync_runs').insert({ status: 'ok', api_calls: 0, error: 'rls test row' }).select('id').single()
    createdRunId = run!.id
    const runs = await alice.client.from('sync_runs').select('id').limit(1)
    expect(runs.data?.length).toBe(1)
    const profiles = await alice.client.from('profiles').select('id').in('id', [alice.id, bob.id])
    expect(profiles.data?.length).toBe(2)
  })

  it('the raw provider data and the search cache are closed to clients', async () => {
    for (const table of ['provider_listings', 'search_cache']) {
      const r = await alice.client.from(table).select('*').limit(1)
      expect(r.data, table).toEqual([])
    }
  })

  it('listings are public, but nobody can write them from the client', async () => {
    const anon = createClient(url, anonKey, { auth: { persistSession: false } })
    const read = await anon.from('listings').select('id').limit(1)
    expect(read.data?.length).toBe(1)
    const write = await alice.client.from('listings').update({ price: 1 }).eq('id', read.data![0]!.id)
    const after = await admin.from('listings').select('price').eq('id', read.data![0]!.id).single()
    expect(write.data ?? null).toBeNull()
    expect(after.data?.price).not.toBe(1)
  })
})
