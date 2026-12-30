// Analisi → Budget: budget mensili per categoria e proposta dallo storico
import { useMemo } from 'react';
import { Target, AlertTriangle, Pencil, Sparkles, ChevronRight } from 'lucide-react';
import { limitiMese } from '../../utils/budget';
import { formatCurrency } from '../../utils/format';
import BadgeCategoria from '../BadgeCategoria';

export function VistaBudget({
  budgetMap, riporto, categorie, mappaCat, nascondiDati, setModalBudgetCat, setShowProposta, transazioni
}) {
  // Dati per Budget Mensili
  const datiBudget = useMemo(() => {
    const oggi = new Date();
    const ymCorrente = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;

    // Calcola spesa corrente per ciascuna categoria di uscita
    const spesaPerCat = {};
    transazioni.forEach(t => {
      if (!t.data || !t.data.startsWith(ymCorrente)) return;
      if (!t.categoria_id) return;
      const imp = Number(t.importo) || 0;
      if (imp < 0) {
        spesaPerCat[t.categoria_id] = (spesaPerCat[t.categoria_id] || 0) + Math.abs(imp);
      }
    });

    const limiti = limitiMese({ budget: budgetMap, riporto, transazioni, mese: ymCorrente });
    const categorieUscita = categorie.filter(c => !c.is_entrata);

    return categorieUscita.map(cat => {
      const budget = limiti[cat.id]?.limite || 0;
      const spesa = spesaPerCat[cat.id] || 0;
      const perc = budget > 0 ? (spesa / budget) * 100 : 0;
      const residuo = budget > 0 ? budget - spesa : 0;

      return {
        id: cat.id,
        nome: cat.nome,
        base: limiti[cat.id]?.base || 0,
        riportato: limiti[cat.id]?.riporto || 0,
        budget,
        spesa,
        perc,
        residuo,
        hasBudget: budget > 0,
        isSuperato: budget > 0 && spesa > budget,
        isInAllerta: budget > 0 && spesa >= budget * 0.8 && spesa <= budget
      };
    }).sort((a, b) => {
      // Prima quelle con budget (ordinate per perc decrescente), poi quelle senza
      if (a.hasBudget && !b.hasBudget) return -1;
      if (!a.hasBudget && b.hasBudget) return 1;
      if (a.hasBudget && b.hasBudget) return b.perc - a.perc;
      return b.spesa - a.spesa;
    });
  }, [categorie, transazioni, budgetMap, riporto]);

  const budgetTotali = useMemo(() => {
    let budgetTot = 0;
    let spesaTot = 0;
    datiBudget.forEach(b => {
      if (b.hasBudget) {
        budgetTot += b.budget;
        spesaTot += b.spesa;
      }
    });
    return {
      budgetTot,
      spesaTot,
      residuoTot: budgetTot - spesaTot,
      percTot: budgetTot > 0 ? (spesaTot / budgetTot) * 100 : 0
    };
  }, [datiBudget]);

  return (
    <>
    <div className="space-y-6">
      {/* PROPONI BUDGET: dallo storico, con ritocco facoltativo di Gemini */}
      <button
        type="button"
        onClick={() => setShowProposta(true)}
        className="w-full p-4 rounded-2xl bg-zinc-900 border border-white/[0.08] hover:bg-zinc-800/70 transition flex items-center gap-3 text-left"
      >
        <span className="w-10 h-10 rounded-2xl bg-lavanda text-inchiostro flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold">Proponi budget</span>
          <span className="block text-xs text-zinc-400">Calcolati dalle tue spese degli ultimi mesi, affinabili con Gemini</span>
        </span>
        <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
      </button>

      {/* CARD TOTALE BUDGET */}
      {budgetTotali.budgetTot > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-blue-400" />
              Budget globale mensile
            </span>
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
              budgetTotali.percTot > 100
                ? 'bg-red-500/20 text-red-400'
                : budgetTotali.percTot >= 80
                ? 'bg-amber-500/20 text-amber-400'
                : 'bg-emerald-500/20 text-emerald-400'
            }`}>
              {budgetTotali.percTot.toFixed(0)}% usato
            </span>
          </div>

          <div className="flex justify-between items-baseline my-1">
            <p className="text-3xl font-extrabold text-white">
              {formatCurrency(budgetTotali.spesaTot, nascondiDati)}
            </p>
            <p className="text-sm text-zinc-400">
              su {formatCurrency(budgetTotali.budgetTot, nascondiDati)}
            </p>
          </div>

          <div className="w-full bg-zinc-800 h-2.5 rounded-full overflow-hidden">
            <div
              className={`h-full transition duration-300 ${
                budgetTotali.percTot > 100
                  ? 'bg-red-500'
                  : budgetTotali.percTot >= 80
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, budgetTotali.percTot)}%` }}
            />
          </div>

          <p className="text-xs text-zinc-400 flex justify-between">
            <span>Residuo disponibile:</span>
            <strong className={budgetTotali.residuoTot >= 0 ? 'text-emerald-400' : 'text-red-400'}>
              {formatCurrency(budgetTotali.residuoTot, nascondiDati)}
            </strong>
          </p>
        </div>
      )}

      {/* LISTA BUDGET CATEGORIE */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg overflow-hidden">
        <div className="p-4 bg-zinc-950/40 flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-400">
            Budget categorie di spesa
          </span>
          <span className="text-xs text-zinc-500">Mese corrente</span>
        </div>

        {datiBudget.map(cat => {
          return (
            <div key={cat.id} className="p-4 space-y-2 hover:bg-zinc-800/40 transition">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <BadgeCategoria categoria={mappaCat[cat.id]} dimensione="piccolo" />
                  <span className="font-semibold text-sm truncate">{cat.nome}</span>
                  {cat.isSuperato && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Superato
                    </span>
                  )}
                  {cat.isInAllerta && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> In esaurimento
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setModalBudgetCat({ id: cat.id, nome: cat.nome, budgetAttuale: cat.base, riportoAttivo: Boolean(riporto[cat.id]) })}
                    className="p-1.5 text-zinc-400 hover:text-blue-400 rounded-lg hover:bg-zinc-800 transition text-xs flex items-center gap-1"
                    title="Imposta budget"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{cat.hasBudget ? 'Modifica' : 'Imposta'}</span>
                  </button>
                </div>
              </div>

              {cat.hasBudget ? (
                <>
                  <div className="flex justify-between items-baseline text-xs">
                    <span className="text-zinc-400">
                      Speso: <strong className="text-zinc-200">{formatCurrency(cat.spesa, nascondiDati)}</strong>
                    </span>
                    <span className="text-zinc-400">
                      Budget: <strong className="text-zinc-200">{formatCurrency(cat.budget, nascondiDati)}</strong> ({cat.perc.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition duration-300 ${
                        cat.isSuperato ? 'bg-red-500' : cat.isInAllerta ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, cat.perc)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-zinc-500">
                    <span>Residuo: {formatCurrency(cat.residuo, nascondiDati)}</span>
                    {cat.riportato !== 0 && (
                      <span>{formatCurrency(Math.abs(cat.riportato), nascondiDati)} {cat.riportato > 0 ? 'in più' : 'in meno'} dai mesi scorsi</span>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex justify-between items-center text-xs text-zinc-500">
                  <span>Spesa attuale: {formatCurrency(cat.spesa, nascondiDati)}</span>
                  <span className="text-[11px]">Nessun limite impostato</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
