import { useEffect, useRef, useState } from 'react'
import { biometricEnabled, checkPin, disableLock, unlockBiometric } from '../lib/lock'
import { supabase } from '../lib/supabase'
import { clearLocal, syncNow, unsyncedCount } from '../lib/sync'

export default function LockScreen({ onUnlock, onForgot }: { onUnlock: () => void; onForgot: () => void }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(false)
  // Kept in a ref too, so fast typing never works from a stale value.
  const pinRef = useRef('')

  function update(next: string) {
    pinRef.current = next
    setPin(next)
    setErr(false)
  }
  function fail() {
    update('')
    setErr(true)
  }

  async function bio() {
    if (await unlockBiometric()) onUnlock()
  }
  useEffect(() => {
    if (biometricEnabled()) void bio()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function press(d: string) {
    const next = (pinRef.current + d).slice(0, 8)
    update(next)
    if (next.length < 4) return
    if (await checkPin(next)) onUnlock()
    else if (next.length === 8 && pinRef.current === next) fail()
  }
  async function submit() {
    const cur = pinRef.current
    if (!cur) return
    if (await checkPin(cur)) onUnlock()
    else if (pinRef.current === cur) fail()
  }
  const back = () => update(pinRef.current.slice(0, -1))

  // Physical keyboard on a computer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (/^[0-9]$/.test(e.key)) void press(e.key)
      else if (e.key === 'Backspace') back()
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) void submit()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function forgot() {
    if (!confirm('לאפס את קוד הנעילה? תצטרך להתחבר מחדש עם המייל והסיסמה.')) return
    await syncNow()
    const n = await unsyncedCount()
    if (n && !confirm(`יש ${n} שינויים שעוד לא נשמרו בשרת, והם יימחקו. להמשיך?`)) return
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) return alert('לא הצלחתי לאפס. נסה שוב.')
    await clearLocal()
    disableLock()
    onForgot()
  }

  return (
    <div className="center-screen lock">
      <h1>🔒 תקציב אישי</h1>
      <div className={`dots ${err ? 'shake' : ''}`} dir="ltr">
        {pin.replace(/./g, '●') || 'הקש קוד'}
      </div>
      {err && <p className="neg" role="alert">הקוד שגוי. נסה שוב.</p>}
      <div className="keypad" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        {biometricEnabled() ? <button onClick={bio} aria-label="טביעת אצבע">👆</button> : <span />}
        <button onClick={() => press('0')}>0</button>
        <button onClick={back} aria-label="מחיקה">⌫</button>
      </div>
      <button className="primary" disabled={!pin} onClick={() => void submit()}>כניסה</button>
      <button className="link" onClick={() => void forgot()}>שכחתי את הקוד</button>
    </div>
  )
}
