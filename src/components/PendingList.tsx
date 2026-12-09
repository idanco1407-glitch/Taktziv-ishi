import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { useCategories } from '../lib/hooks'
import { findDuplicate } from '../lib/merchants'
import { ils, patch, remove } from '../lib/model'
import type { Txn } from '../lib/types'

const SOURCE_LABEL: Record<string, string> = { gmail: 'מהמייל', file: 'מקובץ', notification: 'מהתראה' }

/** Payments that came in automatically and wait for a yes. */
export default function PendingList({ onEdit }: { onEdit: (t: Partial<Txn>) => void }) {
  const cats = useCategories()
  const pending = useLiveQuery(() => db.transactions.filter((t) => !t.deleted && t.status === 'pending').toArray(), [], [])
  const nearby = useLiveQuery(
    async () => {
      if (!pending.length) return []
      const dates = pending.map((p) => p.date).sort()
      const from = new Date(Date.parse(dates[0]) - 4 * 86_400_000).toISOString().slice(0, 10)
      const to = new Date(Date.parse(dates[dates.length - 1]) + 4 * 86_400_000).toISOString().slice(0, 10)
      return db.transactions.where('date').between(from, to, true, true).filter((t) => !t.deleted && t.status === 'confirmed').toArray()
    },
    [pending.map((p) => p.id + p.date).join()],
    [],
  )
  if (!pending.length) return null
  const catName = new Map(cats.map((c) => [c.id, c.name]))
  const sorted = [...pending].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <section className="card pending">
      <h3>ממתינות לאישור ({pending.length})</h3>
      {sorted.map((t) => {
        const dup = findDuplicate(t, nearby)
        return (
          <div key={t.id} className="pend">
            <div className="pend-main click" onClick={() => onEdit(t)}>
              <div>
                <div>{t.merchant ?? t.note ?? 'תנועה'}</div>
                <small className="muted">
                  {t.date.slice(8, 10)}/{t.date.slice(5, 7)} · {SOURCE_LABEL[t.source] ?? ''}
                  {t.category_id ? ` · ${catName.get(t.category_id) ?? ''}` : ' · בלי קטגוריה'}
                </small>
                {dup && (
                  <small className="warn-text">
                    {' '}
                    ייתכן שכבר רשמת: {catName.get(dup.category_id ?? '') ?? ''} {ils(dup.amount)} ב־{dup.date.slice(8, 10)}/{dup.date.slice(5, 7)}
                  </small>
                )}
              </div>
              <b>{ils(t.amount)}</b>
            </div>
            <div className="actions">
              {t.category_id && !dup ? (
                <button className="primary" onClick={() => void patch('transactions', t.id, { status: 'confirmed' })}>
                  אישור
                </button>
              ) : (
                <button onClick={() => onEdit(t)}>{t.category_id ? 'בדיקה' : 'בחירת קטגוריה'}</button>
              )}
              {dup ? (
                <button className="primary" onClick={() => void remove('transactions', t.id)}>
                  כבר רשום, להסיר
                </button>
              ) : (
                <button onClick={() => void remove('transactions', t.id)}>לא שלי / להסיר</button>
              )}
              {dup && t.category_id && (
                <button onClick={() => void patch('transactions', t.id, { status: 'confirmed' })}>זה תשלום נוסף</button>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}
