import { db } from './db'
import { hasSynced, scheduleSync, syncNow } from './sync'
import { supabase } from './supabase'
import type { Category, Kind, MonthBudget, MonthMeta, TableName, Txn } from './types'

// ---------- dates ----------
export const pad = (n: number) => String(n).padStart(2, '0')
export const monthOf = (y: number, m: number) => `${y}-${pad(m)}-01` // m = 1..12
export const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const currentMonth = () => todayISO().slice(0, 8) + '01'
export const monthFromDate = (date: string) => date.slice(0, 8) + '01'
export const addMonths = (month: string, n: number) => {
  const y = +month.slice(0, 4)
  const m = +month.slice(5, 7) - 1 + n
  return monthOf(y + Math.floor(m / 12), ((m % 12) + 12) % 12 + 1)
}
export const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']
export const monthName = (month: string) => MONTH_NAMES[+month.slice(5, 7) - 1]
export const monthLabel = (month: string) => `${monthName(month)} ${month.slice(0, 4)}`
export const daysInMonth = (month: string) => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate()

export const ils = (n: number, digits = 0) => {
  const v = Number.isFinite(n) ? n : 0
  const s = Math.abs(v).toLocaleString('he-IL', { minimumFractionDigits: digits, maximumFractionDigits: 2 })
  return (v < 0 ? '-₪' : '₪') + s
}

// ---------- ids ----------
export const newId = () => crypto.randomUUID()
/** Deterministic UUID so two devices creating the "same" row agree on its id. */
export async function stableId(userId: string, key: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}|${key}`))
  const h = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
async function uid() {
  const { data } = await supabase.auth.getSession()
  const id = data.session?.user.id
  if (!id) throw new Error('not signed in')
  return id
}

// ---------- writes (local first, then sync) ----------
const stamp = () => ({ updated_at: new Date().toISOString(), dirty: 1 as const })

export async function save<T extends { id: string }>(table: TableName, row: T) {
  await db.table(table).put({ deleted: false, ...row, ...stamp() })
  if (table === 'transactions') await settleFuel((row as unknown as Txn).month)
  scheduleSync()
}
export async function patch(table: TableName, id: string, changes: Record<string, unknown>) {
  await db.table(table).update(id, { ...changes, ...stamp() })
  if (table === 'transactions') {
    const t = await db.transactions.get(id)
    if (t) await settleFuel(t.month)
  }
  scheduleSync()
}
export async function remove(table: TableName, id: string) {
  await patch(table, id, { deleted: true })
}

// ---------- fuel ----------
const isFuel = (c: Category) => c.kind === 'fixed' && c.name.includes('דלק')

/** A real fuel payment (not a refund, not one still waiting for approval) recorded in this month. */
async function hasRealPayment(categoryId: string, month: string) {
  const n = await db.transactions
    .where('month')
    .equals(month)
    .filter((t) => t.category_id === categoryId && !t.deleted && t.status === 'confirmed' && t.source !== 'fixed' && t.amount > 0)
    .count()
  return n > 0
}

/** Fuel is logged automatically on its day; once a real payment is recorded, the automatic entry goes away. */
async function settleFuel(month: string) {
  for (const c of await db.categories.filter((c) => !c.deleted && isFuel(c)).toArray()) {
    const auto = await db.transactions.where('external_id').equals(`fixed:${c.id}:${month}`).first()
    if (!auto || auto.deleted || auto.category_id !== c.id || !(await hasRealPayment(c.id, month))) continue
    await db.transactions.update(auto.id, { deleted: true, ...stamp() })
    scheduleSync()
  }
}

// ---------- category helpers ----------
export const activeIn = (c: Category, month: string) =>
  !c.deleted && (!c.start_month || c.start_month <= month) && (!c.end_month || month <= c.end_month)

export const BUDGETED_KINDS: Kind[] = ['income', 'variable', 'saving', 'investment', 'debt']

/**
 * Open a month: create its budget rows from the category defaults (like a new monthly tab in the sheet)
 * and log fixed expenses whose day has arrived. Idempotent.
 */
export async function ensureMonth(month: string) {
  const userId = await uid()
  // Never create month rows before this device has the account's data, or a new
  // device could overwrite budgets that already exist on the server.
  if (!(await hasSynced(userId))) return
  const metaId = await stableId(userId, `mm:${month}`)
  // First time this device sees the month: get what other devices already did in it,
  // so an automatic entry that was replaced there is not created again here.
  if (!(await db.month_meta.get(metaId))) await syncNow()
  const cats = (await db.categories.toArray()).filter((c) => !c.archived && activeIn(c, month))
  const now = currentMonth()
  const today = todayISO()
  // Fixed expenses are logged in the current month, and in a past month only the first
  // time it is opened. A month that already exists keeps what you set (e.g. a paused gym).
  const logFixed = month === now || (month < now && !(await db.month_meta.get(metaId)))

  for (const c of cats) {
    if (BUDGETED_KINDS.includes(c.kind)) {
      const existing = await db.month_budgets.where('[category_id+month]').equals([c.id, month]).first()
      if (!existing) {
        const row: MonthBudget = {
          id: await stableId(userId, `mb:${c.id}:${month}`),
          category_id: c.id,
          month,
          amount: c.default_amount,
          budget_mode: c.budget_mode,
          budget_percent: c.budget_percent,
          updated_at: '',
          deleted: false,
        }
        await save('month_budgets', row)
      }
    }
    if (c.kind === 'fixed' && logFixed && c.default_amount > 0) {
      const day = Math.min(c.day_of_month ?? 1, daysInMonth(month))
      const date = month.slice(0, 8) + pad(day)
      if (date > today) continue
      const ext = `fixed:${c.id}:${month}`
      const id = await stableId(userId, ext)
      if (await db.transactions.get(id)) continue
      if (isFuel(c) && (await hasRealPayment(c.id, month))) continue
      const t: Txn = {
        id,
        category_id: c.id,
        date,
        month,
        amount: c.default_amount,
        note: null,
        merchant: null,
        source: 'fixed',
        status: 'confirmed',
        external_id: ext,
        updated_at: '',
        deleted: false,
      }
      await save('transactions', t)
    }
  }

  if (!(await db.month_meta.get(metaId))) {
    const meta: MonthMeta = {
      id: metaId,
      month,
      opened: true,
      bank_balance: null,
      bank_actual_end: null,
      note: null,
      updated_at: '',
      deleted: false,
    }
    await save('month_meta', meta)
  }
  if (month === now) await settleFuel(month)
}

/** Apply a category's new default to this month and every later month already opened. */
export async function applyDefaultFrom(cat: Category, fromMonth: string) {
  const rows = await db.month_budgets.where('category_id').equals(cat.id).toArray()
  for (const r of rows)
    if (r.month >= fromMonth && !r.deleted)
      await patch('month_budgets', r.id, {
        amount: cat.default_amount,
        budget_mode: cat.budget_mode,
        budget_percent: cat.budget_percent,
      })
}

// ---------- calculations ----------
export interface Line {
  cat: Category
  budget: number
  actual: number
}
export interface MonthSummary {
  month: string
  lines: Record<Kind, Line[]>
  incomeEstimated: number
  incomeActual: number
  budgeted: Record<Kind, number>
  actual: Record<Kind, number>
  /** money out: fixed + variable + saving + investment + debt */
  totalOut: number
  totalBudgetOut: number
  leftToBudget: number
  balance: number
  uncategorized: number
  txns: Txn[]
}

const zero = (): Record<Kind, number> => ({ income: 0, fixed: 0, variable: 0, saving: 0, investment: 0, debt: 0 })

export function summarize(month: string, cats: Category[], budgets: MonthBudget[], txns: Txn[]): MonthSummary {
  const live = txns.filter((t) => !t.deleted && t.month === month && t.status === 'confirmed')
  const byCat = new Map<string, number>()
  let uncategorized = 0
  for (const t of live) {
    if (!t.category_id) uncategorized += t.amount
    else byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount)
  }
  const bByCat = new Map(budgets.filter((b) => b.month === month && !b.deleted).map((b) => [b.category_id, b]))

  const incomeEstimated = cats
    .filter((c) => c.kind === 'income')
    .reduce((s, c) => s + (bByCat.get(c.id)?.amount ?? 0), 0)
  const incomeActual = cats.filter((c) => c.kind === 'income').reduce((s, c) => s + (byCat.get(c.id) ?? 0), 0)
  const incomeBase = incomeActual || incomeEstimated

  const lines = { income: [], fixed: [], variable: [], saving: [], investment: [], debt: [] } as Record<Kind, Line[]>
  const budgeted = zero()
  const actual = zero()
  const sorted = [...cats].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'he'))
  for (const c of sorted) {
    if (c.deleted) continue
    const b = bByCat.get(c.id)
    const act = byCat.get(c.id) ?? 0
    const inRange = activeIn(c, month)
    if (!b && act === 0 && (c.archived || !inRange || c.kind !== 'fixed')) continue
    let budget = 0
    if (c.kind === 'fixed') budget = inRange && !c.archived ? c.default_amount : 0
    else if (b) budget = b.budget_mode === 'percent' && b.budget_percent != null ? (incomeBase * b.budget_percent) / 100 : b.amount
    lines[c.kind].push({ cat: c, budget, actual: act })
    budgeted[c.kind] += budget
    actual[c.kind] += act
  }
  const outKinds: Kind[] = ['fixed', 'variable', 'saving', 'investment', 'debt']
  const totalOut = outKinds.reduce((s, k) => s + actual[k], 0) + uncategorized
  const totalBudgetOut = outKinds.reduce((s, k) => s + budgeted[k], 0)
  return {
    month,
    lines,
    incomeEstimated,
    incomeActual,
    budgeted,
    actual,
    totalOut,
    totalBudgetOut,
    leftToBudget: incomeActual - totalBudgetOut,
    balance: incomeActual - totalOut,
    uncategorized,
    txns: live,
  }
}
