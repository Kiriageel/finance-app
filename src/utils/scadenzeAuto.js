// Scadenze dell'auto (Quanto ti costa l'auto → Scadenze): sono piani dello scadenzario con id fisso, quindi
// calendario, Home, previsione, pagamento e notifica a 7 giorni funzionano già. Puro: test-obiettivi-auto.mjs.
import { acquistoAuto, categorieAuto } from './costoAuto.js';
import { aggiungiMesi, dataLocaleISO, eliminaPianoDa, salvaPianoIn } from './scadenzeIrregolari.js';

export const SCADENZE_AUTO = [
  { id: 'assicurazione', nome: 'Assicurazione auto', etichetta: 'Assicurazione', ogniMesi: 12, re: /assicuraz\w*\s+auto|\brca\b/i },
  { id: 'bollo', nome: 'Bollo auto', etichetta: 'Bollo', ogniMesi: 12, re: /\bbollo\b/i },
  { id: 'revisione', nome: 'Revisione auto', etichetta: 'Revisione', ogniMesi: 24, re: /\brevisione\b/i },
  { id: 'tagliando', nome: 'Tagliando auto', etichetta: 'Tagliando', ogniMesi: 12, re: /\btagliando\b/i }
];
const idPiano = tipo => `auto-${tipo.id}`;

/** Prossima data non ancora pagata, o '' */
export function dataScadenzaAuto(piani, tipo) {
  return piani.find(p => p.id === idPiano(tipo))?.rate.find(r => !r.pagata)?.data || '';
}

function ultimoPagamento(transazioni, categorie, tipo) {
  const auto = new Set(categorieAuto(categorie));
  let ultimo = null;
  for (const t of transazioni) {
    if (!(Number(t.importo) < 0) || !t.categoria_id || !tipo.re.test(t.nota || '')) continue;
    // "bollo" o "revisione" da soli possono riguardare altro: valgono solo in una categoria dell'auto o con "auto" nella nota
    if (!auto.has(t.categoria_id) && !/\bauto\b|\brca\b/i.test(t.nota)) continue;
    if (!ultimo || String(t.data) > String(ultimo.data)) ultimo = t;
  }
  return ultimo;
}

/** Data proposta dall'ultimo pagamento registrato, riportata nel futuro; null se non se ne trova uno. */
export function propostaScadenza({ tipo, transazioni = [], categorie = [], oggi = new Date() }) {
  const t = ultimoPagamento(transazioni, categorie, tipo);
  if (!t) return null;
  const pagata = String(t.data).slice(0, 10);
  let n = 1;
  while (aggiungiMesi(pagata, n * tipo.ogniMesi) < dataLocaleISO(oggi)) n++;
  return aggiungiMesi(pagata, n * tipo.ogniMesi);
}

/** Anno della prossima revisione: la prima entro 4 anni dall'immatricolazione, poi ogni 2. */
export function annoRevisione(immatricolazione, oggi = new Date()) {
  if (!(immatricolazione > 1950)) return null;
  let a = immatricolazione + 4;
  while (a < oggi.getFullYear()) a += 2;
  return a;
}

/**
 * Imposta (o toglie, con data vuota) la prossima scadenza. L'importo dell'ultimo pagamento è la stima, il conto
 * e la categoria quelli già usati; le rate pagate restano. `cointestati`: lì gli importi sono alla quota
 * dell'utente, quindi la stima non si usa.
 */
export function impostaScadenzaAuto(piani, tipo, data, { transazioni = [], categorie = [], cointestati = {} } = {}) {
  const id = idPiano(tipo);
  const esistente = piani.find(p => p.id === id);
  const pagate = (esistente?.rate || []).filter(r => r.pagata);
  if (!data) return pagate.length ? salvaPianoIn(piani, { ...esistente, rate: pagate }) : eliminaPianoDa(piani, id);
  const aperta = esistente?.rate.find(r => !r.pagata);
  const t = ultimoPagamento(transazioni, categorie, tipo);
  const idAcquisto = acquistoAuto(transazioni, categorie)?.ids[0];
  const acquisto = transazioni.find(x => x.id === idAcquisto);
  const stima = t && !cointestati[t.conto_id] && tipo.id !== 'tagliando' ? -Number(t.importo) : null;
  return salvaPianoIn(piani, {
    id,
    nome: esistente?.nome || tipo.nome,
    ogniMesi: tipo.ogniMesi,
    conto_id: esistente?.conto_id || t?.conto_id || acquisto?.conto_id || '',
    categoria_id: esistente?.categoria_id || t?.categoria_id || categorieAuto(categorie)[0] || acquisto?.categoria_id || '',
    rate: [...pagate, { id: aperta?.id || `${id}-${data}`, data, importo: aperta ? aperta.importo : stima, pagata: null }]
  });
}
