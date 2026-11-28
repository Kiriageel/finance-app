export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const { symbol } = req.query;
  if (!symbol) {
    return res.status(400).json({ error: 'Simbolo mancante' });
  }
  try {
    const cleanSymbol = encodeURIComponent(symbol.trim().toUpperCase());
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${cleanSymbol}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    const data = await response.json();
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice ?? null;
    return res.status(200).json({ symbol: cleanSymbol, price });
  } catch (err) {
    return res.status(500).json({ error: err.message, price: null });
  }
}
