// Andamento del valore della collezione a fine mese, confrontato con quanto speso.
// Caricato con React.lazy dalla sezione Collezione: Recharts non entra nel bundle di avvio.
import React, { useMemo } from 'react';
import {
  ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip
} from 'recharts';
import { formatCurrency } from '../utils/format';
import { serieValoreCollezione } from '../utils/collezione';

const etichettaMese = (mese) => {
  const [a, m] = mese.split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString('it-IT', { month: 'short', year: '2-digit' });
};

export default function GraficoCollezione({ items, nascondiDati }) {
  const serie = useMemo(() => serieValoreCollezione(items), [items]);

  if (serie.length < 2) {
    return (
      <div className="h-24 flex items-center justify-center text-xs text-zinc-500 text-center px-4 bg-zinc-950/60 border border-zinc-800 rounded-2xl">
        L'andamento compare dal secondo mese di collezione: ogni rivalutazione aggiunge un punto.
      </div>
    );
  }

  const primo = serie[0];
  const ultimo = serie[serie.length - 1];
  const guadagno = ultimo.valore - ultimo.speso;

  return (
    <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-3 space-y-2">
      <div className="flex justify-between items-baseline text-xs">
        <p className="font-semibold text-zinc-300">Andamento del valore</p>
        <p className="text-zinc-500">
          dal {etichettaMese(primo.mese)}:{' '}
          <span className={guadagno >= 0 ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
            {guadagno >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(guadagno, nascondiDati)}
          </span>{' '}sul costo
        </p>
      </div>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={serie} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gradCollezione" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
            <XAxis dataKey="mese" stroke="#71717a" fontSize={10} tickLine={false} tickFormatter={etichettaMese} minTickGap={30} />
            <YAxis
              stroke="#71717a"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              width={48}
              tickFormatter={(v) => (nascondiDati ? '•••' : `${Math.round(v)}€`)}
            />
            <RechartsTooltip
              cursor={{ stroke: '#3f3f46' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload;
                return (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 shadow-2xl text-xs space-y-0.5">
                    <p className="text-zinc-400">{etichettaMese(d.mese)}</p>
                    <p className="text-blue-400 font-semibold">Valore: {formatCurrency(d.valore, nascondiDati)}</p>
                    <p className="text-zinc-400">Speso: {formatCurrency(d.speso, nascondiDati)}</p>
                  </div>
                );
              }}
            />
            <Area dataKey="valore" type="monotone" stroke="#3B82F6" strokeWidth={2} fill="url(#gradCollezione)" dot={false} isAnimationActive={false} />
            <Line dataKey="speso" type="stepAfter" stroke="#71717a" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[10px] text-zinc-500 flex flex-wrap gap-x-3">
        <span><span className="inline-block w-3 border-t-2 border-blue-500 mr-1 align-middle" />Valore stimato a fine mese</span>
        <span><span className="inline-block w-3 border-t border-dashed border-zinc-500 mr-1 align-middle" />Speso per gli oggetti posseduti</span>
      </p>
    </div>
  );
}
