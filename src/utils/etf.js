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
