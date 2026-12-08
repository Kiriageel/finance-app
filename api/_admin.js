// Client Supabase con la chiave segreta (ruolo service_role), condiviso dalle funzioni in /api.
// service_role salta la Row Level Security: ogni funzione deve filtrare SEMPRE per user_id.
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://cynmbslrwiljsjinxqqd.supabase.co';

/** Errore frequente di configurazione: al posto della chiave segreta è stata incollata quella pubblica (anon). */
export function controllaChiaveServizio(chiave) {
  if (!chiave) throw new Error('Variabile SUPABASE_SERVICE_ROLE_KEY mancante su Vercel');
  if (chiave.startsWith('sb_publishable_')) throw new Error('SUPABASE_SERVICE_ROLE_KEY contiene la chiave PUBBLICA (sb_publishable_…): serve quella segreta (sb_secret_… o service_role)');
  const parti = chiave.split('.');
  if (parti.length === 3) {
    try {
      const ruolo = JSON.parse(Buffer.from(parti[1], 'base64url').toString()).role;
      if (ruolo !== 'service_role') throw new Error(`SUPABASE_SERVICE_ROLE_KEY ha ruolo "${ruolo}": serve la chiave service_role`);
    } catch (err) {
      if (/SUPABASE_SERVICE_ROLE_KEY/.test(err.message)) throw err;
    }
  }
}

export function clientAdmin() {
  const chiave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  controllaChiaveServizio(chiave);
  return createClient(SUPABASE_URL, chiave, { auth: { persistSession: false, autoRefreshToken: false } });
}
