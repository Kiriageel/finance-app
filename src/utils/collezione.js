// Collezione: link di ricerca del prezzo (Cardmarket, eBay venduti) e ordine di rivalutazione.
// Nessuna API: si apre la pagina di ricerca già compilata e il valore lo inserisce l'utente.

/** Gioco di carte (percorso Cardmarket) dedotto da categoria e nome; null se non riconosciuto. */
export function giocoCardmarket(...testi) {
  const t = testi.filter(Boolean).join(' ').toLowerCase();
  if (/pok[eé]mon/.test(t)) return 'Pokemon';
  if (/one\s*piece/.test(t)) return 'OnePiece';
  if (/yu-?gi-?oh/.test(t)) return 'YuGiOh';
  if (/dragon\s*ball/.test(t)) return 'DragonBallSuper';
  if (/lorcana/.test(t)) return 'Lorcana';
  if (/\bmagic\b|\bmtg\b/.test(t)) return 'Magic';
  return null;
}

// Parole che descrivono lingua, condizione o gioco: aiutano su eBay ma su Cardmarket
// (che cerca solo nel nome del prodotto) farebbero sparire i risultati.
const PAROLE_EXTRA = /\b(ita|italian[oa]|jap|jp|jpn|giappones[ei]|japanese|eng|ingles[ei]|english|nm|near\s*mint|mint|sigillat[oaie]|sealed|psa\s*\d+|bgs\s*\d+|cgc\s*\d+|pok[eé]mon|one\s*piece|yu-?gi-?oh!?|dragon\s*ball(\s*super)?|fusion\s*world|tcg|carta|card)\b/gi;

/** Testo di ricerca ripulito per Cardmarket. */
export function testoCardmarket(nome = '') {
  return String(nome).replace(PAROLE_EXTRA, ' ').replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Link di ricerca del prezzo per un oggetto della collezione. */
export function linkPrezzo(item = {}) {
  const nome = String(item.nome || '').trim();
  if (!nome) return null;
  const gioco = giocoCardmarket(item.categoria, nome);
  const q = testoCardmarket(nome) || nome;
  return {
    gioco,
    cardmarket: gioco
      ? `https://www.cardmarket.com/it/${gioco}/Products/Search?searchString=${encodeURIComponent(q)}`
      : null,
    // Solo inserzioni concluse con vendita: prezzi reali, non richieste
    ebay: `https://www.ebay.it/sch/i.html?_nkw=${encodeURIComponent(nome)}&LH_Sold=1&LH_Complete=1`,
    google: `https://www.google.com/search?q=${encodeURIComponent(`${nome} prezzo`)}`
  };
}

/** Data (ms) dell'ultima valutazione: l'ultimo valore nello storico o, se manca, l'acquisto. */
export function ultimaValutazione(item = {}) {
  const date = (item.storico_valori_fisici || []).map(v => new Date(v.data).getTime());
  date.push(new Date(item.data_acquisto || item.created_at || 0).getTime());
  const valide = date.filter(Number.isFinite);
  return valide.length ? Math.max(...valide) : 0;
}

/** Oggetti in ordine di rivalutazione: prima quelli fermi da più tempo, poi i più preziosi. */
export function ordinePerRivalutazione(items = []) {
  return items
    .map(i => ({ i, t: ultimaValutazione(i) }))
    .sort((a, b) => a.t - b.t || Number(b.i.valore_stimato || 0) - Number(a.i.valore_stimato || 0))
    .map(x => x.i);
}
