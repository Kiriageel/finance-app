// Calcoli puri sul mutuo: interessi per anno solare, detrazione 730 stimata e confronto
// "continuo il PAC" contro "metto il PAC sul mutuo". Nessuna scrittura, nessun accesso a localStorage.

import { avanzaScadenza } from './date';

/** Tetto annuo degli interessi detraibili (mutuo prima casa, abitazione principale) e aliquota. */
export const TETTO_INTERESSI_730 = 4000;
export const ALIQUOTA_DETRAZIONE = 0.19;
export const ALIQUOTA_TASSE_ETF = 0.26;

const numero = v => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const arrotonda = v => Math.round(v * 100) / 100;

/**
 * Interessi pagati per anno solare secondo il piano alla francese del contratto:
 * ogni rata scade un mese dopo la precedente, la prima un mese dopo la stipula.
 * @returns {{ [anno: number]: { interessi: number, capitale: number, rate: number } }}
 */
export function interessiPerAnno(config = {}) {
  const capitale = numero(config.capitaleIniziale);
  const tan = numero(config.tan);
  const rata = numero(config.rataAttuale);
  const rateTotali = Math.round((numero(config.durataAnni) || 30) * 12);
  const stipula = new Date(config.dataStipula);
  const i = tan / 100 / 12;
  if (capitale <= 0 || tan <= 0 || rata <= capitale * i || isNaN(stipula)) return {};

  const anni = {};
  let debito = capitale;
  let data = stipula;
  for (let k = 0; k < rateTotali && debito > 0.005; k++) {
    data = avanzaScadenza(data, 'Mensile');
    const interessi = debito * i;
    const quotaCapitale = Math.min(debito, rata - interessi);
    debito -= quotaCapitale;
    const a = data.getFullYear();
    const voce = anni[a] || (anni[a] = { interessi: 0, capitale: 0, rate: 0 });
    voce.interessi += interessi;
    voce.capitale += quotaCapitale;
    voce.rate++;
  }
  for (const v of Object.values(anni)) {
    v.interessi = arrotonda(v.interessi);
    v.capitale = arrotonda(v.capitale);
  }
  return anni;
}

/**
 * Detrazione IRPEF stimata sugli interessi del mutuo di un anno (19% su massimo 4.000 € di
 * interessi del mutuo intero; con più intestatari ciascuno detrae la propria quota).
 * @param {number} quota percentuale di intestazione del mutuo dell'utente (100 se è solo suo)
 */
export function stimaDetrazione730({ config, anno, quota = 100 }) {
  const voce = interessiPerAnno(config)[anno];
  if (!voce) return null;
  const q = Math.min(100, Math.max(0, numero(quota))) / 100;
  const base = Math.min(voce.interessi, TETTO_INTERESSI_730) * q;
  return {
    anno,
    annoDichiarazione: anno + 1,
    rate: voce.rate,
    interessi: voce.interessi,
    interessiTuoi: arrotonda(voce.interessi * q),
    base: arrotonda(base),
    oltreTetto: voce.interessi > TETTO_INTERESSI_730,
    detrazione: arrotonda(base * ALIQUOTA_DETRAZIONE)
  };
}

/** Rendimento mensile equivalente a un rendimento annuo in percentuale. */
const mensile = annuoPerc => Math.pow(1 + annuoPerc / 100, 1 / 12) - 1;

/**
 * Simula `mesi` mesi con lo stesso esborso mensile (rata + pac) in entrambi gli scenari:
 * `extra` è quanto del PAC va ogni mese a ridurre il mutuo; il resto (e, a mutuo finito,
 * anche la rata) va nell'ETF. Le detrazioni sugli interessi tornano in tasca e si investono.
 */
function simula({ debito, rata, i, mesi, pac, extra, rm, detrazione }) {
  let d = debito;
  let etf = 0;
  let versato = 0;
  let interessiTot = 0;
  let detrazioniTot = 0;
  let meseFine = null;
  for (let m = 1; m <= mesi; m++) {
    let cassa = rata + pac;
    if (d > 0.005) {
      const interessi = d * i;
      interessiTot += interessi;
      const pagato = Math.min(d + interessi, rata + extra);
      d = d + interessi - pagato;
      cassa -= pagato;
      if (detrazione) {
        // Interessi tuoi detraibili: quota degli interessi simulati, entro la tua parte del tetto
        const detr = Math.min(interessi * detrazione.frazione, detrazione.tettoMensile) * ALIQUOTA_DETRAZIONE;
        detrazioniTot += detr;
        cassa += detr;
      }
      if (d <= 0.005) { d = 0; meseFine = m; }
    }
    etf = etf * (1 + rm) + cassa;
    versato += cassa;
  }
  const tasse = Math.max(0, etf - versato) * ALIQUOTA_TASSE_ETF;
  return {
    netto: etf - tasse - d, // un debito rimasto (rata arrotondata) pesa sul risultato
    lordo: etf,
    versato,
    tasse,
    interessi: interessiTot,
    detrazioni: detrazioniTot,
    debitoFinale: d,
    meseFine
  };
}

/**
 * Confronto a pari esborso mensile fino alla fine del mutuo:
 *  - "pac": continui a investire il PAC, il mutuo segue il suo piano;
 *  - "mutuo": il PAC va ogni mese in rimborso anticipato; finito il mutuo investi rata + PAC.
 * Alla fine (stessa data, nessun debito in entrambi i casi) si confronta il valore netto dell'ETF.
 *
 * @param debito capitale residuo (o valore attuale della tua parte) · rata mensile · tan % ·
 *   mesi residui · pac mensile · rendimento annuo atteso dell'ETF in % (lordo, prima del 26%)
 * @param detrazione { attiva, quota, sullaParte } quota % di intestazione (tetto dei 4.000 € in proporzione);
 *   sullaParte = il debito simulato è già la tua parte (mutuo diviso): i suoi interessi sono i tuoi,
 *   altrimenti è il mutuo intero e ti spetta la quota degli interessi.
 */
export function confrontoMutuoPac({ debito, rata, tan, mesi, pac, rendimento, detrazione = null }) {
  const D = numero(debito);
  const R = numero(rata);
  const P = numero(pac);
  const n = Math.round(numero(mesi));
  const i = numero(tan) / 100 / 12;
  if (D <= 0 || R <= 0 || P <= 0 || n <= 0 || i <= 0 || R <= D * i) return null;

  const q = Math.min(100, Math.max(0, numero(detrazione?.quota ?? 100))) / 100;
  const parametriDetrazione = detrazione?.attiva && q > 0
    ? { frazione: detrazione.sullaParte ? 1 : q, tettoMensile: (TETTO_INTERESSI_730 * q) / 12 }
    : null;
  const base = { debito: D, rata: R, i, mesi: n, pac: P, detrazione: parametriDetrazione };
  const scenari = r => {
    const rm = mensile(r);
    return { pac: simula({ ...base, extra: 0, rm }), mutuo: simula({ ...base, extra: P, rm }) };
  };

  const { pac: conPac, mutuo: conMutuo } = scenari(numero(rendimento));
  const differenza = conPac.netto - conMutuo.netto;

  // Rendimento lordo dell'ETF per cui i due scenari si equivalgono (la differenza cresce col rendimento)
  const diff = r => { const s = scenari(r); return s.pac.netto - s.mutuo.netto; };
  let pareggio = null;
  let lo = -5;
  let hi = 25;
  if (diff(lo) < 0 && diff(hi) > 0) {
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (diff(mid) > 0) hi = mid; else lo = mid;
    }
    pareggio = Math.round(((lo + hi) / 2) * 100) / 100;
  }

  const riepilogo = s => ({
    netto: arrotonda(s.netto),
    versato: arrotonda(s.versato),
    tasse: arrotonda(s.tasse),
    interessi: arrotonda(s.interessi),
    detrazioni: arrotonda(s.detrazioni),
    meseFine: s.meseFine
  });
  return {
    mesi: n,
    pac: riepilogo(conPac),
    mutuo: riepilogo(conMutuo),
    differenza: arrotonda(differenza),
    conviene: Math.abs(differenza) < 1 ? 'pari' : differenza > 0 ? 'pac' : 'mutuo',
    mesiAnticipo: conMutuo.meseFine ? Math.max(0, (conPac.meseFine || n) - conMutuo.meseFine) : 0,
    interessiRisparmiati: arrotonda(conPac.interessi - conMutuo.interessi),
    pareggio
  };
}

/** Valore attuale di `mesi` rate costanti al tasso del mutuo (la "tua parte" come debito equivalente). */
export function valoreAttualeRate({ rata, mesi, tan }) {
  const R = numero(rata);
  const n = Math.round(numero(mesi));
  const i = numero(tan) / 100 / 12;
  if (R <= 0 || n <= 0) return 0;
  if (i <= 0) return arrotonda(R * n);
  return arrotonda(R * (1 - Math.pow(1 + i, -n)) / i);
}
