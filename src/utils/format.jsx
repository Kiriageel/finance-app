import React from 'react';
import { Watch, Car, Palette, Puzzle, Package, Layers, Sparkles } from 'lucide-react';

// Spostata in utils/date.js (serve anche al ripristino, che gira senza JSX nei test)
export { parseAppleOrISODate } from './date';

// Formattatori creati una volta sola (crearli a ogni cifra rallenta le liste lunghe). Punto delle migliaia
// anche sotto 10.000 (l'italiano lo ometterebbe: "7440,00" accanto a "17.051,55") e spazio unificatore
// prima di €: il simbolo non va mai a capo da solo.
const EURO = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const INTERO = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0, useGrouping: 'always' });
const SIMBOLO = '\u00a0€';

export function formatCurrency(val, hidden = false) {
  if (hidden) return `****${SIMBOLO}`;
  return EURO.format(Number(val) || 0) + SIMBOLO;
}

export function formatEuroIntero(val, hidden = false) {
  if (hidden) return `****${SIMBOLO}`;
  return INTERO.format(Math.round(Number(val) || 0)) + SIMBOLO;
}

export function formatDateIT(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function getCollectibleIcon(categoria = '') {
  const cat = categoria.toLowerCase();
  if (cat.includes('pokemon') || cat.includes('pokémon') || cat.includes('carte') || cat.includes('tcg') || cat.includes('magic')) {
    return <Layers className="w-6 h-6 text-blue-400" />;
  }
  if (cat.includes('orolog') || cat.includes('rolex')) return <Watch className="w-6 h-6 text-amber-400" />;
  if (cat.includes('auto') || cat.includes('mot')) return <Car className="w-6 h-6 text-red-400" />;
  if (cat.includes('arte') || cat.includes('quadr')) return <Palette className="w-6 h-6 text-purple-400" />;
  if (cat.includes('gioiell') || cat.includes('oro')) return <Sparkles className="w-6 h-6 text-yellow-400" />;
  if (cat.includes('lego') || cat.includes('gioch')) return <Puzzle className="w-6 h-6 text-emerald-400" />;
  return <Package className="w-6 h-6 text-blue-400" />;
}
