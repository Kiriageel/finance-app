// Valore dell'auto stimato da Gemini (Analisi → Riepilogo → Quanto ti costa l'auto), sempre su richiesta.
// Prompt e controllo della risposta sono puri e testati: test-acquisto-auto.mjs. Gemini non legge gli annunci
// del momento: il prezzo pagato e la data gli fanno da riferimento, e il risultato resta una stima.
import { chiamaGeminiJSON } from './aiAdvisor';
import { giornoISO } from './cruscotto.js';
import { ANNI_PROIEZIONE, kmAuto } from './costoAuto.js';

export const KM_ANNO_MEDI = 10000; // ipotesi finché l'auto è troppo recente per ricavarli

/** Dati che mancano per chiedere la stima, con il nome del campo. */
export function datiMancanti(config, r) {
  const { attuali } = kmAuto(config);
  return [
    !String(config.modello || '').trim() && 'modello',
    !(Number(config.anno) >= 1950) && 'anno di immatricolazione',
    !r && 'data di acquisto',
    r && !(r.prezzo > 0) && 'prezzo pagato',
    !(attuali > 0) && 'km di oggi'
  ].filter(Boolean);
}

export function kmAnno(config, mesi) {
  const { percorsi } = kmAuto(config);
  return percorsi > 0 && mesi >= 3 ? Math.round((percorsi / mesi) * 12 / 500) * 500 || 500 : KM_ANNO_MEDI;
}

/** Cambia se cambiano i dati che spostano il valore: la stima salvata risulta da aggiornare. */
export function improntaAuto(config, r) {
  return JSON.stringify([String(config.modello || '').trim().toLowerCase(), Number(config.anno) || 0, r?.data || '', r?.prezzo || 0]);
}

export function stimaDaAggiornare(config, r, oggi = new Date()) {
  const s = config.stima;
  if (!s) return false;
  const mesi = (oggi.getTime() - Date.parse(s.data)) / (86400000 * 30.44);
  return mesi > 6 || s.impronta !== improntaAuto(config, r) || Math.abs((kmAuto(config).attuali || 0) - (s.km || 0)) > 5000;
}

export function costruisciPromptAuto(config, r, oggi = new Date()) {
  const { acquisto, attuali } = kmAuto(config);
  const n = v => Math.round(v).toLocaleString('it-IT', { useGrouping: 'always' });
  return `Sei un perito di auto usate in Italia. Stima quanto varrebbe OGGI questa auto in una vendita tra privati, in condizioni normali per età e chilometri.

DATI:
- Modello e versione: ${String(config.modello).trim().slice(0, 80)}
- Anno di immatricolazione: ${Number(config.anno)}
- Comprata il ${r.data} a ${n(r.prezzo)} €${acquisto > 0 ? ` con ${n(acquisto)} km` : ''}
- Oggi (${giornoISO(oggi)}): ${n(attuali)} km
- Percorrenza prevista: ${n(kmAnno(config, r.mesi))} km l'anno

REGOLE:
- Il prezzo pagato è un dato certo di mercato: parti da quello e considera tempo passato, chilometri e, se comprata da un rivenditore, il margine che un privato non recupera.
- Tieni conto di come questo modello e questa alimentazione tengono il valore sul mercato italiano.
- Se il modello è ambiguo o non lo conosci, allarga l'intervallo e dillo nel commento. Non dire di aver consultato annunci: non puoi farlo.
- I valori futuri sono in euro di oggi, alla percorrenza prevista, e non possono salire.

Rispondi SOLO con questo JSON (numeri interi in euro, senza simboli né separatori):
{
  "valore": 0,
  "minimo": 0,
  "massimo": 0,
  "tra1anno": 0,
  "tra3anni": 0,
  "tra5anni": 0,
  "commento": "1-2 frasi: cosa pesa di più sul valore di questa auto"
}`;
}

/** Risposta di Gemini → stima con struttura certa. Lancia un errore se i numeri non stanno in piedi. */
export function validaStimaAuto(risposta, { prezzo, mesi }) {
  const num = v => (typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN);
  const arrotonda = v => Math.round(v / 50) * 50;
  const valore = num(risposta?.valore);
  const futuri = ANNI_PROIEZIONE.map(a => num(risposta?.[a === 1 ? 'tra1anno' : `tra${a}anni`]));
  const errore = new Error('Gemini ha risposto con una stima non credibile: controlla modello e anno, poi riprova.');
  if (!(valore > 0) || futuri.some(v => !(v > 0))) throw errore;
  // Il prezzo pagato è il riferimento: più l'acquisto è recente, meno il valore può allontanarsene
  const minimoCredibile = prezzo * Math.max(0.05, 0.6 * 0.7 ** (mesi / 12));
  if (valore > prezzo * 1.3 || valore < minimoCredibile) throw errore;
  if (futuri[0] < valore * 0.5) throw errore;
  let prima = valore;
  const proiezione = futuri.map((v, i) => { prima = Math.min(prima, v); return { anni: ANNI_PROIEZIONE[i], valore: arrotonda(prima) }; });
  const min = num(risposta.minimo), max = num(risposta.massimo);
  return {
    valore: arrotonda(valore),
    minimo: arrotonda(min > 0 && min <= valore ? min : valore * 0.9),
    massimo: arrotonda(max >= valore && max <= valore * 2 ? max : valore * 1.1),
    proiezione,
    commento: String(risposta.commento || '').slice(0, 300)
  };
}

export async function stimaValoreAuto(config, r) {
  const stima = validaStimaAuto(await chiamaGeminiJSON(costruisciPromptAuto(config, r)), r);
  return { ...stima, data: new Date().toISOString(), km: kmAuto(config).attuali, impronta: improntaAuto(config, r) };
}

/** Ricerca già compilata per confrontare la stima con gli annunci veri. */
export function linkAnnunci(config) {
  const km = kmAuto(config).attuali;
  return `https://www.google.com/search?q=${encodeURIComponent(`${config.modello} ${config.anno} usata${km ? ` ${km} km` : ''} prezzo`)}`;
}
