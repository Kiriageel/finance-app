// Impostazioni dell'utente sincronizzate tra dispositivi (tabella impostazioni_utente).
//
// Il dispositivo continua a leggere da localStorage (lettura sincrona, zero attese): questo
// modulo si limita a tenere allineate le chiavi elencate in CHIAVI_SINCRONIZZATE con il cloud.
// Conflitti: vince il valore modificato più di recente (timestamp per singola chiave).
//
// NON sincronizzare dati legati al dispositivo: PIN, biometria, blocco automatico, ultimo conto usato.
// La chiave Gemini è sincronizzata su richiesta dell'utente: resta nella sua riga di impostazioni_utente,
// leggibile solo da lui grazie alla Row Level Security.

import { supabase } from '../supabaseClient';

export const CHIAVI_SINCRONIZZATE = [
  'finance_app_mutuo_config',
  'finance_app_monthly_salary',
  'finance_app_monthly_hours',
  'finance_app_hourly_rate',
  'finance_app_budget_categorie',
  'finance_app_etf_targets',
  'finance_app_gemini_api_key',
  'finance_app_colori_conti'
];

const CHIAVE_META = 'finance_app_impostazioni_meta'; // { chiave: timestampModificaLocale }
let tabellaMancante = false;
let timerCaricamento = null;

function leggiMeta() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_META) || '{}') || {};
  } catch {
    return {};
  }
}

function isTabellaMancante(error) {
  return error && (error.code === '42P01' || error.code === 'PGRST205' || /impostazioni_utente/.test(error.message || '') && /not find|does not exist/i.test(error.message || ''));
}

/**
 * Salva un'impostazione (stringa o null per cancellarla) e la invia al cloud in background.
 * Da usare AL POSTO di localStorage.setItem per le chiavi sincronizzate.
 */
export function salvaImpostazione(chiave, valore) {
  const nuovo = valore === null || valore === undefined ? null : String(valore);
  // Nessun cambiamento reale (es. salvataggio al montaggio di un componente): non aggiornare il
  // timestamp, altrimenti il valore locale "vincerebbe" sempre su quello arrivato dal cloud.
  if (localStorage.getItem(chiave) === nuovo) return;

  if (nuovo === null) localStorage.removeItem(chiave);
  else localStorage.setItem(chiave, nuovo);

  if (!CHIAVI_SINCRONIZZATE.includes(chiave)) return;
  const meta = leggiMeta();
  meta[chiave] = Date.now();
  localStorage.setItem(CHIAVE_META, JSON.stringify(meta));

  // Raggruppa modifiche ravvicinate (es. digitazione) in un solo invio
  clearTimeout(timerCaricamento);
  timerCaricamento = setTimeout(() => { caricaImpostazioni().catch(() => {}); }, 1500);
}

function statoLocale() {
  const meta = leggiMeta();
  const dati = {};
  for (const k of CHIAVI_SINCRONIZZATE) {
    const v = localStorage.getItem(k);
    if (v !== null || meta[k]) dati[k] = { v, t: meta[k] || 0 };
  }
  return dati;
}

/** Invia al cloud lo stato locale delle chiavi sincronizzate. */
export async function caricaImpostazioni() {
  if (tabellaMancante) return;
  const { error } = await supabase
    .from('impostazioni_utente')
    .upsert({ dati: statoLocale(), updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (isTabellaMancante(error)) tabellaMancante = true;
  else if (error) throw error;
}

/**
 * Allinea in entrambe le direzioni. Ritorna true se qualche valore locale è cambiato
 * (in quel caso i componenti vanno rimontati per rileggere localStorage).
 */
export async function sincronizzaImpostazioni() {
  if (tabellaMancante) return false;
  const { data, error } = await supabase.from('impostazioni_utente').select('dati').maybeSingle();
  if (isTabellaMancante(error)) {
    tabellaMancante = true;
    return false;
  }
  if (error) throw error;

  const remoto = data?.dati || {};
  const locale = statoLocale();
  const meta = leggiMeta();
  let cambiatoLocale = false;
  let daInviare = !data;

  for (const k of CHIAVI_SINCRONIZZATE) {
    const r = remoto[k];
    const l = locale[k];
    // t === 0: valore locale precedente alla sincronizzazione, il cloud ha la precedenza
    if (r && (!l || r.t > l.t || l.t === 0)) {
      if (r.v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, r.v);
      meta[k] = r.t;
      if ((l?.v ?? null) !== r.v) cambiatoLocale = true;
    } else if (l && (!r || l.t > r.t)) {
      daInviare = true;
    }
  }

  localStorage.setItem(CHIAVE_META, JSON.stringify(meta));
  if (daInviare) await caricaImpostazioni();
  return cambiatoLocale;
}
