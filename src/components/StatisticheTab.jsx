import React, { useState, useMemo } from 'react';
import { Calendar, TrendingUp, X } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { formatCurrency } from '../utils/format';

export default function StatisticheTab({ transazioni, conti, categorie, nascondiDati }) {
  const [tipoStatistica, setTipoStatistica] = useState(0); // 0 = Uscite, 1 = Entrate
  const [periodoFiltro, setPeriodoFiltro] = useState(0); // 0 = Mese, 1 = Anno, 2 = Tutto
  const [contoFiltro, setContoFiltro] = useState('');
  const [dettaglioCat, setDettaglioCat] = useState(null);

  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  const paletteUscite = ['#EF4444', '#3B82F6', '#F97316', '#A855F7', '#EC4899', '#EAB308', '#6366F1', '#8B5CF6'];
  const paletteEntrate = ['#10B981', '#34D399', '#14B8A6', '#06B6D4', '#22C55E', '#84CC16'];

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

  const datiPerGrafico = useMemo(() => {
    const riepilogo = {};
    const oggi = new Date();
    const inizioMese = new Date(oggi.getFullYear(), oggi.getMonth(), 1);
    const unAnnoFa = new Date();
    unAnnoFa.setFullYear(oggi.getFullYear() - 1);

    for (const tx of transazioni) {
      if (!tx.categoria_id || !mappaCat[tx.categoria_id]) continue;
      if (contoFiltro && tx.conto_id !== contoFiltro) continue;
      const isUscita = Number(tx.importo) < 0;
      if ((tipoStatistica === 0 && !isUscita) || (tipoStatistica === 1 && isUscita)) continue;

      const d = new Date(tx.data);
      if (periodoFiltro === 0 && d < inizioMese) continue;
      if (periodoFiltro === 1 && d < unAnnoFa) continue;

      const nomeCat = mappaCat[tx.categoria_id].nome;
      riepilogo[nomeCat] = (riepilogo[nomeCat] || 0) + Math.abs(Number(tx.importo));
    }

    const palette = tipoStatistica === 1 ? paletteEntrate : paletteUscite;
    return Object.entries(riepilogo)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        color: palette[idx % palette.length]
      }));
  }, [transazioni, mappaCat, contoFiltro, tipoStatistica, periodoFiltro]);

  const totaleFiltro = datiPerGrafico.reduce((s, i) => s + i.value, 0);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Statistiche</h2>

      {/* FILTRI */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-sm font-semibold">
          <button onClick={() => setTipoStatistica(0)} className={`py-2 rounded-lg ${tipoStatistica === 0 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>Uscite</button>
          <button onClick={() => setTipoStatistica(1)} className={`py-2 rounded-lg ${tipoStatistica === 1 ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>Entrate</button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold flex-1">
            {['Mese', 'Anno', 'Tutto'].map((lbl, idx) => (
              <button key={lbl} onClick={() => setPeriodoFiltro(idx)} className={`py-2 rounded-lg ${periodoFiltro === idx ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>
                {lbl}
              </button>
            ))}
          </div>

          <select
            value={contoFiltro}
            onChange={e => setContoFiltro(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-sm"
          >
            <option value="">Tutti i Conti</option>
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
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={datiPerGrafico}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="55%"
                    outerRadius="85%"
                    paddingAngle={2}
                  >
                    {datiPerGrafico.map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    formatter={(v) => formatCurrency(v, nascondiDati)}
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-800 pt-4 mt-2">
              <span className="text-zinc-400 font-medium">Totale {tipoStatistica === 0 ? 'Uscite' : 'Entrate'}:</span>
              <span className="text-2xl font-bold">{formatCurrency(totaleFiltro, nascondiDati)}</span>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
            {datiPerGrafico.map(item => {
              const perc = (item.value / totaleFiltro) * 100;
              return (
                <button
                  key={item.name}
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
                  <div className="flex items-center gap-3">
                    <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="font-semibold">{item.name}</span>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{formatCurrency(item.value, nascondiDati)}</p>
                    <p className="text-xs text-zinc-400">{perc.toFixed(1)}%</p>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {dettaglioCat && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-md rounded-t-3xl md:rounded-3xl p-6 space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <span className="w-4 h-4 rounded-full" style={{ backgroundColor: dettaglioCat.color }} />
                <h3 className="text-xl font-bold">{dettaglioCat.name}</h3>
              </div>
              <button onClick={() => setDettaglioCat(null)} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-center py-2">
              <p className="text-4xl font-extrabold">{formatCurrency(dettaglioCat.value, nascondiDati)}</p>
              <p className="text-xs text-zinc-400 mt-1">Rappresenta il {dettaglioCat.perc.toFixed(1)}% del totale</p>
            </div>
            <div className="space-y-3">
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">Impatto Mensile</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.mediaMensile, nascondiDati)} / mese</p>
                </div>
                <Calendar className="w-6 h-6 text-blue-400" />
              </div>
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                <div>
                  <p className="text-xs text-zinc-400">{periodoFiltro === 1 ? 'Totale Annualizzato' : 'Run-Rate Annuo'}</p>
                  <p className="text-lg font-bold">{formatCurrency(dettaglioCat.proiezioneAnnua, nascondiDati)} / anno</p>
                </div>
                <TrendingUp className="w-6 h-6 text-purple-400" />
              </div>
            </div>
            <p className="text-xs text-zinc-500 text-center">
              {periodoFiltro === 0
                ? 'Stai visualizzando il filtro mensile riferito solo al mese corrente.'
                : `Calcolo basato su un periodo analizzato di ${dettaglioCat.mesiAnalizzati.toFixed(1)} mesi.`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
