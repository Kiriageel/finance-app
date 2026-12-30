// Home → spese insolite: possibili doppi addebiti e importi fuori dal solito, da confermare o correggere
import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import Pannello from '../Pannello';
import ManigliaFoglio from '../ManigliaFoglio';
import BadgeCategoria from '../BadgeCategoria';
import { formatCurrency, formatDateIT } from '../../utils/format';

export default function SpeseInsoliteModal({ insolite, mappaCat, nascondiDati, onGiusta, onModifica, onElimina, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pulsante = 'h-10 rounded-xl text-[13px] font-medium border border-white/[0.08] bg-zinc-800 hover:bg-zinc-700 transition-colors';
  return (
    <Pannello onSfondo={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Spese da controllare"
        className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Spese da controllare</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <div className="divide-y divide-white/5">
          {insolite.map(({ tx, tipo, altra, solito }) => (
            <div key={tx.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
              <div className="flex items-center gap-3">
                <BadgeCategoria categoria={mappaCat[tx.categoria_id]} />
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-medium truncate">{tx.nota || mappaCat[tx.categoria_id]?.nome || 'Spesa'}</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {tipo === 'doppio'
                      ? (altra.data.substring(0, 10) === tx.data.substring(0, 10)
                        ? `Registrata due volte il ${formatDateIT(tx.data)}`
                        : `Stesso importo il ${formatDateIT(altra.data)} e il ${formatDateIT(tx.data)}`)
                      : `Il ${formatDateIT(tx.data)}, di solito circa ${formatCurrency(solito, nascondiDati)}`}
                  </p>
                </div>
                <span className="cifra text-[15px] font-medium whitespace-nowrap">{formatCurrency(Math.abs(Number(tx.importo)), nascondiDati)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => onGiusta(tx)} className={pulsante}>È giusta</button>
                {tipo === 'doppio'
                  ? <button type="button" onClick={() => onElimina(tx)} className={`${pulsante} text-red-400`}>Elimina una</button>
                  : <button type="button" onClick={() => onModifica(tx)} className={pulsante}>Modifica</button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Pannello>
  );
}
