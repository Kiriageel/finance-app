import React from 'react';
import { Watch, Car, Palette, Puzzle, Package, Layers, Sparkles } from 'lucide-react';

/**
 * Converte timestamp Apple CoreData/Swift (secondi dal 2001-01-01) o stringhe ISO in ISO string JS.
 */
export function parseAppleOrISODate(val) {
  if (!val && val !== 0) return new Date().toISOString();
  if (typeof val === 'number') {
    // Swift JSONEncoder usa timeIntervalSinceReferenceDate (1 Gen 2001 = 978307200 sec Unix)
    if (val < 2000000000) {
      return new Date((val + 978307200) * 1000).toISOString();
    }
    return new Date(val).toISOString();
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export function formatCurrency(val, hidden = false) {
  if (hidden) return '**** €';
  const num = Number(val) || 0;
  return num.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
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
