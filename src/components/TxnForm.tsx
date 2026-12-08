import { useState } from 'react'
import { useCategories } from '../lib/hooks'
import { monthFromDate, newId, remove, save, todayISO, currentMonth } from '../lib/model'
import { KIND_LABEL, KIND_ORDER, type Txn } from '../lib/types'

export default function TxnForm({ initial, month, onClose }: { initial: Partial<Txn>; month: string; onClose: () => void }) {
  const cats = useCategories().filter((c) => !c.archived || c.id === initial.category_id)
  const defaultDate = month === currentMonth() ? todayISO() : month
  const [amount, setAmount] = useState(initial.amount != null ? String(initial.amount) : '')
  const [categoryId, setCategoryId] = useState(initial.category_id ?? '')
  const [date, setDate] = useState(initial.date ?? defaultDate)
  const [note, setNote] = useState(initial.note ?? '')
  const [txMonth, setTxMonth] = useState(initial.month ?? monthFromDate(initial.date ?? defaultDate))
  const isNew = !initial.id

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const n = Number(amount.replace(/[,₪\s]/g, ''))
    if (!Number.isFinite(n) || n === 0) return
    const t: Txn = {
      id: initial.id ?? newId(),
      category_id: categoryId || null,
      date,
      month: txMonth,
      amount: n,
      note: note.trim() || null,
      merchant: initial.merchant ?? null,
      source: initial.source ?? 'manual',
      status: 'confirmed',
      external_id: initial.external_id ?? null,
      updated_at: '',
      deleted: false,
    }
    await save('transactions', t)
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{isNew ? 'תנועה חדשה' : 'עריכת תנועה'}</h2>
        {initial.status === 'pending' && <p className="note">התנועה נקלטה אוטומטית. בדוק ואשר.</p>}
        <label>
          סכום
          <input inputMode="decimal" dir="ltr" autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </label>
        <label>
          קטגוריה
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
            <option value="">בחר…</option>
            {KIND_ORDER.map((k) => {
              const list = cats.filter((c) => c.kind === k)
              if (!list.length) return null
              return (
                <optgroup key={k} label={KIND_LABEL[k]}>
                  {list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        </label>
        <div className="row2">
          <label>
            תאריך
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                if (isNew) setTxMonth(monthFromDate(e.target.value))
              }}
            />
          </label>
          <label>
            שייך לחודש
            <input type="month" value={txMonth.slice(0, 7)} onChange={(e) => setTxMonth(e.target.value + '-01')} />
          </label>
        </div>
        <label>
          הערות
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="למשל: פיצה עם חברים" />
        </label>
        <div className="actions">
          <button className="primary">{initial.status === 'pending' ? 'אישור' : 'שמירה'}</button>
          <button type="button" onClick={onClose}>
            ביטול
          </button>
          {!isNew && (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                if (confirm('למחוק את התנועה?')) {
                  await remove('transactions', initial.id!)
                  onClose()
                }
              }}
            >
              מחיקה
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
