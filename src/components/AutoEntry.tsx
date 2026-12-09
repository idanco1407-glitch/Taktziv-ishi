import { useEffect, useState } from 'react'
import script from '../../apps-script/Code.js?raw'
import { supabase } from '../lib/supabase'
import FileImport from './FileImport'

async function sha256hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Settings section: Gmail auto entry (Apps Script) and file import. */
export default function AutoEntry() {
  const [status, setStatus] = useState<{ created_at: string; last_used_at: string | null } | null | undefined>(undefined)
  const [code, setCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)

  const refresh = () =>
    void supabase
      .from('ingest_tokens')
      .select('created_at,last_used_at')
      .maybeSingle()
      .then(({ data }) => setStatus(data ?? null))
  useEffect(refresh, [])

  async function connect() {
    if (status && !confirm('ליצור קוד חדש? הסקריפט הקיים יפסיק לעבוד עד שתדביק את הקוד החדש.')) return
    setBusy(true)
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
      const { error } = await supabase.rpc('set_ingest_token', { p_hash: await sha256hex(token) })
      if (error) throw error
      setCode(script.replace('__TOKEN__', token))
      refresh()
    } catch (e) {
      alert('לא הצלחתי ליצור קוד. בדוק חיבור לאינטרנט ונסה שוב.\n' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(code!)
    setCopied(true)
  }

  const when = (s: string | null) => (s ? new Date(s).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : 'עדיין לא')

  return (
    <section className="card auto">
      <div className="tr">
        <span>
          קליטה מ־Gmail
          <br />
          <small className="muted">
            {status === undefined ? '' : status ? `מחובר · קליטה אחרונה: ${when(status.last_used_at)}` : 'לא מחובר'}
          </small>
        </span>
        <span />
        <button onClick={() => void connect()} disabled={busy}>
          {status ? 'קוד חדש' : 'חיבור'}
        </button>
      </div>
      {code && (
        <div className="howto">
          <p className="small">
            הקוד הזה רץ בחשבון Google שלך בלבד. כל 15 דקות הוא בודק מיילים של אישורי תשלום וקבלות, ומוסיף אותם לאפליקציה כ״ממתינות לאישור״. בימי ראשון ב־8:00 הוא שולח לך מייל עם סיכום שבועי.
          </p>
          <ol className="small">
            <li>
              לחץ <b>העתקת הקוד</b>.
            </li>
            <li>
              פתח את{' '}
              <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">
                script.google.com
              </a>{' '}
              (פרויקט חדש), מחק את מה שכתוב שם והדבק.
            </li>
            <li>שמור (Ctrl+S), ולמעלה בחר בפונקציה <b>setup</b> ולחץ <b>הפעלה</b> (Run).</li>
            <li>Google יבקש הרשאה לקרוא מיילים ולשלוח לך מייל. אשר. אם מופיע ״Google hasn't verified this app״, לחץ Advanced ואז Go to.</li>
          </ol>
          <div className="actions">
            <button className="primary" onClick={() => void copy()}>
              {copied ? 'הועתק ✓' : 'העתקת הקוד'}
            </button>
            <button onClick={() => setCode(null)}>סגירה</button>
          </div>
          <p className="muted small">הקוד כולל מפתח אישי. אל תשתף אותו. אם הוא דלף, לחץ ״קוד חדש״ והישן יפסיק לעבוד.</p>
        </div>
      )}
      <div className="tr">
        <span>
          ייבוא קובץ אשראי או בנק
          <br />
          <small className="muted">Excel או CSV מאתר חברת האשראי או הבנק</small>
        </span>
        <span />
        <button onClick={() => setImporting(true)}>בחירת קובץ</button>
      </div>
      {importing && <FileImport onClose={() => setImporting(false)} />}
    </section>
  )
}
