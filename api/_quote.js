// Controlli del proxy Yahoo (/api/quote), puri e testati (test-quote.mjs).
// Il proxy serve solo all'app, che lo chiama dallo stesso dominio: le richieste che il browser
// segnala come provenienti da un altro sito vengono rifiutate, così nessuna pagina esterna
// consuma la quota gratuita di Vercel. (Un client fuori dal browser può omettere le intestazioni:
// per quello restano la cache CDN e il formato rigido del simbolo.)

// Ticker Yahoo: lettere, cifre, punto, trattino, ^ (indici) e = (cambi, es. EURUSD=X)
const RE_SIMBOLO = /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/;

/** Simbolo ripulito e in maiuscolo, o null se non è un ticker plausibile. */
export function simboloValido(simbolo) {
  if (typeof simbolo !== 'string') return null;
  const s = simbolo.trim().toUpperCase();
  return RE_SIMBOLO.test(s) ? s : null;
}

const host = url => {
  try { return new URL(url).host.toLowerCase(); } catch { return null; }
};

/**
 * true se la richiesta arriva dall'app stessa (o da un client senza intestazioni del browser).
 * headers: oggetto con nomi in minuscolo, come req.headers di Node.
 */
export function richiestaAmmessa(headers = {}) {
  const sito = String(headers['sec-fetch-site'] || '').toLowerCase();
  if (sito && sito !== 'same-origin' && sito !== 'none') return false;
  const origine = headers.origin;
  if (origine && origine !== 'null') {
    const atteso = String(headers['x-forwarded-host'] || headers.host || '').toLowerCase();
    if (!atteso || host(origine) !== atteso) return false;
  }
  return true;
}
