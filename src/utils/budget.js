// Budget mensili per categoria (impostati in Statistiche, impostazione sincronizzata
// finance_app_budget_categorie = { categoriaId: limiteMensile }).

//
// Riporto facoltativo (finance_app_budget_riporto = { categoriaId: { dal: 'AAAA-MM', limiti: { 'AAAA-MM': limite } } }):
// quello che avanza in un mese si aggiunge al successivo, quello che si sfora si toglie. Parte dal mese in cui
// viene attivato; `limiti` ricorda da quale mese vale ogni limite, così cambiarlo non riscrive i mesi chiusi.

export const CHIAVE_RIPORTO = 'finance_app_budget_riporto';
// Al massimo un budget intero in più o mezzo in meno: il riporto non cresce all'infinito e non azzera un mese
export const TETTO_RIPORTO = { avanzo: 1, sforamento: 0.5 };

export const SOGLIE_BUDGET = [80, 100];

export function leggiBudget() {
  try {
    return JSON.parse(localStorage.getItem('finance_app_budget_categorie') || '{}') || {};
  } catch {
    return {};
  }
}

const MESE = /^20\d\d-(0[1-9]|1[0-2])$/;
const arrotonda = v => Math.round(v * 100) / 100;

export function leggiRiporto(testo = localStorage.getItem(CHIAVE_RIPORTO)) {
  let dati;
  try { dati = JSON.parse(testo || '{}'); } catch { return {}; }
  if (!dati || typeof dati !== 'object' || Array.isArray(dati)) return {};
  return Object.fromEntries(Object.entries(dati).filter(([, r]) => MESE.test(r?.dal) && r.limiti && typeof r.limiti === 'object'));
}

/** Attiva o toglie il riporto di una categoria; se è già attivo resta com'è. */
export function conRiporto(riporto, id, attivo, limite, mese) {
  const { [id]: esistente, ...altri } = riporto;
  if (!attivo || !(limite > 0)) return altri;
  return { ...altri, [id]: esistente || { dal: mese, limiti: { [mese]: limite } } };
}

/** Riallinea il riporto ai limiti attuali, da qualunque parte siano cambiati. Stesso oggetto se non cambia nulla. */
export function allineaRiporto(riporto, budget, mese) {
  let nuovo = riporto;
  for (const [id, r] of Object.entries(riporto)) {
    const limite = Number(budget[id]) || 0;
    if (limite <= 0) nuovo = conRiporto(nuovo, id, false);
    else if (limiteDelMese(r, mese) !== limite) nuovo = { ...nuovo, [id]: { ...r, limiti: { ...r.limiti, [mese]: limite } } };
  }
  return nuovo;
}

function limiteDelMese(r, mese) {
  const da = Object.keys(r.limiti).filter(m => MESE.test(m) && m <= mese).sort().pop();
  return da ? Number(r.limiti[da]) || 0 : 0;
}

function meseDopo(ym) {
  const [a, m] = ym.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Limiti di un mese con il riporto dei mesi prima.
 * @returns { categoriaId: { base, riporto, limite } } solo per le categorie con un budget
 */
export function limitiMese({ budget = {}, riporto = {}, transazioni = [], mese }) {
  const ids = Object.keys(budget).filter(id => Number(budget[id]) > 0);
  const conCarico = ids.filter(id => riporto[id] && riporto[id].dal < mese);
  const spese = {}; // `id|mese` → speso
  if (conCarico.length) {
    const dal = conCarico.map(id => riporto[id].dal).sort()[0];
    const interessati = new Set(conCarico);
    for (const t of transazioni) {
      const imp = Number(t.importo) || 0;
      if (imp >= 0 || !interessati.has(t.categoria_id) || !t.data) continue;
      const m = t.data.slice(0, 7);
      if (m < dal || m >= mese) continue;
      const k = `${t.categoria_id}|${m}`;
      spese[k] = (spese[k] || 0) - imp;
    }
  }
  const esito = {};
  for (const id of ids) {
    const r = riporto[id];
    // Per un mese già chiuso vale il limite di allora, se dopo è cambiato; altrimenti quello attuale
    const cambiatoDopo = r && Object.keys(r.limiti).some(m => m > mese);
    const base = (cambiatoDopo && limiteDelMese(r, mese)) || Number(budget[id]);
    let saldo = 0;
    if (r && r.dal < mese) {
      for (let m = r.dal; m < mese; m = meseDopo(m)) {
        const limite = limiteDelMese(r, m);
        saldo += limite - (spese[`${id}|${m}`] || 0);
        saldo = Math.max(-limite * TETTO_RIPORTO.sforamento, Math.min(limite * TETTO_RIPORTO.avanzo, saldo));
      }
      saldo = Math.max(-base * TETTO_RIPORTO.sforamento, Math.min(base * TETTO_RIPORTO.avanzo, saldo));
    }
    esito[id] = { base, riporto: arrotonda(saldo), limite: arrotonda(base + saldo) };
  }
  return esito;
}

function speseMese(transazioni, mese) {
  const perCat = {};
  for (const t of transazioni) {
    const imp = Number(t.importo) || 0;
    if (!t.categoria_id || imp >= 0 || !t.data?.startsWith(mese)) continue;
    perCat[t.categoria_id] = (perCat[t.categoria_id] || 0) - imp;
  }
  return perCat;
}

/**
 * Soglie di budget (80%, 100%) superate PROPRIO dai movimenti appena aggiunti.
 * Considera solo il mese di ciascun movimento aggiunto e ignora quelli già presenti
 * (es. operazione offline riapplicata), così lo stesso avviso non compare due volte.
 * @returns [{ categoriaId, nome, soglia, percentuale, speso, limite, mese }]
 */
export function avvisiBudget({ transazioni = [], aggiunte = [], categorie = [], budget = leggiBudget(), riporto = leggiRiporto() }) {
  const esistenti = new Set(transazioni.map(t => t.id));
  const nuove = aggiunte.filter(t => t && !esistenti.has(t.id) && t.categoria_id && Number(t.importo) < 0 && Number(budget[t.categoria_id]) > 0);
  if (!nuove.length) return [];
  const nomi = new Map(categorie.map(c => [c.id, c.nome]));
  const avvisi = [];
  for (const mese of new Set(nuove.map(t => t.data?.slice(0, 7)).filter(Boolean))) {
    const prima = speseMese(transazioni, mese);
    const dopo = speseMese([...transazioni, ...nuove], mese);
    const limiti = limitiMese({ budget, riporto, transazioni, mese });
    for (const id of new Set(nuove.filter(t => t.data?.startsWith(mese)).map(t => t.categoria_id))) {
      const { limite } = limiti[id];
      const pPrima = ((prima[id] || 0) / limite) * 100;
      const pDopo = ((dopo[id] || 0) / limite) * 100;
      // La soglia più alta attraversata (100% prevale su 80%)
      const soglia = [...SOGLIE_BUDGET].reverse().find(s => pPrima < s && pDopo >= s);
      if (soglia) {
        avvisi.push({ categoriaId: id, nome: nomi.get(id) || 'Categoria', soglia, percentuale: Math.round(pDopo), speso: Math.round(dopo[id] * 100) / 100, limite, mese });
      }
    }
  }
  return avvisi;
}
