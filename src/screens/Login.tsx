import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const { error, data } =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
    setBusy(false)
    if (error) setMsg(translate(error.message))
    else if (mode === 'up' && !data.session) setMsg('החשבון נוצר. אם הגיע אליך מייל אישור, לחץ על הקישור ואז התחבר כאן.')
  }

  return (
    <div className="center-screen">
      <form className="card login" onSubmit={submit}>
        <h1>תקציב אישי</h1>
        <p className="muted">{mode === 'in' ? 'התחברות' : 'יצירת חשבון'}</p>
        <label>
          מייל
          <input type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label>
          סיסמה
          <input type="password" dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
        </label>
        {msg && <p className="note">{msg}</p>}
        <button className="primary" disabled={busy}>
          {mode === 'in' ? 'כניסה' : 'יצירת חשבון'}
        </button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'אין לך חשבון? יצירת חשבון' : 'יש לך חשבון? התחברות'}
        </button>
      </form>
    </div>
  )
}

function translate(m: string) {
  if (/invalid login/i.test(m)) return 'מייל או סיסמה לא נכונים.'
  if (/not confirmed/i.test(m)) return 'החשבון עוד לא אושר. בדוק את המייל שלך.'
  if (/already registered/i.test(m)) return 'כבר יש חשבון עם המייל הזה. נסה להתחבר.'
  if (/password/i.test(m)) return 'הסיסמה צריכה להיות לפחות 8 תווים.'
  return m
}
