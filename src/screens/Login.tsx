import { useState } from 'react'
import { supabase } from '../lib/supabase'

type Mode = 'in' | 'up' | 'forgot' | 'newpass'

export default function Login({ recovery = false, onDone }: { recovery?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(recovery ? 'newpass' : 'in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin })
      setBusy(false)
      setMsg(error ? translate(error.message) : 'שלחנו לך מייל. לחץ על הקישור שבו כדי לקבוע סיסמה חדשה.')
      return
    }
    if (mode === 'newpass') {
      const { error } = await supabase.auth.updateUser({ password })
      setBusy(false)
      if (error) setMsg(translate(error.message))
      else onDone?.()
      return
    }
    const { error, data } =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
    setBusy(false)
    if (error) setMsg(translate(error.message))
    else if (mode === 'up' && !data.session) setMsg('החשבון נוצר. אם הגיע אליך מייל אישור, לחץ על הקישור ואז התחבר כאן.')
  }

  const title = { in: 'התחברות', up: 'יצירת חשבון', forgot: 'איפוס סיסמה', newpass: 'קביעת סיסמה חדשה' }[mode]
  const action = { in: 'כניסה', up: 'יצירת חשבון', forgot: 'שליחת קישור לאיפוס', newpass: 'שמירת הסיסמה' }[mode]

  return (
    <div className="center-screen">
      <form className="card login" onSubmit={submit}>
        <h1>תקציב אישי</h1>
        <p className="muted">{title}</p>
        {mode !== 'newpass' && (
          <label>
            מייל
            <input type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
        )}
        {mode !== 'forgot' && (
          <label>
            {mode === 'newpass' ? 'סיסמה חדשה' : 'סיסמה'}
            <input type="password" dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          </label>
        )}
        {msg && <p className="note">{msg}</p>}
        <button className="primary" disabled={busy}>
          {action}
        </button>
        {mode === 'in' && (
          <button type="button" className="link" onClick={() => { setMode('forgot'); setMsg(null) }}>
            שכחתי סיסמה
          </button>
        )}
        {mode !== 'newpass' && (
          <button type="button" className="link" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null) }}>
            {mode === 'in' ? 'אין לך חשבון? יצירת חשבון' : 'יש לך חשבון? התחברות'}
          </button>
        )}
      </form>
    </div>
  )
}

function translate(m: string) {
  if (/invalid login/i.test(m)) return 'מייל או סיסמה לא נכונים.'
  if (/not confirmed/i.test(m)) return 'החשבון עוד לא אושר. בדוק את המייל שלך.'
  if (/already registered/i.test(m)) return 'כבר יש חשבון עם המייל הזה. נסה להתחבר.'
  if (/rate limit|security purposes/i.test(m)) return 'יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.'
  if (/same password|different from the old/i.test(m)) return 'הסיסמה החדשה צריכה להיות שונה מהקודמת.'
  if (/password/i.test(m)) return 'הסיסמה צריכה להיות לפחות 8 תווים.'
  return m
}
