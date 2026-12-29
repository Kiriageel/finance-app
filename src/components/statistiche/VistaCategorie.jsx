// Analisi → Categorie: ciambella e classifica delle categorie di spesa/entrata
import { useMemo } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { formatCurrency } from '../../utils/format';
import BadgeCategoria from '../BadgeCategoria';

export function VistaCategorie({
  conti, contoFiltro, datiPerGrafico, nascondiDati, periodoFiltro, setContoFiltro, setDettaglioCat,
  setPeriodoFiltro, setTipoStatistica, tipoStatistica, totaleFiltro, transazioni
}) {
  const mesiDivisore = useMemo(() => {
    if (periodoFiltro === 0) return 1.0;
    const timestamps = transazioni.map(t => new Date(t.data).getTime()).filter(n => !isNaN(n));
    const primaTx = timestamps.length > 0 ? new Date(Math.min(...timestamps)) : new Date();
    const oggi = new Date();

    if (periodoFiltro === 1) {
      const unAnnoFa = new Date();
      unAnnoFa.setFullYear(oggi.getFullYear() - 1);
      const inizioReale = primaTx > unAnnoFa ? primaTx : unAnnoFa;
      const giorni = (oggi - inizioReale) / (1000 * 60 * 60 * 24);
      return Math.max(1.0, giorni / 30.44);
    }
    const giorni = (oggi - primaTx) / (1000 * 60 * 60 * 24);
    return Math.max(1.0, giorni / 30.44);
  }, [transazioni, periodoFiltro]);

  return (
    <>
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="grid grid-cols-2 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-sm font-medium">
          <button
            onClick={() => setTipoStatistica(0)}
            className={`py-2 rounded-lg transition-colors ${tipoStatistica === 0 ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            Uscite
          </button>
          <button
            onClick={() => setTipoStatistica(1)}
            className={`py-2 rounded-lg transition-colors ${tipoStatistica === 1 ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            Entrate
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="grid grid-cols-3 bg-zinc-900 border border-white/[0.08] p-[3px] rounded-[11px] text-xs font-medium flex-1">
            {['Mese', 'Anno', 'Tutto'].map((lbl, idx) => (
              <button
                key={lbl}
                onClick={() => setPeriodoFiltro(idx)}
                className={`py-2 rounded-lg transition-colors ${periodoFiltro === idx ? 'bg-zinc-800 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <select
            value={contoFiltro}
            onChange={e => setContoFiltro(e.target.value)}
            className="bg-zinc-900 border border-white/[0.08] rounded-full px-4 py-2 text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="">Tutti i conti</option>
            {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </div>
      </div>

      {datiPerGrafico.length === 0 ? (
        <div className="text-center py-16 text-zinc-500 bg-zinc-900/40 border border-zinc-800 rounded-2xl">
          Nessun dato per questi filtri.
        </div>
      ) : (
        <>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-xl">
            <div className="h-64 relative">
              {/* Totale al centro della ciambella */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none" aria-hidden="true">
                <span className="text-xs text-zinc-400">{tipoStatistica === 0 ? 'Uscite' : 'Entrate'}</span>
                <span className="cifra text-2xl font-bold text-white">{formatCurrency(totaleFiltro, nascondiDati)}</span>
              </div>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={datiPerGrafico}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={0}
                    stroke="#13141F"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {datiPerGrafico.map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(v) => formatCurrency(v, nascondiDati)}
                    contentStyle={{ backgroundColor: '#13141F', borderColor: '#1C1E2C', borderRadius: '12px' }}
                    itemStyle={{ color: '#EEF0F5' }}
                    labelStyle={{ color: '#A3A9B8' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-xs text-zinc-500 mt-2">Tocca una categoria qui sotto per il dettaglio</p>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 shadow-lg">
            {datiPerGrafico.map(item => {
              const perc = (item.value / totaleFiltro) * 100;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    const media = item.value / mesiDivisore;
                    setDettaglioCat({
                      ...item,
                      perc,
                      mediaMensile: media,
                      proiezioneAnnua: media * 12,
                      mesiAnalizzati: mesiDivisore
                    });
                  }}
                  className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <BadgeCategoria categoria={item.categoria} />
                    <div className="min-w-0 flex-1">
                      <span className="block font-semibold text-sm truncate">{item.name}</span>
                      {/* Quota sul totale: barra sottile nel colore della categoria */}
                      <span className="block h-1 mt-1.5 rounded-full bg-zinc-800 overflow-hidden" aria-hidden="true">
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, perc)}%`, backgroundColor: item.color }} />
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-3">
                    <p className="font-bold text-sm whitespace-nowrap">{formatCurrency(item.value, nascondiDati)}</p>
                    <p className="text-xs text-zinc-400">{perc.toFixed(1).replace('.', ',')}%</p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
    </>
  );
}
