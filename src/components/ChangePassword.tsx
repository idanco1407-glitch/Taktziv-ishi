import { useState } from 'react'
import { supabase } from '../lib/supabase'

/** Set a new account password for the signed-in user. */
export default function ChangePassword({ email }: { email: string }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)

  function toggle() {
    setOpen(!open)
    setPassword('')
    setAgain('')
    setShow(false)
    setMsg(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (password !== again) return setMsg({ text: 'הסיסמאות לא תואמות.', ok: false })
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setMsg({ text: translate(error.code, error.message), ok: false })
    setOpen(false)
    setPassword('')
    setAgain('')
    setMsg({ text: 'הסיסמה הוחלפה. ייתכן שבמכשירים אחרים תצטרך להתחבר שוב עם הסיסמה החדשה.', ok: true })
  }

  const type = show ? 'text' : 'password'
  return (
    <>
      <div className="tr">
        <span>סיסמת החשבון</span>
        <span />
        <button onClick={toggle}>{open ? 'ביטול' : 'החלפת סיסמה'}</button>
      </div>
      {open && (
        <form className="login" onSubmit={submit}>
          {/* Lets the browser's password manager update the right account. */}
          <input type="email" value={email} readOnly hidden autoComplete="username" />
          <label>
            סיסמה חדשה (לפחות 8 תווים)
            <input type={type} dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </label>
          <label>
            שוב הסיסמה החדשה
            <input type={type} dir="ltr" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </label>
          <div className="actions">
            <button className="primary" disabled={busy}>שמירת הסיסמה</button>
            <button type="button" onClick={() => setShow(!show)}>{show ? 'הסתרה' : 'הצגת הסיסמה'}</button>
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? 'note' : 'neg'} role="alert">{msg.text}</p>}
    </>
  )
}

function translate(code: string | undefined, m: string) {
  if (code === 'same_password' || /different from the old|should be different/i.test(m)) return 'הסיסמה החדשה צריכה להיות שונה מהקודמת.'
  if (code === 'weak_password') return 'הסיסמה חלשה מדי. נסה סיסמה ארוכה יותר.'
  if (code === 'reauthentication_needed') return 'צריך התחברות טרייה. התנתק, התחבר שוב ונסה מיד.'
  if (/fetch|network/i.test(m)) return 'אין חיבור לשרת. בדוק את האינטרנט ונסה שוב.'
  return `לא הצלחתי להחליף את הסיסמה: ${m}`
}
