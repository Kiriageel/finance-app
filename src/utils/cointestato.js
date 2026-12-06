// Conti cointestati e divisione del mutuo con il/la partner.
//
// Impostazioni sincronizzate (vedi CHIAVI_SINCRONIZZATE in impostazioni.js):
//  - finance_app_conti_cointestati: { [contoId]: { quota: 50, partner: 'Nome', mensile: 500, dalMese: 'AAAA-MM' } }
//    mensile/dalMese (facoltativi): versamento mensile atteso da ciascuno e primo mese dovuto, per
//    calcolare fino a quale mese ognuno è "coperto" (mensilitaCoperte).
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
    if (!(quota > 0 && quota < 100)) continue;
    const voce = { quota, partner: String(v.partner || '').trim() };
    const mensile = Number(v.mensile);
    if (mensile > 0) voce.mensile = mensile;
    if (/^\d{4}-\d{2}$/.test(v.dalMese || '')) voce.dalMese = v.dalMese;
    validi[id] = voce;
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
    mesiConDati: 0,
    primoVersamento: null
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
      if (!r.primoVersamento || m < r.primoVersamento) r.primoVersamento = m;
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
    primoVersamento: r.primoVersamento,
    categorie
  };
}

/**
 * Divisione del mutuo tra due persone, come nel foglio "Andamentale Rate Mutuo":
 * ognuno versa la propria rata mensile finché non ha restituito la propria quota; poi l'altro
 * paga la rata intera fino a chiudere la sua. Le rate scadono ogni mese dal giorno della prima.
 *
 * Per le simulazioni: `versamentoOggi` ({ mia, partner }) riduce i residui subito dopo l'ultima rata
 * pagata e `rateFuture` ({ rataMia, rataPartner, rataIntera }) sostituisce le rate da lì in avanti.
 *
 * @returns null se i dati non bastano, altrimenti lo stato a oggi e le proiezioni.
 */
export function calcolaDivisioneMutuo({
  quotaMia, quotaPartner, rataMia, rataPartner, rataIntera,
  dataPrimaRata, extraMia = 0, extraPartner = 0, oggi = new Date(),
  versamentoOggi = null, rateFuture = null
}) {
  const qM = Number(quotaMia) || 0;
  const qP = Number(quotaPartner) || 0;
  const rM = Number(rataMia) || 0;
  const rP = Number(rataPartner) || 0;
  const rInt = Number(rataIntera) || rM + rP;
  const inizio = dataPrimaRata ? new Date(dataPrimaRata) : null;
  if (qM <= 0 || qP <= 0 || rM <= 0 || rP <= 0 || !inizio || isNaN(inizio)) return null;
  // Rate dopo oggi (una rata può scendere a 0: chi ha versato il capitale aspetta che l'altro finisca)
  const fM = rateFuture ? Math.max(0, Number(rateFuture.rataMia) || 0) : rM;
  const fP = rateFuture ? Math.max(0, Number(rateFuture.rataPartner) || 0) : rP;
  const fInt = rateFuture ? Number(rateFuture.rataIntera) || fM + fP : rInt;
  let versamentoFatto = !versamentoOggi;
  const applicaVersamento = () => {
    versamentoFatto = true;
    resM -= Math.min(resM, Math.max(0, Number(versamentoOggi.mia) || 0));
    resP -= Math.min(resP, Math.max(0, Number(versamentoOggi.partner) || 0));
    residuoOggi.mia = resM;
    residuoOggi.partner = resP;
    if (resM <= 0.005 && fineMia === undefined) fineMia = null;
    if (resP <= 0.005 && finePartner === undefined) finePartner = null;
  };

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
    if (!passata && !versamentoFatto) {
      applicaVersamento();
      if (resM <= 0.005 && resP <= 0.005) break;
    }
    const [m, p, intera] = passata ? [rM, rP, rInt] : [fM, fP, fInt];
    // Rata dovuta questo mese da ciascuno: la propria finché l'altro paga, altrimenti la rata intera
    const dovutaM = resP > 0.005 ? m : intera;
    const dovutaP = resM > 0.005 ? p : intera;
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
  if (!versamentoFatto) applicaVersamento();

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

/**
 * Versamento straordinario di capitale fatto da uno dei due (simulazione, nessuna scrittura).
 * Chi versa riduce il PROPRIO residuo della somma versata e degli interessi che quella somma fa
 * risparmiare alla banca (sono soldi suoi); il residuo dell'altro non cambia. Se il versamento supera
 * il residuo di chi versa, l'eccedenza riduce quello dell'altro (di fatto un prestito: viene segnalato).
 * - opzione 'durata': rate invariate, il mutuo finisce prima
 * - opzione 'rata': la rata scende a \`rataNuova\`; l'altro continua a pagare la sua, chi ha versato paga
 *   la differenza (anche 0, finché l'altro non ha finito)
 *
 * @param base parametri di calcolaDivisioneMutuo (numeri)
 * @returns null se i dati non bastano, altrimenti { prima, dopo, chiVersa, importo, interessiRisparmiati,
 *   eccedenza, costoTotale: { prima: {mia, partner}, dopo: {mia, partner} } }
 */
export function simulaVersamentoCapitale({ base, chiVersa = 'mia', importo, interessiRisparmiati = 0, opzione = 'durata', rataNuova = null }) {
  const prima = calcolaDivisioneMutuo(base);
  const E = Number(importo) || 0;
  if (!prima || E <= 0) return null;
  const S = Math.max(0, Number(interessiRisparmiati) || 0);
  const altro = chiVersa === 'mia' ? 'partner' : 'mia';
  const residuo = { mia: prima.residuoMio, partner: prima.residuoPartner };

  const riduzione = E + S;
  const versamento = { mia: 0, partner: 0 };
  versamento[chiVersa] = Math.min(riduzione, residuo[chiVersa]);
  const eccedenza = arrotonda(Math.max(0, riduzione - residuo[chiVersa]));
  versamento[altro] = Math.min(eccedenza, residuo[altro]);

  let rateFuture = null;
  if (opzione === 'rata' && Number(rataNuova) > 0) {
    const R = Number(rataNuova);
    const rate = { mia: Number(base.rataMia), partner: Number(base.rataPartner) };
    const nuove = { [altro]: Math.min(rate[altro], R) };
    nuove[chiVersa] = arrotonda(Math.max(0, R - nuove[altro]));
    rateFuture = { rataIntera: R, rataMia: nuove.mia, rataPartner: nuove.partner };
  }

  const dopo = calcolaDivisioneMutuo({ ...base, versamentoOggi: versamento, rateFuture });
  // Quanto costa in tutto il mutuo a ciascuno: già pagato + extra + versamento di oggi + residuo
  const contanti = { mia: 0, partner: 0 };
  contanti[chiVersa] = E;
  const costo = (r, oggi) => ({
    mia: arrotonda(r.pagatoMio + (Number(base.extraMia) || 0) + oggi.mia + r.residuoMio),
    partner: arrotonda(r.pagatoPartner + (Number(base.extraPartner) || 0) + oggi.partner + r.residuoPartner)
  });

  return {
    prima, dopo, chiVersa, importo: E, interessiRisparmiati: S, eccedenza,
    rateFuture,
    costoTotale: { prima: costo(prima, { mia: 0, partner: 0 }), dopo: costo(dopo, contanti) }
  };
}

/** "AAAA-MM" spostato di n mesi. */
export function spostaMeseYM(ymStr, n) {
  const [a, m] = ymStr.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return ym(d);
}

/**
 * Fino a quale mese è "coperto" chi versa una quota fissa al mese: conta le mensilità pagate
 * (totale versato / quota mensile) a partire dal primo mese dovuto, indipendentemente da quando
 * sono arrivati i soldi (due versamenti a dicembre = dicembre e gennaio).
 *
 * @returns null se mancano i dati, altrimenti { mesiCoperti, ultimoMese ('AAAA-MM' o null se nessuno),
 *   resto (versato oltre l'ultima mensilità intera), anticipo (mesi rispetto al mese corrente:
 *   0 = in pari, > 0 = in anticipo, < 0 = mensilità mancanti) }
 */
export function mensilitaCoperte({ versato, mensile, dalMese, oggi = new Date() }) {
  const v = Number(versato) || 0;
  const q = Number(mensile) || 0;
  if (q <= 0 || !/^\d{4}-\d{2}$/.test(dalMese || '')) return null;
  const mesiCoperti = Math.floor((v + 0.005) / q);
  const ultimoMese = mesiCoperti > 0 ? spostaMeseYM(dalMese, mesiCoperti - 1) : null;
  // Mensilità dovute fino al mese corrente compreso
  const [a0, m0] = dalMese.split('-').map(Number);
  const dovute = Math.max(0, (oggi.getFullYear() - a0) * 12 + (oggi.getMonth() + 1 - m0) + 1);
  return {
    mesiCoperti,
    ultimoMese,
    resto: arrotonda(v - mesiCoperti * q),
    anticipo: mesiCoperti - dovute
  };
}
