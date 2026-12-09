import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { db } from '../lib/db'
import { useCategories } from '../lib/hooks'
import { addMonths, currentMonth, ils, monthLabel, MONTH_NAMES } from '../lib/model'
import { buildPots, monthsBetween, reachMonth, simulate, type Pot } from '../lib/savings'
import { blankCategory, CategoryForm } from '../components/CategoryEditor'
import { Bar, Stat } from '../components/Bits'
import type { Category, Txn } from '../lib/types'

const short = (m: string) => `${MONTH_NAMES[+m.slice(5, 7) - 1].slice(0, 3)} ${m.slice(2, 4)}`

export default function SavingsView({ onEdit }: { onEdit: (t: Partial<Txn>) => void }) {
  const cats = useCategories()
  const potIds = useMemo(() => cats.filter((c) => c.kind === 'saving' || c.kind === 'investment').map((c) => c.id), [cats])
  const txns = useLiveQuery(() => db.transactions.where('category_id').anyOf(potIds).filter((t) => !t.deleted).toArray(), [potIds.join()], [])
  const budgets = useLiveQuery(() => db.month_budgets.where('month').equals(currentMonth()).toArray(), [], [])
  const pots = useMemo(() => buildPots(cats, txns, budgets), [cats, txns, budgets])
  const [editing, setEditing] = useState<Category | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const active = pots.filter((p) => !p.cat.archived)
  const archived = pots.filter((p) => p.cat.archived && Math.abs(p.balance) >= 1)
  const total = pots.reduce((a, p) => a + p.balance, 0)
  const monthly = active.reduce((a, p) => a + p.monthlyBudget, 0)

  return (
    <div className="savings">
      <h2>חסכונות והשקעות</h2>
      <div className="stats">
        <Stat label="סה״כ נצבר" value={total} tone="pos" />
        <Stat label="מתוכנן להפקדה החודש" value={monthly} />
      </div>

      {active.map((p) => (
        <PotCard key={p.cat.id} p={p} onEdit={() => setEditing(p.cat)} onTxn={onEdit} />
      ))}
      <button className="link" onClick={() => setEditing(blankCategory('saving', pots.length))}>
        + חיסכון חדש
      </button>

      {archived.length > 0 && (
        <>
          <label className="toggle">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> חסכונות בארכיון עם יתרה ({archived.length})
          </label>
          {showArchived && archived.map((p) => <PotCard key={p.cat.id} p={p} onEdit={() => setEditing(p.cat)} onTxn={onEdit} />)}
        </>
      )}

      <Simulator pots={active} />

      {editing && <CategoryForm initial={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PotCard({ p, onEdit, onTxn }: { p: Pot; onEdit: () => void; onTxn: (t: Partial<Txn>) => void }) {
  const late = p.target != null && p.targetDate && p.eta && p.eta > p.targetDate
  return (
    <section className={`card pot ${p.cat.archived ? 'archived' : ''}`}>
      <div className="card-head">
        <h3>
          {p.cat.name}
          {p.cat.kind === 'investment' && <small className="muted"> · השקעה</small>}
        </h3>
        <button className="link" onClick={onEdit}>
          עריכה
        </button>
      </div>
      <div className="pot-balance">
        <span className="big">{ils(p.balance)}</span>
        {p.target != null && <span className="muted"> מתוך {ils(p.target)}</span>}
      </div>
      {p.target != null && <Bar value={p.balance} max={p.target} />}
      <div className="pot-facts muted small">
        <span>החודש: {ils(p.monthlyBudget)}</span>
        {p.monthlyAvg !== 0 && <span>ממוצע 3 חודשים: {ils(Math.round(p.monthlyAvg))}</span>}
        {p.targetDate && <span>יעד ל־{monthLabel(p.targetDate)}</span>}
      </div>
      {p.target != null && p.balance >= p.target && <p className="pos small">הגעת ליעד 🎉</p>}
      {p.neededMonthly != null && p.balance < (p.target ?? 0) && (
        <p className={`small ${p.monthlyBudget >= p.neededMonthly - 0.5 ? 'pos' : 'neg'}`}>
          כדי להגיע ליעד בזמן צריך {ils(Math.ceil(p.neededMonthly))} בחודש
          {p.monthlyBudget >= p.neededMonthly - 0.5 ? '. אתה בקצב.' : ` (מתוכנן ${ils(p.monthlyBudget)}).`}
        </p>
      )}
      {p.target != null && p.balance < p.target && !p.targetDate && (
        <p className="small muted">{p.eta ? `בקצב הנוכחי תגיע ליעד ב${monthLabel(p.eta)}.` : 'אין הפקדה חודשית מתוכננת, אז אי אפשר לדעת מתי תגיע ליעד.'}</p>
      )}
      {late && p.eta && <p className="small muted">בקצב הנוכחי: {monthLabel(p.eta)}.</p>}
      {p.target == null && !p.cat.archived && (
        <button className="link small" onClick={onEdit}>
          קביעת יעד
        </button>
      )}
      <div className="actions">
        <button onClick={() => onTxn({ category_id: p.cat.id, amount: p.monthlyBudget || undefined, note: 'הפקדה' })}>הפקדה</button>
        <button onClick={() => onTxn({ category_id: p.cat.id, note: 'משיכה' })}>משיכה</button>
      </div>
    </section>
  )
}

function Simulator({ pots }: { pots: Pot[] }) {
  const [potId, setPotId] = useState<string>('all')
  const pot = pots.find((p) => p.cat.id === potId)
  const base = pot ? pot.balance : pots.reduce((a, p) => a + p.balance, 0)
  const baseMonthly = pot ? pot.monthlyBudget : pots.reduce((a, p) => a + p.monthlyBudget, 0)
  const [start, setStart] = useState<string | null>(null)
  const [monthly, setMonthly] = useState<string | null>(null)
  const [ret, setRet] = useState(pot?.cat.kind === 'investment' ? 5 : 0)
  const [until, setUntil] = useState<string | null>(null)
  const [target, setTarget] = useState<string | null>(null)

  const now = currentMonth()
  const s0 = num(start, base)
  const m0 = num(monthly, baseMonthly)
  const end = until ?? pot?.targetDate ?? addMonths(now, 23)
  const months = Math.max(1, Math.min(600, monthsBetween(now, end)))
  const tgt = num(target, pot?.target ?? 0)
  const pts = useMemo(() => simulate(s0, m0, ret, months), [s0, m0, ret, months])
  const last = pts[pts.length - 1]
  const reach = tgt > 0 ? reachMonth(s0, m0, ret, tgt) : null
  const needed = tgt > 0 ? neededMonthly(s0, tgt, ret, months) : null
  const data = pts.map((p) => ({ name: short(p.month), 'יתרה': Math.round(p.balance), 'הופקד': Math.round(p.deposits) }))

  const pick = (id: string) => {
    setPotId(id)
    setStart(null)
    setMonthly(null)
    setUntil(null)
    setTarget(null)
    setRet(pots.find((p) => p.cat.id === id)?.cat.kind === 'investment' ? 5 : 0)
  }

  return (
    <section className="card sim">
      <h3>סימולציית חיסכון</h3>
      <p className="muted small">מה יקרה אם תפקיד סכום קבוע כל חודש. אפשר לשנות כל מספר.</p>
      <label>
        על מה
        <select value={potId} onChange={(e) => pick(e.target.value)}>
          <option value="all">כל החסכונות וההשקעות</option>
          {pots.map((p) => (
            <option key={p.cat.id} value={p.cat.id}>
              {p.cat.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row2">
        <label>
          יש היום
          <input inputMode="decimal" dir="ltr" value={start ?? String(Math.round(base))} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          הפקדה חודשית
          <input inputMode="decimal" dir="ltr" value={monthly ?? String(Math.round(baseMonthly))} onChange={(e) => setMonthly(e.target.value)} />
        </label>
        <label>
          עד חודש
          <input type="month" value={end.slice(0, 7)} min={now.slice(0, 7)} onChange={(e) => e.target.value && setUntil(e.target.value + '-01')} />
        </label>
        <label>
          יעד (לא חובה)
          <input inputMode="decimal" dir="ltr" value={target ?? (pot?.target ? String(pot.target) : '')} placeholder="0" onChange={(e) => setTarget(e.target.value)} />
        </label>
      </div>
      <div>
        <div className="muted small">תשואה שנתית</div>
        <div className="chips">
          {[0, 2, 4, 6, 8].map((r) => (
            <button key={r} className={ret === r ? 'on' : ''} onClick={() => setRet(r)}>
              {r === 0 ? 'בלי תשואה' : `${r}%`}
            </button>
          ))}
        </div>
      </div>

      <div className="sim-result">
        <div>
          ב{monthLabel(end)} יהיו לך <b className="pos">{ils(Math.round(last.balance))}</b>
        </div>
        <div className="muted small">
          מתוכם הפקדת {ils(Math.round(last.deposits))}
          {ret > 0 && ` ורווח משוער ${ils(Math.round(last.balance - last.deposits))}`}
        </div>
        {tgt > 0 && (
          <div className="small">
            {reach ? `תגיע ל־${ils(tgt)} ב${monthLabel(reach)}.` : `בקצב הזה לא תגיע ל־${ils(tgt)}.`}
            {needed != null && needed > 0 && ` כדי להגיע עד ${monthLabel(end)} צריך ${ils(Math.ceil(needed))} בחודש.`}
          </div>
        )}
      </div>

      <div className="chart" dir="ltr">
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
            <XAxis dataKey="name" reversed tick={{ fontSize: 11 }} minTickGap={24} />
            <YAxis orientation="right" tick={{ fontSize: 11 }} width={52} />
            <Tooltip formatter={(v) => ils(Number(v))} />
            <Legend />
            <Area type="monotone" dataKey="יתרה" stroke="#27ae60" fill="#27ae60" fillOpacity={0.25} isAnimationActive={false} />
            <Area type="monotone" dataKey="הופקד" stroke="#5b8def" fill="#5b8def" fillOpacity={0.15} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function num(s: string | null, fallback: number) {
  if (s == null) return fallback
  const n = Number(s.replace(/[,₪\s]/g, ''))
  return Number.isFinite(n) ? n : 0
}

/** Monthly deposit that reaches `target` after `months` deposits. */
function neededMonthly(start: number, target: number, annualPct: number, months: number) {
  const r = Math.pow(1 + annualPct / 100, 1 / 12) - 1
  const grown = start * Math.pow(1 + r, months)
  if (grown >= target) return 0
  const factor = r === 0 ? months : (Math.pow(1 + r, months) - 1) / r
  return (target - grown) / factor
}
