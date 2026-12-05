// Grafico storico del prezzo di un ETF (in EUR) con i propri acquisti e il prezzo medio di carico.
// Caricato con React.lazy dal dettaglio ETF: Recharts non entra nel bundle di avvio.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Area, Scatter, XAxis, YAxis, CartesianGrid,
  Tooltip as RechartsTooltip, ReferenceLine
} from 'recharts';
import { RefreshCw } from 'lucide-react';
import { fetchYahooHistory } from '../utils/yahoo';
import { aggiornaTassi, convertiInEUR } from '../utils/valute';
import { formatCurrency } from '../utils/format';

const RANGE = [
  { id: '3mo', label: '3M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1A' },
  { id: '5y', label: '5A' },
  { id: 'max', label: 'Max' }
];

// Cache in memoria per sessione: riaprire il dettaglio non rifà la richiesta
const cacheStorico = new Map();

function formattaData(t, range) {
  const d = new Date(t);
  return range === '5y' || range === 'max'
    ? d.toLocaleDateString('it-IT', { month: 'short', year: '2-digit' })
    : d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });
}

export default function GraficoStoricoETF({ simbolo, movimenti = [], pmc = 0, nascondiDati }) {
  const [range, setRange] = useState('1y');
  const [stato, setStato] = useState({ loading: true, errore: null, punti: [] });

  useEffect(() => {
    let annullato = false;
    const chiave = `${simbolo}|${range}`;
    if (cacheStorico.has(chiave)) {
      setStato({ loading: false, errore: null, punti: cacheStorico.get(chiave) });
      return;
    }
    setStato(s => ({ ...s, loading: true, errore: null }));
    (async () => {
      const res = await fetchYahooHistory(simbolo, range);
      if (annullato) return;
      if (!res || res.history.length === 0) {
        setStato({ loading: false, errore: navigator.onLine ? 'Storico non disponibile per questo simbolo' : 'Serve la connessione per lo storico', punti: [] });
        return;
      }
      await aggiornaTassi([res.currency]);
      // Conversione al cambio attuale: approssimazione sufficiente per leggere l'andamento
      const punti = res.history
        .map(p => ({ t: p.t, prezzo: convertiInEUR(p.c, res.currency) }))
        .filter(p => p.prezzo > 0);
      cacheStorico.set(chiave, punti);
      if (!annullato) setStato({ loading: false, errore: null, punti });
    })();
    return () => { annullato = true; };
  }, [simbolo, range]);

  const { punti } = stato;
  const inizio = punti[0]?.t ?? 0;

  // Acquisti visibili nel periodo selezionato (le vendite hanno quantità negativa)
  const acquisti = useMemo(() => movimenti
    .filter(m => Number(m.quantita_comprata) > 0 && new Date(m.data).getTime() >= inizio)
    .map(m => ({ t: new Date(m.data).getTime(), acquisto: Number(m.prezzo_eseguito) })),
  [movimenti, inizio]);

  const variazione = punti.length > 1 ? (punti[punti.length - 1].prezzo / punti[0].prezzo - 1) * 100 : null;

  return (
    <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs text-zinc-400 font-semibold uppercase tracking-wider">Andamento prezzo</p>
          {variazione !== null && (
            <p className={`text-sm font-bold ${variazione >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {variazione >= 0 ? '+' : ''}{variazione.toFixed(2)}% nel periodo
            </p>
          )}
        </div>
        <div className="flex bg-zinc-900 border border-zinc-800 rounded-xl p-0.5" role="group" aria-label="Periodo">
          {RANGE.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              aria-pressed={range === r.id}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${range === r.id ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="h-48">
        {stato.loading ? (
          <div className="h-full flex items-center justify-center text-zinc-500">
            <RefreshCw className="w-5 h-5 animate-spin" />
          </div>
        ) : stato.errore ? (
          <div className="h-full flex items-center justify-center text-xs text-zinc-500 text-center px-4">{stato.errore}</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gradStoricoEtf" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                stroke="#71717a"
                fontSize={10}
                tickLine={false}
                tickFormatter={(t) => formattaData(t, range)}
                minTickGap={40}
              />
              <YAxis
                stroke="#71717a"
                fontSize={10}
                tickLine={false}
                axisLine={false}
                width={48}
                domain={['auto', 'auto']}
                tickFormatter={(v) => (nascondiDati ? '•••' : `${v.toFixed(0)}€`)}
              />
              <RechartsTooltip
                cursor={{ stroke: '#3f3f46' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  return (
                    <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 shadow-2xl text-xs space-y-0.5">
                      <p className="text-zinc-400">{new Date(d.t).toLocaleDateString('it-IT')}</p>
                      {d.prezzo != null && <p className="text-blue-400 font-semibold">Prezzo: {formatCurrency(d.prezzo, nascondiDati)}</p>}
                      {d.acquisto != null && <p className="text-emerald-400 font-semibold">Tuo acquisto: {formatCurrency(d.acquisto, nascondiDati)}</p>}
                    </div>
                  );
                }}
              />
              {pmc > 0 && (
                <ReferenceLine
                  y={pmc}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: 'PMC', position: 'insideTopLeft', fill: '#f59e0b', fontSize: 10 }}
                />
              )}
              <Area
                data={punti}
                dataKey="prezzo"
                type="monotone"
                stroke="#3B82F6"
                strokeWidth={2}
                fill="url(#gradStoricoEtf)"
                dot={false}
                isAnimationActive={false}
              />
              <Scatter data={acquisti} dataKey="acquisto" fill="#10b981" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="text-[10px] text-zinc-500 flex flex-wrap gap-x-3">
        <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1" />I tuoi acquisti</span>
        {pmc > 0 && <span><span className="inline-block w-3 border-t border-dashed border-amber-500 mr-1 align-middle" />Prezzo medio di carico</span>}
        <span>Valori in € al cambio attuale</span>
      </p>
    </div>
  );
}
