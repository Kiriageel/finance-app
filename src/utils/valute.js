// Tassi di cambio live (Yahoo Finance, coppie EURxxx=X) con ripiego sui tassi fissi di mathParser.
// Convenzione: tasso = unità di valuta estera per 1 EUR (es. USD 1.08 → 1 € = 1,08 $).

import { TASSI_VALUTE } from './mathParser';
import { fetchYahooPrice } from './yahoo';

const CHIAVE = 'finance_app_tassi_live';
const TTL_MS = 6 * 60 * 60 * 1000; // 6 ore

// Alcune borse quotano in centesimi (es. Londra in pence "GBp"/"GBX")
const SOTTOUNITA = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };

function leggiCache() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE) || 'null');
  } catch {
    return null;
  }
}

let cache = typeof localStorage !== 'undefined' ? leggiCache() : null;

/** Tasso per 1 EUR (live se disponibile, altrimenti fisso; null se valuta sconosciuta). */
export function getTasso(valuta) {
  if (!valuta || valuta === 'EUR') return 1;
  return cache?.tassi?.[valuta] || TASSI_VALUTE[valuta]?.tasso || null;
}

/** true se il tasso della valuta arriva dal mercato e non dalla tabella fissa. */
export function isTassoLive(valuta) {
  return Boolean(cache?.tassi?.[valuta]);
}

/** Data dell'ultimo aggiornamento dei tassi live (o null). */
export function aggiornatoIl() {
  return cache?.at ? new Date(cache.at) : null;
}

/** Converte un importo nella valuta indicata (anche "GBp") in EUR. Se il cambio è ignoto ritorna null. */
export function convertiInEUR(importo, valuta) {
  const n = Number(importo);
  if (!Number.isFinite(n)) return null;
  let v = valuta || 'EUR';
  let divisore = 1;
  if (SOTTOUNITA[v]) [v, divisore] = SOTTOUNITA[v];
  const tasso = getTasso(v);
  if (!tasso) return null;
  return n / divisore / tasso;
}

/**
 * Aggiorna i tassi live per le valute richieste (più quelle della tabella fissa).
 * Non lancia mai: in caso di errore restano i tassi in cache o quelli fissi.
 */
export async function aggiornaTassi(valuteExtra = [], { force = false } = {}) {
  const valute = [...new Set([
    ...Object.keys(TASSI_VALUTE),
    ...valuteExtra.map(v => SOTTOUNITA[v]?.[0] || v)
  ])].filter(v => v && v !== 'EUR' && /^[A-Z]{3}$/.test(v));

  const mancanti = valute.filter(v => !cache?.tassi?.[v]);
  const scaduta = !cache?.at || Date.now() - cache.at > TTL_MS;
  if (!force && !scaduta && mancanti.length === 0) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const risultati = await Promise.all(valute.map(async v => [v, await fetchYahooPrice(`EUR${v}=X`)]));
  const tassi = { ...(cache?.tassi || {}) };
  let aggiornati = 0;
  for (const [v, res] of risultati) {
    if (res?.price > 0) {
      tassi[v] = res.price;
      aggiornati++;
    }
  }
  if (aggiornati === 0) return false;
  cache = { at: Date.now(), tassi };
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(cache));
  } catch {
    /* quota piena: si usa la cache in memoria */
  }
  return true;
}
