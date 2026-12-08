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

/**
 * Valore della collezione a fine mese, dal mese del primo acquisto a oggi.
 * Per ogni oggetto: prezzo d'acquisto alla data d'acquisto, poi le valutazioni dello storico;
 * per quelli ancora in collezione l'ultimo punto è il valore stimato attuale (così l'ultimo mese
 * coincide con il totale mostrato). Un oggetto venduto esce dalla serie alla data di vendita
 * (= la sua valutazione più recente, che è il ricavo registrato).
 * Ritorna [{ mese: 'YYYY-MM', t, valore, speso }] con `speso` = costo degli oggetti posseduti.
 */
export function serieValoreCollezione(items = [], oggi = new Date()) {
  const fine = oggi.getTime();
  const oggetti = items
    .map(item => {
      const acquisto = new Date(item.data_acquisto || item.created_at || 0).getTime();
      if (!Number.isFinite(acquisto) || acquisto > fine) return null;
      const punti = [{ t: acquisto, v: Number(item.prezzo_acquisto) || 0 }];
      for (const s of item.storico_valori_fisici || []) {
        const t = new Date(s.data).getTime();
        if (Number.isFinite(t)) punti.push({ t: Math.max(t, acquisto), v: Number(s.valore) || 0 });
      }
      punti.sort((a, b) => a.t - b.t);
      const venduto = Boolean(item.is_venduto);
      if (!venduto) punti.push({ t: fine, v: Number(item.valore_stimato) || 0 });
      return { acquisto, uscita: venduto ? punti[punti.length - 1].t : Infinity, costo: Number(item.prezzo_acquisto) || 0, punti };
    })
    .filter(Boolean);
  if (!oggetti.length) return [];

  const inizio = new Date(Math.min(...oggetti.map(o => o.acquisto)));
  const serie = [];
  for (let a = inizio.getFullYear(), m = inizio.getMonth(); ; m++) {
    if (m === 12) { m = 0; a++; }
    const t = Math.min(new Date(a, m + 1, 0, 23, 59, 59, 999).getTime(), fine);
    let valore = 0;
    let speso = 0;
    for (const o of oggetti) {
      if (o.acquisto > t || o.uscita <= t) continue;
      let v = o.punti[0].v;
      for (const p of o.punti) { if (p.t <= t) v = p.v; else break; }
      valore += v;
      speso += o.costo;
    }
    serie.push({ mese: `${a}-${String(m + 1).padStart(2, '0')}`, t, valore: Math.round(valore * 100) / 100, speso: Math.round(speso * 100) / 100 });
    if (t >= fine) break;
  }
  return serie;
}
