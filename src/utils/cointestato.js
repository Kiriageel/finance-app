// Conti cointestati e divisione del mutuo con il/la partner.
//
// Impostazioni sincronizzate (vedi CHIAVI_SINCRONIZZATE in impostazioni.js):
//  - finance_app_conti_cointestati: { [contoId]: { quota: 50, partner: 'Nome' } }
//    quota = percentuale del conto che appartiene all'utente. Patrimonio, liquidità e statistiche
//    contano solo questa parte; la lista movimenti e i saldi dei conti restano quelli reali.
//  - finance_app_divisione_mutuo: { attiva, partner, quotaMia, quotaPartner, rataMia, rataPartner,
//    dataPrimaRata, extraMia, extraPartner }
//    quote = parte del totale da restituire (rate × numero rate) a carico di ciascuno.
//
// Entrate su un conto cointestato:
//  - giroconto (senza categoria) da un tuo conto → tuo versamento
//  - qualsiasi altra entrata (con categoria, es. "Versamento Vanessa", oppure registrata dal pulsante
//    della sezione Cointestato con nota "Versamento di <nome>") → versamento del/della partner.
//    Non sono tue entrate: restano fuori dalle tue statistiche (vedi transazioniPersonali).

import { avanzaScadenza } from './date';

export const CHIAVE_COINTESTATI = 'finance_app_conti_cointestati';
export const CHIAVE_DIVISIONE_MUTUO = 'finance_app_divisione_mutuo';
const PREFISSO_VERSAMENTO_PARTNER = 'Versamento di ';

const arrotonda = v => Math.round(v * 100) / 100;

function leggiJSON(chiave) {
  try {
    const v = JSON.parse(localStorage.getItem(chiave) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** Mappa { contoId: { quota, partner } } dei soli conti segnati come cointestati. */
export function leggiCointestati() {
  const grezzi = leggiJSON(CHIAVE_COINTESTATI);
  const validi = {};
  for (const [id, v] of Object.entries(grezzi)) {
    const quota = Number(v?.quota);
    if (quota > 0 && quota < 100) validi[id] = { quota, partner: String(v.partner || '').trim() };
  }
  return validi;
}

/** Frazione del conto che appartiene all'utente (1 per i conti personali). */
export function quotaConto(contoId, cointestati = {}) {
  const c = cointestati[contoId];
  return c ? c.quota / 100 : 1;
}

/** Somma dei saldi contando dei conti cointestati solo la quota dell'utente. */
export function saldoPersonale(conti = [], cointestati = {}) {
  return arrotonda(conti.reduce((t, c) => t + Number(c.saldo_iniziale || 0) * quotaConto(c.id, cointestati), 0));
}

/**
 * Copia delle transazioni per statistiche, budget e report (mai per la lista movimenti o per scrivere):
 * le spese dei conti cointestati pesano per la quota dell'utente, i versamenti del/della partner
 * non sono entrate dell'utente e vengono tolti.
 * Senza conti cointestati ritorna lo stesso array (nessun ricalcolo a valle).
 */
export function transazioniPersonali(transazioni = [], cointestati = {}) {
  if (Object.keys(cointestati).length === 0) return transazioni;
  const risultato = [];
  for (const t of transazioni) {
    const q = quotaConto(t.conto_id, cointestati);
    if (q === 1) risultato.push(t);
    else if (!isEntrataPartner(t)) risultato.push({ ...t, importo: arrotonda(Number(t.importo || 0) * q) });
  }
  return risultato;
}

/** Come transazioniPersonali, per le spese ricorrenti (costi fissi, indice di salute). */
export function ricorrentiPersonali(spese = [], cointestati = {}) {
  if (Object.keys(cointestati).length === 0) return spese;
  return spese.map(s => {
    // Un giroconto verso il conto cointestato è un tuo versamento: resta intero
    if (s.conto_destinazione_id) return s;
    const q = quotaConto(s.conto_id, cointestati);
    return q === 1 ? s : { ...s, importo: arrotonda(Number(s.importo || 0) * q) };
  });
}

export function notaVersamentoPartner(nome) {
  return `${PREFISSO_VERSAMENTO_PARTNER}${String(nome || '').trim() || 'partner'}`;
}

/** Versamento registrato dal pulsante della sezione Cointestato (senza categoria). */
export function isVersamentoPartner(tx) {
  return !!tx && !tx.categoria_id && Number(tx.importo) > 0 && (tx.nota || '').startsWith(PREFISSO_VERSAMENTO_PARTNER);
}

/**
 * Su un conto cointestato: l'entrata è del/della partner? Sì se non è un tuo giroconto, cioè se ha
 * una categoria (es. entrata "Versamento Vanessa") o è un versamento registrato dal pulsante.
 */
export function isEntrataPartner(tx) {
  return !!tx && Number(tx.importo) > 0 && (!!tx.categoria_id || isVersamentoPartner(tx));
}

const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * Riepilogo di un conto cointestato.
 * - versamenti: tuoi (giroconti in entrata) e del/della partner (ogni altra entrata), totali e nel mese
 * - uscite: spese con categoria; media mensile e divisione per categoria sugli ultimi `mesi` mesi completi
 * - copertura: versamenti medi mensili meno uscite medie mensili (negativo = il conto si sta svuotando)
 */
export function riepilogoCointestato({ contoId, transazioni = [], oggi = new Date(), mesi = 6 }) {
  const meseCorrente = ym(oggi);
  const mesiFinestra = new Set();
  for (let i = 1; i <= mesi; i++) mesiFinestra.add(ym(new Date(oggi.getFullYear(), oggi.getMonth() - i, 1)));

  const r = {
    versatoMio: 0, versatoPartner: 0,
    versatoMioMese: 0, versatoPartnerMese: 0,
    usciteMese: 0,
    usciteFinestra: 0, versamentiFinestra: 0,
    perCategoria: {},
    mesiConDati: 0
  };
  const mesiVisti = new Set();

  for (const t of transazioni) {
    if (t.conto_id !== contoId || !t.data) continue;
    const imp = Number(t.importo) || 0;
    const m = t.data.substring(0, 7);
    const nelMese = m === meseCorrente;
    const inFinestra = mesiFinestra.has(m);
    if (inFinestra) mesiVisti.add(m);

    if (imp > 0) {
      if (isEntrataPartner(t)) {
        r.versatoPartner += imp;
        if (nelMese) r.versatoPartnerMese += imp;
      } else {
        // giroconto da un tuo conto
        r.versatoMio += imp;
        if (nelMese) r.versatoMioMese += imp;
      }
      if (inFinestra) r.versamentiFinestra += imp;
      continue;
    }
    // Uscite senza categoria (giroconti verso altri conti, obiettivi): non sono spese di casa
    if (!t.categoria_id) continue;
    if (nelMese) r.usciteMese += -imp;
    if (inFinestra) {
      r.usciteFinestra += -imp;
      r.perCategoria[t.categoria_id] = (r.perCategoria[t.categoria_id] || 0) - imp;
    }
  }

  // Media sui mesi in cui il conto ha avuto movimenti (un conto aperto da poco non viene diluito)
  r.mesiConDati = mesiVisti.size;
  const n = Math.max(1, r.mesiConDati);
  const categorie = Object.entries(r.perCategoria)
    .map(([categoria_id, totale]) => ({ categoria_id, mediaMensile: arrotonda(totale / n), quota: r.usciteFinestra > 0 ? (totale / r.usciteFinestra) * 100 : 0 }))
    .sort((a, b) => b.mediaMensile - a.mediaMensile);

  return {
    versatoMio: arrotonda(r.versatoMio),
    versatoPartner: arrotonda(r.versatoPartner),
    versatoMioMese: arrotonda(r.versatoMioMese),
    versatoPartnerMese: arrotonda(r.versatoPartnerMese),
    usciteMese: arrotonda(r.usciteMese),
    mediaUsciteMensili: arrotonda(r.usciteFinestra / n),
    mediaVersamentiMensili: arrotonda(r.versamentiFinestra / n),
    copertura: arrotonda((r.versamentiFinestra - r.usciteFinestra) / n),
    mesiConDati: r.mesiConDati,
    categorie
  };
}

/**
 * Divisione del mutuo tra due persone, come nel foglio "Andamentale Rate Mutuo":
 * ognuno versa la propria rata mensile finché non ha restituito la propria quota; poi l'altro
 * paga la rata intera fino a chiudere la sua. Le rate scadono ogni mese dal giorno della prima.
 *
 * @returns null se i dati non bastano, altrimenti lo stato a oggi e le proiezioni.
 */
export function calcolaDivisioneMutuo({
  quotaMia, quotaPartner, rataMia, rataPartner, rataIntera,
  dataPrimaRata, extraMia = 0, extraPartner = 0, oggi = new Date()
}) {
  const qM = Number(quotaMia) || 0;
  const qP = Number(quotaPartner) || 0;
  const rM = Number(rataMia) || 0;
  const rP = Number(rataPartner) || 0;
  const rInt = Number(rataIntera) || rM + rP;
  const inizio = dataPrimaRata ? new Date(dataPrimaRata) : null;
  if (qM <= 0 || qP <= 0 || rM <= 0 || rP <= 0 || !inizio || isNaN(inizio)) return null;

  let resM = Math.max(0, qM - (Number(extraMia) || 0));
  let resP = Math.max(0, qP - (Number(extraPartner) || 0));
  let pagatoM = 0;
  let pagatoP = 0;
  let ratePagate = 0;
  let rateResidueM = 0;
  let rateResidueP = 0;
  let fineMia = resM <= 0.005 ? null : undefined;
  let finePartner = resP <= 0.005 ? null : undefined;
  let prossimaRata = null;
  const residuoOggi = { mia: resM, partner: resP };

  let data = inizio;
  for (let k = 0; k < 1200 && (resM > 0.005 || resP > 0.005); k++) {
    const passata = data <= oggi;
    // Rata dovuta questo mese da ciascuno: la propria finché l'altro paga, altrimenti la rata intera
    const dovutaM = resP > 0.005 ? rM : rInt;
    const dovutaP = resM > 0.005 ? rP : rInt;
    const versaM = Math.min(resM, dovutaM);
    const versaP = Math.min(resP, dovutaP);
    resM -= versaM;
    resP -= versaP;

    if (passata) {
      ratePagate++;
      pagatoM += versaM;
      pagatoP += versaP;
      residuoOggi.mia = resM;
      residuoOggi.partner = resP;
    } else {
      if (!prossimaRata) prossimaRata = { data, mia: versaM, partner: versaP };
      if (versaM > 0) rateResidueM++;
      if (versaP > 0) rateResidueP++;
    }
    if (versaM > 0 && resM <= 0.005 && fineMia === undefined) fineMia = data;
    if (versaP > 0 && resP <= 0.005 && finePartner === undefined) finePartner = data;
    data = avanzaScadenza(data, 'Mensile');
  }

  const totale = qM + qP;
  const primaFinisce = !fineMia || !finePartner ? null : finePartner < fineMia ? 'partner' : fineMia < finePartner ? 'mia' : null;
  return {
    percMia: (qM / totale) * 100,
    percPartner: (qP / totale) * 100,
    totale: arrotonda(totale),
    ratePagate,
    pagatoMio: arrotonda(pagatoM),
    pagatoPartner: arrotonda(pagatoP),
    residuoMio: arrotonda(residuoOggi.mia),
    residuoPartner: arrotonda(residuoOggi.partner),
    rateResidueMie: rateResidueM,
    rateResiduePartner: rateResidueP,
    fineMia: fineMia || null,
    finePartner: finePartner || null,
    primaFinisce,
    prossimaRata
  };
}

/** Configurazione della divisione del mutuo salvata dall'utente ({} se mai impostata). */
export function leggiDivisioneMutuo() {
  return leggiJSON(CHIAVE_DIVISIONE_MUTUO);
}

/** Rata mensile a carico dell'utente se la divisione è attiva, altrimenti null (vale la rata intera). */
export function rataMutuoPersonale(divisione = leggiDivisioneMutuo()) {
  if (!divisione?.attiva) return null;
  const r = parseFloat(String(divisione.rataMia ?? '').replace(',', '.'));
  return r > 0 ? r : null;
}
