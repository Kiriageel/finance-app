import React from 'react';
import { formatCurrency } from '../utils/format';

// Importo grande con i decimali attenuati ("1.234,56 €" → ",56" in grigio), come nei mockup del redesign.
// Usa formatCurrency: stesso formato e stessa gestione di "nascondi importi" del resto dell'app.
export default function Importo({ valore, nascosto = false, className = '' }) {
  const testo = formatCurrency(valore, nascosto);
  const virgola = testo.lastIndexOf(',');
  if (nascosto || virgola < 0) return <span className={className}>{testo}</span>;
  return (
    <span className={className}>
      {testo.slice(0, virgola)}
      <span className="decimali">{testo.slice(virgola, virgola + 3)}</span>
      {testo.slice(virgola + 3)}
    </span>
  );
}
