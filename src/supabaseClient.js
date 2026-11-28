import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://orjtufnrmrhqbbwjcjht.supabase.co'
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_skT1Hpt0wj9ZmoKQmdjwtA_RI3wGDXb'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
