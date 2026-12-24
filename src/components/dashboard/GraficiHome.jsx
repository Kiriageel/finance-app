// Elementi grafici della Home: anello degli obiettivi, righello del mese, curva del patrimonio
import React from 'react';

// Importo arrotondato all'euro (tessere della composizione: lo spazio su iPhone è poco)
export function formatEuroIntero(val, hidden = false) {
  if (hidden) return '**** €';
  return Math.round(Number(val) || 0).toLocaleString('it-IT') + ' €';
}

// Anello di avanzamento (obiettivi): SVG puro, percentuale al centro
export function Anello({ perc, colore, size = 44, spessore = 5 }) {
  const r = (size - spessore) / 2;
  const c = 2 * Math.PI * r;
  const m = size / 2;
  const p = Math.max(0, Math.min(100, perc));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="shrink-0" aria-hidden="true">
      <circle cx={m} cy={m} r={r} fill="none" stroke="#1C1E2C" strokeWidth={spessore} />
      <circle
        cx={m} cy={m} r={r} fill="none" stroke={colore} strokeWidth={spessore} strokeLinecap="round"
        strokeDasharray={`${(c * p) / 100} ${c}`} transform={`rotate(-90 ${m} ${m})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fill="#EEF0F5" fontSize="11" fontWeight="500">
        {Math.round(p)}%
      </text>
    </svg>
  );
}

// Righello del mese: una tacca per giorno, alta quanto la spesa di quel giorno (giorni pesanti in corallo),
// oggi in lavanda, i giorni futuri bassi; sotto, un puntino colorato per ogni scadenza dei prossimi giorni.
export function RighelloMese({ spesaGiorni, oggi, giorniMese, scadenze, nascosto }) {
  const passati = spesaGiorni.slice(0, oggi);
  const max = Math.max(1, ...passati);
  const media = passati.length ? passati.reduce((a, b) => a + b, 0) / passati.length : 0;
  const colonne = { gridTemplateColumns: `repeat(${giorniMese}, minmax(0, 1fr))` };
  return (
    <div className="mt-5" aria-hidden="true">
      <div className="grid gap-[3px] items-end h-10" style={colonne}>
        {Array.from({ length: giorniMese }, (_, i) => {
          const g = i + 1;
          const v = spesaGiorni[i] || 0;
          const futuro = g > oggi;
          const altezza = futuro || nascosto ? 8 : 8 + (32 * v) / max;
          const colore = futuro ? '#1C1E2C' : g === oggi ? '#ABA9FF' : v > media * 1.8 && v > 0 ? '#FF7A6B' : '#4A4F7A';
          return <span key={g} className="rounded-[2px]" style={{ height: altezza, backgroundColor: colore }} />;
        })}
      </div>
      <div className="grid gap-[3px] h-2 mt-1.5" style={colonne}>
        {Array.from({ length: giorniMese }, (_, i) => (
          <span key={i} className="w-[5px] h-[5px] rounded-full justify-self-center" style={{ backgroundColor: scadenze[i + 1] || 'transparent' }} />
        ))}
      </div>
    </div>
  );
}

// Curva del patrimonio (SVG puro, niente Recharts: resta nel bundle di avvio senza pesare).
// Linea morbida Catmull-Rom → Bézier, griglia tenue, area sfumata dello stesso colore.
export function CurvaPatrimonio({ valori, colore = '#ABA9FF' }) {
  if (!valori || valori.length < 2) return null;
  const min = Math.min(...valori);
  const max = Math.max(...valori);
  const span = max - min || 1;
  const H = 40;
  const punti = valori.map((v, i) => [(i / (valori.length - 1)) * 100, H - 3 - ((v - min) / span) * (H - 6)]);
  let linea = `M${punti[0][0].toFixed(2)},${punti[0][1].toFixed(2)}`;
  for (let i = 0; i < punti.length - 1; i++) {
    const p0 = punti[i - 1] || punti[i], p1 = punti[i], p2 = punti[i + 1], p3 = punti[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    linea += ` C${c1[0].toFixed(2)},${c1[1].toFixed(2)} ${c2[0].toFixed(2)},${c2[1].toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  const [ux, uy] = punti[punti.length - 1];
  return (
    <div className="relative">
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="w-full h-24 md:h-28 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="areaPatrimonio" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colore} stopOpacity="0.32" />
            <stop offset="100%" stopColor={colore} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(f => (
          <line key={f} x1="0" x2="100" y1={H * f} y2={H * f} stroke="rgba(171,169,255,0.10)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${linea} L100,${H} L0,${H} Z`} fill="url(#areaPatrimonio)" />
        <path d={linea} fill="none" stroke={colore} strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {/* Punto finale in HTML: dentro l'SVG deformato (preserveAspectRatio="none") diventerebbe un ovale */}
      <span
        className="absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full"
        style={{ left: `${ux}%`, top: `${(uy / H) * 100}%`, backgroundColor: colore, boxShadow: '0 0 0 3px #18173F' }}
        aria-hidden="true"
      />
    </div>
  );
}
