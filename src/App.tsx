import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { startAutoSync, syncNow } from './lib/sync'
import { lockEnabled, lockTimeoutMin } from './lib/lock'
import { currentMonth } from './lib/model'
import { applyTheme } from './lib/theme'
import Login from './screens/Login'
import LockScreen from './screens/LockScreen'
import MonthView from './screens/MonthView'
import YearView from './screens/YearView'
import Settings from './screens/Settings'
import TxnForm from './components/TxnForm'
import SyncBadge from './components/SyncBadge'
import type { Txn } from './lib/types'

type Tab = 'month' | 'year' | 'settings'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [locked, setLocked] = useState(lockEnabled())
  const [tab, setTab] = useState<Tab>('month')
  const [month, setMonth] = useState(currentMonth())
  const [editing, setEditing] = useState<Partial<Txn> | null>(null)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    applyTheme()
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) startAutoSync()
  }, [session])

  // Re-lock after the app has been in the background for a while.
  useEffect(() => {
    let hiddenAt = 0
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (lockEnabled() && hiddenAt && Date.now() - hiddenAt > lockTimeoutMin() * 60_000) setLocked(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  if (session === undefined) return <div className="splash">תקציב אישי</div>
  if (!session) return <Login />
  if (recovering) return <Login recovery onDone={() => setRecovering(false)} />
  if (locked) return <LockScreen onUnlock={() => { setLocked(false); void syncNow() }} />

  return (
    <div className="app">
      <header className="topbar">
        <h1>תקציב אישי</h1>
        <SyncBadge />
      </header>
      <main>
        {tab === 'month' && <MonthView month={month} setMonth={setMonth} onEdit={setEditing} />}
        {tab === 'year' && <YearView year={+month.slice(0, 4)} setYear={(y) => setMonth(`${y}${month.slice(4)}`)} openMonth={(m) => { setMonth(m); setTab('month') }} />}
        {tab === 'settings' && <Settings />}
      </main>
      {tab === 'month' && (
        <button className="fab" aria-label="הוספת תנועה" onClick={() => setEditing({})}>
          +
        </button>
      )}
      <nav className="tabbar">
        <button className={tab === 'month' ? 'on' : ''} onClick={() => setTab('month')}>
          <span>📅</span>חודש
        </button>
        <button className={tab === 'year' ? 'on' : ''} onClick={() => setTab('year')}>
          <span>📊</span>שנה
        </button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>
          <span>⚙️</span>הגדרות
        </button>
      </nav>
      {editing && <TxnForm initial={editing} month={month} onClose={() => setEditing(null)} />}
    </div>
  )
}
