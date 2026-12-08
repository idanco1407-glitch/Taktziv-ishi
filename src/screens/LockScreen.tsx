import { useEffect, useState } from 'react'
import { biometricEnabled, checkPin, unlockBiometric } from '../lib/lock'

export default function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(false)

  async function bio() {
    if (await unlockBiometric()) onUnlock()
  }
  useEffect(() => {
    if (biometricEnabled()) void bio()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function press(d: string) {
    const next = (pin + d).slice(0, 8)
    setPin(next)
    setErr(false)
    if (next.length >= 4 && (await checkPin(next))) onUnlock()
    else if (next.length === 8) {
      setErr(true)
      setPin('')
    }
  }

  return (
    <div className="center-screen lock">
      <h1>🔒 תקציב אישי</h1>
      <div className={`dots ${err ? 'shake' : ''}`} dir="ltr">
        {pin.replace(/./g, '●') || 'הקש קוד'}
      </div>
      <div className="keypad" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        {biometricEnabled() ? <button onClick={bio} aria-label="טביעת אצבע">👆</button> : <span />}
        <button onClick={() => press('0')}>0</button>
        <button onClick={() => setPin(pin.slice(0, -1))} aria-label="מחיקה">⌫</button>
      </div>
    </div>
  )
}
