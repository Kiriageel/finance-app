// Calcoli della Home (Dashboard), puri e testati: test-cruscotto.mjs.
// Tutte le funzioni ricevono `oggi` come parametro (niente new Date() nascosti) e lavorano sulle date
// come stringhe "AAAA-MM-GG": nessuna sorpresa di fuso orario con le date senza ora.
// Le transazioni passate qui sono le viste *Analisi di App (conti cointestati alla tua quota).
import { importoMensile } from './date.js';

// Soglie del modello "Ancora spendibile" (in euro), raccolte qui invece che sparse nel componente
export const SOGLIE = {
  // Un'entrata di almeno questo importo (o 1,6 volte lo stipendio, se più alto) è straordinaria
  entrataStraordinaria: 3500,
  moltiplicatoreStipendioStraordinario: 1.6,
  // Una spesa singola da almeno questo importo è eccezionale (auto, mobili): non pesa sul ritmo quotidiano
  spesaEccezionale: 1500,
  // Lo stipendio del mese si considera arrivato quando le entrate ordinarie ne coprono il 75%
  quotaStipendioArrivato: 0.75,
  // Sotto questa media le entrate passate non sono affidabili come previsione
  mediaEntrateMinima: 1000,
  // Costo mensile minimo usato per il cuscinetto (evita divisioni per numeri minuscoli)
  costoMensileMinimo: 500,
};

// Movimenti creati dalle automazioni (utils/automazioni.js): già compresi nei costi fissi mensili
export const isAddebitoAutomatico = t => /^Addebito automatico\b/.test(String(t?.nota || ''));

// Parole nella nota che rendono un'entrata straordinaria
export const PAROLE_ENTRATE_EXTRA = ['vendita auto', 'eredit', 'tfr', 'liquidazione', 'rimborso 730'];

const pad = n => String(n).padStart(2, '0');
/** "AAAA-MM-GG" di una data locale. */
export function giornoISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** "AAAA-MM" di una data locale. */
export function meseISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
const giorniNelMese = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const giorno = t => (t?.data ? String(t.data).substring(0, 10) : '');
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/**
 * Spese fisse (importo positivo) con scadenza da oggi a fine mese compresi.
 * Una scadenza di oggi conta: non è ancora stata addebitata, altrimenti sarebbe già passata alla successiva.
 */
export function speseFisseRimanenti(ricorrenti = [], oggi = new Date()) {
  const da = giornoISO(oggi);
  const a = `${meseISO(oggi)}-${pad(giorniNelMese(oggi))}`;
  return ricorrenti.reduce((tot, s) => {
    const imp = Number(s.importo || 0);
    const scad = s.data_prossima_scadenza ? String(s.data_prossima_scadenza).substring(0, 10) : '';
    return imp > 0 && scad >= da && scad <= a ? tot + imp : tot;
  }, 0);
}

/** Un'entrata con categoria è straordinaria se molto grande o se la nota lo dice (vendita, TFR, 730…). */
export function isEntrataStraordinaria(t, stipendioBase = 0) {
  const imp = Number(t.importo || 0);
  const soglia = Math.max(SOGLIE.entrataStraordinaria, stipendioBase * SOGLIE.moltiplicatoreStipendioStraordinario);
  const nota = String(t.nota || '').toLowerCase();
  return imp >= soglia || PAROLE_ENTRATE_EXTRA.some(p => nota.includes(p));
}

/**
 * "Ancora spendibile": entrate previste del mese − spese fisse mensili − spese ordinarie già fatte.
 * - entrate previste: quelle del mese se lo stipendio è già arrivato, altrimenti la media dei mesi passati
 *   (o lo stipendio impostato, se la media è troppo bassa o manca);
 * - stipendioBase: lo stipendio impostato dall'utente (0 = non impostato: si usa la media dei mesi passati);
 * - le entrate straordinarie e le spese eccezionali restano fuori dal ritmo quotidiano.
 */
export function stimaSpendibile({ transazioni = [], ricorrenti = [], liquiditaLibera = 0, stipendioBase = 0, oggi = new Date() }) {
  const ym = meseISO(oggi);
  const giorniRimanenti = Math.max(1, giorniNelMese(oggi) - oggi.getDate() + 1);

  // 1. Costi fissi mensili (giroconti esclusi), normalizzati al mese: un annuale da 600 € pesa 50 €
  const costiFissiMese = ricorrenti
    .filter(s => !s.conto_destinazione_id)
    .reduce((tot, s) => tot + importoMensile(s), 0);

  // 2. Entrate ordinarie: del mese corrente e media dei mesi passati
  let entrateCorrenti = 0;
  const entratePassate = {};
  let speseOrdinarie = 0;
  let speseEccezionali = 0;
  for (const t of transazioni) {
    if (!t.data || !t.categoria_id) continue;
    const imp = Number(t.importo || 0);
    const g = giorno(t);
    if (imp > 0) {
      if (isEntrataStraordinaria(t, stipendioBase)) continue;
      if (g.startsWith(ym)) entrateCorrenti += imp;
      else if (g < ym) entratePassate[g.substring(0, 7)] = (entratePassate[g.substring(0, 7)] || 0) + imp;
    } else if (imp < 0 && g.startsWith(ym) && !isAddebitoAutomatico(t)) {
      // 3. Spese del mese, separando quelle eccezionali; gli addebiti automatici sono già nei
      //    costi fissi mensili e contarli di nuovo abbasserebbe due volte lo spendibile
      if (-imp >= SOGLIE.spesaEccezionale) speseEccezionali += -imp;
      else speseOrdinarie += -imp;
    }
  }
  const mesiPassati = Object.values(entratePassate);
  const mediaPassata = mesiPassati.length ? mesiPassati.reduce((a, b) => a + b, 0) / mesiPassati.length : 0;

  const riferimento = stipendioBase > 0 ? stipendioBase : mediaPassata;
  const stipendioArrivato = riferimento > 0
    ? entrateCorrenti >= riferimento * SOGLIE.quotaStipendioArrivato
    : entrateCorrenti > 0;
  const entratePreviste = stipendioArrivato
    ? entrateCorrenti
    : (mediaPassata >= SOGLIE.mediaEntrateMinima ? mediaPassata : riferimento);

  // 4. Residuo del mese e quota giornaliera sostenibile
  const residuo = entratePreviste > 0
    ? entratePreviste - costiFissiMese - speseOrdinarie
    : Math.max(0, liquiditaLibera - speseOrdinarie);

  return {
    entrateMesePreviste: entratePreviste,
    costiFissiMese,
    speseOrdinarieCorrenti: speseOrdinarie,
    speseExtraUnaTantum: speseEccezionali,
    budgetResiduoMese: residuo,
    budgetGiornaliero: residuo > 0 ? residuo / giorniRimanenti : 0,
    giorniRimanenti,
    isSurplus: residuo >= 0,
  };
}

/** Mesi coperti dalla liquidità con le spese attuali (fisse + ordinarie del mese), con un minimo di costo. */
export function mesiCuscinetto(saldoConti, stima) {
  const costo = Math.max(SOGLIE.costoMensileMinimo, (stima?.costiFissiMese || 0) + (stima?.speseOrdinarieCorrenti || 0));
  return Math.round(((Number(saldoConti) || 0) / costo) * 10) / 10;
}

/** Spesa degli ultimi 7 giorni (oggi compreso) contro i 7 precedenti; deltaPerc null se prima non c'era spesa. */
export function spesaSettimanale(transazioni = [], oggi = new Date()) {
  const fra = n => { const d = new Date(oggi); d.setDate(d.getDate() - n); return giornoISO(d); };
  const oggiISO = giornoISO(oggi), da7 = fra(6), da14 = fra(13);
  let spesa7gg = 0, spesa14gg = 0;
  for (const t of transazioni) {
    if (!t.data || !t.categoria_id) continue;
    const imp = Number(t.importo || 0);
    if (imp >= 0) continue;
    const g = giorno(t);
    if (g >= da7 && g <= oggiISO) spesa7gg += -imp;
    else if (g >= da14 && g < da7) spesa14gg += -imp;
  }
  return { spesa7gg, spesa14gg, deltaPerc: spesa14gg > 0 ? ((spesa7gg - spesa14gg) / spesa14gg) * 100 : null };
}

/**
 * Entrate e uscite del mese (con categoria) e lo stesso periodo del mese scorso, fino allo stesso giorno
 * (il 31 diventa l'ultimo giorno del mese scorso se più corto).
 */
export function riepilogoMese(transazioni = [], oggi = new Date()) {
  const ym = meseISO(oggi);
  const prec = new Date(oggi.getFullYear(), oggi.getMonth() - 1, 1);
  const ymPrec = meseISO(prec);
  const limite = Math.min(oggi.getDate(), giorniNelMese(prec));
  const limitePrec = `${ymPrec}-${pad(limite)}`;
  let entrate = 0, uscite = 0, entratePrec = 0, uscitePrec = 0;
  for (const t of transazioni) {
    if (!t.data || !t.categoria_id) continue; // giroconti e versamenti obiettivo esclusi
    const g = giorno(t);
    const corrente = g.startsWith(ym);
    if (!corrente && !(g.startsWith(ymPrec) && g <= limitePrec)) continue;
    const imp = Number(t.importo) || 0;
    if (imp > 0) { if (corrente) entrate += imp; else entratePrec += imp; }
    else if (imp < 0) { if (corrente) uscite += -imp; else uscitePrec += -imp; }
  }
  const risparmio = entrate - uscite;
  return {
    entrate, uscite, risparmio,
    savingRate: entrate > 0 ? (risparmio / entrate) * 100 : null,
    entratePrec, uscitePrec,
    etichettaConfronto: `${limite} ${MESI_BREVI[prec.getMonth()]}`,
    nomeMese: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
  };
}

/** Spesa di ogni giorno del mese corrente (indice 0 = giorno 1), per il righello della Home. */
export function spesaPerGiorno(transazioni = [], oggi = new Date()) {
  const ym = meseISO(oggi);
  const spese = Array(giorniNelMese(oggi)).fill(0);
  for (const t of transazioni) {
    if (!t.categoria_id) continue;
    const g = giorno(t);
    const imp = Number(t.importo) || 0;
    if (imp >= 0 || !g.startsWith(ym)) continue;
    const n = Number(g.substring(8, 10));
    if (n >= 1 && n <= spese.length) spese[n - 1] += -imp;
  }
  return spese;
}

/**
 * Andamento del patrimonio negli ultimi `mesi` mesi + oggi.
 * Per ogni fine mese usa la fotografia salvata se c'è (dato reale), altrimenti ricostruisce a ritroso
 * dal valore successivo togliendo i flussi del mese (stima: gli ETF restano al prezzo di oggi).
 * fotografie: { "AAAA-MM": valore a fine di quel mese }.
 */
export function andamentoPatrimonio({ transazioni = [], valoreAttuale = 0, fotografie = {}, oggi = new Date(), mesi = 11 }) {
  const flussi = {};
  for (const t of transazioni) {
    if (!t.data || !t.categoria_id) continue;
    const ym = giorno(t).substring(0, 7);
    flussi[ym] = (flussi[ym] || 0) + (Number(t.importo) || 0);
  }
  let valore = Number(valoreAttuale) || 0;
  const valori = [valore];
  const etichette = ['oggi'];
  const reali = [true];
  for (let i = 0; i < mesi; i++) {
    const meseCorrente = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
    const fineMesePrec = new Date(meseCorrente.getFullYear(), meseCorrente.getMonth(), 0);
    const chiavePrec = meseISO(fineMesePrec);
    const foto = Number(fotografie?.[chiavePrec]);
    const haFoto = fotografie && chiavePrec in fotografie && Number.isFinite(foto);
    valore = haFoto ? foto : valore - (flussi[meseISO(meseCorrente)] || 0);
    valori.unshift(valore);
    etichette.unshift(`fine ${MESI_BREVI[fineMesePrec.getMonth()]}`);
    reali.unshift(Boolean(haFoto));
  }
  return { valori, etichette, reali, deltaMese: valori[valori.length - 1] - valori[valori.length - 2] };
}

// Preferenza sincronizzata con le fotografie del patrimonio: { "AAAA-MM": valore a fine mese }
export const CHIAVE_FOTOGRAFIE = 'finance_app_storico_patrimonio';

/** Legge le fotografie dal testo salvato, scartando chiavi e valori non validi (mai un'eccezione). */
export function leggiFotografie(testo) {
  try {
    const dati = JSON.parse(testo || '{}');
    if (!dati || typeof dati !== 'object' || Array.isArray(dati)) return {};
    return Object.fromEntries(Object.entries(dati).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number.isFinite(Number(v)) && v !== null && v !== ''));
  } catch {
    return {};
  }
}

/**
 * Fotografie aggiornate: salva il valore di fine del mese scorso se manca, e tiene solo gli ultimi 36 mesi.
 * Si scatta solo nei primi `giorniValidi` giorni del mese: il valore di oggi meno i movimenti (con categoria)
 * di questi giorni è il patrimonio di fine mese scorso, con i prezzi degli ETF di pochi giorni dopo.
 * Restituisce null se non c'è niente da salvare.
 */
export function aggiornaFotografie({ fotografie = {}, valoreAttuale, transazioni = [], oggi = new Date(), giorniValidi = 7 }) {
  if (!Number.isFinite(Number(valoreAttuale)) || oggi.getDate() > giorniValidi) return null;
  const chiave = meseISO(new Date(oggi.getFullYear(), oggi.getMonth(), 0));
  if (fotografie && chiave in fotografie) return null;
  const ym = meseISO(oggi);
  const flussiMese = transazioni.reduce(
    (s, t) => (t.categoria_id && giorno(t).startsWith(ym) ? s + (Number(t.importo) || 0) : s), 0);
  const valore = Number(valoreAttuale) - flussiMese;
  const tutte = { ...(fotografie || {}), [chiave]: Math.round(valore * 100) / 100 };
  const tenute = Object.keys(tutte).sort().slice(-36);
  return Object.fromEntries(tenute.map(k => [k, tutte[k]]));
}
