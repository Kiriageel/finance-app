// Budget mensili per categoria (impostati in Statistiche, impostazione sincronizzata
// finance_app_budget_categorie = { categoriaId: limiteMensile }).

export const SOGLIE_BUDGET = [80, 100];

export function leggiBudget() {
  try {
    return JSON.parse(localStorage.getItem('finance_app_budget_categorie') || '{}') || {};
  } catch {
    return {};
  }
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
export function avvisiBudget({ transazioni = [], aggiunte = [], categorie = [], budget = leggiBudget() }) {
  const esistenti = new Set(transazioni.map(t => t.id));
  const nuove = aggiunte.filter(t => t && !esistenti.has(t.id) && t.categoria_id && Number(t.importo) < 0 && Number(budget[t.categoria_id]) > 0);
  if (!nuove.length) return [];
  const nomi = new Map(categorie.map(c => [c.id, c.nome]));
  const avvisi = [];
  for (const mese of new Set(nuove.map(t => t.data?.slice(0, 7)).filter(Boolean))) {
    const prima = speseMese(transazioni, mese);
    const dopo = speseMese([...transazioni, ...nuove], mese);
    for (const id of new Set(nuove.filter(t => t.data?.startsWith(mese)).map(t => t.categoria_id))) {
      const limite = Number(budget[id]);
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
