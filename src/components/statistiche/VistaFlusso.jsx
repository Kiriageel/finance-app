// Analisi → Flusso: entrate e uscite mese per mese
import { useMemo } from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import {
  ResponsiveContainer, Tooltip as RechartsTooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend
} from 'recharts';
import { formatCurrency } from '../../utils/format';

export function VistaFlusso({
  mesiCashFlow, nascondiDati, setMesiCashFlow, transazioni
}) {
  // Dati per Grafico Cash Flow Mensile (ultimi N mesi)
  const datiCashFlow = useMemo(() => {
    const oggi = new Date();
    const lista = [];

    for (let i = mesiCashFlow - 1; i >= 0; i--) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
      const labelCompleta = d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

      let entrate = 0;
      let uscite = 0;

      transazioni.forEach(tx => {
        if (!tx.data || !tx.data.startsWith(ym)) return;
        if (!tx.categoria_id) return; // Esclude giroconti

        const imp = Number(tx.importo) || 0;
        if (imp > 0) entrate += imp;
        else if (imp < 0) uscite += Math.abs(imp);
      });

      const risparmio = entrate - uscite;
      const savingRate = entrate > 0 ? (risparmio / entrate) * 100 : null;

      lista.push({
        ym,
        label: label.toUpperCase(),
        labelCompleta,
        entrate,
        uscite,
        risparmio,
        savingRate
      });
    }

    return lista;
  }, [transazioni, mesiCashFlow]);

  return (
    <>
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-400">Trend entrate vs uscite</span>
        <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          <button
            onClick={() => setMesiCashFlow(6)}
            className={`px-3 py-1.5 rounded-lg transition ${mesiCashFlow === 6 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
          >
            6 Mesi
          </button>
          <button
            onClick={() => setMesiCashFlow(12)}
            className={`px-3 py-1.5 rounded-lg transition ${mesiCashFlow === 12 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}
          >
            12 Mesi
          </button>
        </div>
      </div>

      {/* GRAFICO A BARRE */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datiCashFlow} margin={{ top: 10, right: 10, left: -12, bottom: 0 }} barGap={2} barCategoryGap="22%">
              <CartesianGrid strokeDasharray="3 3" stroke="#1C1E2C" vertical={false} />
              <XAxis dataKey="label" stroke="#8A91A5" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#8A91A5" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => (nascondiDati ? '•••' : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.0', '')}k` : `${v}`)} />
              <RechartsTooltip
                formatter={(v, name) => [formatCurrency(v, nascondiDati), name === 'entrate' ? 'Entrate' : 'Uscite']}
                labelFormatter={(lbl, items) => {
                  const ymObj = datiCashFlow.find(d => d.label === lbl);
                  return ymObj?.labelCompleta || lbl;
                }}
                contentStyle={{ backgroundColor: '#13141F', borderColor: '#1C1E2C', borderRadius: '12px', fontSize: '12px' }}
                itemStyle={{ color: '#EEF0F5' }}
                labelStyle={{ color: '#A3A9B8' }}
                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              />
              <Legend
                iconType="circle"
                iconSize={8}
                formatter={(value) => (value === 'entrate' ? 'Entrate' : 'Uscite')}
                wrapperStyle={{ paddingTop: '10px' }}
              />
              <Bar dataKey="entrate" fill="#45DE9C" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              <Bar dataKey="uscite" fill="#FF7A6B" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* CRONOLOGIA MENSILE CASH FLOW */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg overflow-hidden">
        <div className="p-4 bg-zinc-950/40 text-xs font-semibold text-zinc-400">
          Dettaglio mensile cash flow
        </div>
        {datiCashFlow.slice().reverse().map(m => {
          const hasData = m.entrate > 0 || m.uscite > 0;
          return (
            <div key={m.ym} className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition">
              <div>
                <p className="font-bold text-sm capitalize">{m.labelCompleta}</p>
                <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1">
                  <span className="flex items-center gap-1 text-emerald-400 font-medium">
                    <ArrowUpRight className="w-3.5 h-3.5" /> +{formatCurrency(m.entrate, nascondiDati)}
                  </span>
                  <span className="flex items-center gap-1 text-red-400 font-medium">
                    <ArrowDownRight className="w-3.5 h-3.5" /> -{formatCurrency(m.uscite, nascondiDati)}
                  </span>
                </div>
              </div>

              <div className="text-right">
                <p className={`font-bold text-sm ${m.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {m.risparmio >= 0 ? '+' : ''}{formatCurrency(m.risparmio, nascondiDati)}
                </p>
                {hasData && m.savingRate !== null && (
                  <span className={`inline-block text-[11px] font-semibold mt-0.5 px-2 py-0.5 rounded-full ${
                    m.savingRate >= 20 ? 'bg-emerald-500/15 text-emerald-400' : m.savingRate >= 0 ? 'bg-blue-500/15 text-blue-400' : 'bg-red-500/15 text-red-400'
                  }`}>
                    {m.savingRate >= 0 ? '+' : ''}{m.savingRate.toFixed(1).replace('.', ',')}% risparmio
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
