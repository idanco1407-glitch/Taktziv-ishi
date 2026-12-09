import { db } from './db'
import type { Txn } from './types'

export const normMerchant = (s: string | null | undefined) =>
  (s ?? '')
    .toLowerCase()
    .replace(/[‎‏"'״׳.,\-_*]/g, ' ')
    .replace(/\d{3,}/g, ' ') // branch numbers, terminal ids
    .replace(/\s+/g, ' ')
    .trim()

/** merchant -> category id, learned from confirmed transactions (latest wins). */
export async function merchantMap() {
  const txns = await db.transactions.filter((t) => !t.deleted && t.status === 'confirmed' && !!t.merchant && !!t.category_id).toArray()
  txns.sort((a, b) => a.date.localeCompare(b.date))
  const map = new Map<string, string>()
  for (const t of txns) map.set(normMerchant(t.merchant), t.category_id!)
  return map
}

export function suggest(map: Map<string, string>, merchant: string | null | undefined) {
  const k = normMerchant(merchant)
  if (!k) return null
  if (map.has(k)) return map.get(k)!
  // Same business with a different branch suffix, e.g. "שופרסל דיל רחובות" vs "שופרסל דיל".
  for (const [m, c] of map) if (m.length >= 4 && (k.startsWith(m) || m.startsWith(k))) return c
  return null
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/** A confirmed transaction that looks like the same payment (same amount, within 3 days). */
export function findDuplicate(t: Pick<Txn, 'id' | 'amount' | 'date'>, pool: Txn[]) {
  return pool.find((x) => x.id !== t.id && !x.deleted && x.status === 'confirmed' && Math.abs(x.amount - t.amount) < 0.01 && dayDiff(x.date, t.date) <= 3) ?? null
}
