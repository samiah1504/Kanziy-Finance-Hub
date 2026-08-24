import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && anonKey)

// Only the public anon key is ever used in the browser; RLS protects the data.
export const supabase = createClient(
  url ?? 'https://example.supabase.co',
  anonKey ?? 'missing-anon-key'
)
