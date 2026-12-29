// Scadenze irregolari: piani con date e importi scelti a mano (rate condominiali decise in riunione,
// bollette con importo variabile). Non addebitano nulla da sole: alla scadenza l'utente registra il
// pagamento con l'importo vero. I piani sono una preferenza sincronizzata tra dispositivi
// (chiave CHIAVE_SCADENZE_IRREGOLARI), quindi non serve nessuna migrazione SQL.
//
// Piano: { id, nome, conto_id, categoria_id, rate: [Rata], ogniMesi? } (ogniMesi: pagata l'ultima rata nasce la successiva)
// Rata:  { id, data: 'YYYY-MM-DD', importo: number | null (da definire), pagata: null | { data, importo } }

export const CHIAVE_SCADENZE_IRREGOLARI = 'finance_app_scadenze_irregolari';

const nuovoId = () =>
  (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const dataValida = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const importoValido = (v) => (v === null || v === undefined || v === '' ? null : (Number(v) > 0 ? Math.round(Number(v) * 100) / 100 : null));

/** Data locale 'YYYY-MM-DD' (non toISOString: in Italia di notte darebbe il giorno prima). */
export function dataLocaleISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Legge e ripulisce i piani (valori corrotti o di versioni future vengono scartati, mai fatti esplodere). */
export function normalizzaPiani(valore) {
  let dati = valore;
  if (typeof valore === 'string') {
    try { dati = JSON.parse(valore); } catch { return []; }
  }
  if (!Array.isArray(dati)) return [];
  return dati
    .filter(p => p && typeof p === 'object' && typeof p.nome === 'string' && p.nome.trim())
    .map(p => ({
      id: String(p.id || nuovoId()),
      nome: p.nome.trim(),
      conto_id: p.conto_id || '',
      categoria_id: p.categoria_id || '',
      ...(Number.isInteger(p.ogniMesi) && p.ogniMesi > 0 && p.ogniMesi <= 60 ? { ogniMesi: p.ogniMesi } : {}),
      rate: (Array.isArray(p.rate) ? p.rate : [])
        .filter(r => r && dataValida(r.data))
        .map(r => ({
          id: String(r.id || nuovoId()),
          data: r.data,
          importo: importoValido(r.importo),
          pagata: r.pagata && dataValida(r.pagata.data) && Number(r.pagata.importo) > 0
            ? { data: r.pagata.data, importo: Math.round(Number(r.pagata.importo) * 100) / 100 }
            : null
        }))
        .sort((a, b) => a.data.localeCompare(b.data))
    }));
}

export function leggiPiani() {
  try {
    return normalizzaPiani(localStorage.getItem(CHIAVE_SCADENZE_IRREGOLARI));
  } catch {
    return [];
  }
}

/** Nuovo piano (o sostituzione di uno esistente con lo stesso id). */
export function salvaPianoIn(piani, piano) {
  const [pulito] = normalizzaPiani([piano]);
  if (!pulito) return piani;
  const i = piani.findIndex(p => p.id === pulito.id);
  // L'editor non conosce la ripetizione: modificando il piano non va persa
  if (i >= 0 && piani[i].ogniMesi && !pulito.ogniMesi) pulito.ogniMesi = piani[i].ogniMesi;
  return i < 0 ? [...piani, pulito] : piani.map((p, k) => (k === i ? pulito : p));
}

export function eliminaPianoDa(piani, pianoId) {
  return piani.filter(p => p.id !== pianoId);
}

export function segnaPagata(piani, pianoId, rataId, { data, importo }) {
  return piani.map(p => {
    if (p.id !== pianoId) return p;
    const pagata = { data, importo: Math.round(Number(importo) * 100) / 100 };
    const rate = p.rate.map(r => (r.id !== rataId ? r : { ...r, pagata }));
    const rata = p.rate.find(r => r.id === rataId);
    // Id ricavato dalla rata pagata: due dispositivi creano la stessa successiva, non due
    if (p.ogniMesi && rata && !rate.some(r => !r.pagata)) {
      rate.push({ id: `${rataId}+`, data: aggiungiMesi(rata.data, p.ogniMesi), importo: rata.importo ? pagata.importo : null, pagata: null });
    }
    return { ...p, rate };
  });
}

/** Data 'YYYY-MM-DD' spostata di n mesi; il 31 diventa l'ultimo giorno dei mesi più corti. */
export function aggiungiMesi(iso, n) {
  const [a, m, g] = iso.split('-').map(Number);
  const ultimo = new Date(a, m + n, 0).getDate();
  return dataLocaleISO(new Date(a, m - 1 + n, Math.min(g, ultimo)));
}

export function annullaPagamento(piani, pianoId, rataId) {
  return piani.map(p => (p.id !== pianoId ? p : {
    ...p,
    rate: p.rate.filter(r => r.pagata || r.id !== `${rataId}+`).map(r => (r.id !== rataId ? r : { ...r, pagata: null }))
  }));
}

/**
 * Copia del piano per l'anno dopo: stesse date +1 anno, importi come stima, nulla pagato.
 * Utile per il condominio (stesso schema di rate, importi da aggiornare dopo la riunione).
 */
export function duplicaPerAnnoSuccessivo(piano) {
  const anni = piano.rate.map(r => Number(r.data.slice(0, 4)));
  const nome = /\b(19|20)\d{2}\b/.test(piano.nome) && anni.length
    ? piano.nome.replace(/\b((19|20)\d{2})\b/, (m) => String(Number(m) + 1))
    : `${piano.nome} (anno dopo)`;
  return {
    id: nuovoId(),
    nome,
    conto_id: piano.conto_id,
    categoria_id: piano.categoria_id,
    rate: piano.rate.map(r => {
      const [a, m, g] = r.data.split('-').map(Number);
      // 29 febbraio → 28 febbraio negli anni non bisestili
      const ultimo = new Date(a + 1, m, 0).getDate();
      return { id: nuovoId(), data: `${a + 1}-${String(m).padStart(2, '0')}-${String(Math.min(g, ultimo)).padStart(2, '0')}`, importo: r.importo, pagata: null };
    })
  };
}

/**
 * Rate non pagate fino a `giorni` giorni da oggi (comprese quelle già scadute), dalla più vicina.
 * Ogni voce: { piano, rata, giorni (negativi = in ritardo), scaduta }.
 */
export function rateDaPagare(piani, oggi = new Date(), giorni = 60) {
  const oggiISO = dataLocaleISO(oggi);
  const limite = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + giorni);
  const limiteISO = dataLocaleISO(limite);
  const base = Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  const out = [];
  for (const piano of piani) {
    for (const rata of piano.rate) {
      if (rata.pagata || rata.data > limiteISO) continue;
      const [a, m, g] = rata.data.split('-').map(Number);
      const diff = Math.round((Date.UTC(a, m - 1, g) - base) / 86400000);
      out.push({ piano, rata, giorni: diff, scaduta: rata.data < oggiISO });
    }
  }
  return out.sort((x, y) => x.rata.data.localeCompare(y.rata.data));
}

/** Rate (pagate e non) che cadono nel mese indicato: { giorno: [{ piano, rata }] }. mese 0-11. */
export function rateNelMese(piani, anno, mese) {
  const prefisso = `${anno}-${String(mese + 1).padStart(2, '0')}-`;
  const mappa = {};
  for (const piano of piani) {
    for (const rata of piano.rate) {
      if (!rata.data.startsWith(prefisso)) continue;
      const g = Number(rata.data.slice(8, 10));
      (mappa[g] ||= []).push({ piano, rata });
    }
  }
  return mappa;
}

/** Totale delle rate non pagate con importo noto da oggi a fine mese (per la liquidità libera). */
export function totaleDaPagareNelMese(piani, oggi = new Date()) {
  const da = dataLocaleISO(oggi);
  const a = dataLocaleISO(new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0));
  let tot = 0;
  for (const p of piani) for (const r of p.rate) {
    if (!r.pagata && r.importo && r.data >= da && r.data <= a) tot += r.importo;
  }
  return Math.round(tot * 100) / 100;
}

/**
 * Modifica una singola rata non ancora pagata (data e/o importo; importo vuoto = da definire).
 * Le rate pagate non si toccano: il movimento è già registrato.
 */
export function aggiornaRata(piani, pianoId, rataId, { data, importo }) {
  return piani.map(p => {
    if (p.id !== pianoId) return p;
    const rate = p.rate
      .map(r => (r.id !== rataId || r.pagata ? r : {
        ...r,
        data: typeof data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : r.data,
        importo: importo === undefined ? r.importo : (Number(importo) > 0 ? Math.round(Number(importo) * 100) / 100 : null)
      }))
      .sort((a, b) => a.data.localeCompare(b.data));
    return { ...p, rate };
  });
}
