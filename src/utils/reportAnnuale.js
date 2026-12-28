// Riepilogo dell'anno (Analisi → Riepilogo): numeri calcolati in locale, anche offline. Puro e testato:
// test-report-annuale.mjs. L'anno in corso si confronta con lo stesso periodo dell'anno prima, mai con
// l'anno intero; se lo storico non copre l'anno prima il confronto vale null (non "0 €").
import { andamentoPatrimonio, giornoISO, isAddebitoAutomatico } from './cruscotto.js';
import { isInteresse, categorieInteressi } from './resaLiquidita.js';

const arrotonda = v => Math.round(v * 100) / 100;
const pad = n => String(n).padStart(2, '0');
const giornoTx = t => String(t.data).substring(0, 10);

function totali(transazioni, da, a, idInteressi) {
  const r = { entrate: 0, uscite: 0, interessi: 0, perCategoria: {}, mesi: Array.from({ length: 12 }, () => ({ entrate: 0, uscite: 0 })), movimenti: [] };
  for (const t of transazioni) {
    if (!t.categoria_id || !t.data) continue; // giroconti e versamenti esclusi
    const g = giornoTx(t);
    if (g < da || g > a) continue;
    const imp = Number(t.importo) || 0;
    const mese = r.mesi[Number(g.slice(5, 7)) - 1];
    if (imp > 0) {
      r.entrate += imp;
      mese.entrate += imp;
      if (isInteresse(t, idInteressi)) r.interessi += imp;
    } else if (imp < 0) {
      r.uscite -= imp;
      mese.uscite -= imp;
      r.perCategoria[t.categoria_id] = (r.perCategoria[t.categoria_id] || 0) - imp;
      r.movimenti.push(t);
    }
  }
  return r;
}

/** Anni con movimenti, dal più recente (l'anno in corso c'è sempre). */
export function anniDisponibili(transazioni = [], oggi = new Date()) {
  const anni = new Set([oggi.getFullYear()]);
  for (const t of transazioni) {
    const a = Number(String(t.data || '').slice(0, 4));
    if (t.categoria_id && a > 1990 && a <= oggi.getFullYear()) anni.add(a);
  }
  return [...anni].sort((x, y) => y - x);
}

/** Anno da mostrare per primo: a gennaio quello appena concluso, se ha movimenti. */
export function annoDaMostrare(transazioni = [], oggi = new Date()) {
  const anno = oggi.getFullYear();
  return oggi.getMonth() === 0 && anniDisponibili(transazioni, oggi).includes(anno - 1) ? anno - 1 : anno;
}

/**
 * @param patrimonio  valore di oggi (con fotografie: { 'AAAA-MM': valore a fine mese })
 */
export function calcolaReportAnnuale({ transazioni = [], categorie = [], anno, patrimonio = null, fotografie = {}, oggi = new Date() }) {
  const inCorso = anno === oggi.getFullYear();
  const oggiISO = giornoISO(oggi);
  const fine = inCorso ? oggiISO : `${anno}-12-31`;
  const nomi = new Map(categorie.map(c => [c.id, c.nome]));
  const interessi = categorieInteressi(categorie);
  const primaData = transazioni.reduce((min, t) => (t.categoria_id && t.data && giornoTx(t) < min ? giornoTx(t) : min), '9999');

  const corrente = totali(transazioni, `${anno}-01-01`, fine, interessi);
  // Stesso giorno dell'anno prima (29 febbraio → il confronto fra stringhe si ferma da solo al 28)
  const confrontabile = primaData.slice(0, 7) <= `${anno - 1}-01`;
  const prima = confrontabile ? totali(transazioni, `${anno - 1}-01-01`, `${anno - 1}${fine.slice(4)}`, interessi) : null;

  const categorieTop = [...new Set([...Object.keys(corrente.perCategoria), ...Object.keys(prima?.perCategoria || {})])].map(id => {
    const totale = corrente.perCategoria[id] || 0;
    const annoPrima = prima ? prima.perCategoria[id] || 0 : null;
    return {
      id, nome: nomi.get(id) || 'Senza nome', totale: arrotonda(totale),
      quota: corrente.uscite > 0 ? (totale / corrente.uscite) * 100 : 0,
      annoPrima: annoPrima === null ? null : arrotonda(annoPrima),
      differenza: annoPrima === null ? null : arrotonda(totale - annoPrima)
    };
  }).sort((a, b) => b.totale - a.totale);
  // Differenze piccole non raccontano niente: almeno 50 € e il 10%
  const rilevanti = categorieTop.filter(c => c.differenza !== null && Math.abs(c.differenza) >= 50 && Math.abs(c.differenza) >= (c.annoPrima || 0) * 0.1);

  const ultimoMese = Number(fine.slice(5, 7));
  const mesi = corrente.mesi.slice(0, ultimoMese).map((m, i) => ({
    mese: `${anno}-${pad(i + 1)}`, entrate: arrotonda(m.entrate), uscite: arrotonda(m.uscite), risparmio: arrotonda(m.entrate - m.uscite)
  }));
  const conDati = mesi.filter(m => m.entrate > 0 || m.uscite > 0);
  // Il mese in corso è parziale: non può essere il migliore o il peggiore
  const conclusi = conDati.filter(m => !inCorso || Number(m.mese.slice(5)) < ultimoMese);
  const ordinati = [...conclusi].sort((a, b) => b.risparmio - a.risparmio);

  return {
    anno, inCorso, fine,
    parzialeDa: primaData > `${anno}-01-31` && conDati.length ? conDati[0].mese : null,
    entrate: arrotonda(corrente.entrate),
    uscite: arrotonda(corrente.uscite),
    risparmio: arrotonda(corrente.entrate - corrente.uscite),
    tassoRisparmio: corrente.entrate > 0 ? Math.round(((corrente.entrate - corrente.uscite) / corrente.entrate) * 1000) / 10 : null,
    interessi: arrotonda(corrente.interessi),
    annoPrima: prima ? { entrate: arrotonda(prima.entrate), uscite: arrotonda(prima.uscite), risparmio: arrotonda(prima.entrate - prima.uscite), interessi: arrotonda(prima.interessi) } : null,
    mesi,
    meseMigliore: ordinati.length > 1 ? ordinati[0] : null,
    mesePeggiore: ordinati.length > 1 ? ordinati[ordinati.length - 1] : null,
    categorieTop: categorieTop.filter(c => c.totale > 0),
    cresciute: rilevanti.filter(c => c.differenza > 0).sort((a, b) => b.differenza - a.differenza).slice(0, 4),
    calate: rilevanti.filter(c => c.differenza < 0).sort((a, b) => a.differenza - b.differenza).slice(0, 4),
    // Rate e abbonamenti riempirebbero l'elenco con la stessa voce: hanno già la vista Abbonamenti
    speseMaggiori: corrente.movimenti.filter(t => !isAddebitoAutomatico(t)).sort((a, b) => Number(a.importo) - Number(b.importo)).slice(0, 5)
      .map(t => ({ id: t.id, importo: arrotonda(-Number(t.importo)), data: t.data, nota: t.nota || '', categoria: nomi.get(t.categoria_id) || '' })),
    patrimonio: patrimonioAnno({ anno, inCorso, patrimonio, fotografie, transazioni, primaData, oggi }),
    vuoto: conDati.length === 0
  };
}

// Patrimonio a inizio e fine anno: fotografie di fine mese dove ci sono, altrimenti ricostruito dai flussi
function patrimonioAnno({ anno, inCorso, patrimonio, fotografie, transazioni, primaData, oggi }) {
  if (!Number.isFinite(patrimonio)) return null;
  const indietro = (oggi.getFullYear() - anno) * 12 + oggi.getMonth() + 1; // mesi fino al 31/12 dell'anno prima
  const { valori, reali } = andamentoPatrimonio({ transazioni, valoreAttuale: patrimonio, fotografie, oggi, mesi: indietro });
  if (!reali[0] && primaData > `${anno}-01-31`) return null; // prima dello storico non si può ricostruire
  const iFine = inCorso ? valori.length - 1 : 12;
  return {
    inizio: arrotonda(valori[0]), fine: arrotonda(valori[iFine]), variazione: arrotonda(valori[iFine] - valori[0]),
    stimato: !reali[0] || !reali[iFine], serie: valori.slice(0, iFine + 1)
  };
}
