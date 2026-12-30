// Notifiche push (Web Push): iscrizione del dispositivo e preferenze.
//
// Requisiti: iPhone/iPad con iOS 16.4+ e app AGGIUNTA ALLA SCHERMATA HOME (in Safari non funziona);
// su PC/Android qualunque browser moderno. L'invio lo fa il server (/api/notifiche, cron Vercel).
//
// Stati: 'non-supportate' | 'installa-app' (iOS in Safari) | 'server-non-configurato' |
//        'tabella-mancante' (migrazione SQL) | 'negate' (permesso rifiutato) | 'disattive' | 'attive'

import { supabase } from '../supabaseClient';

const TABELLA = 'push_iscrizioni';

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function nomeDispositivo() {
  const ua = navigator.userAgent;
  if (/ipad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iphone/i.test(ua)) return 'iPhone';
  if (/android/i.test(ua)) return 'Android';
  if (/windows/i.test(ua)) return 'PC Windows';
  if (/mac/i.test(ua)) return 'Mac';
  return 'Browser';
}

function base64UrlInUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

function isTabellaMancante(error) {
  return error && (error.code === '42P01' || error.code === 'PGRST205');
}

export function supportoPush() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function iscrizioneAttuale() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

/** Stato delle notifiche su questo dispositivo + preferenze salvate. */
export async function leggiStatoNotifiche() {
  if (!supportoPush()) return { stato: isIOS() && !isStandalone() ? 'installa-app' : 'non-supportate' };
  if (Notification.permission === 'denied') return { stato: 'negate' };
  const sub = await iscrizioneAttuale().catch(() => null);
  if (!sub) return { stato: 'disattive' };
  const { data, error } = await supabase.from(TABELLA).select('*').eq('endpoint', sub.endpoint).maybeSingle();
  if (isTabellaMancante(error)) return { stato: 'tabella-mancante' };
  if (error || !data) return { stato: 'disattive' };
  return { stato: 'attive', scadenze: data.scadenze, reportMensile: data.report_mensile, riepilogo: data.riepilogo_settimanale };
}

/** Chiede il permesso, iscrive il dispositivo e salva l'iscrizione su Supabase. */
export async function attivaNotifiche({ scadenze = true, reportMensile = true } = {}) {
  if (!supportoPush()) {
    throw new Error(isIOS() ? "Aggiungi prima l'app alla schermata Home (Condividi → Aggiungi alla schermata Home) e aprila da lì." : 'Questo browser non supporta le notifiche push.');
  }
  const risposta = await fetch('/api/notifiche?azione=chiave').catch(() => null);
  const { publicKey } = risposta?.ok ? await risposta.json() : {};
  if (!publicKey) {
    const err = new Error('Il server non ha ancora le chiavi per le notifiche (variabili VAPID su Vercel).');
    err.codice = 'server-non-configurato';
    throw err;
  }
  const permesso = await Notification.requestPermission();
  if (permesso !== 'granted') throw new Error('Permesso per le notifiche non concesso.');

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlInUint8(publicKey) });
  }
  const json = sub.toJSON();
  const { error } = await supabase.from(TABELLA).upsert({
    endpoint: sub.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    scadenze,
    report_mensile: reportMensile,
    dispositivo: nomeDispositivo(),
    aggiornato_il: new Date().toISOString()
  }, { onConflict: 'endpoint' });
  if (isTabellaMancante(error)) {
    const err = new Error('Esegui prima la migrazione SQL 20261206_notifiche_push.sql su Supabase.');
    err.codice = 'tabella-mancante';
    throw err;
  }
  if (error) throw error;
}

export async function aggiornaPreferenzeNotifiche({ scadenze, reportMensile, riepilogo }) {
  const sub = await iscrizioneAttuale();
  if (!sub) return;
  const { error } = await supabase.from(TABELLA)
    .update({
      scadenze, report_mensile: reportMensile, aggiornato_il: new Date().toISOString(),
      // La colonna c'è solo dopo la migrazione 20261231
      ...(riepilogo === undefined ? {} : { riepilogo_settimanale: riepilogo })
    })
    .eq('endpoint', sub.endpoint);
  if (error) throw error;
}

export async function disattivaNotifiche() {
  const sub = await iscrizioneAttuale().catch(() => null);
  if (!sub) return;
  await supabase.from(TABELLA).delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe().catch(() => {});
}

function spiegaErrorePush({ stato, dettaglio = '' }) {
  if (/BadJwtToken|VapidPkHashMismatch|unauthorized/i.test(dettaglio) || stato === 401 || stato === 403) {
    return "le chiavi VAPID su Vercel non corrispondono a quella usata per l'iscrizione: disattiva e riattiva le notifiche su questo dispositivo dopo aver controllato VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.";
  }
  if (stato === 404 || stato === 410) return 'iscrizione scaduta: riattiva le notifiche su questo dispositivo.';
  return dettaglio || 'errore sconosciuto';
}

/** Invia subito una notifica di prova a tutti i dispositivi iscritti dell'utente. */
export async function inviaNotificaProva() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Sessione scaduta: rientra nell’app.');
  const r = await fetch('/api/notifiche?azione=prova', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo.error || `Errore ${r.status}`);
  if (!corpo.inviate) {
    // Spiega il perché invece di un generico "nessun dispositivo"
    if (corpo.motivo) throw new Error(corpo.motivo);
    const e = corpo.errori?.[0];
    if (e) throw new Error(`Invio rifiutato per ${e.dispositivo} (${e.stato ?? 'errore'}): ${spiegaErrorePush(e)}`);
    throw new Error('Nessun dispositivo raggiunto.');
  }
  return corpo.inviate;
}
