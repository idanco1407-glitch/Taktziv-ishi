import { useEffect, useMemo, useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useCategories, useRange } from '../lib/hooks'
import { addMonths, currentMonth, ensureMonth, ils, monthLabel, patch, summarize, type Line } from '../lib/model'
import { KIND_LABEL, type Kind, type Txn } from '../lib/types'
import { db } from '../lib/db'
import { Bar, EditableAmount, Stat } from '../components/Bits'

const COLORS = ['#5b8def', '#f2994a', '#27ae60', '#9b51e0', '#eb5757']

export default function MonthView({ month, setMonth, onEdit }: { month: string; setMonth: (m: string) => void; onEdit: (t: Partial<Txn>) => void }) {
  const cats = useCategories()
  const { budgets, txns, metas } = useRange(month, month)
  const [logFilter, setLogFilter] = useState<Kind | 'all'>('all')

  useEffect(() => {
    // Open the month like a new tab in the sheet: current, past, or up to a year ahead.
    if (!cats.length || month > addMonths(currentMonth(), 12)) return
    void (async () => {
      const first = await db.month_meta.orderBy('month').first()
      if (!first || month >= first.month || month === currentMonth()) await ensureMonth(month)
    })()
  }, [month, cats.length])

  const s = useMemo(() => summarize(month, cats, budgets, txns), [month, cats, budgets, txns])
  const meta = metas[0]
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const budgetRow = (catId: string) => budgets.find((b) => b.category_id === catId)

  const overview = [
    { name: 'הוצאות קבועות', budget: s.budgeted.fixed, actual: s.actual.fixed },
    { name: 'הוצאות משתנות', budget: s.budgeted.variable, actual: s.actual.variable + s.uncategorized },
    { name: 'חיסכון והשקעות', budget: s.budgeted.saving + s.budgeted.investment, actual: s.actual.saving + s.actual.investment },
    { name: 'הלוואות וחובות', budget: s.budgeted.debt, actual: s.actual.debt },
  ]

  const editBudget = (catId: string) => (n: number | null) => {
    const b = budgetRow(catId)
    if (b) void patch('month_budgets', b.id, { amount: n ?? 0, budget_mode: 'amount', budget_percent: null })
  }

  const section = (kind: Kind, cols: [string, string]) => {
    const lines = s.lines[kind]
    if (!lines.length) return null
    const isFixed = kind === 'fixed'
    return (
      <section className="card">
        <h3>{KIND_LABEL[kind]}</h3>
        <div className="tbl">
          <div className="tr th">
            <span>{kind === 'income' ? 'מקור הכנסה' : 'קטגוריה'}</span>
            <span>{cols[0]}</span>
            <span>{cols[1]}</span>
          </div>
          {lines.map((l: Line) => {
            const b = budgetRow(l.cat.id)
            const pct = b?.budget_mode === 'percent' ? ` (${b.budget_percent}%)` : ''
            return (
              <div key={l.cat.id} className="tr click" onClick={() => onEdit({ category_id: l.cat.id })}>
                <span>
                  {l.cat.name}
                  {pct && <small className="muted">{pct}</small>}
                </span>
                <span>{isFixed || !b ? ils(l.budget) : <EditableAmount value={Math.round(l.budget * 100) / 100} onSave={editBudget(l.cat.id)} />}</span>
                <span className={kind !== 'income' && l.budget > 0 && l.actual > l.budget ? 'neg' : ''}>{ils(l.actual)}</span>
                {(kind === 'variable' || kind === 'saving') && <Bar value={l.actual} max={l.budget} />}
              </div>
            )
          })}
          <div className="tr total">
            <span>סה״כ</span>
            <span>{ils(s.budgeted[kind])}</span>
            <span>{ils(s.actual[kind])}</span>
          </div>
        </div>
      </section>
    )
  }

  const expected = meta?.bank_balance != null ? meta.bank_balance + s.incomeActual - s.totalOut : null

  const log = s.txns
    .filter((t) => logFilter === 'all' || catById.get(t.category_id ?? '')?.kind === logFilter)
    .sort((a, b) => b.date.localeCompare(a.date))

  const pending = txns.filter((t) => t.status === 'pending')

  return (
    <div className="month">
      <div className="monthnav">
        <button onClick={() => setMonth(addMonths(month, -1))} aria-label="חודש קודם">›</button>
        <h2 onClick={() => setMonth(currentMonth())}>{monthLabel(month)}</h2>
        <button onClick={() => setMonth(addMonths(month, 1))} aria-label="חודש הבא">‹</button>
      </div>

      {!cats.length && (
        <section className="card note">אין עדיין קטגוריות. עבור ל״הגדרות״ כדי להגדיר את התקציב, או חכה לייבוא נתוני 2026.</section>
      )}

      {pending.length > 0 && (
        <section className="card pending">
          <h3>ממתינות לאישור ({pending.length})</h3>
          {pending.map((t) => (
            <div key={t.id} className="tr click" onClick={() => onEdit(t)}>
              <span>{t.merchant ?? t.note ?? 'תנועה'}</span>
              <span>{t.date.slice(8, 10)}/{t.date.slice(5, 7)}</span>
              <span>{ils(t.amount)}</span>
            </div>
          ))}
        </section>
      )}

      <div className="stats">
        <Stat label="הכנסות משוערות" value={s.incomeEstimated} />
        <Stat label="הכנסות בפועל" value={s.incomeActual} tone="pos" />
        <Stat label="סה״כ הוצאות" value={s.totalOut} />
        <Stat label="נשאר החודש" value={s.balance} tone="auto" />
        <Stat label="נשאר לתקצב" value={s.leftToBudget} tone="auto" />
      </div>

      <section className="card">
        <h3>מבט על</h3>
        <div className="overview">
          <div className="tbl">
            <div className="tr th">
              <span />
              <span>תוקצב</span>
              <span>בפועל</span>
            </div>
            {overview.map((o, i) => (
              <div key={o.name} className="tr">
                <span>
                  <i className="dot" style={{ background: COLORS[i] }} />
                  {o.name}
                </span>
                <span>{ils(o.budget)}</span>
                <span className={o.budget > 0 && o.actual > o.budget ? 'neg' : ''}>{ils(o.actual)}</span>
              </div>
            ))}
          </div>
          <div className="chart donut" dir="ltr">
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={overview.filter((o) => o.actual > 0)} dataKey="actual" nameKey="name" innerRadius="60%" outerRadius="95%" stroke="none" isAnimationActive={false}>
                  {overview
                    .map((o, i) => ({ o, i }))
                    .filter(({ o }) => o.actual > 0)
                    .map(({ i }) => (
                      <Cell key={i} fill={COLORS[i]} />
                    ))}
                </Pie>
                <Tooltip formatter={(v) => ils(Number(v))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {section('income', ['משוער', 'בפועל'])}
      {section('fixed', ['סכום', 'נרשם'])}
      {section('variable', ['תקציב', 'בפועל'])}
      {section('saving', ['תקציב', 'נחסך'])}
      {section('investment', ['תקציב', 'הושקע'])}
      {section('debt', ['תשלום חודשי', 'שולם'])}

      {meta && (
        <section className="card">
          <h3>מעקב עו״ש</h3>
          <div className="tbl">
            <div className="tr">
              <span>יתרה בתחילת החודש</span>
              <span />
              <span>
                <EditableAmount value={meta.bank_balance} onSave={(n) => void patch('month_meta', meta.id, { bank_balance: n })} placeholder="הזן" />
              </span>
            </div>
            <div className="tr">
              <span>צפי עו״ש לאחר חיובים</span>
              <span />
              <span>{expected == null ? '—' : ils(expected)}</span>
            </div>
            <div className="tr">
              <span>בפועל בסוף החודש</span>
              <span />
              <span>
                <EditableAmount value={meta.bank_actual_end} onSave={(n) => void patch('month_meta', meta.id, { bank_actual_end: n })} placeholder="הזן" />
              </span>
            </div>
            <div className="tr total">
              <span>הפרש</span>
              <span />
              <span>{expected != null && meta.bank_actual_end != null ? ils(meta.bank_actual_end - expected) : '—'}</span>
            </div>
          </div>
        </section>
      )}

      <section className="card">
        <h3>מעקב הוצאות</h3>
        <div className="chips">
          {(['all', 'variable', 'fixed', 'income', 'saving', 'investment', 'debt'] as const).map((k) => (
            <button key={k} className={logFilter === k ? 'on' : ''} onClick={() => setLogFilter(k)}>
              {k === 'all' ? 'הכל' : KIND_LABEL[k]}
            </button>
          ))}
        </div>
        {log.length === 0 && <p className="muted">אין תנועות.</p>}
        <div className="log">
          {log.map((t) => {
            const c = catById.get(t.category_id ?? '')
            return (
              <div key={t.id} className="logrow click" onClick={() => onEdit(t)}>
                <div>
                  <div>{c?.name ?? 'ללא קטגוריה'}</div>
                  <small className="muted">
                    {t.date.slice(8, 10)}/{t.date.slice(5, 7)}
                    {t.note ? ` · ${t.note}` : ''}
                    {t.source === 'fixed' ? ' · קבוע' : ''}
                  </small>
                </div>
                <div className={c?.kind === 'income' ? 'pos' : ''}>{ils(t.amount, 0)}</div>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
