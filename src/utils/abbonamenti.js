// Controllo di abbonamenti e spese fisse (Analisi → Abbonamenti): costo annuo, rincari e addebiti mensili
// che non sono tra le automazioni. Puro e testato: test-abbonamenti.mjs.
import { importoMensile } from './date.js';
import { giornoISO, isAddebitoAutomatico } from './cruscotto.js';

export const CHIAVE_ABBONAMENTI_IGNORATI = 'finance_app_abbonamenti_ignorati'; // [chiave normalizzata]
const GIORNO_MS = 86400000;
const arrotonda = v => Math.round(v * 100) / 100;
const giornoTx = t => String(t.data).substring(0, 10);
const numeroGiorno = iso => Date.parse(`${iso}T00:00:00Z`) / GIORNO_MS;
const MESI = /\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\b/g;

/** Nota ridotta al nome del fornitore: senza #tag, importi in valuta, cifre, mesi e punteggiatura. */
export function chiaveFornitore(nota) {
  return String(nota || '').toLowerCase()
    .replace(/\[[^\]]*\]/g, ' ').replace(/#\S+/g, ' ').replace(MESI, ' ')
    .replace(/[^a-z\u00C0-\u017F\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function leggiIgnorati() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_ABBONAMENTI_IGNORATI) || '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

// Rincaro: importo attuale contro il più vecchio degli ultimi 13 mesi (sotto l'1% sono arrotondamenti)
function rincaro(storico, attuale) {
  if (!storico.length) return null;
  const [primo] = [...storico].sort((a, b) => a.data.localeCompare(b.data));
  const diff = attuale - primo.importo;
  if (!(primo.importo > 0) || diff / primo.importo < 0.01) return null;
  return { da: arrotonda(primo.importo), a: arrotonda(attuale), dal: primo.data, perc: Math.round((diff / primo.importo) * 1000) / 10 };
}

/**
 * Spese fisse registrate nelle automazioni, dalla più cara all'anno. Fuori giroconti, PAC e versamenti
 * agli obiettivi: sono risparmio, non costi.
 */
export function speseFisse({ ricorrenti = [], transazioni = [], oggi = new Date() }) {
  const limite = giornoISO(new Date(oggi.getFullYear(), oggi.getMonth() - 13, oggi.getDate()));
  const storici = new Map();
  for (const t of transazioni) {
    if (!isAddebitoAutomatico(t) || !t.data || giornoTx(t) < limite) continue;
    const nome = t.nota.replace(/^Addebito automatico(?: \(anticipato\))?: /, '').replace(/\s*#.*$/, '').trim().toLowerCase();
    if (!storici.has(nome)) storici.set(nome, []);
    storici.get(nome).push({ data: giornoTx(t), importo: Math.abs(Number(t.importo) || 0) });
  }
  return ricorrenti
    .filter(s => Number(s.importo) > 0 && !s.conto_destinazione_id && !s.etf_collegato_id && !s.obiettivo_collegato_id)
    .map(s => ({
      id: s.id,
      nome: s.nome,
      categoria_id: s.categoria_id,
      importo: Number(s.importo),
      frequenza: s.frequenza || 'Mensile',
      annuo: arrotonda(importoMensile(s) * 12),
      rincaro: rincaro(storici.get(String(s.nome || '').trim().toLowerCase()) || [], Number(s.importo))
    }))
    .sort((a, b) => b.annuo - a.annuo);
}

/**
 * Addebiti che si ripetono ogni mese ma non sono tra le automazioni. Criteri stretti per non scambiare la
 * spesa al supermercato per un abbonamento: stessa nota, almeno 3 mesi, circa 30 giorni tra uno e l'altro,
 * importi simili e ultimo addebito recente.
 */
export function abbonamentiNascosti({ transazioni = [], ricorrenti = [], ignorati = [], oggi = new Date() }) {
  const oggiISO = giornoISO(oggi);
  const limite = giornoISO(new Date(oggi.getFullYear(), oggi.getMonth() - 13, oggi.getDate()));
  const noti = ricorrenti.map(s => chiaveFornitore(s.nome)).filter(n => n.length >= 3);
  const esclusi = new Set(ignorati);
  const gruppi = new Map();
  for (const t of transazioni) {
    if (!t.categoria_id || !t.data || !(Number(t.importo) < 0) || isAddebitoAutomatico(t)) continue;
    if (/^(Scadenza: |Bolletta )/.test(t.nota || '')) continue;
    const g = giornoTx(t);
    if (g < limite || g > oggiISO) continue;
    const k = chiaveFornitore(t.nota);
    if (k.length < 3 || esclusi.has(k)) continue;
    if (!gruppi.has(k)) gruppi.set(k, []);
    gruppi.get(k).push({ data: g, importo: -Number(t.importo), nota: t.nota, categoria_id: t.categoria_id });
  }
  const trovati = [];
  for (const [chiave, righe] of gruppi) {
    if (righe.length < 3 || noti.some(n => n === chiave || ` ${chiave} `.includes(` ${n} `) || ` ${n} `.includes(` ${chiave} `))) continue;
    righe.sort((a, b) => a.data.localeCompare(b.data));
    const intervalli = righe.slice(1).map((r, i) => numeroGiorno(r.data) - numeroGiorno(righe[i].data));
    const regolari = intervalli.filter(n => n >= 25 && n <= 36).length;
    if (regolari < intervalli.length * 0.8 || regolari < 2) continue;
    const ultimo = righe[righe.length - 1];
    if (numeroGiorno(oggiISO) - numeroGiorno(ultimo.data) > 40) continue; // disdetto
    // Importi stabili da un mese all'altro; ammesso un solo salto più forte in su: è un rincaro
    const salti = righe.slice(1).map((r, i) => r.importo / righe[i].importo - 1).filter(v => Math.abs(v) > 0.2);
    if (salti.length > 1 || salti.some(v => v < 0 || v > 1)) continue;
    trovati.push({
      chiave,
      nome: ultimo.nota.replace(/\[[^\]]*\]/g, '').replace(/#\S+/g, '').trim() || chiave,
      categoria_id: ultimo.categoria_id,
      importo: arrotonda(ultimo.importo),
      annuo: arrotonda(ultimo.importo * 12),
      volte: righe.length,
      ultimo: ultimo.data,
      rincaro: rincaro(righe, ultimo.importo)
    });
  }
  return trovati.sort((a, b) => b.annuo - a.annuo);
}
