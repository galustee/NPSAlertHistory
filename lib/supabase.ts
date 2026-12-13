import { createClient } from '@supabase/supabase-js'
import { env } from './env'

// Server-only client. The service key bypasses row level security, so this
// module must never be imported from a client component.
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
})
