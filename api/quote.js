// Proxy Yahoo Finance.
//   /api/quote?symbol=VWCE.MI              → { symbol, price, currency }
//   /api/quote?symbol=VWCE.MI&range=1y     → { symbol, price, currency, history: [{ t, c }] }
// range ammessi: 1mo, 3mo, 6mo, 1y, 2y, 5y, max (intervallo scelto in automatico).

import { simboloValido, richiestaAmmessa } from './_quote.js';

const INTERVALLI = { '1mo': '1d', '3mo': '1d', '6mo': '1d', '1y': '1d', '2y': '1wk', '5y': '1wk', max: '1mo' };

export default async function handler(req, res) {
  // Solo per l'app (stesso dominio): niente Access-Control-Allow-Origin, richieste da altri siti rifiutate
  if (!richiestaAmmessa(req.headers)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(403).json({ error: 'Richiesta non ammessa', price: null });
  }
  const { symbol, range } = req.query;
  const simbolo = simboloValido(Array.isArray(symbol) ? symbol[0] : symbol);
  if (!simbolo) {
    return res.status(400).json({ error: 'Simbolo mancante o non valido', price: null });
  }
  if (range !== undefined && !(typeof range === 'string' && Object.hasOwn(INTERVALLI, range))) {
    return res.status(400).json({ error: 'Range non valido', price: null });
  }
  try {
    const cleanSymbol = encodeURIComponent(simbolo);
    const query = range ? `?range=${range}&interval=${INTERVALLI[range]}` : '';
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${cleanSymbol}${query}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    if (!response.ok) {
      return res.status(502).json({ error: `Yahoo Finance HTTP ${response.status}`, price: null });
    }
    const data = await response.json();
    const result = data?.chart?.result?.[0];
    const meta = result?.meta;
    const price = meta?.regularMarketPrice ?? null;
    const currency = meta?.currency ?? 'EUR';

    const body = { symbol: cleanSymbol, price, currency };
    if (range) {
      const tempi = result?.timestamp || [];
      const chiusure = result?.indicators?.quote?.[0]?.close || [];
      body.history = tempi
        .map((t, i) => ({ t: t * 1000, c: chiusure[i] }))
        .filter(p => typeof p.c === 'number' && Number.isFinite(p.c));
    }

    // Lo storico cambia lentamente: cache CDN più lunga
    res.setHeader('Cache-Control', range ? 's-maxage=3600, stale-while-revalidate=86400' : 's-maxage=60, stale-while-revalidate=120');
    return res.status(200).json(body);
  } catch (err) {
    return res.status(500).json({ error: err.message, price: null });
  }
}
