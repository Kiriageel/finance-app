// Calcoli condivisi sugli ETF (quote, capitale, prezzo di riferimento).

/**
 * Prezzo dell'ultimo movimento in ordine cronologico.
 * I movimenti annidati restituiti da Supabase non hanno un ordine garantito,
 * quindi "l'ultimo dell'array" non è necessariamente il più recente.
 */
export function ultimoPrezzoEseguito(movs = []) {
  let best = null;
  for (const m of movs) {
    const t = new Date(m.data).getTime();
    if (best === null || t > best.t) best = { t, p: Number(m.prezzo_eseguito || 0) };
  }
  return best ? best.p : 0;
}

/** Riepilogo di un ETF: quote, capitale netto versato, prezzo corrente, controvalore. */
export function riepilogoETF(etf, prezziLive = {}) {
  const movs = etf?.movimenti_etf || [];
  let quote = 0;
  let investito = 0;
  for (const m of movs) {
    quote += Number(m.quantita_comprata || 0);
    investito += Number(m.importo_investito || 0);
  }
  const prezzo = prezziLive[etf?.simbolo] ?? ultimoPrezzoEseguito(movs);
  return {
    quote,
    investito,
    prezzo,
    valore: quote * prezzo,
    pmc: quote > 0 ? investito / quote : 0
  };
}

// ---------------------------------------------------------------------------
// Simulazione di vendita con tassazione italiana (regime amministrato).
// Il costo fiscale è il costo medio ponderato (PMC), come lo calcola il broker.
// Le plusvalenze degli ETF sono redditi di capitale: tassate al 26% (meno se il fondo
// contiene titoli di Stato, al 12,5%) e NON compensabili con minusvalenze pregresse.
// ---------------------------------------------------------------------------
export const ALIQUOTA_CAPITAL_GAIN = 0.26;

const centesimi = (x) => Math.round(x * 100) / 100;

/**
 * Esito della vendita di `quoteVendute` quote di un ETF ({ quote, pmc, prezzo }).
 * Le quote vendute sono limitate a quelle possedute.
 */
export function simulaVendita({ quote = 0, pmc = 0, prezzo = 0 } = {}, quoteVendute = 0) {
  const q = Math.max(0, Math.min(Number(quoteVendute) || 0, quote));
  const lordo = centesimi(q * prezzo);
  const costo = centesimi(q * pmc);
  const plusvalenza = centesimi(lordo - costo);
  const tasse = plusvalenza > 0 ? centesimi(plusvalenza * ALIQUOTA_CAPITAL_GAIN) : 0;
  return { quote: q, lordo, costo, plusvalenza, tasse, netto: centesimi(lordo - tasse) };
}

/**
 * Quote da vendere per incassare `netto` € dopo le tasse.
 * Ritorna { quote, sufficiente }: se le quote non bastano, `quote` = tutte quelle possedute.
 */
export function quotePerNetto({ quote = 0, pmc = 0, prezzo = 0 } = {}, netto = 0) {
  if (!(prezzo > 0) || !(netto > 0) || !(quote > 0)) return { quote: 0, sufficiente: false };
  const guadagno = Math.max(0, prezzo - pmc);
  const nettoPerQuota = prezzo - guadagno * ALIQUOTA_CAPITAL_GAIN;
  const necessarie = netto / nettoPerQuota;
  if (necessarie > quote + 1e-9) return { quote, sufficiente: false };
  // Arrotondo per eccesso alla 4ª cifra: il netto ottenuto non scende sotto quello richiesto
  return { quote: Math.min(quote, Math.ceil(necessarie * 1e4 - 1e-6) / 1e4), sufficiente: true };
}

/**
 * Per incassare `netto` €, quanto si paga di tasse vendendo da ciascun ETF.
 * `etf`: [{ id, simbolo, quote, pmc, prezzo }]. Ordine: prima quelli che coprono l'importo,
 * a parità le tasse più basse (a pari tasse, l'ETF in perdita o con meno guadagno latente).
 */
export function confrontaVenditaPerNetto(etf = [], netto = 0) {
  return etf
    .filter(e => e.quote > 0 && e.prezzo > 0)
    .map(e => {
      const { quote, sufficiente } = quotePerNetto(e, netto);
      const sim = simulaVendita(e, quote);
      return { id: e.id, simbolo: e.simbolo, sufficiente, ...sim };
    })
    .sort((a, b) =>
      (b.sufficiente - a.sufficiente) ||
      (a.tasse - b.tasse) ||
      (a.plusvalenza / (a.lordo || 1)) - (b.plusvalenza / (b.lordo || 1))
    );
}
