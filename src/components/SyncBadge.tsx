import { useEffect, useState } from 'react'
import { onSync, syncNow, type SyncState } from '../lib/sync'

export default function SyncBadge() {
  const [s, setS] = useState<SyncState>({ status: 'idle', lastSync: null })
  useEffect(() => onSync(setS), [])
  const label =
    s.status === 'syncing' ? 'מסנכרן…' : s.status === 'offline' ? 'לא מחובר, נשמר במכשיר' : s.status === 'error' ? 'שגיאת סנכרון' : 'מסונכרן'
  return (
    <button className={`sync ${s.status}`} title={s.error ?? ''} onClick={() => void syncNow()}>
      {s.status === 'idle' ? '✓' : s.status === 'syncing' ? '⟳' : '!'} {label}
    </button>
  )
}
