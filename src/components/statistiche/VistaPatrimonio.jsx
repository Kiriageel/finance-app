// Analisi → Patrimonio: evoluzione del patrimonio netto, composizione e indipendenza finanziaria
import { useMemo } from 'react';
import { LineChart as LineIcon } from 'lucide-react';
import {
  ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis, CartesianGrid, AreaChart, Area
} from 'recharts';
import { formatCurrency } from '../../utils/format';
import IndipendenzaCard from '../IndipendenzaCard';

export function VistaPatrimonio({
  categorie, conti, nascondiDati, patrimonioNetto, speseRicorrenti, transazioni, valoreETF,
  valoreFisici
}) {
  // Ricostruzione storica andamento patrimonio netto (ultimi 6 mesi)
  const timelinePatrimonio = useMemo(() => {
    const oggi = new Date();
    const mesiLabels = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const mesiRichiesti = 6;
    const listaMesi = [];

    for (let i = mesiRichiesti - 1; i >= 0; i--) {
      const d = new Date(oggi.getFullYear(), oggi.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${mesiLabels[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
      listaMesi.push({ ym, label });
    }

    const flussiPerMese = {};
    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const ym = t.data.substring(0, 7);
      const imp = Number(t.importo || 0);
      flussiPerMese[ym] = (flussiPerMese[ym] || 0) + imp;
    });

    const saldoContiAttuale = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
    const assetTotali = Number(valoreFisici || 0) + Number(valoreETF || 0);

    let runningLiquidita = saldoContiAttuale;
    const timelineReverse = [];

    for (let i = listaMesi.length - 1; i >= 0; i--) {
      const item = listaMesi[i];
      const totalePat = Math.max(0, runningLiquidita + assetTotali);
      timelineReverse.push({
        mese: item.label,
        patrimonio: Math.round(totalePat),
        liquidita: Math.round(runningLiquidita),
        asset: Math.round(assetTotali)
      });
      const flussoMese = flussiPerMese[item.ym] || 0;
      runningLiquidita -= flussoMese;
    }

    return timelineReverse.reverse();
  }, [transazioni, conti, valoreFisici, valoreETF]);

  return (
    <>
    <div className="space-y-6 animate-in fade-in duration-200">
      <IndipendenzaCard transazioni={transazioni} categorie={categorie} speseRicorrenti={speseRicorrenti} patrimonio={patrimonioNetto - valoreFisici} nascondiDati={nascondiDati} />
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <LineIcon className="w-5 h-5 text-blue-400" />
              Evoluzione patrimonio netto
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Andamento storico cumulativo di liquidità e investimenti negli ultimi 6 mesi
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-zinc-400">Patrimonio attuale</p>
            <p className="cifra text-2xl font-bold text-white">{formatCurrency(patrimonioNetto, nascondiDati)}</p>
          </div>
        </div>

        {/* GRAFICO AD AREA AD ALTE PRESTAZIONI */}
        <div className="h-64 sm:h-72 w-full pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timelinePatrimonio} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="colorPatrimonio" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#7B78FF" stopOpacity={0.28}/>
                  <stop offset="95%" stopColor="#7B78FF" stopOpacity={0.0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1C1E2C" vertical={false} />
              <XAxis dataKey="mese" stroke="#8A91A5" fontSize={12} tickLine={false} />
              <YAxis
                stroke="#8A91A5"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => nascondiDati ? '****' : `${(v / 1000).toFixed(0)}k€`}
              />
              <RechartsTooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload;
                    return (
                      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3 shadow-2xl text-xs space-y-1">
                        <p className="font-bold text-white text-sm mb-1">{d.mese}</p>
                        <p className="text-blue-400 font-semibold">
                          Patrimonio: {formatCurrency(d.patrimonio, nascondiDati)}
                        </p>
                        <div className="pt-1 border-t border-zinc-800 text-[11px] text-zinc-400 space-y-0.5">
                          <p>Liquidità: {formatCurrency(d.liquidita, nascondiDati)}</p>
                          <p>Asset & ETF: {formatCurrency(d.asset, nascondiDati)}</p>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Area
                type="monotone"
                dataKey="patrimonio"
                stroke="#7B78FF"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorPatrimonio)"
                activeDot={{ r: 5, fill: '#7B78FF', stroke: '#13141F', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* ASSET ALLOCATION MULTI-SEGMENT BAR & 3-WAY BREAKDOWN */}
        {(() => {
          const totLiquidita = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);
          const totETF = Number(valoreETF || 0);
          const totFisici = Number(valoreFisici || 0);
          const totPat = Math.max(1, totLiquidita + totETF + totFisici);

          const percLiq = Math.max(0, ((totLiquidita / totPat) * 100));
          const percETF = Math.max(0, ((totETF / totPat) * 100));
          const percFisici = Math.max(0, ((totFisici / totPat) * 100));

          return (
            <div className="space-y-3 pt-3 border-t border-zinc-800/80">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-white text-[11px]">
                  Asset allocation del portafoglio
                </span>
                <span className="text-zinc-500 text-[11px]">Diversificazione capitale</span>
              </div>

              {/* BARRA MULTI-SEGMENTO */}
              <div className="h-3 w-full bg-zinc-950 rounded-full overflow-hidden flex border border-zinc-800">
                <div style={{ width: `${percLiq}%` }} className="bg-blue-500 h-full transition duration-500" title={`Liquidità: ${percLiq.toFixed(1)}%`} />
                <div style={{ width: `${percETF}%` }} className="bg-emerald-500 h-full transition duration-500" title={`ETF: ${percETF.toFixed(1)}%`} />
                <div style={{ width: `${percFisici}%` }} className="bg-purple-500 h-full transition duration-500" title={`Collezione: ${percFisici.toFixed(1)}%`} />
              </div>

              {/* 3 CARD COMPARATIVE */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                  <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-500"></span> Liquidità conti</span>
                    <span className="font-bold text-blue-400">{percLiq.toFixed(1).replace('.', ',')}%</span>
                  </div>
                  <p className="text-sm font-bold text-white">{formatCurrency(totLiquidita, nascondiDati)}</p>
                </div>

                <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                  <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Finanza (ETF)</span>
                    <span className="font-bold text-emerald-400">{percETF.toFixed(1).replace('.', ',')}%</span>
                  </div>
                  <p className="text-sm font-bold text-white">{formatCurrency(totETF, nascondiDati)}</p>
                </div>

                <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
                  <div className="flex items-center justify-between text-zinc-400 text-[11px] mb-1">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-purple-500"></span> Collezionismo</span>
                    <span className="font-bold text-purple-400">{percFisici.toFixed(1).replace('.', ',')}%</span>
                  </div>
                  <p className="text-sm font-bold text-white">{formatCurrency(totFisici, nascondiDati)}</p>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
    </>
  );
}
