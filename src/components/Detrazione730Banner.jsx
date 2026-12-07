import React, { useMemo } from 'react';
import { Receipt } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { stimaDetrazione730 } from '../utils/mutuo';

/** Rimborso 730 stimato sugli interessi del mutuo dell'anno in corso (19%, tetto 4.000 €). */
export default function Detrazione730Banner({ mutuoConfig, quota, onQuota, nascondiDati }) {
  const anno = new Date().getFullYear();
  const stima = useMemo(() => stimaDetrazione730({ config: mutuoConfig, anno, quota }), [mutuoConfig, anno, quota]);
  const prossimo = useMemo(() => stimaDetrazione730({ config: mutuoConfig, anno: anno + 1, quota }), [mutuoConfig, anno, quota]);
  if (!stima) return null;

  return (
    <div className="p-4 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
            <Receipt className="w-4 h-4" /> Rimborso 730 stimato
          </span>
          <p className="text-xs text-zinc-300 mt-1">
            Interessi {anno} sul mutuo: <strong className="text-white">{formatCurrency(stima.interessi, nascondiDati)}</strong>
            {quota < 100 && <> · tua quota {quota}%: <strong className="text-white">{formatCurrency(stima.interessiTuoi, nascondiDati)}</strong></>}
          </p>
        </div>
        <p className="text-2xl font-black text-emerald-300 shrink-0">{formatCurrency(stima.detrazione, nascondiDati)}</p>
      </div>
      <p className="text-[11px] text-zinc-400">
        Detrazione del 19% nel 730 del {stima.annoDichiarazione}, rimborsata in busta paga in estate.
        {stima.oltreTetto && ' Gli interessi superano il tetto di 4.000 €: la detrazione si ferma lì.'}
        {prossimo && <> Per il {prossimo.anno}: ~{formatCurrency(prossimo.detrazione, nascondiDati)}.</>}
      </p>
      <details className="text-[11px] text-zinc-500">
        <summary className="cursor-pointer text-zinc-400">Quota di intestazione e condizioni</summary>
        <div className="mt-2 space-y-2">
          <label className="flex items-center justify-between gap-3">
            <span>La tua quota di intestazione del mutuo</span>
            <select
              value={quota}
              onChange={e => onQuota(Number(e.target.value))}
              className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-bold text-white"
            >
              {[100, 50].concat(quota !== 100 && quota !== 50 ? [quota] : []).map(q => <option key={q} value={q}>{q}%</option>)}
            </select>
          </label>
          <p>
            Ogni intestatario detrae la propria quota degli interessi (di solito il 50%, anche se uno dei due paga di più).
            Vale per l'abitazione principale ed entro l'IRPEF che paghi; con redditi oltre 75.000 € le detrazioni possono essere ridotte.
            È una stima dal piano di ammortamento: fa fede la certificazione interessi della banca.
          </p>
        </div>
      </details>
    </div>
  );
}
