import { useState } from 'react'
import { db } from '../lib/db'
import { applyDefaultFrom, currentMonth, ils, newId, remove, save, BUDGETED_KINDS } from '../lib/model'
import { KIND_LABEL, KIND_ORDER, type Category, type Kind } from '../lib/types'

const AMOUNT_LABEL: Record<Kind, string> = {
  income: 'הכנסה משוערת לחודש',
  fixed: 'סכום לחודש',
  variable: 'תקציב חודשי',
  saving: 'הפקדה חודשית',
  investment: 'השקעה חודשית',
  debt: 'תשלום חודשי',
}

export function blankCategory(kind: Kind, sort: number): Category {
  return {
    id: newId(),
    kind,
    name: '',
    sort,
    color: null,
    archived: false,
    default_amount: 0,
    budget_mode: 'amount',
    budget_percent: null,
    day_of_month: kind === 'fixed' ? 1 : null,
    target_amount: null,
    target_date: null,
    start_month: null,
    end_month: null,
    updated_at: '',
    deleted: false,
  }
}

export function CategoryForm({ initial, onClose }: { initial: Category; onClose: () => void }) {
  const [c, setC] = useState<Category>(initial)
  const set = <K extends keyof Category>(k: K, v: Category[K]) => setC({ ...c, [k]: v })
  const num = (s: string) => (s.trim() === '' ? null : Number(s))
  const canPercent = c.kind === 'variable' || c.kind === 'saving' || c.kind === 'investment'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!c.name.trim()) return
    const row = { ...c, name: c.name.trim() }
    await save('categories', row)
    if (BUDGETED_KINDS.includes(row.kind)) await applyDefaultFrom(row, currentMonth())
    onClose()
  }

  async function del() {
    const used = await db.transactions.where('category_id').equals(c.id).filter((t) => !t.deleted).count()
    if (used) {
      if (confirm(`יש ${used} תנועות בקטגוריה הזו, ולכן היא תועבר לארכיון ולא תימחק. ההיסטוריה תישמר. להמשיך?`)) {
        await save('categories', { ...c, archived: true })
        onClose()
      }
    } else if (confirm(`למחוק את "${c.name}"?`)) {
      await remove('categories', c.id)
      onClose()
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>
          {initial.name ? 'עריכה' : 'הוספה'}: {KIND_LABEL[c.kind]}
        </h2>
        <label>
          שם
          <input required autoFocus={!initial.name} value={c.name} onChange={(e) => set('name', e.target.value)} />
        </label>

        {canPercent && (
          <div className="seg">
            <button type="button" className={c.budget_mode === 'amount' ? 'on' : ''} onClick={() => set('budget_mode', 'amount')}>
              סכום קבוע
            </button>
            <button type="button" className={c.budget_mode === 'percent' ? 'on' : ''} onClick={() => set('budget_mode', 'percent')}>
              אחוז מההכנסה
            </button>
          </div>
        )}

        {c.budget_mode === 'percent' && canPercent ? (
          <label>
            אחוז מההכנסה בפועל של החודש
            <input inputMode="decimal" dir="ltr" value={c.budget_percent ?? ''} onChange={(e) => set('budget_percent', num(e.target.value))} />
          </label>
        ) : (
          <label>
            {AMOUNT_LABEL[c.kind]}
            <input inputMode="decimal" dir="ltr" value={c.default_amount || ''} onChange={(e) => set('default_amount', num(e.target.value) ?? 0)} />
          </label>
        )}

        {c.kind === 'fixed' && (
          <label>
            יום החיוב בחודש
            <input type="number" min={1} max={31} dir="ltr" value={c.day_of_month ?? 1} onChange={(e) => set('day_of_month', num(e.target.value))} />
          </label>
        )}

        {c.kind === 'saving' && (
          <div className="row2">
            <label>
              יעד (₪)
              <input inputMode="decimal" dir="ltr" value={c.target_amount ?? ''} onChange={(e) => set('target_amount', num(e.target.value))} />
            </label>
            <label>
              תאריך יעד
              <input type="month" value={c.target_date?.slice(0, 7) ?? ''} onChange={(e) => set('target_date', e.target.value ? e.target.value + '-01' : null)} />
            </label>
          </div>
        )}

        {c.kind === 'debt' && (
          <label>
            סה״כ תשלומים
            <input inputMode="decimal" dir="ltr" value={c.target_amount ?? ''} onChange={(e) => set('target_amount', num(e.target.value))} />
          </label>
        )}

        {(c.kind === 'income' || c.kind === 'fixed') && (
          <div className="row2">
            <label>
              מחודש
              <input type="month" value={c.start_month?.slice(0, 7) ?? ''} onChange={(e) => set('start_month', e.target.value ? e.target.value + '-01' : null)} />
            </label>
            <label>
              עד חודש
              <input type="month" value={c.end_month?.slice(0, 7) ?? ''} onChange={(e) => set('end_month', e.target.value ? e.target.value + '-01' : null)} />
            </label>
          </div>
        )}

        {BUDGETED_KINDS.includes(c.kind) && initial.name && <p className="muted small">שינוי סכום חל מהחודש הנוכחי והלאה. חודשים קודמים נשארים כמו שהיו.</p>}

        <div className="actions">
          <button className="primary">שמירה</button>
          <button type="button" onClick={onClose}>
            ביטול
          </button>
          {initial.name && !c.archived && (
            <button type="button" className="danger" onClick={del}>
              מחיקה
            </button>
          )}
          {c.archived && (
            <button type="button" onClick={() => set('archived', false)}>
              החזרה מהארכיון
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

/** The app's version of the sheet's "קובץ נתונים" tab. */
export function CategoryLists({ cats, compact = false }: { cats: Category[]; compact?: boolean }) {
  const [editing, setEditing] = useState<Category | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  return (
    <>
      {KIND_ORDER.map((kind) => {
        const list = cats
          .filter((c) => c.kind === kind && (showArchived || !c.archived))
          .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'he'))
        return (
          <section key={kind} className="card">
            <div className="card-head">
              <h3>{KIND_LABEL[kind]}</h3>
              <button className="link" onClick={() => setEditing(blankCategory(kind, list.length))}>
                + הוספה
              </button>
            </div>
            {list.length === 0 && <p className="muted">אין עדיין.</p>}
            {list.map((c) => (
              <div key={c.id} className={`tr click ${c.archived ? 'archived' : ''}`} onClick={() => setEditing(c)}>
                <span>
                  {c.name}
                  {c.archived && <small className="muted"> (ארכיון)</small>}
                </span>
                <span>{c.budget_mode === 'percent' && c.budget_percent != null ? `${c.budget_percent}%` : ils(c.default_amount)}</span>
                <span className="muted small">
                  {c.kind === 'fixed' && `ב־${c.day_of_month ?? 1} לחודש`}
                  {c.kind === 'saving' && c.target_amount ? `יעד ${ils(c.target_amount)}` : ''}
                  {c.end_month && ` עד ${c.end_month.slice(5, 7)}/${c.end_month.slice(0, 4)}`}
                </span>
              </div>
            ))}
          </section>
        )
      })}
      {!compact && (
        <label className="toggle">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> הצגת ארכיון
        </label>
      )}
      {editing && <CategoryForm initial={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
