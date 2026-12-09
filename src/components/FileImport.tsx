import { useMemo, useState } from 'react'
import { db } from '../lib/db'
import { readFile, type ParsedRow } from '../lib/fileImport'
import { useCategories } from '../lib/hooks'
import { findDuplicate, merchantMap, suggest } from '../lib/merchants'
import { ils, monthFromDate, save, stableId } from '../lib/model'
import { supabase } from '../lib/supabase'
import { KIND_LABEL, KIND_ORDER, type Txn } from '../lib/types'

interface Row extends ParsedRow {
  key: string
  id: string
  pick: boolean
  category: string
  status: 'new' | 'imported' | 'dup'
  dupText?: string
  cardBill?: boolean
}

const CARD_BILL = /כרטיס|אשראי|ישראכרט|מקס|כאל|לאומי קארד|ויזה|max|cal|isracard|visa|mastercard|אמריקן/i

export default function FileImport({ onClose }: { onClose: () => void }) {
  const cats = useCategories().filter((c) => !c.archived)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  async function load(file: File) {
    setError('')
    setBusy(true)
    try {
      const parsed = await readFile(file)
      if (!parsed.length) {
        setError('לא מצאתי תנועות בקובץ. צריך קובץ Excel או CSV עם עמודות של תאריך, בית עסק וסכום.')
        return
      }
      const { data } = await supabase.auth.getSession()
      const uid = data.session?.user.id ?? 'local'
      const map = await merchantMap()
      const dates = parsed.map((r) => r.date).sort()
      const pool = await db.transactions
        .where('date')
        .between(dates[0].slice(0, 8) + '01', dates[dates.length - 1].slice(0, 8) + '31', true, true)
        .filter((t) => !t.deleted)
        .toArray()
      const seen = new Map<string, number>()
      const incomeCat = cats.find((c) => c.kind === 'income')?.id ?? ''
      const out: Row[] = []
      for (const r of parsed) {
        const base = `${r.date}|${r.amount}|${r.credit ? 'c' : 'd'}|${r.merchant}`
        const n = (seen.get(base) ?? 0) + 1
        seen.set(base, n)
        const key = `file:${base}|${n}`
        const id = await stableId(uid, key)
        const existing = pool.find((t) => t.id === id)
        const dup = existing ? null : findDuplicate({ id, amount: r.amount, date: r.date }, pool)
        // A card bill paid from the bank: the purchases themselves come from the card file.
        const cardBill = r.bank && !r.credit && CARD_BILL.test(r.merchant)
        const status: Row['status'] = existing && !existing.deleted ? 'imported' : dup ? 'dup' : 'new'
        out.push({
          ...r,
          key,
          id,
          status,
          dupText: dup ? `${cats.find((c) => c.id === dup.category_id)?.name ?? ''} ${ils(dup.amount)} ${dup.date.slice(8, 10)}/${dup.date.slice(5, 7)}` : undefined,
          pick: status === 'new' && !cardBill,
          cardBill,
          category: suggest(map, r.merchant) ?? dup?.category_id ?? (r.credit && r.bank ? incomeCat : ''),
        })
      }
      out.sort((a, b) => b.date.localeCompare(a.date))
      setRows(out)
    } catch (e) {
      setError('לא הצלחתי לקרוא את הקובץ: ' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const picked = useMemo(() => rows?.filter((r) => r.pick) ?? [], [rows])
  const set = (key: string, ch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...ch } : r)))

  async function doImport() {
    setBusy(true)
    let confirmed = 0
    let pending = 0
    for (const r of picked) {
      const t: Txn = {
        id: r.id,
        category_id: r.category || null,
        date: r.date,
        month: monthFromDate(r.date),
        // A refund on an expense category lowers that expense; money in on an income category is income.
        amount: r.credit && cats.find((c) => c.id === r.category)?.kind !== 'income' ? -r.amount : r.amount,
        note: r.note,
        merchant: r.merchant,
        source: 'file',
        status: r.category ? 'confirmed' : 'pending',
        external_id: r.key.slice(0, 200),
        updated_at: '',
        deleted: false,
      }
      await save('transactions', t)
      if (r.category) confirmed++
      else pending++
    }
    setBusy(false)
    setDone(`יובאו ${confirmed} תנועות.` + (pending ? ` ${pending} בלי קטגוריה מחכות לאישור במסך החודש.` : ''))
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet tall" onClick={(e) => e.stopPropagation()}>
        <h2>ייבוא קובץ אשראי או בנק</h2>
        {!rows && (
          <>
            <p className="muted small">
              מורידים מאתר חברת האשראי או הבנק את פירוט העסקאות כקובץ Excel או CSV, ובוחרים אותו כאן. הקובץ נקרא רק במכשיר שלך.
            </p>
            <label className="filepick">
              <input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} disabled={busy} />
            </label>
            {busy && <p className="muted">קורא…</p>}
          </>
        )}
        {error && <p className="neg">{error}</p>}
        {done && (
          <>
            <p className="pos">{done}</p>
            <button className="primary" onClick={onClose}>
              סגירה
            </button>
          </>
        )}
        {rows && !done && (
          <>
            <p className="muted small">
              נמצאו {rows.length} תנועות. {rows.filter((r) => r.status === 'dup').length > 0 && `${rows.filter((r) => r.status === 'dup').length} נראות כמו משהו שכבר רשמת ולא סומנו. `}
              {rows.filter((r) => r.status === 'imported').length > 0 && `${rows.filter((r) => r.status === 'imported').length} כבר יובאו בעבר. `}
              הקטגוריה מוצעת לפי מה שרשמת בעבר לאותו בית עסק.
            </p>
            <div className="imp-list">
              {rows.map((r) => (
                <div key={r.key} className={`imp-row ${r.pick ? '' : 'off'}`}>
                  <input type="checkbox" checked={r.pick} disabled={r.status === 'imported'} onChange={(e) => set(r.key, { pick: e.target.checked })} />
                  <div className="imp-main">
                    <div className="imp-top">
                      <span>{r.merchant}</span>
                      <b className={r.credit ? 'pos' : ''}>
                        {r.credit ? '+' : ''}
                        {ils(r.amount)}
                      </b>
                    </div>
                    <small className="muted">
                      {r.date.slice(8, 10)}/{r.date.slice(5, 7)}/{r.date.slice(2, 4)}
                      {r.note ? ` · ${r.note}` : ''}
                      {r.status === 'imported' && ' · כבר יובא'}
                    </small>
                    {r.status === 'dup' && <small className="warn-text">ייתכן שכבר רשמת: {r.dupText}</small>}
                    {r.cardBill && <small className="warn-text">נראה כמו חיוב של כרטיס האשראי. כדאי לייבא את פירוט הכרטיס במקום, כדי לא לספור פעמיים.</small>}
                    {r.status !== 'imported' && (
                      <select value={r.category} onChange={(e) => set(r.key, { category: e.target.value, pick: true })}>
                        <option value="">בלי קטגוריה (יחכה לאישור)</option>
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
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="actions sticky">
              <button className="primary" disabled={busy || !picked.length} onClick={() => void doImport()}>
                ייבוא {picked.length} תנועות
              </button>
              <button onClick={onClose}>ביטול</button>
            </div>
          </>
        )}
        {!rows && !done && (
          <div className="actions">
            <button onClick={onClose}>ביטול</button>
          </div>
        )}
      </div>
    </div>
  )
}
