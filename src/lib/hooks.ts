import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'

export function useCategories() {
  return useLiveQuery(() => db.categories.filter((c) => !c.deleted).toArray(), [], [])
}

/** Budgets and transactions for months in [from, to] (inclusive, YYYY-MM-01). */
export function useRange(from: string, to: string) {
  const budgets = useLiveQuery(
    () => db.month_budgets.where('month').between(from, to, true, true).filter((r) => !r.deleted).toArray(),
    [from, to],
    [],
  )
  const txns = useLiveQuery(
    () => db.transactions.where('month').between(from, to, true, true).filter((r) => !r.deleted).toArray(),
    [from, to],
    [],
  )
  const metas = useLiveQuery(
    () => db.month_meta.where('month').between(from, to, true, true).filter((r) => !r.deleted).toArray(),
    [from, to],
    [],
  )
  return { budgets, txns, metas }
}
