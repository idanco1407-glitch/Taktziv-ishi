import Dexie, { type EntityTable } from 'dexie'
import type { Category, MonthBudget, MonthMeta, Txn } from './types'

export interface KV {
  key: string
  value: string
}

class BudgetDB extends Dexie {
  categories!: EntityTable<Category, 'id'>
  month_budgets!: EntityTable<MonthBudget, 'id'>
  transactions!: EntityTable<Txn, 'id'>
  month_meta!: EntityTable<MonthMeta, 'id'>
  kv!: EntityTable<KV, 'key'>

  constructor() {
    super('taktziv-ishi')
    this.version(1).stores({
      categories: 'id, kind, dirty',
      month_budgets: 'id, month, category_id, [category_id+month], dirty',
      transactions: 'id, month, date, category_id, external_id, dirty',
      month_meta: 'id, month, dirty',
      kv: 'key',
    })
  }
}

export const db = new BudgetDB()

export async function kvGet(key: string) {
  return (await db.kv.get(key))?.value ?? null
}
export async function kvSet(key: string, value: string) {
  await db.kv.put({ key, value })
}
