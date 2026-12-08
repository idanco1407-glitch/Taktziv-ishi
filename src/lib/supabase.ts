import { createClient } from '@supabase/supabase-js'

// Publishable values: safe to ship in the client. Row level security keeps every row private to its owner.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://luaskkbuajonbzsbjatg.supabase.co'
const key = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_8jqnW0cAdhWWFha-ek5QLw_gI4dovE-'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
})
