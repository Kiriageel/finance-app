// La settimana: spese degli ultimi 7 giorni per categoria e scadenze dei prossimi 7. Puro, testato.
// La notifica della domenica fa lo stesso conto sul server (riepilogoSettimana in api/_pianifica.js).
import { giornoISO, spesaSettimanale } from './cruscotto.js';
import { rateDaPagare } from './scadenzeIrregolari.js';
import { bolletteProssime, NOMI_FORNITURA } from './bollette.js';

/**
 * @param transazioni viste *Analisi (conti cointestati alla tua quota)
 * @returns { dal, al, speso, prima, differenza, categorie: [{ id, totale }] } differenza null se prima non c'era spesa
 */
export function calcolaSettimana(transazioni = [], oggi = new Date()) {
  const inizio = new Date(oggi);
  inizio.setDate(inizio.getDate() - 6);
  const dal = giornoISO(inizio), al = giornoISO(oggi);
  const { spesa7gg: speso, spesa14gg: prima } = spesaSettimanale(transazioni, oggi);
  const perCategoria = {};
  for (const t of transazioni) {
    const imp = Number(t.importo) || 0;
    const g = t.data?.slice(0, 10);
    if (imp >= 0 || !t.categoria_id || !g || g < dal || g > al) continue;
    perCategoria[t.categoria_id] = (perCategoria[t.categoria_id] || 0) - imp;
  }
  return {
    dal, al, speso, prima,
    differenza: prima > 0 ? Math.round((speso - prima) * 100) / 100 : null,
    categorie: Object.entries(perCategoria).map(([id, totale]) => ({ id, totale })).sort((a, b) => b.totale - a.totale)
  };
}

const traGiorni = n => (n === 0 ? 'Oggi' : n === 1 ? 'Domani' : `Tra ${n} giorni`);

/** Addebiti automatici, scadenze a mano e bollette dei prossimi 7 giorni (comprese quelle in ritardo), dalla più vicina. */
export function scadenzeVicine({ speseRicorrenti = [], piani = [], bollette = [], oggi = new Date() }) {
  const limite = new Date(oggi);
  limite.setDate(oggi.getDate() + 7);
  return (speseRicorrenti || [])
    .filter(s => {
      if (!(Number(s.importo || 0) > 0) || !s.data_prossima_scadenza) return false;
      const dt = new Date(s.data_prossima_scadenza);
      return dt >= oggi && dt <= limite;
    })
    .map(s => {
      const diffDays = Math.ceil((new Date(s.data_prossima_scadenza) - oggi) / (1000 * 60 * 60 * 24));
      return { ...s, diffDays, labelDiff: traGiorni(diffDays) };
    })
    .concat(rateDaPagare(piani, oggi, 7).map(({ piano, rata, giorni }) => ({
      id: rata.id,
      nome: piano.nome,
      importo: rata.importo,
      irregolare: true,
      diffDays: giorni,
      labelDiff: giorni < 0 ? 'In ritardo' : traGiorni(giorni)
    })))
    .concat(bolletteProssime(bollette, oggi, 7).map(b => ({
      id: `bolletta-${b.id}`,
      nome: `Bolletta ${b.fornitore} ${NOMI_FORNITURA[b.fornitura] || ''}${b.domiciliata ? ' (addebito automatico)' : ''}`,
      importo: Number(b.importo),
      diffDays: b.giorni,
      labelDiff: b.giorni < 0 ? (b.domiciliata ? 'Da registrare' : 'In ritardo') : traGiorni(b.giorni)
    })))
    .sort((a, b) => a.diffDays - b.diffDays);
}
