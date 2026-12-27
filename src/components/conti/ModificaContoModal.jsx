// Modifica di un conto (nome, saldo attuale, colore). In un pannello e non dentro la carta: su iPhone le
// carte sono in un carosello con aggancio automatico, che portava i campi fuori dallo schermo.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import ManigliaFoglio from '../ManigliaFoglio';
import { PALETTE } from '../../utils/aspetto';

export function ModificaContoModal({ conto, colore, onScegliColore, onSalva, onClose }) {
  const [nome, setNome] = useState(conto.nome);
  const [saldo, setSaldo] = useState(String(conto.saldo_iniziale).replace('.', ','));
  const [salvataggio, setSalvataggio] = useState(false);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function invia(e) {
    e.preventDefault();
    setSalvataggio(true);
    await onSalva(conto.id, nome, saldo); // se riesce, il genitore chiude il pannello
    setSalvataggio(false);
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Modifica conto" className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica conto</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={invia} className="space-y-4">
          <label className="block text-xs text-zinc-400">
            Nome
            <input
              value={nome}
              onChange={e => setNome(e.target.value)}
              required
              className="mt-1 w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-base text-white focus:outline-none focus:border-blue-500"
            />
          </label>
          <label className="block text-xs text-zinc-400">
            Saldo attuale (€)
            <input
              inputMode="decimal"
              value={saldo}
              onChange={e => setSaldo(e.target.value)}
              required
              className="mt-1 w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold text-white focus:outline-none focus:border-blue-500"
            />
          </label>
          <div>
            <p className="text-xs text-zinc-400 mb-1">Colore</p>
            <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label="Colore del conto">
              {PALETTE.slice(0, 8).map(col => (
                <button
                  key={col}
                  type="button"
                  role="radio"
                  aria-checked={colore === col}
                  aria-label={`Colore ${col}`}
                  onClick={() => onScegliColore(conto.id, col)}
                  className="h-10 flex items-center justify-center"
                >
                  <span
                    className={`w-7 h-7 rounded-full ${colore === col ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900' : 'opacity-70'}`}
                    style={{ backgroundColor: col }}
                  />
                </button>
              ))}
            </div>
          </div>
          <button type="submit" disabled={salvataggio} className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold rounded-xl transition">
            {salvataggio ? 'Salvataggio…' : 'Salva'}
          </button>
        </form>
      </div>
    </div>
  );
}
