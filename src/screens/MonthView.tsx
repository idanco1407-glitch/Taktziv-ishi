import { useEffect, useMemo, useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useCategories, useRange } from '../lib/hooks'
import { addMonths, currentMonth, ensureMonth, ils, monthLabel, patch, summarize, type Line } from '../lib/model'
import { KIND_LABEL, type Kind, type Txn } from '../lib/types'
import { db } from '../lib/db'
import { Bar, EditableAmount, Stat } from '../components/Bits'
import { budgetAlerts, forecastMonth } from '../lib/insights'
import PendingList from '../components/PendingList'

const LOG_PREVIEW = 5
const COLORS = ['#5b8def', '#f2994a', '#27ae60', '#9b51e0', '#eb5757']

export default function MonthView({ month, setMonth, onEdit }: { month: string; setMonth: (m: string) => void; onEdit: (t: Partial<Txn>) => void }) {
  const cats = useCategories()
  const { budgets, txns, metas } = useRange(month, month)
  const hist = useRange(addMonths(month, -3), addMonths(month, -1))
  const [logFilter, setLogFilter] = useState<Kind | 'all'>('all')
  const [showAllLog, setShowAllLog] = useState(false)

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
  const alerts = useMemo(() => budgetAlerts(s), [s])
  const fc = useMemo(() => forecastMonth(month, cats, s, hist, meta), [month, cats, s, hist.budgets, hist.txns, hist.metas, meta])
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const budgetRow = (catId: string) => budgets.find((b) => b.category_id === catId)

  const overview = [
    { name: 'הוצאות קבועות', budget: s.budgeted.fixed, actual: s.actual.fixed },
    { name: 'הוצאות משתנות', budget: s.budgeted.variable, actual: s.actual.variable + s.uncategorized },
    { name: 'חיסכון והשקעות', budget: s.budgeted.saving + s.budgeted.investment, actual: s.actual.saving + s.actual.investment },
    { name: 'הלוואות וחובות', budget: s.budgeted.debt, actual: s.actual.debt },
  ]

  // Until something besides the automatic fixed expenses is logged, the donut shows the plan.
  const showPlan =
    month >= currentMonth() && overview.some((o) => o.budget > 0) && !s.txns.some((t) => !['income', 'fixed'].includes(catById.get(t.category_id ?? '')?.kind ?? ''))
  const slices = overview.map((o, i) => ({ name: o.name, value: showPlan ? o.budget : o.actual, color: COLORS[i] })).filter((o) => o.value > 0)

  const editBudget = (catId: string) => (n: number | null) => {
    const b = budgetRow(catId)
    if (b) void patch('month_budgets', b.id, { amount: n ?? 0, budget_mode: 'amount', budget_percent: null })
  }

  const section = (kind: Kind, cols: [string, string]) => {
    const lines = s.lines[kind]
    if (!lines.length) return null
    const isFixed = kind === 'fixed'
    const showLeft = kind === 'variable'
    const row = showLeft ? 'tr four' : 'tr'
    return (
      <section className="card">
        <h3>{KIND_LABEL[kind]}</h3>
        <div className="tbl">
          <div className={`${row} th`}>
            <span>{kind === 'income' ? 'מקור הכנסה' : 'קטגוריה'}</span>
            <span>{cols[0]}</span>
            <span>{cols[1]}</span>
            {showLeft && <span>נשאר</span>}
          </div>
          {lines.map((l: Line) => {
            const b = budgetRow(l.cat.id)
            const pct = b?.budget_mode === 'percent' ? ` (${b.budget_percent}%)` : ''
            return (
              <div key={l.cat.id} className={`${row} click`} onClick={() => onEdit({ category_id: l.cat.id })}>
                <span>
                  {l.cat.name}
                  {pct && <small className="muted">{pct}</small>}
                </span>
                <span>{isFixed || !b ? ils(l.budget) : <EditableAmount value={Math.round(l.budget * 100) / 100} onSave={editBudget(l.cat.id)} />}</span>
                <span className={kind !== 'income' && l.budget > 0 && l.actual > l.budget ? 'neg' : ''}>{ils(l.actual)}</span>
                {showLeft && <span className={l.budget - l.actual < 0 ? 'neg' : 'pos'}>{ils(l.budget - l.actual)}</span>}
                {(kind === 'variable' || kind === 'saving') && <Bar value={l.actual} max={l.budget} />}
              </div>
            )
          })}
          <div className={`${row} total`}>
            <span>סה״כ</span>
            <span>{ils(s.budgeted[kind])}</span>
            <span>{ils(s.actual[kind])}</span>
            {showLeft && <span className={s.budgeted[kind] - s.actual[kind] < 0 ? 'neg' : 'pos'}>{ils(s.budgeted[kind] - s.actual[kind])}</span>}
          </div>
        </div>
      </section>
    )
  }

  const expected = meta?.bank_balance != null ? meta.bank_balance + s.incomeActual - s.totalOut : null

  const log = s.txns
    .filter((t) => logFilter === 'all' || catById.get(t.category_id ?? '')?.kind === logFilter)
    .sort((a, b) => b.date.localeCompare(a.date))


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

      <PendingList onEdit={onEdit} />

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
                <Pie data={slices} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="95%" stroke="none" isAnimationActive={false}>
                  {slices.map((o) => (
                    <Cell key={o.name} fill={o.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => ils(Number(v))} />
              </PieChart>
            </ResponsiveContainer>
            {slices.length > 0 && (
              <p className="muted small donut-label" dir="rtl">
                {showPlan ? 'לפי התקציב המתוכנן' : 'לפי הוצאות בפועל'}
              </p>
            )}
          </div>
        </div>
      </section>

      {alerts.length > 0 && (
        <section className="card alerts">
          <h3>שים לב לתקציב</h3>
          {alerts.map((a) => (
            <div key={a.key} className={`alert ${a.level}`}>
              <div className="alert-head">
                <span>{a.level === 'over' ? '🔴' : '🟡'} {a.name}</span>
                <span className="muted small">
                  {ils(a.actual)} מתוך {ils(a.budget)}
                </span>
              </div>
              <small className={a.level === 'over' ? 'neg' : 'muted'}>
                {a.level === 'over' ? `חריגה של ${ils(a.actual - a.budget)}` : `${Math.floor(a.pct)}% נוצל, נשארו ${ils(a.budget - a.actual)}`}
              </small>
              <Bar value={a.actual} max={a.budget} />
            </div>
          ))}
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
          {(showAllLog ? log : log.slice(0, LOG_PREVIEW)).map((t) => {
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
        {log.length > LOG_PREVIEW && (
          <button className="link more" onClick={() => setShowAllLog(!showAllLog)}>
            {showAllLog ? 'הצג פחות' : `הצג עוד (${log.length - LOG_PREVIEW})`}
          </button>
        )}
      </section>

      {section('variable', ['תקציב', 'בפועל'])}
      {section('income', ['משוער', 'בפועל'])}
      {section('fixed', ['סכום', 'נרשם'])}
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

      {s.lines.variable.some((l) => l.budget > 0 || l.actual > 0) && (
        <section className="card left">
          <h3>כמה נשאר בכל קטגוריה</h3>
          {s.lines.variable
            .filter((l) => l.budget > 0 || l.actual > 0)
            .map((l) => {
              const left = l.budget - l.actual
              return (
                <div key={l.cat.id} className="left-row click" onClick={() => onEdit({ category_id: l.cat.id })}>
                  <div className="left-head">
                    <span>{l.cat.name}</span>
                    <b className={left < 0 ? 'neg' : 'pos'}>{left < 0 ? `חריגה ${ils(-left)}` : ils(left)}</b>
                  </div>
                  <Bar value={l.actual} max={l.budget} />
                  <small className="muted">
                    הוצאת {ils(l.actual)} מתוך {ils(l.budget)}
                  </small>
                </div>
              )
            })}
        </section>
      )}

      {fc && (
        <section className="card forecast">
          <div className="card-head">
            <h3>תחזית לסוף החודש</h3>
            <small className="muted">
              יום {fc.day} מתוך {fc.days}
            </small>
          </div>
          <div className="tbl">
            <div className="tr">
              <span>הוצאות משתנות</span>
              <span className="muted small">עד היום {ils(fc.variableActual)}</span>
              <span className={fc.variableBudget > 0 && fc.variableProjected > fc.variableBudget ? 'neg' : ''}>~{ils(fc.variableProjected)}</span>
            </div>
            {fc.variableBudget > 0 && (
              <div className="tr">
                <span>תקציב משתנות</span>
                <span />
                <span>{ils(fc.variableBudget)}</span>
              </div>
            )}
            {fc.fixedRemaining > 0 && (
              <div className="tr">
                <span>קבועות שעוד ירדו</span>
                <span />
                <span>{ils(fc.fixedRemaining)}</span>
              </div>
            )}
            {fc.plannedOut > 0 && (
              <div className="tr">
                <span>חיסכון, השקעות והלוואות שעוד מתוכננים</span>
                <span />
                <span>{ils(fc.plannedOut)}</span>
              </div>
            )}
            <div className="tr total">
              <span>יישאר בסוף החודש</span>
              <span />
              <span className={fc.balanceProjected < 0 ? 'neg' : 'pos'}>~{ils(fc.balanceProjected)}</span>
            </div>
            {fc.bankProjected != null && (
              <div className="tr">
                <span>עו״ש צפוי בסוף החודש</span>
                <span />
                <span className={fc.bankProjected < 0 ? 'neg' : ''}>~{ils(fc.bankProjected)}</span>
              </div>
            )}
          </div>
          {fc.atRisk.length > 0 && (
            <div className="atrisk">
              <small className="muted">בקצב הנוכחי צפויות לחרוג:</small>
              {fc.atRisk.map((r) => (
                <div key={r.cat.id} className="tr">
                  <span>{r.cat.name}</span>
                  <span className="muted small">תקציב {ils(r.budget)}</span>
                  <span className="neg">~{ils(r.projected)}</span>
                </div>
              ))}
            </div>
          )}
          <small className="muted">לפי קצב ההוצאות החודש וממוצע שלושת החודשים הקודמים. קבועות, חיסכון והלוואות לפי התקציב.</small>
        </section>
      )}
    </div>
  )
}
