export type Kind = 'income' | 'fixed' | 'variable' | 'saving' | 'investment' | 'debt'
export type BudgetMode = 'amount' | 'percent'

interface Synced {
  id: string
  user_id?: string
  updated_at: string
  deleted: boolean
  /** 1 = local change not yet pushed to the server */
  dirty?: 0 | 1
}

export interface Category extends Synced {
  kind: Kind
  name: string
  sort: number
  color: string | null
  archived: boolean
  /** income: estimated monthly income; fixed: monthly amount; others: default monthly budget */
  default_amount: number
  budget_mode: BudgetMode
  budget_percent: number | null
  /** fixed: day of month the charge is logged */
  day_of_month: number | null
  /** saving: goal; debt: total to repay */
  target_amount: number | null
  target_date: string | null
  /** active range, YYYY-MM-01 (null = open) */
  start_month: string | null
  end_month: string | null
}

export interface MonthBudget extends Synced {
  category_id: string
  month: string
  amount: number
  budget_mode: BudgetMode
  budget_percent: number | null
}

export type Source = 'manual' | 'fixed' | 'import' | 'gmail' | 'file' | 'notification'

export interface Txn extends Synced {
  category_id: string | null
  date: string
  month: string
  amount: number
  note: string | null
  merchant: string | null
  source: Source
  status: 'pending' | 'confirmed'
  external_id: string | null
}

export interface MonthMeta extends Synced {
  month: string
  opened: boolean
  bank_balance: number | null
  bank_actual_end: number | null
  note: string | null
}

export type TableName = 'categories' | 'month_budgets' | 'transactions' | 'month_meta'

export const KIND_LABEL: Record<Kind, string> = {
  income: 'הכנסות',
  fixed: 'הוצאות קבועות',
  variable: 'הוצאות משתנות',
  saving: 'חסכונות',
  investment: 'השקעות',
  debt: 'הלוואות וחובות',
}

export const KIND_ORDER: Kind[] = ['income', 'fixed', 'variable', 'saving', 'investment', 'debt']
