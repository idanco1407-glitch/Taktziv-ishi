import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useCategories, useRange } from '../lib/hooks'
import { currentMonth, ils, MONTH_NAMES, monthOf, summarize } from '../lib/model'
import { Stat } from '../components/Bits'
import NewYearWizard from '../components/NewYearWizard'

const C = { a: '#5b8def', b: '#93c47d', c: '#f2994a', d: '#b6e1cd', prev: '#9aa4b2' }

export default function YearView({ year, setYear, openMonth }: { year: number; setYear: (y: number) => void; openMonth: (m: string) => void }) {
  const cats = useCategories()
  const { budgets, txns, metas } = useRange(monthOf(year - 1, 1), monthOf(year, 12))
  const [compare, setCompare] = useState(false)
  const [wizard, setWizard] = useState(false)

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => monthOf(year, i + 1)), [year])
  const sums = useMemo(() => months.map((m) => summarize(m, cats, budgets, txns)), [months, cats, budgets, txns])
  const prev = useMemo(
    () => (compare ? Array.from({ length: 12 }, (_, i) => summarize(monthOf(year - 1, i + 1), cats, budgets, txns)) : []),
    [compare, year, cats, budgets, txns],
  )

  const tot = (f: (s: (typeof sums)[number]) => number) => sums.reduce((a, s) => a + f(s), 0)
  const opened = metas.some((m) => m.month.startsWith(String(year)))
  const hasPrevYear = metas.some((m) => m.month.startsWith(String(year - 1)))
  const showWizardCard = !opened && year >= +currentMonth().slice(0, 4) && cats.length > 0

  let cum = 0
  const data = sums.map((s, i) => {
    const si = s.actual.saving + s.actual.investment
    cum += si
    return {
      name: MONTH_NAMES[i].slice(0, 3),
      הכנסות: Math.round(s.incomeActual),
      הוצאות: Math.round(s.totalOut),
      'הכנסות שנה קודמת': prev[i] ? Math.round(prev[i].incomeActual) : undefined,
      'הוצאות שנה קודמת': prev[i] ? Math.round(prev[i].totalOut) : undefined,
      'חיסכון והשקעות': Math.round(si),
      מצטבר: Math.round(cum),
      תוקצב: Math.round(s.budgeted.variable),
      בפועל: Math.round(s.actual.variable),
    }
  })

  const variableCats = cats.filter((c) => c.kind === 'variable')
  const matrix = variableCats
    .map((c) => {
      const vals = sums.map((s) => s.lines.variable.find((l) => l.cat.id === c.id)?.actual ?? 0)
      return { c, vals, total: vals.reduce((a, b) => a + b, 0) }
    })
    .filter((r) => r.total > 0 || !r.c.archived)
    .sort((a, b) => b.total - a.total)

  return (
    <div className="year">
      <div className="monthnav">
        <button onClick={() => setYear(year - 1)} aria-label="שנה קודמת">›</button>
        <h2>סיכום שנתי {year}</h2>
        <button onClick={() => setYear(year + 1)} aria-label="שנה הבאה">‹</button>
      </div>

      {showWizardCard && (
        <section className="card highlight">
          <h3>פתיחת שנת {year}</h3>
          <p>לפני שמתחילים, עבור על הקטגוריות, ההוצאות הקבועות, ההכנסות והחסכונות, ועדכן סכומים לשנה החדשה.</p>
          <button className="primary" onClick={() => setWizard(true)}>
            פתיחת שנה חדשה
          </button>
        </section>
      )}

      <div className="stats">
        <Stat label="סה״כ הכנסות" value={tot((s) => s.incomeActual)} tone="pos" />
        <Stat label="סה״כ חסכונות" value={tot((s) => s.actual.saving)} />
        <Stat label="סה״כ השקעות" value={tot((s) => s.actual.investment)} />
        <Stat label="סה״כ הוצאות קבועות" value={tot((s) => s.actual.fixed)} />
        <Stat label="סה״כ הוצאות משתנות" value={tot((s) => s.actual.variable + s.uncategorized)} />
        <Stat label="הלוואות וחובות" value={tot((s) => s.actual.debt)} />
      </div>

      <section className="card">
        <div className="card-head">
          <h3>הכנסות מול הוצאות</h3>
          {hasPrevYear && (
            <label className="toggle">
              <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} /> השוואה ל־{year - 1}
            </label>
          )}
        </div>
        <div className="chart" dir="ltr">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data} reverseStackOrder>
              <CartesianGrid vertical={false} strokeOpacity={0.15} />
              <XAxis dataKey="name" reversed tick={{ fontSize: 11 }} />
              <YAxis orientation="right" tick={{ fontSize: 11 }} width={48} />
              <Tooltip formatter={(v) => ils(Number(v))} />
              <Legend />
              <Bar dataKey="הכנסות" fill={C.b} radius={[3, 3, 0, 0]} />
              <Bar dataKey="הוצאות" fill={C.c} radius={[3, 3, 0, 0]} />
              {compare && <Bar dataKey="הכנסות שנה קודמת" fill={C.d} radius={[3, 3, 0, 0]} />}
              {compare && <Bar dataKey="הוצאות שנה קודמת" fill={C.prev} radius={[3, 3, 0, 0]} />}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card">
        <h3>חיסכון והשקעות</h3>
        <div className="chart" dir="ltr">
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={data}>
              <CartesianGrid vertical={false} strokeOpacity={0.15} />
              <XAxis dataKey="name" reversed tick={{ fontSize: 11 }} />
              <YAxis orientation="right" tick={{ fontSize: 11 }} width={48} />
              <Tooltip formatter={(v) => ils(Number(v))} />
              <Legend />
              <Bar dataKey="חיסכון והשקעות" fill={C.b} radius={[3, 3, 0, 0]} />
              <Line dataKey="מצטבר" stroke={C.a} strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card">
        <h3>הוצאות משתנות: תוקצב מול בפועל</h3>
        <div className="chart" dir="ltr">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data}>
              <CartesianGrid vertical={false} strokeOpacity={0.15} />
              <XAxis dataKey="name" reversed tick={{ fontSize: 11 }} />
              <YAxis orientation="right" tick={{ fontSize: 11 }} width={48} />
              <Tooltip formatter={(v) => ils(Number(v))} />
              <Legend />
              <Bar dataKey="תוקצב" fill={C.d} radius={[3, 3, 0, 0]} />
              <Bar dataKey="בפועל" fill={C.b} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card">
        <h3>הוצאות משתנות לפי קטגוריה וחודש</h3>
        <div className="scroll-x">
          <table className="matrix">
            <thead>
              <tr>
                <th>קטגוריה</th>
                {MONTH_NAMES.map((m, i) => (
                  <th key={m} className="click" onClick={() => openMonth(months[i])}>
                    {m.slice(0, 3)}
                  </th>
                ))}
                <th>סה״כ</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((r) => (
                <tr key={r.c.id}>
                  <th>{r.c.name}</th>
                  {r.vals.map((v, i) => (
                    <td key={i}>{v ? Math.round(v).toLocaleString('he-IL') : '–'}</td>
                  ))}
                  <td className="strong">{ils(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h3>לפי חודש</h3>
        <div className="tbl">
          <div className="tr th">
            <span>חודש</span>
            <span>הכנסות</span>
            <span>הוצאות</span>
          </div>
          {sums.map((s, i) => (
            <div key={s.month} className="tr click" onClick={() => openMonth(s.month)}>
              <span>{MONTH_NAMES[i]}</span>
              <span>{ils(s.incomeActual)}</span>
              <span>{ils(s.totalOut)}</span>
            </div>
          ))}
        </div>
      </section>

      {wizard && <NewYearWizard year={year} onDone={(m) => { setWizard(false); if (m) openMonth(m) }} />}
    </div>
  )
}
