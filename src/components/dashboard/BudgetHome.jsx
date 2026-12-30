// Home → budget del mese: totale e categorie più vicine al limite
import { useMemo } from 'react';
import { ChevronRight, Target } from 'lucide-react';
import { leggiBudget, leggiRiporto, limitiMese } from '../../utils/budget';
import { formatCurrency } from '../../utils/format';
import { iconaCategoria, coloreCategoria } from '../../utils/aspetto';

export function BudgetHome({
  categorie, nascondiDati, onApriStatistiche, txAnalisi
}) {
  // Budget del mese (impostati in Statistiche): totale, proiezione a fine mese e categorie a rischio
  const budgetMese = useMemo(() => {
    const budgetMap = leggiBudget();
    const ids = Object.keys(budgetMap).filter(id => Number(budgetMap[id]) > 0);
    if (ids.length === 0) return null;
    const oggi = new Date();
    const ym = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const limiti = limitiMese({ budget: budgetMap, riporto: leggiRiporto(), transazioni: txAnalisi, mese: ym });
    const spesaPerCat = {};
    for (const t of txAnalisi) {
      if (!t.categoria_id || !t.data?.startsWith(ym)) continue;
      const imp = Number(t.importo) || 0;
      if (imp < 0) spesaPerCat[t.categoria_id] = (spesaPerCat[t.categoria_id] || 0) - imp;
    }
    const giorniMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
    let budget = 0;
    let spesa = 0;
    const perCategoria = [];
    for (const id of ids) {
      const cat = categorie.find(c => c.id === id);
      if (!cat) continue;
      const b = limiti[id].limite;
      const sp = spesaPerCat[id] || 0;
      budget += b;
      spesa += sp;
      perCategoria.push({ cat, budget: b, spesa: sp, perc: (sp / b) * 100 });
    }
    if (budget <= 0) return null;
    const perc = (spesa / budget) * 100;
    const proiezione = (spesa / Math.max(1, oggi.getDate())) * giorniMese;
    return {
      budget, spesa, perc, proiezione,
      giorniRimasti: giorniMese - oggi.getDate(),
      aRischio: perCategoria.filter(c => c.perc >= 80).sort((a, b) => b.perc - a.perc).slice(0, 3),
      perCategoria: [...perCategoria].sort((a, b) => b.perc - a.perc)
    };
  }, [txAnalisi, categorie]);

  return (
    <>
      {budgetMese ? (
        <button
          type="button"
          onClick={onApriStatistiche}
          className="w-full text-left bg-zinc-900 border border-white/[0.08] rounded-2xl p-4 md:p-5 hover:bg-zinc-800/60 transition-colors"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[17px] font-medium">Budget del mese</span>
            <span className="text-[13px] text-blue-400 flex items-center gap-0.5">
              {budgetMese.giorniRimasti === 0 ? 'Ultimo giorno' : budgetMese.giorniRimasti === 1 ? '1 giorno rimasto' : `${budgetMese.giorniRimasti} giorni rimasti`} <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="text-sm mt-2">
            <strong className="cifra text-xl font-medium text-white">{formatCurrency(budgetMese.spesa, nascondiDati)}</strong>
            <span className="text-zinc-400"> di {formatCurrency(budgetMese.budget, nascondiDati)}</span>
          </p>
          <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden mt-3" role="progressbar" aria-valuenow={Math.round(budgetMese.perc)} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`h-full rounded-full ${budgetMese.perc > 100 ? 'bg-red-500' : budgetMese.perc >= 80 ? 'bg-amber-400' : 'bg-emerald-500'}`}
              style={{ width: `${Math.min(100, budgetMese.perc)}%` }}
            />
          </div>
          <p className={`text-[11px] mt-1.5 ${budgetMese.proiezione > budgetMese.budget ? 'text-amber-400' : 'text-zinc-500'}`}>
            {budgetMese.perc.toFixed(0)}% usato · a questo ritmo a fine mese: {formatCurrency(budgetMese.proiezione, nascondiDati)}
          </p>
          <div className="mt-2 divide-y divide-white/5">
            {budgetMese.perCategoria.slice(0, 4).map(({ cat, budget, spesa, perc }) => {
              const Icona = iconaCategoria(cat);
              const colore = coloreCategoria(cat);
              const oltre = spesa > budget;
              return (
                <div key={cat.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}24`, color: colore }}>
                        <Icona className="w-4 h-4" />
                      </span>
                      <span className="truncate">{cat.nome}</span>
                    </span>
                    <span className="cifra whitespace-nowrap">{formatCurrency(spesa, nascondiDati)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-800 mt-2 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, perc)}%`, backgroundColor: oltre ? '#FF7A6B' : colore }} />
                  </div>
                  <p className={`text-[11px] mt-1 text-right ${oltre ? 'text-red-400' : 'text-zinc-500'}`}>
                    {oltre
                      ? `Superato di ${formatCurrency(spesa - budget, nascondiDati)}`
                      : `Restano ${formatCurrency(budget - spesa, nascondiDati)} su ${formatCurrency(budget, nascondiDati)}`}
                  </p>
                </div>
              );
            })}
          </div>
        </button>
      ) : onApriStatistiche && (
        <button
          type="button"
          onClick={onApriStatistiche}
          className="w-full text-left px-4 py-3 rounded-2xl border border-dashed border-zinc-700 text-xs text-zinc-500 hover:text-zinc-300 transition flex items-center gap-2"
        >
          <Target className="w-4 h-4" /> Imposta dei budget mensili per tenerli d'occhio qui
          <ChevronRight className="w-3.5 h-3.5 ml-auto" />
        </button>
      )}
    </>
  );
}
