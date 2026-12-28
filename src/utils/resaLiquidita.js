// Quanto rende la liquidità (Conti → Saldi): interessi ricevuti nell'anno per conto e guadagno possibile
// spostando sul conto remunerato i soldi fermi altrove. Puro e testato: test-resa-liquidita.mjs.
import { ALIQUOTA_RITENUTA } from './interessi.js';
import { giornoISO } from './cruscotto.js';

export const CHIAVE_CUSCINETTO = 'finance_app_cuscinetto'; // euro da lasciare sui conti di tutti i giorni
const arrotonda = v => Math.round(v * 100) / 100;

/** Categorie di entrata dedicate agli interessi, riconosciute dal nome. */
export function categorieInteressi(categorie = []) {
  return new Set(categorie.filter(c => c.is_entrata && /interess/i.test(c.nome || '')).map(c => c.id));
}

/** Un'entrata è un interesse per categoria o per la nota (anche quelli inseriti a mano). */
export function isInteresse(t, categorie = new Set()) {
  return Number(t.importo) > 0 && Boolean(t.categoria_id) && (categorie.has(t.categoria_id) || /^interessi\b/i.test(t.nota || ''));
}

/** Tasso annuo lordo valido oggi per un conto remunerato; null se non disponibile. */
export function tassoAttuale(voce, tassi = [], oggi = new Date()) {
  if (!voce?.attivo) return null;
  if (voce.tipo === 'fisso') return Number(voce.tasso) > 0 ? Number(voce.tasso) : null;
  const g = giornoISO(oggi);
  const validi = tassi.filter(t => t.dal <= g);
  return validi.length ? validi[validi.length - 1].tasso : null;
}

/** Interessi netti di un anno su un importo fermo (giorni effettivi / 360, come gli accrediti). */
export function interessiAnnui(importo, voce, tasso) {
  const lordo = (Math.max(0, importo) * Math.max(0, tasso) * 365) / 36000;
  return arrotonda(voce.ritenuta === false ? lordo : lordo * (1 - ALIQUOTA_RITENUTA));
}

/** Cuscinetto suggerito: un mese di uscite (media degli ultimi 3 mesi completi), a multipli di 50 €. */
export function cuscinettoSuggerito(transazioni = [], oggi = new Date()) {
  const mesi = [1, 2, 3].map(k => giornoISO(new Date(oggi.getFullYear(), oggi.getMonth() - k, 1)).slice(0, 7));
  const uscite = Object.fromEntries(mesi.map(m => [m, 0]));
  for (const t of transazioni) {
    const m = String(t.data || '').slice(0, 7);
    if (t.categoria_id && m in uscite && Number(t.importo) < 0) uscite[m] -= Number(t.importo);
  }
  const conDati = Object.values(uscite).filter(v => v > 0);
  return conDati.length ? Math.ceil(conDati.reduce((a, b) => a + b, 0) / conDati.length / 50) * 50 : 1000;
}

/**
 * @returns null se nessun conto personale è remunerato; altrimenti i conti con interessi dell'anno, il conto
 * migliore e il guadagno annuo netto sui soldi fermi oltre il cuscinetto (null se manca il tasso)
 */
export function resaLiquidita({ conti = [], config = {}, cointestati = {}, transazioni = [], categorie = [], tassi = [], cuscinetto = 0, oggi = new Date() }) {
  const personali = conti.filter(c => !cointestati[c.id]);
  const remunerati = personali.filter(c => config[c.id]?.attivo);
  if (!remunerati.length) return null;
  const idInteressi = categorieInteressi(categorie);
  const anno = String(oggi.getFullYear());
  const righe = personali.map(c => {
    const voce = config[c.id];
    const tasso = tassoAttuale(voce, tassi, oggi);
    return {
      id: c.id, nome: c.nome, saldo: Number(c.saldo_iniziale) || 0, remunerato: Boolean(voce?.attivo), tasso,
      ricevuti: arrotonda(transazioni.reduce((s, t) => (t.conto_id === c.id && String(t.data).startsWith(anno) && isInteresse(t, idInteressi) ? s + Number(t.importo) : s), 0)),
      resaAnnua: tasso === null ? null : interessiAnnui(Number(c.saldo_iniziale) || 0, voce, tasso)
    };
  });
  const migliore = righe.filter(r => r.tasso !== null)
    .sort((a, b) => interessiAnnui(100000, config[b.id], b.tasso) - interessiAnnui(100000, config[a.id], a.tasso))[0] || null;
  const altrove = arrotonda(righe.filter(r => !r.remunerato).reduce((s, r) => s + Math.max(0, r.saldo), 0));
  const fermi = arrotonda(Math.max(0, altrove - Math.max(0, cuscinetto)));
  return {
    righe, migliore, altrove, fermi,
    ricevutiAnno: arrotonda(righe.reduce((s, r) => s + r.ricevuti, 0)),
    guadagno: migliore ? interessiAnnui(fermi, config[migliore.id], migliore.tasso) : null
  };
}
