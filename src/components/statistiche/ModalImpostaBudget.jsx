// Analisi → Budget: limite mensile di una categoria
import React, { useState } from 'react';
import { X, Target } from 'lucide-react';
import { parseDecimal } from '../../utils/db';
import ManigliaFoglio from '../ManigliaFoglio';
import Pannello from '../Pannello';

export function ModalImpostaBudget({ categoria, onClose, onSave, nascondiDati }) {
  const [valore, setValore] = useState(categoria.budgetAttuale > 0 ? String(categoria.budgetAttuale) : '');

  const [riporta, setRiporta] = useState(Boolean(categoria.riportoAttivo));
  const oggi = new Date();
  const meseProssimo = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 1).toLocaleDateString('it-IT', { month: 'long' });

  function handleSubmit(e) {
    e.preventDefault();
    const num = Math.abs(parseDecimal(valore, 0));
    onSave(num, riporta);
  }

  function handleRimuovi() {
    onSave(0, false);
  }

  return (
    <Pannello>
      <div className="bg-zinc-900 border border-zinc-800 w-full max-w-sm rounded-t-3xl md:rounded-3xl p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Target className="w-4 h-4 text-blue-500" />
            Budget mensile: {categoria.nome}
          </h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Limite massimo mensile (€)</label>
            <input
              type="text"
              inputMode="decimal"
              value={valore}
              onChange={e => setValore(e.target.value)}
              placeholder="Es. 150"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus:border-blue-500"
              autoFocus
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Inserisci 0 o lascia vuoto per rimuovere il budget su questa categoria.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={riporta}
            onClick={() => setRiporta(v => !v)}
            className="w-full flex items-center justify-between gap-4 text-left"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">Riporta al mese dopo</span>
              <span className="block text-[11px] text-zinc-500 mt-0.5">
                {categoria.riportoAttivo ? 'Quello che avanza si aggiunge, quello che sfori si toglie.' : `Da ${meseProssimo} quello che avanza si aggiunge, quello che sfori si toglie.`}
              </span>
            </span>
            <span className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors ${riporta ? 'bg-blue-600' : 'bg-zinc-800'}`}>
              <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${riporta ? 'translate-x-5' : ''}`} />
            </span>
          </button>

          <div className="flex gap-2 pt-2">
            {categoria.budgetAttuale > 0 && (
              <button
                type="button"
                onClick={handleRimuovi}
                className="px-3 py-2.5 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 font-semibold text-xs transition"
              >
                Rimuovi
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 font-semibold text-xs transition"
            >
              Annulla
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-xs transition"
            >
              Salva budget
            </button>
          </div>
        </form>
      </div>
    </Pannello>
  );
}
