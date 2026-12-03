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
