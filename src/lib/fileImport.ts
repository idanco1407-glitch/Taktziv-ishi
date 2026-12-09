// Parse credit card / bank exports (Excel or CSV) into rows. Works with the Israeli
// card companies' exports (several tables in one sheet) and bank debit/credit columns.

export interface ParsedRow {
  date: string // YYYY-MM-DD
  merchant: string
  amount: number // positive = money out (or money in when `credit`)
  credit: boolean
  /** from a bank statement (debit/credit columns) rather than a card statement */
  bank: boolean
  note: string | null
}

const HEB_DATE = /תאריך|date/i
const MERCHANT = /בית ה?עסק|שם בית|תיאור|הפעולה|פרטים|merchant|description|payee/i
const CHARGE = /סכום (?:ה)?חיוב|חיוב ב?ש|charge/i
const AMOUNT = /סכום|amount|sum/i
const DEBIT = /חובה|debit/i
const CREDIT = /זכות|credit/i
const NOTE = /הערות|פירוט נוסף|סוג עסקה|notes?/i

interface Mapping {
  date: number
  merchant: number
  amount: number
  debit: number
  credit: number
  note: number
}

const cellText = (v: unknown) => (v == null ? '' : String(v).replace(/[‎‏]/g, '').trim())

function headerMapping(row: unknown[]): Mapping | null {
  const h = row.map(cellText)
  const find = (re: RegExp, not?: RegExp) => h.findIndex((x) => x.length < 40 && re.test(x) && !(not && not.test(x)))
  // Prefer the purchase date over the charge date.
  let date = h.findIndex((x) => HEB_DATE.test(x) && /עסקה|רכישה|ערך|פעולה/.test(x))
  if (date < 0) date = find(HEB_DATE)
  const merchant = find(MERCHANT, HEB_DATE)
  const charge = find(CHARGE)
  const amount = charge >= 0 ? charge : find(AMOUNT, /מקורי|מטבע/)
  const debit = find(DEBIT)
  const credit = find(CREDIT, /כרטיס/)
  if (date < 0 || merchant < 0 || (amount < 0 && debit < 0)) return null
  return { date, merchant, amount, debit, credit, note: find(NOTE) }
}

export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = cellText(v).replace(/[₪,\s]|ש"ח|ש״ח|NIS|ILS/g, '')
  if (!s) return null
  const neg = /^\(.*\)$/.test(s) || s.endsWith('-')
  const n = Number(s.replace(/[()]/g, '').replace(/-$/, ''))
  return Number.isFinite(n) ? (neg ? -n : n) : null
}

const pad = (n: number) => String(n).padStart(2, '0')
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(+v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    // Excel serial date
    const d = new Date(Math.round((v - 25569) * 86_400_000))
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const s = cellText(v)
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/)
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null
    return `${y}-${pad(+m[2])}-${pad(+m[1])}`
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

/** Rows (arrays of cells) from every sheet, in order. */
export function parseRows(rows: unknown[][]): ParsedRow[] {
  const out: ParsedRow[] = []
  let map: Mapping | null = null
  for (const row of rows) {
    if (!row || !row.some((c) => cellText(c))) continue
    const h = headerMapping(row)
    if (h) {
      map = h
      continue
    }
    if (!map) continue
    const date = parseDate(row[map.date])
    const merchant = cellText(row[map.merchant])
    if (!date || !merchant || /^סה["״]?כ/.test(merchant)) continue
    let amount: number | null = null
    let credit = false
    let bank = false
    if (map.debit >= 0 || map.credit >= 0) {
      const d = map.debit >= 0 ? parseAmount(row[map.debit]) : null
      const c = map.credit >= 0 ? parseAmount(row[map.credit]) : null
      if (d || c) bank = true
      if (d) amount = Math.abs(d)
      else if (c) {
        amount = Math.abs(c)
        credit = true
      }
    }
    if (amount == null && map.amount >= 0) {
      const a = parseAmount(row[map.amount])
      if (a != null) {
        amount = Math.abs(a)
        // card exports: negative = refund
        credit = a < 0
      }
    }
    if (!amount) continue
    out.push({ date, merchant, amount: Math.round(amount * 100) / 100, credit, bank, note: map.note >= 0 ? cellText(row[map.note]) || null : null })
  }
  return out
}

export async function readFile(file: File): Promise<ParsedRow[]> {
  const XLSX = await import('xlsx')
  const buf = new Uint8Array(await file.arrayBuffer())
  let wb
  if (/\.(csv|txt)$/i.test(file.name)) {
    let text = new TextDecoder('utf-8').decode(buf)
    if (text.includes('�')) text = new TextDecoder('windows-1255').decode(buf)
    wb = XLSX.read(text, { type: 'string', raw: true })
  } else {
    wb = XLSX.read(buf, { type: 'array', cellDates: true })
  }
  const rows: unknown[][] = []
  for (const name of wb.SheetNames) rows.push(...XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null }))
  return parseRows(rows)
}
