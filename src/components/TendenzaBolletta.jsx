// Andamento di una fornitura su tutti i periodi di 12 mesi disponibili (analisiBollette → periodi, tendenza).
import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { etichettaPeriodo } from '../utils/bollette';

const STILI = {
  aumento: { testo: 'in aumento', classe: 'text-red-400', Icona: TrendingUp },
  diminuzione: { testo: 'in diminuzione', classe: 'text-emerald-400', Icona: TrendingDown },
  stabile: { testo: 'stabile', classe: 'text-zinc-300', Icona: Minus }
};

export default function TendenzaBolletta({ dati, fc, nascondiDati }) {
  if (!dati.tendenza) {
    return <p className="text-[11px] text-zinc-500">Andamento: servono almeno 24 mesi completi di bollette.</p>;
  }
  const { testo, classe, Icona } = STILI[dati.tendenza.stato];
  const v = dati.tendenza.variazioneAnnua;
  return (
    <div className="space-y-0.5">
      <p className={`text-[11px] font-semibold flex items-center gap-1 ${classe}`}>
        <Icona className="w-3.5 h-3.5" />
        Andamento {testo}
        <span className="font-normal text-zinc-500">
          {nascondiDati ? '' : ` · ${v > 0 ? '+' : ''}${v}% l'anno in media su ${dati.tendenza.anni} ${dati.tendenza.anni === 1 ? 'anno' : 'anni'}`}
        </span>
      </p>
      <p className="text-[10px] text-zinc-500 tabular-nums">
        {dati.periodi.map(p => `${etichettaPeriodo(p)}: ${fc(p.totale)}`).join(' · ')}
      </p>
    </div>
  );
}
