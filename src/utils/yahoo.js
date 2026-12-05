export async function fetchYahooPrice(symbol) {
  if (!symbol) return null;
  try {
    const res = await fetch(`/api/quote?symbol=${encodeURIComponent(symbol)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.price !== null && json.price !== undefined) {
        return {
          price: Number(json.price),
          currency: json.currency || 'EUR'
        };
      }
    }
  } catch (_) {}
  // Fallback pubblico CORS nel caso venga eseguito in locale con npm run dev
  try {
    const fallbackUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol.trim().toUpperCase()}`)}`;
    const res2 = await fetch(fallbackUrl);
    if (!res2.ok) return null;
    const data = await res2.json();
    const meta = data?.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice ?? null;
    const currency = meta?.currency ?? 'EUR';
    return price !== null ? { price: Number(price), currency } : null;
  } catch (_) {
    return null;
  }
}

const INTERVALLI_STORICO = { '1mo': '1d', '3mo': '1d', '6mo': '1d', '1y': '1d', '2y': '1wk', '5y': '1wk', max: '1mo' };

/**
 * Storico prezzi di chiusura: { currency, history: [{ t: ms, c: prezzo }] } oppure null.
 * Usato solo dal grafico di dettaglio ETF (caricato a richiesta).
 */
export async function fetchYahooHistory(symbol, range = '1y') {
  if (!symbol || !INTERVALLI_STORICO[range]) return null;
  try {
    const res = await fetch(`/api/quote?symbol=${encodeURIComponent(symbol)}&range=${range}`);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.history)) return { currency: json.currency || 'EUR', history: json.history };
    }
  } catch (_) {}
  // Fallback per lo sviluppo locale (npm run dev non esegue le funzioni /api)
  try {
    const yahoo = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol.trim().toUpperCase()}?range=${range}&interval=${INTERVALLI_STORICO[range]}`;
    const res2 = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(yahoo)}`);
    if (!res2.ok) return null;
    const r = (await res2.json())?.chart?.result?.[0];
    const chiusure = r?.indicators?.quote?.[0]?.close || [];
    const history = (r?.timestamp || [])
      .map((t, i) => ({ t: t * 1000, c: chiusure[i] }))
      .filter(p => typeof p.c === 'number' && Number.isFinite(p.c));
    return { currency: r?.meta?.currency || 'EUR', history };
  } catch (_) {
    return null;
  }
}
