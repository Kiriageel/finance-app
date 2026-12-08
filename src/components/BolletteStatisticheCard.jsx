// Statistiche → bollette luce e gas lette dalle email: ultimi 12 mesi per fornitura, confronto con i
// 12 mesi precedenti e barre mensili (semplici div: niente Recharts, resta leggero).
import React, { useMemo } from 'react';
import { Flame } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { meseCorrenteYM } from '../utils/date';
import { analisiBollette, NOMI_FORNITURA } from '../utils/bollette';
import TendenzaBolletta from './TendenzaBolletta';

const COLORI = { gas: 'bg-orange-400', luce: 'bg-yellow-300', acqua: 'bg-sky-400', altro: 'bg-zinc-400' };
const iniziale = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)
  .toLocaleDateString('it-IT', { month: 'narrow' });

export default function BolletteStatisticheCard({ bollette = [], nascondiDati }) {
  const analisi = useMemo(() => analisiBollette(bollette, { mese: meseCorrenteYM() }), [bollette]);
  if (!analisi) return null;
  const fc = (v) => formatCurrency(v, nascondiDati);
  const voci = Object.entries(analisi.perFornitura);
  const massimo = Math.max(1, ...voci.flatMap(([, d]) => d.mesi.map(m => m.importo)));

  return (
    <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-lg space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Flame className="w-4 h-4 text-orange-400" /> Bollette luce e gas
        </h3>
        <span className="text-xs text-zinc-400">12 mesi: <strong className="text-white">{fc(analisi.totale.ultimi12)}</strong></span>
      </div>

      {voci.map(([f, d]) => {
        const v = d.variazione12;
        return (
          <div key={f} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-zinc-200 font-semibold">{NOMI_FORNITURA[f] || f}</span>
              <span className="text-zinc-400 tabular-nums">
                {fc(d.ultimi12)} · media {fc(d.mediaMensile12)}/mese
                {v !== null && (
                  <span className={`ml-1.5 ${v > 0 ? 'text-red-400' : v < 0 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {v > 0 ? '+' : ''}{v}%
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-end gap-1 h-10" aria-hidden="true">
              {d.mesi.map(m => (
                <div key={m.mese} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end">
                  <div
                    className={`w-full rounded-sm ${m.importo > 0 ? COLORI[f] || COLORI.altro : 'bg-zinc-800'}`}
                    style={{ height: m.importo > 0 ? `${Math.max(8, (m.importo / massimo) * 100)}%` : '2px', opacity: m.importo > 0 ? 0.85 : 1 }}
                    title={nascondiDati ? undefined : `${m.mese}: ${fc(m.importo)}`}
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-1 text-[10px] text-zinc-500" aria-hidden="true">
              {d.mesi.map(m => <span key={m.mese} className="flex-1 text-center uppercase">{iniziale(m.mese)}</span>)}
            </div>
            <TendenzaBolletta dati={d} fc={fc} nascondiDati={nascondiDati} />
          </div>
        );
      })}

      <p className="text-[10px] text-zinc-500">
        Fatture per mese di emissione (importi interi). {analisi.totale.variazione12 === null
          ? 'Il confronto con i 12 mesi precedenti comparirà quando ci sarà abbastanza storico.'
          : 'Percentuale: confronto con i 12 mesi precedenti.'}
      </p>
    </div>
  );
}
