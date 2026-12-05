// Risparmio mese per mese (barre verdi/rosse) con il tasso di risparmio del mese selezionato.
// SVG puro: leggero, nessuna libreria di grafici. Tocca una barra per aprire quel mese.
import React from 'react';
import { formatCurrency } from '../utils/format';

const ALTEZZA = 96;

export default function GraficoRisparmio({ serie, meseSelezionato, onSelezionaMese, nascondiDati }) {
  if (serie.length < 2) return null;
  const massimo = Math.max(1, ...serie.map(m => Math.abs(m.risparmio)));
  const haNegativi = serie.some(m => m.risparmio < 0);
  // Linea dello zero: in basso se tutti positivi, al centro proporzionale se ci sono mesi in rosso
  const minimo = Math.min(0, ...serie.map(m => m.risparmio));
  const massimoPos = Math.max(0, ...serie.map(m => m.risparmio));
  const intervallo = Math.max(1, massimoPos - minimo);
  const zero = haNegativi ? (massimoPos / intervallo) * ALTEZZA : ALTEZZA;
  const conTasso = serie.filter(m => m.tasso !== null);
  const tassoMedio = conTasso.length ? conTasso.reduce((t, m) => t + m.tasso, 0) / conTasso.length : null;
  const larghezza = 100 / serie.length;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h4 className="text-xs uppercase font-bold tracking-wider text-zinc-500">Risparmio mese per mese</h4>
        {tassoMedio !== null && (
          <span className="text-[11px] text-zinc-400">
            Tasso medio <strong className="text-zinc-200">{nascondiDati ? '••' : `${tassoMedio.toFixed(0)}%`}</strong>
          </span>
        )}
      </div>
      <div className="relative" style={{ height: ALTEZZA + 18 }}>
        <svg className="w-full" height={ALTEZZA} viewBox={`0 0 100 ${ALTEZZA}`} preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" x2="100" y1={zero} y2={zero} stroke="#3f3f46" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          {serie.map((m, i) => {
            const h = haNegativi ? (Math.abs(m.risparmio) / intervallo) * ALTEZZA : (Math.abs(m.risparmio) / massimo) * (ALTEZZA - 4);
            const y = m.risparmio >= 0 ? zero - h : zero;
            const selezionato = m.mese === meseSelezionato;
            return (
              <rect
                key={m.mese}
                x={i * larghezza + larghezza * 0.18}
                width={larghezza * 0.64}
                y={y}
                height={Math.max(h, 0.8)}
                rx="1"
                fill={m.risparmio >= 0 ? '#34d399' : '#f87171'}
                opacity={selezionato ? 1 : 0.45}
              />
            );
          })}
        </svg>
        {/* Zone toccabili + etichette dei mesi (HTML: testo nitido e area di tocco ampia) */}
        <div className="absolute inset-0 flex">
          {serie.map(m => {
            const selezionato = m.mese === meseSelezionato;
            const [y, mm] = m.mese.split('-').map(Number);
            const etichetta = new Date(y, mm - 1, 1).toLocaleDateString('it-IT', { month: 'narrow' });
            return (
              <button
                key={m.mese}
                type="button"
                onClick={() => onSelezionaMese(m.mese)}
                className="flex-1 flex flex-col justify-end items-center"
                title={`${new Date(y, mm - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}: ${formatCurrency(m.risparmio, nascondiDati)}`}
                aria-label={`Apri il report di ${new Date(y, mm - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}`}
              >
                <span className={`text-[10px] uppercase leading-none ${selezionato ? 'text-white font-bold' : 'text-zinc-500'}`}>{etichetta}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
