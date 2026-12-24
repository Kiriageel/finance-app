// Gruppi e righe dell'elenco Impostazioni (stile elenco iOS)
import React from 'react';
import { ChevronRight } from 'lucide-react';

// Gruppo dell'elenco impostazioni (stile iOS): titoletto e righe in una card
export function GruppoImpostazioni({ titolo, children }) {
  return (
    <section>
      <h3 className="text-[13px] text-zinc-500 px-1 mb-2">{titolo}</h3>
      <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl divide-y divide-white/[0.06] overflow-hidden">{children}</div>
    </section>
  );
}

// Riga con icona colorata, valore e chevron. Con `children` si espande e mostra il pannello sotto la riga.
export function RigaImpostazione({ Icona, colore, titolo, valore, aperta = false, onClick, children }) {
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        aria-expanded={children ? aperta : undefined}
        className="w-full px-4 min-h-[52px] flex items-center gap-3 text-left hover:bg-white/[0.04] transition-colors"
      >
        <span className="w-[30px] h-[30px] rounded-lg flex items-center justify-center shrink-0 text-inchiostro" style={{ backgroundColor: colore }}>
          <Icona className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0 text-[15px] truncate">{titolo}</span>
        {valore !== null && valore !== undefined && valore !== '' && (
          <span className="text-[13px] text-zinc-500 shrink-0">{valore}</span>
        )}
        <ChevronRight className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${aperta ? 'rotate-90' : ''}`} />
      </button>
      {children && aperta && <div className="px-3 pb-3 animate-in fade-in">{children}</div>}
    </div>
  );
}
