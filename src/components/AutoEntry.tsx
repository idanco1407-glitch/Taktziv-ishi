import { useEffect, useState } from 'react'
import script from '../../apps-script/Code.js?raw'
import { supabase } from '../lib/supabase'
import FileImport from './FileImport'

const TOKEN_KEY = 'ingest-token'
const RPC_URL = 'https://luaskkbuajonbzsbjatg.supabase.co/rest/v1/rpc/ingest_notification'
const KEY = 'sb_publishable_8jqnW0cAdhWWFha-ek5QLw_gI4dovE-'
const RESULT: Record<string, string> = { inserted: 'נקלט', duplicate: 'כפול, דולג', skipped: 'לא תשלום, דולג', 'no amount': 'לא נמצא סכום' }

function Copy({ text, label }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <span className="copy">
      <code dir="ltr">{label ?? text}</code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(text)
          setOk(true)
          setTimeout(() => setOk(false), 1500)
        }}
      >
        {ok ? '✓' : 'העתקה'}
      </button>
    </span>
  )
}

async function tokenHash() {
  const { data } = await supabase.from('ingest_tokens').select('token_hash').maybeSingle()
  return data?.token_hash ?? null
}

async function sha256hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Settings section: Gmail auto entry (Apps Script) and file import. */
export default function AutoEntry() {
  const [status, setStatus] = useState<{ created_at: string; last_used_at: string | null } | null | undefined>(undefined)
  const [code, setCode] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(localStorage.getItem(TOKEN_KEY))
  const [showPhone, setShowPhone] = useState(false)
  const [log, setLog] = useState<{ app: string; title: string; body: string; result: string; created_at: string }[]>([])
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)

  const refresh = () =>
    void supabase
      .from('ingest_tokens')
      .select('created_at,last_used_at,token')
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (error) return
        setStatus(data ?? null)
        if (data?.token) {
          localStorage.setItem(TOKEN_KEY, data.token)
          setToken(data.token)
        } else if (data && localStorage.getItem(TOKEN_KEY)) {
          // Token made on this device before it was kept on the server: store it so other devices can show it.
          const local = localStorage.getItem(TOKEN_KEY)!
          if ((await sha256hex(local)) === (await tokenHash())) await supabase.rpc('set_ingest_token2', { p_token: local })
        }
      })
  useEffect(refresh, [])
  useEffect(() => {
    void supabase
      .from('notification_log')
      .select('app,title,body,result,created_at')
      .order('created_at', { ascending: false })
      .limit(8)
      .then(({ data }) => setLog(data ?? []))
  }, [showPhone])

  async function connect() {
    if (status && !confirm('ליצור קוד חדש? הסקריפט הקיים יפסיק לעבוד עד שתדביק את הקוד החדש.')) return
    setBusy(true)
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
      const { error } = await supabase.rpc('set_ingest_token2', { p_token: token })
      if (error) throw error
      localStorage.setItem(TOKEN_KEY, token)
      setToken(token)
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
        {status && token ? (
          <button onClick={() => setCode(code ? null : script.replace('__TOKEN__', token))}>{code ? 'סגירה' : 'הגדרה'}</button>
        ) : (
          <button onClick={() => void connect()} disabled={busy}>
            {status ? 'קוד חדש' : 'חיבור'}
          </button>
        )}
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
            <button className="link small" onClick={() => void connect()} disabled={busy}>
              יצירת קוד חדש
            </button>
          </div>
          <p className="muted small">הקוד כולל מפתח אישי. אל תשתף אותו. אם הוא דלף, לחץ ״קוד חדש״ והישן יפסיק לעבוד.</p>
        </div>
      )}
      <div className="tr">
        <span>
          קליטה מהתראות בטלפון
          <br />
          <small className="muted">Google Wallet וישראכרט, דרך MacroDroid</small>
        </span>
        <span />
        <button onClick={() => setShowPhone((v) => !v)}>{showPhone ? 'סגירה' : 'הגדרה'}</button>
      </div>
      {showPhone && (
        <div className="howto">
          {!token ? (
            <p className="small">
              קודם צריך קוד אישי. לחץ למעלה על <b>{status ? 'קוד חדש' : 'חיבור'}</b>
              {status ? ' (אחר כך תצטרך להדביק מחדש גם את הסקריפט של Gmail)' : ''}, וחזור לכאן.
            </p>
          ) : (
            <ol className="small">
              <li>
                בטלפון, התקן את <b>MacroDroid</b> מ־Google Play ופתח אותו.
              </li>
              <li>
                <b>Add Macro</b>. בטריגר (Triggers) בחר <b>Notification</b> ← <b>Notification Received</b> ← <b>Select Application(s)</b>, וסמן את <b>Google Wallet</b> ו<b>ישראכרט</b>. בתוכן בחר <b>Any</b>. MacroDroid יבקש גישה להתראות. אשר.
              </li>
              <li>
                בפעולה (Actions) בחר <b>Web Interactions</b> ← <b>HTTP Request</b>, ושם:
                <div className="kv">
                  <span>Method:</span> <Copy text="POST" />
                  <span>URL:</span> <Copy text={RPC_URL} label="…/rpc/ingest_notification" />
                </div>
                בלשונית <b>Headers</b> הוסף שתי שורות:
                <div className="kv">
                  <span>apikey</span> <Copy text={KEY} label="sb_publishable_…" />
                  <span>Authorization</span> <Copy text={'Bearer ' + KEY} label="Bearer sb_publishable_…" />
                </div>
                בלשונית <b>Body</b> בחר <b>Form</b> (Form URL Encoded) והוסף ארבעה שדות:
                <div className="kv">
                  <span>p_token</span> <Copy text={token} label="הקוד האישי שלך" />
                  <span>p_app</span> <span className="muted">לחיצה על ... ← App Name</span>
                  <span>p_title</span> <span className="muted">... ← Notification Title</span>
                  <span>p_text</span> <span className="muted">... ← Notification Text</span>
                </div>
              </li>
              <li>שמור את המאקרו. בפעם הבאה שתשלם, התשלום יופיע תוך כמה שניות תחת "ממתינות לאישור".</li>
            </ol>
          )}
          {log.length > 0 && (
            <div className="small">
              <b>התראות אחרונות שהתקבלו</b>
              {log.map((l, i) => (
                <div key={i} className="muted">
                  {new Date(l.created_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })} · {l.app} · {RESULT[l.result] ?? l.result}: {l.title} {l.body}
                </div>
              ))}
            </div>
          )}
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
