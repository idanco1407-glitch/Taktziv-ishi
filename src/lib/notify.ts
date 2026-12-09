import { liveQuery, type Subscription } from 'dexie'
import { db, kvGet, kvSet } from './db'
import { budgetAlerts } from './insights'
import { currentMonth, ils, summarize } from './model'

const KEY = 'notify-enabled'

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator
export const notifyEnabled = () => notifySupported() && localStorage.getItem(KEY) === '1' && Notification.permission === 'granted'

export async function enableNotify() {
  if (!notifySupported()) return false
  const p = await Notification.requestPermission()
  if (p !== 'granted') return false
  localStorage.setItem(KEY, '1')
  void checkAlerts()
  return true
}
export function disableNotify() {
  localStorage.removeItem(KEY)
}

export async function showNotification(title: string, body: string, tag: string) {
  if (!notifyEnabled()) return
  const reg = await navigator.serviceWorker.getRegistration()
  const opts: NotificationOptions = { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', lang: 'he', dir: 'rtl' }
  if (reg) await reg.showNotification(title, opts)
  else new Notification(title, opts)
}

/**
 * Notify once per category, level and month when spending crosses 80% or 100% of its budget.
 * What was already notified is remembered on this device.
 */
export async function checkAlerts() {
  if (!notifyEnabled()) return
  const month = currentMonth()
  const [cats, budgets, txns] = await Promise.all([
    db.categories.filter((c) => !c.deleted).toArray(),
    db.month_budgets.where('month').equals(month).filter((r) => !r.deleted).toArray(),
    db.transactions.where('month').equals(month).filter((r) => !r.deleted).toArray(),
  ])
  if (!budgets.length) return
  for (const a of budgetAlerts(summarize(month, cats, budgets, txns))) {
    const k = `notified:${month}:${a.key}:${a.level}`
    if (await kvGet(k)) continue
    await kvSet(k, '1')
    // Crossing 100% also covers 80%, so don't send the 80% one afterwards.
    if (a.level === 'over') await kvSet(`notified:${month}:${a.key}:warn`, '1')
    const title = a.level === 'over' ? `חרגת מהתקציב: ${a.name}` : `${Math.floor(a.pct)}% מהתקציב: ${a.name}`
    const body =
      a.level === 'over'
        ? `הוצאת ${ils(a.actual)} מתוך ${ils(a.budget)} (חריגה של ${ils(a.actual - a.budget)}).`
        : `הוצאת ${ils(a.actual)} מתוך ${ils(a.budget)}. נשארו ${ils(a.budget - a.actual)} לחודש.`
    await showNotification(title, body, `budget-${a.key}`)
  }
}

let sub: Subscription | null = null
let timer: ReturnType<typeof setTimeout> | undefined
/** Re-check alerts whenever this month's data changes (new expense, sync from another device). */
export function watchAlerts() {
  if (sub) return
  const month = currentMonth()
  const signature = async () => {
    const t = await db.transactions.where('month').equals(month).toArray()
    const b = await db.month_budgets.where('month').equals(month).toArray()
    return t.reduce((a, x) => a + x.amount, t.length) + '|' + b.map((x) => x.updated_at).join()
  }
  sub = liveQuery(signature).subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(() => void checkAlerts(), 1500)
  })
}
