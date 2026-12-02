export async function fetchYahooPrice(symbol) {
  if (!symbol) return null;
  try {
    const res = await fetch(`/api/quote?symbol=${encodeURIComponent(symbol)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.price) return Number(json.price);
    }
  } catch (_) {}
  // Fallback pubblico CORS nel caso venga eseguito in locale con npm run dev
  try {
    const fallbackUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol.trim().toUpperCase()}`)}`;
    const res2 = await fetch(fallbackUrl);
    if (!res2.ok) return null;
    const data = await res2.json();
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice ?? null;
    return price !== null ? Number(price) : null;
  } catch (_) {
    return null;
  }
}
