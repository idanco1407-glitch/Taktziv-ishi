import { addMonths, daysInMonth, summarize, todayISO, type MonthSummary } from './model'
import type { Category, MonthBudget, MonthMeta, Txn } from './types'

// ---------- budget alerts (80% / 100%) ----------
export type AlertLevel = 'warn' | 'over'
export interface BudgetAlert {
  /** category id, or 'total' for all variable expenses together */
  key: string
  name: string
  level: AlertLevel
  budget: number
  actual: number
  pct: number
}

const levelOf = (actual: number, budget: number): AlertLevel | null =>
  budget <= 0 ? null : actual >= budget ? 'over' : actual >= budget * 0.8 ? 'warn' : null

/** Variable expense categories (and variable expenses as a whole) at 80% or more of their budget. */
export function budgetAlerts(s: MonthSummary): BudgetAlert[] {
  const out: BudgetAlert[] = []
  for (const l of s.lines.variable) {
    const level = levelOf(l.actual, l.budget)
    if (level) out.push({ key: l.cat.id, name: l.cat.name, level, budget: l.budget, actual: l.actual, pct: (l.actual / l.budget) * 100 })
  }
  const totalActual = s.actual.variable + s.uncategorized
  const total = levelOf(totalActual, s.budgeted.variable)
  if (total)
    out.push({ key: 'total', name: 'כל ההוצאות המשתנות', level: total, budget: s.budgeted.variable, actual: totalActual, pct: (totalActual / s.budgeted.variable) * 100 })
  return out.sort((a, b) => b.pct - a.pct)
}

// ---------- month-end forecast ----------
export interface CatForecast {
  cat: Category
  budget: number
  actual: number
  projected: number
}
export interface Forecast {
  day: number
  days: number
  variableActual: number
  variableProjected: number
  variableBudget: number
  fixedRemaining: number
  plannedOut: number // savings, investments and loan payments still expected
  incomeProjected: number
  outProjected: number
  balanceProjected: number
  bankProjected: number | null
  atRisk: CatForecast[]
}

/**
 * Forecast the end of the current month. Variable spending is projected from this month's pace,
 * blended with the average of the previous three months (the earlier in the month, the more the
 * history counts). Fixed expenses, savings and loan payments are assumed to happen as budgeted.
 */
export function forecastMonth(
  month: string,
  cats: Category[],
  s: MonthSummary,
  hist: { budgets: MonthBudget[]; txns: Txn[]; metas: MonthMeta[] },
  meta: MonthMeta | undefined,
): Forecast | null {
  const today = todayISO()
  if (today.slice(0, 8) + '01' !== month) return null
  const days = daysInMonth(month)
  const day = +today.slice(8, 10)
  const remaining = days - day
  const w = day / days

  // Average per category over the previous months that were in use.
  const prev = [1, 2, 3].map((n) => addMonths(month, -n)).filter((m) => hist.metas.some((x) => x.month === m))
  const histSum = new Map<string, number>()
  let histUncat = 0
  for (const m of prev) {
    const ps = summarize(m, cats, hist.budgets, hist.txns)
    for (const l of ps.lines.variable) histSum.set(l.cat.id, (histSum.get(l.cat.id) ?? 0) + l.actual)
    histUncat += ps.uncategorized
  }
  const n = prev.length
  const project = (actual: number, histTotal: number) => {
    const pace = day > 0 ? actual / day : 0
    const histRate = n ? histTotal / n / days : pace
    return actual + remaining * (w * pace + (1 - w) * histRate)
  }

  const atRisk: CatForecast[] = []
  let variableProjected = 0
  for (const l of s.lines.variable) {
    const projected = Math.round(project(l.actual, histSum.get(l.cat.id) ?? 0))
    variableProjected += projected
    if (l.budget > 0 && l.actual < l.budget && projected > l.budget * 1.02) atRisk.push({ cat: l.cat, budget: l.budget, actual: l.actual, projected })
  }
  variableProjected = Math.round(variableProjected + project(s.uncategorized, histUncat))

  const fixedRemaining = s.lines.fixed.reduce((a, l) => a + Math.max(0, l.budget - l.actual), 0)
  const planned = (['saving', 'investment', 'debt'] as const).flatMap((k) => s.lines[k])
  const plannedOut = planned.reduce((a, l) => a + Math.max(l.budget, l.actual), 0)
  const incomeProjected = s.lines.income.reduce((a, l) => a + Math.max(l.budget, l.actual), 0)
  const outProjected = s.actual.fixed + fixedRemaining + variableProjected + plannedOut
  const balanceProjected = Math.round(incomeProjected - outProjected)

  return {
    day,
    days,
    variableActual: s.actual.variable + s.uncategorized,
    variableProjected,
    variableBudget: s.budgeted.variable,
    fixedRemaining,
    plannedOut: plannedOut - planned.reduce((a, l) => a + l.actual, 0),
    incomeProjected,
    outProjected,
    balanceProjected,
    bankProjected: meta?.bank_balance != null ? meta.bank_balance + balanceProjected : null,
    atRisk: atRisk.sort((a, b) => b.projected / b.budget - a.projected / a.budget),
  }
}
