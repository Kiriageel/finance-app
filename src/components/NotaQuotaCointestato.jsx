// Promemoria nelle statistiche e nel report: i conti cointestati sono contati alla tua quota.
// Non mostra nulla se non ci sono conti cointestati.
import React from 'react';
import { Users } from 'lucide-react';
import { leggiCointestati } from '../utils/cointestato';

export default function NotaQuotaCointestato({ className = '' }) {
  const voci = Object.values(leggiCointestati());
  if (voci.length === 0) return null;
  const quote = [...new Set(voci.map(v => `${v.quota.toLocaleString('it-IT')}%`))].join(' / ');
  const partner = [...new Set(voci.map(v => v.partner).filter(Boolean))].join(', ') || 'il partner';
  return (
    <p className={`text-[11px] text-pink-300/90 bg-pink-500/10 border border-pink-500/20 rounded-xl px-3 py-2 flex items-start gap-2 ${className}`}>
      <Users className="w-3.5 h-3.5 shrink-0 mt-px" />
      <span>
        Conto cointestato contato alla tua quota ({quote}): le spese sono divise, i versamenti di {partner} non sono
        tue entrate e i tuoi giroconti verso il conto non sono spese.
      </span>
    </p>
  );
}
