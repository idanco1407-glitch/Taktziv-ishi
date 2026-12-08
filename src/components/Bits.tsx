import { useState } from 'react'
import { ils } from '../lib/model'

export function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? (value / max) * 100 : value > 0 ? 100 : 0
  const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : ''
  return (
    <div className="bar" role="progressbar" aria-valuenow={Math.round(pct)}>
      <div className={cls} style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  )
}

/** A number that turns into an input on tap. */
export function EditableAmount({ value, onSave, placeholder = '—' }: { value: number | null; onSave: (n: number | null) => void; placeholder?: string }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState('')
  if (!edit)
    return (
      <button
        className="editable"
        onClick={(e) => {
          e.stopPropagation()
          setV(value == null ? '' : String(value))
          setEdit(true)
        }}
      >
        {value == null ? placeholder : ils(value)}
      </button>
    )
  const done = () => {
    setEdit(false)
    const s = v.replace(/[,₪\s]/g, '')
    if (s === '') onSave(null)
    else if (Number.isFinite(Number(s))) onSave(Number(s))
  }
  return (
    <input
      className="editable-input"
      autoFocus
      inputMode="decimal"
      dir="ltr"
      value={v}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === 'Enter' && done()}
    />
  )
}

export function Stat({ label, value, tone }: { label: string; value: number; tone?: 'pos' | 'neg' | 'auto' }) {
  const t = tone === 'auto' ? (value < 0 ? 'neg' : 'pos') : tone
  return (
    <div className="stat">
      <div className="muted">{label}</div>
      <div className={`big ${t ?? ''}`}>{ils(value)}</div>
    </div>
  )
}
