// Previsione del saldo dei conti giorno per giorno (Conti → Saldi). Puro e testato: test-previsione.mjs.
// Mette insieme tutto quello che l'app conosce: automazioni, stipendio, interessi, bollette, scadenze
// irregolari e una stima delle spese quotidiane. Niente viene inventato: se una voce non si può stimare
// (stipendio mai registrato, storico troppo corto) semplicemente non compare.
import { avanzaScadenza } from './date.js';
import { SOGLIE, giornoISO, isAddebitoAutomatico } from './cruscotto.js';
import { rateDaPagare } from './scadenzeIrregolari.js';
import { bolletteProssime } from './bollette.js';
import { stimaInteressiMese, meseSuccessivo } from './interessi.js';
import { isEntrataPartner } from './cointestato.js';

const GIORNO_MS = 86400000;
const arrotonda = v => Math.round((v + Number.EPSILON) * 100) / 100;
const giornoTx = t => String(t?.data || '').substring(0, 10);
const numeroGiorno = iso => { const [a, m, g] = iso.split('-').map(Number); return Math.round(Date.UTC(a, m - 1, g) / GIORNO_MS); };
const piuGiorni = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function mediana(valori) {
  if (!valori.length) return 0;
  const s = [...valori].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Stipendio abituale dedotto dai movimenti della categoria: importo mediano degli ultimi 6 (una tredicesima
 * isolata non lo sposta), giorno mediano e conto dell'ultimo accredito.
 * @returns {{ importo, giorno, conto_id, date } | null} null se non c'è uno stipendio recente
 */
export function stipendioAbituale({ transazioni = [], categoriaId, oggi = new Date() }) {
  if (!categoriaId) return null;
  const oggiISO = giornoISO(oggi);
  const tutti = transazioni
    .filter(t => t.categoria_id === categoriaId && Number(t.importo) > 0 && t.data && giornoTx(t) <= oggiISO)
    .sort((a, b) => giornoTx(b).localeCompare(giornoTx(a)));
  if (!tutti.length || numeroGiorno(oggiISO) - numeroGiorno(giornoTx(tutti[0])) > 62) return null;
  const ultimi = tutti.slice(0, 6);
  const importo = mediana(ultimi.map(t => Number(t.importo)));
  // Rimborsi o extra nella stessa categoria non sono "lo stipendio"
  const regolari = tutti.filter(t => Number(t.importo) >= importo * 0.5);
  return {
    importo: arrotonda(importo),
    giorno: Math.round(mediana(regolari.slice(0, 4).map(t => Number(giornoTx(t).slice(8, 10))))),
    conto_id: regolari[0].conto_id,
    date: regolari.slice(0, 4).map(giornoTx)
  };
}

/** Prossimi accrediti dello stipendio entro `giorni`; una busta paga già arrivata dà importo e data esatti. */
export function stipendiPrevisti({ stipendio, buste = [], oggi = new Date(), giorni = 30 }) {
  if (!stipendio) return [];
  const da = numeroGiorno(giornoISO(oggi));
  const eventi = [];
  // Dal mese scorso: uno stipendio del 27 in ritardo può arrivare nei primi giorni del mese dopo
  for (let k = -1; k <= Math.ceil(giorni / 28) + 1; k++) {
    const mese = new Date(oggi.getFullYear(), oggi.getMonth() + k, 1);
    const ultimo = new Date(mese.getFullYear(), mese.getMonth() + 1, 0).getDate();
    const atteso = numeroGiorno(giornoISO(new Date(mese.getFullYear(), mese.getMonth(), Math.min(stipendio.giorno, ultimo))));
    if (stipendio.date.some(d => Math.abs(numeroGiorno(d) - atteso) <= 12)) continue; // già arrivato
    const busta = buste.find(b => b.data_valuta && Math.abs(numeroGiorno(b.data_valuta) - atteso) <= 12);
    let quando = busta ? numeroGiorno(busta.data_valuta) : atteso;
    if (quando < da) {
      if (da - quando > 5) continue; // troppo in ritardo per darlo per certo
      quando = da + 1;
    }
    if (quando - da > giorni) continue;
    eventi.push({ tra: quando - da, importo: busta ? Number(busta.netto) : stipendio.importo, conto_id: stipendio.conto_id });
  }
  return eventi;
}

/**
 * Spesa quotidiana media di un conto (o di tutti, contoId = null): mediana degli ultimi blocchi da 30 giorni,
 * così un mese fuori dal comune non la sposta. Restano fuori le voci già previste a parte (automazioni,
 * bollette e scadenze registrate dall'app) e le spese eccezionali.
 */
export function spesaQuotidiana(opzioni) {
  return mediaGiornaliera(opzioni, t => {
    const imp = Number(t.importo) || 0;
    if (imp >= 0 || !t.categoria_id || -imp >= SOGLIE.spesaEccezionale) return 0;
    return isAddebitoAutomatico(t) || /^(Scadenza: |Bolletta )/.test(t.nota || '') ? 0 : -imp;
  });
}

/**
 * Versamenti medi al giorno del/della partner sui conti cointestati, a parte dalle spese: possono superarle
 * (es. coprono anche metà del mutuo) e sottratti da lì la differenza andrebbe persa.
 */
export function versamentiPartner({ cointestati = {}, ...opzioni }) {
  return mediaGiornaliera(opzioni, t => (cointestati[t.conto_id] && isEntrataPartner(t) ? Number(t.importo) : 0));
}

function mediaGiornaliera({ transazioni = [], contoId = null, oggi = new Date(), blocchi = 3 }, quanto) {
  const oggiN = numeroGiorno(giornoISO(oggi));
  let primo = oggiN;
  const totali = Array(blocchi).fill(0);
  for (const t of transazioni) {
    if (!t.data) continue;
    const n = numeroGiorno(giornoTx(t));
    if (n < primo) primo = n;
    const blocco = Math.floor((oggiN - n) / 30);
    if (n > oggiN || blocco >= blocchi || (contoId && t.conto_id !== contoId)) continue;
    totali[blocco] += quanto(t);
  }
  const completi = Math.min(blocchi, Math.floor((oggiN - primo + 1) / 30));
  if (completi < 1) return 0;
  return arrotonda(mediana(totali.slice(0, completi)) / 30);
}

/** Interessi netti attesi: la stima del mese in corso il primo del mese dopo, poi lo stesso importo ogni mese. */
export function interessiPrevisti({ config = {}, conti = [], cointestati = {}, transazioni = [], ricorrenti = [], tassi = [], oggi = new Date(), giorni = 30 }) {
  const eventi = [];
  for (const c of conti) {
    const voce = config[c.id];
    if (!voce?.attivo || cointestati[c.id]) continue;
    const stima = stimaInteressiMese({ voce, contoId: c.id, saldoAttuale: c.saldo_iniziale, transazioni, ricorrenti, tassi, oggi });
    if (!(stima?.netto > 0)) continue;
    let ym = meseSuccessivo(giornoISO(oggi).slice(0, 7));
    for (;;) {
      const tra = numeroGiorno(`${ym}-01`) - numeroGiorno(giornoISO(oggi));
      if (tra > giorni) break;
      eventi.push({ tra, importo: stima.netto, conto_id: c.id });
      ym = meseSuccessivo(ym);
    }
  }
  return eventi;
}

// Voci del riepilogo, nell'ordine in cui si mostrano
export const VOCI_PREVISIONE = {
  stipendio: 'Stipendio',
  interessi: 'Interessi',
  partner: 'Versamenti partner (stima)',
  giroconti: 'Giroconti',
  automazioni: 'Spese fisse e PAC',
  bollette: 'Bollette',
  scadenze: 'Altre scadenze',
  quotidiane: 'Spese di tutti i giorni (stima)'
};

/**
 * @param contoId 'tutti' oppure l'id di un conto (con 'tutti' i giroconti tra i propri conti si annullano)
 * @param stipendi, interessi  eventi { tra, importo, conto_id } già calcolati
 * @param contoBollette conto su cui si addebitano le bollette (dalla configurazione)
 * @returns saldo giorno per giorno (serie[0] = fine di oggi), minimo, totali per voce, scadenze senza importo
 */
export function prevediSaldo({
  conti = [], contoId = 'tutti', ricorrenti = [], piani = [], bollette = [], contoBollette = '',
  stipendi = [], interessi = [], spesaGiornaliera = 0, partnerGiornaliero = 0, giorni = 30, oggi = new Date()
}) {
  const tutti = contoId === 'tutti';
  const riguarda = id => tutti || id === contoId;
  const saldoPartenza = arrotonda(conti.filter(c => riguarda(c.id)).reduce((s, c) => s + (Number(c.saldo_iniziale) || 0), 0));
  const inizio = numeroGiorno(giornoISO(oggi));
  const perGiorno = Array(giorni + 1).fill(0);
  const totali = Object.fromEntries(Object.keys(VOCI_PREVISIONE).map(k => [k, 0]));
  let daDefinire = 0;
  const aggiungi = (voce, tra, importo) => {
    const g = Math.max(0, tra); // già scaduto ma non registrato: conta da oggi
    if (g > giorni || !importo) return;
    perGiorno[g] += importo;
    totali[voce] += importo;
  };

  for (const s of ricorrenti) {
    const imp = Number(s.importo) || 0;
    if (imp <= 0) continue;
    let delta = 0;
    if (s.conto_destinazione_id) {
      if (tutti) continue;
      if (s.conto_id === contoId) delta = -imp;
      else if (s.conto_destinazione_id === contoId) delta = imp;
    } else if (riguarda(s.conto_id)) delta = -imp;
    if (!delta) continue;
    let d = s.data_prossima_scadenza ? new Date(s.data_prossima_scadenza) : new Date(oggi);
    for (let k = 0; k < 60 && !Number.isNaN(d?.getTime()); k++) {
      const tra = numeroGiorno(giornoISO(d)) - inizio;
      if (tra > giorni) break;
      aggiungi(s.conto_destinazione_id ? 'giroconti' : 'automazioni', tra, delta);
      d = avanzaScadenza(d, s.frequenza) || avanzaScadenza(d, 'Mensile');
    }
  }
  for (const { piano, rata, giorni: tra } of rateDaPagare(piani, oggi, giorni)) {
    if (!riguarda(piano.conto_id)) continue;
    if (rata.importo) aggiungi('scadenze', tra, -rata.importo);
    else daDefinire++;
  }
  if (tutti || contoBollette === contoId) {
    for (const b of bolletteProssime(bollette, oggi, giorni)) aggiungi('bollette', b.giorni, -Math.abs(Number(b.importo) || 0));
  }
  for (const e of stipendi) if (riguarda(e.conto_id)) aggiungi('stipendio', e.tra, e.importo);
  for (const e of interessi) if (riguarda(e.conto_id)) aggiungi('interessi', e.tra, e.importo);

  let saldo = saldoPartenza;
  let saldoMinimo = saldoPartenza;
  let giornoMinimo = 0;
  const serie = perGiorno.map((delta, g) => {
    saldo += delta - (g > 0 ? spesaGiornaliera - partnerGiornaliero : 0);
    const v = arrotonda(saldo);
    if (v < saldoMinimo) { saldoMinimo = v; giornoMinimo = g; }
    return v;
  });
  totali.quotidiane = -spesaGiornaliera * giorni;
  totali.partner = partnerGiornaliero * giorni;
  return {
    saldoPartenza,
    saldoFinale: serie[giorni],
    saldoMinimo,
    giornoMinimo,
    dataMinimo: piuGiorni(oggi, giornoMinimo),
    deltaNetto: arrotonda(serie[giorni] - saldoPartenza),
    voci: Object.entries(totali).filter(([, v]) => Math.abs(v) >= 0.005).map(([chiave, v]) => ({ chiave, nome: VOCI_PREVISIONE[chiave], totale: arrotonda(v) })),
    daDefinire,
    serie,
    rischioScoperto: saldoMinimo < 0
  };
}
