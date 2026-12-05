// Notifiche push di FinanceApp.
//   GET  /api/notifiche?azione=chiave  → { publicKey }  (chiave VAPID pubblica per iscrivere il dispositivo)
//   POST /api/notifiche?azione=prova   → notifica di prova ai dispositivi dell'utente (Authorization: Bearer <token Supabase>)
//   GET  /api/notifiche                → controllo giornaliero (cron Vercel, Authorization: Bearer <CRON_SECRET>)
//
// Variabili d'ambiente su Vercel: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET
// (facoltative: SUPABASE_URL, VAPID_SUBJECT).

import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';
import { pianificaNotifiche } from './_pianifica.js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://cynmbslrwiljsjinxqqd.supabase.co';

function clientAdmin() {
  const chiave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chiave) throw new Error('SUPABASE_SERVICE_ROLE_KEY mancante');
  return createClient(SUPABASE_URL, chiave, { auth: { persistSession: false, autoRefreshToken: false } });
}

function configuraVapid(req) {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error('Chiavi VAPID mancanti');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || `https://${req.headers.host}`, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

/** Invia e rimuove le iscrizioni scadute (dispositivo disinstallato o permesso revocato). */
async function invia(db, invii) {
  let inviate = 0;
  const scadute = new Set();
  await Promise.all(invii.map(async ({ iscrizione, messaggio }) => {
    try {
      await webpush.sendNotification(
        { endpoint: iscrizione.endpoint, keys: { p256dh: iscrizione.p256dh, auth: iscrizione.auth } },
        JSON.stringify(messaggio),
        { TTL: 60 * 60 * 20, urgency: 'normal' }
      );
      inviate++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) scadute.add(iscrizione.endpoint);
      else console.warn('[notifiche] invio non riuscito', err.statusCode, err.body || err.message);
    }
  }));
  if (scadute.size) await db.from('push_iscrizioni').delete().in('endpoint', [...scadute]);
  return { inviate, rimosse: scadute.size };
}

export default async function handler(req, res) {
  const azione = req.query.azione;

  if (azione === 'chiave') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ publicKey: process.env.VAPID_PUBLIC_KEY || null });
  }

  try {
    if (azione === 'prova') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });
      configuraVapid(req);
      const db = clientAdmin();
      const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const { data: utente, error } = await db.auth.getUser(token);
      if (error || !utente?.user) return res.status(401).json({ error: 'Sessione non valida' });
      const { data: iscrizioni = [] } = await db.from('push_iscrizioni').select('*').eq('user_id', utente.user.id);
      const esito = await invia(db, (iscrizioni || []).map(iscrizione => ({
        iscrizione,
        messaggio: { titolo: 'Notifiche attive ✓', corpo: `Riceverai qui i promemoria di FinanceApp (${iscrizione.dispositivo || 'questo dispositivo'}).`, url: '/', tag: 'prova' }
      })));
      return res.status(200).json(esito);
    }

    // Controllo giornaliero: solo il cron di Vercel (o chi conosce CRON_SECRET)
    const segreto = process.env.CRON_SECRET;
    if (!segreto || req.headers.authorization !== `Bearer ${segreto}`) {
      return res.status(401).json({ error: 'Non autorizzato' });
    }
    configuraVapid(req);
    const db = clientAdmin();
    const adesso = new Date();
    const da = new Date(adesso.getTime() - 24 * 3600e3).toISOString();
    const a = new Date(adesso.getTime() + 3 * 24 * 3600e3).toISOString();
    const [{ data: spese, error: e1 }, { data: iscrizioni, error: e2 }] = await Promise.all([
      db.from('spese_ricorrenti').select('user_id, nome, importo, data_prossima_scadenza').gte('data_prossima_scadenza', da).lte('data_prossima_scadenza', a),
      db.from('push_iscrizioni').select('*')
    ]);
    if (e1 || e2) throw e1 || e2;
    const invii = pianificaNotifiche({ spese: spese || [], iscrizioni: iscrizioni || [], adesso });
    const esito = await invia(db, invii);
    return res.status(200).json({ pianificate: invii.length, ...esito });
  } catch (err) {
    console.error('[notifiche]', err);
    return res.status(500).json({ error: err.message || 'Errore interno' });
  }
}
