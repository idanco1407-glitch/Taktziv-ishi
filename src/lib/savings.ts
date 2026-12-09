import { addMonths, currentMonth } from './model'
import type { Category, MonthBudget, Txn } from './types'

export interface Pot {
  cat: Category
  balance: number
  /** what this month's budget plans to put in */
  monthlyBudget: number
  /** average actually deposited over the last 3 months (withdrawals included) */
  monthlyAvg: number
  target: number | null
  targetDate: string | null
  monthsLeft: number | null
  /** monthly deposit needed to reach the target on time */
  neededMonthly: number | null
  /** month the target is reached at the current pace */
  eta: string | null
  progress: number | null
}

/** Whole months from `from` to `to` (both YYYY-MM-01), counting the current month. */
export const monthsBetween = (from: string, to: string) =>
  (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1

export function buildPots(cats: Category[], txns: Txn[], budgets: MonthBudget[]): Pot[] {
  const now = currentMonth()
  const last3 = [1, 2, 3].map((n) => addMonths(now, -n))
  return cats
    .filter((c) => !c.deleted && (c.kind === 'saving' || c.kind === 'investment'))
    .map((cat) => {
      const mine = txns.filter((t) => t.category_id === cat.id && !t.deleted && t.status === 'confirmed')
      const balance = mine.reduce((a, t) => a + t.amount, 0)
      const b = budgets.find((x) => x.category_id === cat.id && x.month === now && !x.deleted)
      const monthlyBudget = b ? b.amount : cat.archived ? 0 : cat.default_amount
      const monthlyAvg = mine.filter((t) => last3.includes(t.month)).reduce((a, t) => a + t.amount, 0) / 3
      const target = cat.target_amount && cat.target_amount > 0 ? cat.target_amount : null
      const targetDate = cat.target_date
      const monthsLeft = targetDate ? Math.max(0, monthsBetween(now, targetDate)) : null
      const missing = target != null ? Math.max(0, target - balance) : 0
      const neededMonthly = target != null && monthsLeft != null ? (monthsLeft > 0 ? missing / monthsLeft : missing) : null
      const pace = monthlyBudget > 0 ? monthlyBudget : monthlyAvg
      const eta =
        target == null ? null : missing === 0 ? now : pace > 0 ? addMonths(now, Math.ceil(missing / pace) - 1) : null
      return {
        cat,
        balance,
        monthlyBudget,
        monthlyAvg,
        target,
        targetDate,
        monthsLeft,
        neededMonthly,
        eta,
        progress: target != null ? Math.min(1, Math.max(0, balance / target)) : null,
      }
    })
    .sort((a, b) => Number(a.cat.archived) - Number(b.cat.archived) || a.cat.sort - b.cat.sort)
}

// ---------- simulation ----------
export interface SimPoint {
  month: string
  balance: number
  deposits: number
}

/** Monthly deposits at the end of each month, with a yearly return compounded monthly. */
export function simulate(start: number, monthly: number, annualPct: number, months: number, from = currentMonth()): SimPoint[] {
  const r = Math.pow(1 + annualPct / 100, 1 / 12) - 1
  let bal = start
  let dep = start
  const out: SimPoint[] = [{ month: addMonths(from, -1), balance: start, deposits: start }]
  for (let i = 0; i < months; i++) {
    bal = bal * (1 + r) + monthly
    dep += monthly
    out.push({ month: addMonths(from, i), balance: bal, deposits: dep })
  }
  return out
}

/** First month the balance reaches `target`, or null within 50 years. */
export function reachMonth(start: number, monthly: number, annualPct: number, target: number, from = currentMonth()) {
  if (start >= target) return addMonths(from, -1)
  const pts = simulate(start, monthly, annualPct, 600, from)
  return pts.find((p) => p.balance >= target)?.month ?? null
}
