import { db, kvGet, kvSet } from './db'
import { supabase } from './supabase'
import type { TableName } from './types'

// Order matters: parents before children so foreign keys hold on push.
const TABLES: TableName[] = ['categories', 'month_budgets', 'month_meta', 'transactions']

type Listener = (s: SyncState) => void
export interface SyncState {
  status: 'idle' | 'syncing' | 'offline' | 'error'
  lastSync: string | null
  error?: string
}

let state: SyncState = { status: 'idle', lastSync: null }
const listeners = new Set<Listener>()
function set(s: Partial<SyncState>) {
  state = { ...state, ...s }
  listeners.forEach((l) => l(state))
}
export function onSync(l: Listener) {
  listeners.add(l)
  l(state)
  return () => {
    listeners.delete(l)
  }
}

let running: Promise<void> | null = null
let again = false

/** Push local changes, then pull anything newer from the server. Safe to call often. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await syncOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function syncOnce() {
  if (!navigator.onLine) {
    set({ status: 'offline' })
    return
  }
  const { data: sess } = await supabase.auth.getSession()
  const user = sess.session?.user
  if (!user) return
  set({ status: 'syncing', error: undefined })
  try {
    for (const t of TABLES) await push(t, user.id)
    for (const t of TABLES) await pull(t, user.id)
    await kvSet(`synced:${user.id}`, '1')
    set({ status: 'idle', lastSync: new Date().toISOString() })
  } catch (e) {
    set({ status: navigator.onLine ? 'error' : 'offline', error: String((e as Error)?.message ?? e) })
  }
}

async function push(table: TableName, userId: string) {
  const tbl = db.table(table)
  const rows = await tbl.where('dirty').equals(1).toArray()
  if (!rows.length) return
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const payload = chunk.map((r) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { dirty, server_updated_at, ...rest } = r as Record<string, unknown>
      return { ...rest, user_id: userId }
    })
    const { error } = await supabase.from(table).upsert(payload, { onConflict: 'id' })
    if (error) throw new Error(`${table}: ${error.message}`)
    // Clear the flag only if the row was not changed again while we were pushing.
    await db.transaction('rw', tbl, async () => {
      for (const r of chunk) {
        const cur = await tbl.get(r.id)
        if (cur && cur.updated_at === r.updated_at) await tbl.update(r.id, { dirty: 0 })
      }
    })
  }
}

async function pull(table: TableName, userId: string) {
  const key = `pull:${userId}:${table}`
  let since = (await kvGet(key)) ?? '1970-01-01T00:00:00Z'
  const tbl = db.table(table)
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .gt('server_updated_at', since)
      .order('server_updated_at', { ascending: true })
      .limit(1000)
    if (error) throw new Error(`${table}: ${error.message}`)
    if (!data?.length) break
    await db.transaction('rw', tbl, async () => {
      for (const row of data) {
        const local = await tbl.get(row.id)
        // A local unsent edit that is newer wins; it will be pushed next round.
        if (local?.dirty === 1 && local.updated_at > row.updated_at) continue
        const clean = { ...row, dirty: 0 }
        for (const k of ['amount', 'default_amount', 'budget_percent', 'target_amount', 'bank_balance', 'bank_actual_end'])
          if (k in clean && clean[k] !== null) clean[k] = Number(clean[k])
        await tbl.put(clean)
      }
    })
    since = data[data.length - 1].server_updated_at
    await kvSet(key, since)
    if (data.length < 1000) break
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
/** Debounced sync after a local write. */
export function scheduleSync(ms = 1500) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), ms)
}

export function startAutoSync() {
  window.addEventListener('online', () => void syncNow())
  window.addEventListener('offline', () => set({ status: 'offline' }))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
  setInterval(() => void syncNow(), 60_000)
  void syncNow()
}

/** True once this device has pulled the account's data at least once. */
export async function hasSynced(userId: string) {
  if (await kvGet(`synced:${userId}`)) return true
  await syncNow()
  return !!(await kvGet(`synced:${userId}`))
}

/** Changes on this device that the server doesn't have yet. */
export async function unsyncedCount() {
  const counts = await Promise.all(TABLES.map((t) => db.table(t).where('dirty').equals(1).count()))
  return counts.reduce((a, b) => a + b, 0)
}

/** Wipe local data (on sign-out). */
export async function clearLocal() {
  await Promise.all([...TABLES.map((t) => db.table(t).clear()), db.kv.clear()])
}
