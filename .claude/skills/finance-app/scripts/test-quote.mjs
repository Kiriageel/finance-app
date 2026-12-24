// Proxy Yahoo (api/quote.js + api/_quote.js): simboli validi, richieste da altri siti rifiutate, range ammessi.
// Uso: node --import ./register.mjs test-quote.mjs file:///C:/Progetti/finance-app
const base = process.argv[2];
const { simboloValido, richiestaAmmessa } = await import(`${base}/api/_quote.js`);
const { default: handler } = await import(`${base}/api/quote.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

// ── simboli
verifica('ETF di Milano', simboloValido(' vwce.mi ') === 'VWCE.MI');
verifica('indice e cambio', simboloValido('^GSPC') === '^GSPC' && simboloValido('EURUSD=X') === 'EURUSD=X');
verifica('trattino', simboloValido('BRK-B') === 'BRK-B');
verifica('scarta percorsi e query', simboloValido('../v7/x') === null && simboloValido('VWCE?x=1') === null && simboloValido('A/B') === null);
verifica('scarta vuoti, lunghi e non testo', simboloValido('') === null && simboloValido('A'.repeat(21)) === null && simboloValido(['VWCE']) === null && simboloValido(undefined) === null);

// ── provenienza
verifica('stesso sito ammesso', richiestaAmmessa({ 'sec-fetch-site': 'same-origin', host: 'app.vercel.app' }));
verifica('altro sito rifiutato', !richiestaAmmessa({ 'sec-fetch-site': 'cross-site', host: 'app.vercel.app' }));
verifica('stesso dominio di secondo livello ma altro sottodominio rifiutato', !richiestaAmmessa({ 'sec-fetch-site': 'same-site', host: 'app.vercel.app' }));
verifica('Origin uguale all\'host ammesso', richiestaAmmessa({ origin: 'https://app.vercel.app', host: 'app.vercel.app' }));
verifica('Origin diverso rifiutato', !richiestaAmmessa({ origin: 'https://altro.example', host: 'app.vercel.app' }));
verifica('host inoltrato da Vercel', richiestaAmmessa({ origin: 'https://mio.dominio.it', host: 'interno', 'x-forwarded-host': 'mio.dominio.it' }));
verifica('client senza intestazioni del browser ammesso', richiestaAmmessa({ host: 'app.vercel.app' }));
verifica('Origin illeggibile rifiutato', !richiestaAmmessa({ origin: 'non-un-url', host: 'app.vercel.app' }));

// ── handler con fetch e risposta simulati
let richiesteYahoo = [];
globalThis.fetch = async url => {
  richiesteYahoo.push(url);
  return {
    ok: true,
    json: async () => ({ chart: { result: [{ meta: { regularMarketPrice: 123.4, currency: 'EUR' }, timestamp: [1, 2], indicators: { quote: [{ close: [10, null] }] } }] } })
  };
};
async function chiama(query, headers = { 'sec-fetch-site': 'same-origin', host: 'app.vercel.app' }) {
  const risposta = { stato: 200, intestazioni: {}, corpo: null };
  const res = {
    setHeader: (k, v) => { risposta.intestazioni[k.toLowerCase()] = v; },
    status: s => { risposta.stato = s; return res; },
    json: b => { risposta.corpo = b; return res; }
  };
  await handler({ query, headers }, res);
  return risposta;
}

const r1 = await chiama({ symbol: 'vwce.mi' });
verifica('prezzo restituito', r1.stato === 200 && r1.corpo.price === 123.4 && r1.corpo.symbol === 'VWCE.MI', JSON.stringify(r1));
verifica('nessun CORS aperto a tutti', !('access-control-allow-origin' in r1.intestazioni));
verifica('cache CDN breve sul prezzo', /s-maxage=60/.test(r1.intestazioni['cache-control'] || ''));

const r2 = await chiama({ symbol: 'VWCE.MI', range: '1y' });
verifica('storico filtrato dai punti nulli', r2.stato === 200 && r2.corpo.history.length === 1 && r2.corpo.history[0].t === 1000);
verifica('URL Yahoo con intervallo', richiesteYahoo.at(-1).endsWith('/VWCE.MI?range=1y&interval=1d'), richiesteYahoo.at(-1));

richiesteYahoo = [];
const r3 = await chiama({ symbol: 'VWCE.MI' }, { 'sec-fetch-site': 'cross-site', host: 'app.vercel.app' });
verifica('altro sito: 403 senza chiamare Yahoo, mai in cache', r3.stato === 403 && richiesteYahoo.length === 0 && r3.intestazioni['cache-control'] === 'no-store');
const r4 = await chiama({ symbol: '../../v7/finance/quote' });
verifica('simbolo non valido: 400 senza chiamare Yahoo', r4.stato === 400 && richiesteYahoo.length === 0);
const r5 = await chiama({ symbol: 'VWCE.MI', range: 'constructor' });
verifica('range ereditato da Object rifiutato', r5.stato === 400 && richiesteYahoo.length === 0);
const r6 = await chiama({ symbol: 'VWCE.MI', range: ['1y', '5y'] });
verifica('range doppio rifiutato', r6.stato === 400);
const r7 = await chiama({ symbol: ['VWCE.MI', 'X'] });
verifica('simbolo ripetuto: vale il primo', r7.stato === 200 && r7.corpo.symbol === 'VWCE.MI');

console.log(`\nProxy Yahoo: ${ok} ok, ${ko} falliti`);
if (ko) process.exit(1);
