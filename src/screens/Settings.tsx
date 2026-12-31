import { useEffect, useState } from 'react'
import { useCategories } from '../lib/hooks'
import { supabase } from '../lib/supabase'
import { clearLocal } from '../lib/sync'
import { applyTheme, getTheme, type ThemePref } from '../lib/theme'
import {
  biometricAvailable,
  biometricEnabled,
  disableBiometric,
  disableLock,
  enableBiometric,
  lockEnabled,
  lockTimeoutMin,
  setLockTimeoutMin,
  setPin,
} from '../lib/lock'
import { CategoryLists } from '../components/CategoryEditor'
import ChangePassword from '../components/ChangePassword'
import AutoEntry from '../components/AutoEntry'
import { disableNotify, enableNotify, notifyEnabled, notifySupported, showNotification } from '../lib/notify'

export default function Settings() {
  const cats = useCategories()
  const [theme, setTheme] = useState<ThemePref>(getTheme())
  const [lock, setLock] = useState(lockEnabled())
  const [bio, setBio] = useState(biometricEnabled())
  const [bioOk, setBioOk] = useState(false)
  const [email, setEmail] = useState('')
  const [timeout, setTimeoutMin] = useState(lockTimeoutMin())
  const [notify, setNotify] = useState(notifyEnabled())

  useEffect(() => {
    void biometricAvailable().then(setBioOk)
    void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''))
  }, [])

  async function togglePin() {
    if (lock) {
      if (confirm('לבטל את נעילת האפליקציה?')) {
        disableLock()
        setLock(false)
        setBio(false)
      }
      return
    }
    const p = prompt('בחר קוד של 4 עד 8 ספרות')
    if (!p || !/^\d{4,8}$/.test(p)) return alert('הקוד צריך להיות 4 עד 8 ספרות.')
    if (prompt('הקלד שוב את הקוד') !== p) return alert('הקודים לא תואמים.')
    await setPin(p)
    setLock(true)
  }

  async function toggleBio() {
    if (bio) {
      disableBiometric()
      setBio(false)
    } else {
      try {
        await enableBiometric()
        setBio(true)
      } catch {
        alert('לא הצלחתי להפעיל טביעת אצבע במכשיר הזה.')
      }
    }
  }

  return (
    <div className="settings">
      <h2>הגדרות תקציב</h2>
      <p className="muted">כמו ״קובץ נתונים״ בגיליון: מה שמוגדר כאן מופיע בכל חודש. לחיצה על שורה לעריכה.</p>
      <CategoryLists cats={cats} />

      <h2>קליטה אוטומטית</h2>
      <AutoEntry />

      <h2>התראות</h2>
      <section className="card">
        <div className="tr">
          <span>התראה כשקטגוריה מגיעה ל־80% ול־100% מהתקציב</span>
          <span />
          {notifySupported() ? (
            <button
              onClick={async () => {
                if (notify) {
                  disableNotify()
                  setNotify(false)
                } else if (await enableNotify()) setNotify(true)
                else alert('הדפדפן לא אישר התראות. אפשר לאשר בהגדרות האתר בכרום (סמל המנעול ליד הכתובת).')
              }}
            >
              {notify ? 'כיבוי' : 'הפעלה'}
            </button>
          ) : (
            <small className="muted">לא נתמך כאן</small>
          )}
        </div>
        {notify && (
          <div className="tr">
            <span className="muted small">ההתראות מגיעות כשהאפליקציה פתוחה או ברקע. בטלפון כדאי להתקין אותה למסך הבית.</span>
            <span />
            <button onClick={() => void showNotification('תקציב אישי', 'ככה תיראה התראה על התקציב.', 'test')}>בדיקה</button>
          </div>
        )}
      </section>

      <h2>אבטחה ותצוגה</h2>
      <section className="card">
        <div className="tr">
          <span>נעילה בקוד</span>
          <span />
          <button onClick={togglePin}>{lock ? 'כיבוי' : 'הפעלה'}</button>
        </div>
        {lock && bioOk && (
          <div className="tr">
            <span>פתיחה בטביעת אצבע</span>
            <span />
            <button onClick={toggleBio}>{bio ? 'כיבוי' : 'הפעלה'}</button>
          </div>
        )}
        {lock && (
          <div className="tr">
            <span>נעילה אחרי (דקות ברקע)</span>
            <span />
            <select
              value={timeout}
              onChange={(e) => {
                setTimeoutMin(+e.target.value)
                setLockTimeoutMin(+e.target.value)
              }}
            >
              {[0, 1, 5, 15, 60].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="tr">
          <span>ערכת צבעים</span>
          <span />
          <select
            value={theme}
            onChange={(e) => {
              const t = e.target.value as ThemePref
              setTheme(t)
              applyTheme(t)
            }}
          >
            <option value="system">לפי המכשיר</option>
            <option value="dark">כהה</option>
            <option value="light">בהיר</option>
          </select>
        </div>
      </section>

      <section className="card">
        <div className="tr">
          <span>מחובר כ־</span>
          <span dir="ltr" className="muted small">
            {email}
          </span>
          <button
            onClick={async () => {
              if (!confirm('להתנתק? הנתונים שמורים בשרת ויחזרו כשתתחבר.')) return
              await clearLocal()
              disableLock()
              await supabase.auth.signOut()
            }}
          >
            התנתקות
          </button>
        </div>
        <ChangePassword email={email} />
      </section>
    </div>
  )
}
