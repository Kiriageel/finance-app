// Interessi sulla liquidità dei conti remunerati (es. Trade Republic): accredito automatico mensile.
//
// Gli interessi maturano ogni giorno sul saldo di fine giornata e si accreditano il primo del mese
// successivo: sommare i giorni equivale alla giacenza media, ma resta esatto anche se il tasso cambia
// a metà mese. Il saldo di ogni giorno si ricostruisce dal saldo attuale togliendo i movimenti successivi.
// Convenzione: giorni effettivi / 360 (quella della BCE, usata da Trade Republic).
//
// Preferenza sincronizzata finance_app_interessi:
//   { [contoId]: { attivo, tipo: 'bce' | 'fisso', tasso, ritenuta, categoria_id, dalMese, ultimoMese } }
//   dalMese = primo mese da accreditare; ultimoMese = ultimo già accreditato ('AAAA-MM').
// Ogni accredito ha un id fisso per conto e mese: due dispositivi non possono registrarlo due volte;
// ultimoMese evita invece di ricrearlo se l'utente lo elimina.

import { meseCorrenteYM } from './date';

export const CHIAVE_INTERESSI = 'finance_app_interessi';
export const ALIQUOTA_RITENUTA = 0.26;
const BASE_GIORNI = 360;
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
// Tasso sui depositi presso la BCE: una riga per ogni variazione (API pubblica e gratuita)
const URL_BCE = 'https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?format=csvdata&detail=dataonly';

const arrotonda = v => Math.round((v + Number.EPSILON) * 100) / 100;
const due = n => String(n).padStart(2, '0');
const giornoLocale = d => `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;

export function leggiConfigInteressi() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_INTERESSI) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function meseSuccessivo(ym) {
  const [a, m] = ym.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${due(m + 1)}`;
}

/** Mesi conclusi e non ancora accreditati di un conto, dal più vecchio. */
export function mesiDaAccreditare(voce, oggi = new Date()) {
  if (!voce?.attivo || !YM.test(voce.dalMese || '')) return [];
  let ym = voce.dalMese;
  if (YM.test(voce.ultimoMese || '') && voce.ultimoMese >= ym) ym = meseSuccessivo(voce.ultimoMese);
  const corrente = meseCorrenteYM(oggi);
  const mesi = [];
  for (; ym < corrente && mesi.length < 24; ym = meseSuccessivo(ym)) mesi.push(ym);
  return mesi;
}

/** CSV della BCE → [{ dal: 'AAAA-MM-GG', tasso }] in ordine di data. Righe non valide scartate. */
export function leggiTassiCSV(csv) {
  const [testata, ...righe] = String(csv || '').trim().split(/\r?\n/);
  const colonne = testata.split(',');
  const iData = colonne.indexOf('TIME_PERIOD');
  const iTasso = colonne.indexOf('OBS_VALUE');
  if (iData < 0 || iTasso < 0) return [];
  return righe
    .map(r => r.split(','))
    .filter(c => /^\d{4}-\d{2}-\d{2}$/.test(c[iData] || '') && (c[iTasso] || '').trim() !== '')
    .map(c => ({ dal: c[iData], tasso: Number(c[iTasso]) }))
    .filter(t => t.tasso >= -5 && t.tasso <= 25)
    .sort((a, b) => a.dal.localeCompare(b.dal));
}

/** Storico dei tassi BCE. Lancia un errore se la BCE non risponde o il formato non torna. */
export async function scaricaTassiBCE() {
  const res = await fetch(URL_BCE);
  if (!res.ok) throw new Error(`BCE non raggiungibile (${res.status})`);
  const tassi = leggiTassiCSV(await res.text());
  if (!tassi.length) throw new Error('Risposta della BCE non riconosciuta');
  return tassi;
}

// Tassi tenuti in memoria per le stime a schermo: l'accredito vero li rilegge sempre dalla BCE
const DURATA_TASSI = 6 * 60 * 60 * 1000;
let tassiInMemoria = null; // { quando, richiesta }

/** Come scaricaTassiBCE, ma riusa la risposta delle ultime 6 ore. Un errore non resta in memoria. */
export function tassiBCERecenti() {
  if (!tassiInMemoria || Date.now() - tassiInMemoria.quando > DURATA_TASSI) {
    const voce = { quando: Date.now(), richiesta: scaricaTassiBCE() };
    tassiInMemoria = voce;
    voce.richiesta.catch(() => { if (tassiInMemoria === voce) tassiInMemoria = null; });
  }
  return tassiInMemoria.richiesta;
}

function tassoDelGiorno(voce, tassi, giorno) {
  if (voce.tipo === 'fisso') {
    const t = Number(voce.tasso);
    return t > 0 ? t : null;
  }
  let valido = null;
  for (const t of tassi || []) {
    if (t.dal > giorno) break;
    valido = t.tasso;
  }
  return valido;
}

/**
 * Interessi maturati da un conto in un mese (`finoA`: giorno 'AAAA-MM-GG' a cui fermarsi, per la stima in corso).
 * @returns {{ lordo, ritenuta, netto, giacenzaMedia, tassoMedio, giorni } | null} null se manca il tasso
 */
export function calcolaInteressi({ voce, contoId, saldoAttuale, transazioni = [], ym, tassi = [], finoA = null }) {
  const [anno, mese] = ym.split('-').map(Number);
  const ultimo = new Date(anno, mese, 0).getDate();
  const primoGiorno = `${ym}-01`;

  // Movimenti dal secondo giorno del mese in poi, per giorno: gli altri sono già nel saldo iniziale
  const perGiorno = new Map();
  let saldo = Number(saldoAttuale) || 0;
  for (const t of transazioni) {
    if (t.conto_id !== contoId || !t.data) continue;
    const g = giornoLocale(new Date(t.data));
    if (g <= primoGiorno) continue;
    const imp = Number(t.importo) || 0;
    saldo -= imp;
    perGiorno.set(g, (perGiorno.get(g) || 0) + imp);
  }

  let lordo = 0;
  let sommaSaldi = 0;
  let sommaTassi = 0;
  let giorni = 0;
  for (let d = 1; d <= ultimo; d++) {
    const g = `${ym}-${due(d)}`;
    if (finoA && g > finoA) break;
    saldo += perGiorno.get(g) || 0;
    const tasso = tassoDelGiorno(voce, tassi, g);
    if (tasso === null) return null;
    const remunerato = Math.max(0, saldo);
    lordo += (remunerato * Math.max(0, tasso)) / 100 / BASE_GIORNI;
    sommaSaldi += remunerato;
    sommaTassi += tasso;
    giorni++;
  }
  if (!giorni) return null;
  lordo = arrotonda(lordo);
  const ritenuta = voce.ritenuta === false ? 0 : arrotonda(lordo * ALIQUOTA_RITENUTA);
  return {
    lordo, ritenuta, netto: arrotonda(lordo - ritenuta),
    giacenzaMedia: arrotonda(sommaSaldi / giorni), tassoMedio: arrotonda(sommaTassi / giorni), giorni
  };
}

/**
 * Stima degli interessi dell'intero mese in corso: giorni passati con il saldo reale, giorni restanti con il
 * saldo di oggi più le automazioni ancora previste sul conto (addebiti e giroconti) e il tasso attuale.
 * @returns come calcolaInteressi; null se manca il tasso
 */
export function stimaInteressiMese({ voce, contoId, saldoAttuale, transazioni = [], ricorrenti = [], tassi = [], oggi = new Date() }) {
  const ym = meseCorrenteYM(oggi);
  const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0, 23, 59, 59, 999);
  const previsti = [];
  for (const s of ricorrenti) {
    const importo = Math.abs(Number(s.importo)) || 0;
    const scadenza = new Date(s.data_prossima_scadenza || NaN);
    if (!importo || !(scadenza <= fineMese)) continue;
    // Scaduta ma non ancora registrata: conta da oggi
    const data = scadenza < oggi ? oggi : scadenza;
    if (s.conto_id === contoId) previsti.push({ conto_id: contoId, importo: -importo, data });
    if (s.conto_destinazione_id === contoId) previsti.push({ conto_id: contoId, importo, data });
  }
  return calcolaInteressi({
    voce, contoId, ym, tassi,
    saldoAttuale: previsti.reduce((s, p) => s + p.importo, Number(saldoAttuale) || 0),
    transazioni: [...transazioni, ...previsti]
  });
}

/** Id fisso (UUID) dell'accredito di un conto in un mese. */
export async function idAccredito(contoId, ym) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`interessi:${contoId}:${ym}`));
  const b = new Uint8Array(h).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80; // versione 8: contenuto personalizzato
  b[8] = (b[8] & 0x3f) | 0x80;
  const s = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** Movimento di accredito: primo del mese successivo, mezzogiorno locale. */
export async function movimentoInteressi({ voce, contoId, ym, risultato }) {
  const [anno, mese] = ym.split('-').map(Number);
  const nomeMese = new Date(anno, mese - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const tasso = risultato.tassoMedio.toFixed(2).replace('.', ',');
  return {
    id: await idAccredito(contoId, ym),
    importo: risultato.netto,
    data: new Date(anno, mese, 1, 12).toISOString(),
    nota: `Interessi ${nomeMese} (${tasso}%${voce.ritenuta === false ? ' lordi' : ', netto 26%'})`,
    conto_id: contoId,
    categoria_id: voce.categoria_id
  };
}

/** Conti con almeno un mese da accreditare. Esclusi quelli cointestati: lì un'entrata vale come versamento del partner. */
export function contiConInteressiDovuti({ config, conti = [], cointestati = {}, oggi = new Date() }) {
  return conti.filter(c => !cointestati[c.id] && mesiDaAccreditare(config[c.id], oggi).length > 0);
}

/**
 * Accredita tutti i mesi dovuti, dal più vecchio (gli interessi di un mese entrano nel saldo del successivo).
 * @param registra      async (transazione) => patch   (registraMovimenti)
 * @param segnaFatto    (contoId, ym) => void          salva ultimoMese subito dopo ogni accredito
 * @returns {{ accreditati, totale, daRicaricare, problema }} daRicaricare: un altro dispositivo era arrivato prima
 */
export async function accreditaInteressi({ config, conti, cointestati = {}, categorie = [], transazioni, tassi, registra, segnaFatto, oggi = new Date() }) {
  const esito = { accreditati: 0, totale: 0, daRicaricare: false, problema: null };
  for (const conto of contiConInteressiDovuti({ config, conti, cointestati, oggi })) {
    const voce = config[conto.id];
    if (!categorie.some(c => c.id === voce.categoria_id && c.is_entrata)) {
      esito.problema = `Interessi di ${conto.nome}: scegli una categoria di entrata in Altro → Interessi sui conti.`;
      continue;
    }
    let saldo = Number(conto.saldo_iniziale) || 0;
    let lista = transazioni;
    for (const ym of mesiDaAccreditare(voce, oggi)) {
      const risultato = calcolaInteressi({ voce, contoId: conto.id, saldoAttuale: saldo, transazioni: lista, ym, tassi });
      if (!risultato) {
        esito.problema = `Interessi di ${conto.nome}: tasso non disponibile.`;
        break;
      }
      if (risultato.netto > 0) {
        const tx = await movimentoInteressi({ voce, contoId: conto.id, ym, risultato });
        const patch = await registra(tx);
        if (!patch.deltaConti?.[conto.id]) {
          // Già registrato altrove: i dati in memoria sono vecchi, i mesi dopo si fanno dopo averli riletti
          segnaFatto(conto.id, ym);
          esito.daRicaricare = true;
          break;
        }
        saldo += tx.importo;
        lista = [...lista, tx];
        esito.accreditati++;
        esito.totale = arrotonda(esito.totale + tx.importo);
      }
      segnaFatto(conto.id, ym);
    }
  }
  return esito;
}
