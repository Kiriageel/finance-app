import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://cynmbslrwiljsjinxqqd.supabase.co'
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_1jIJ3p4hx_51r0ae7az11A_UXI17k7F'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
