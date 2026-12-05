// Chiusura dei pannelli dal basso ("bottom sheet") trascinando verso il basso la parte superiore,
// come nelle app iOS. Il trascinamento aggiorna il transform direttamente sul DOM (nessun render per frame).
//
// Uso:
//   const { foglioRef, maniglia } = useTrascinaPerChiudere(onClose);
//   <div ref={foglioRef} …>            ← il pannello che si sposta
//     <div {...maniglia}>…</div>       ← la zona da afferrare (maniglia + intestazione)
import { useRef } from 'react';

const SOGLIA = 110;     // px oltre i quali al rilascio il pannello si chiude
const VELOCITA = 0.6;   // px/ms: uno scatto rapido chiude anche con poco spostamento

export function useTrascinaPerChiudere(onClose) {
  const foglioRef = useRef(null);
  const gesto = useRef(null);

  function onTouchStart(e) {
    // I pulsanti dell'intestazione (es. X) restano normali
    if (e.target.closest('button, a, input, select, textarea')) return;
    const el = foglioRef.current;
    if (!el) return;
    // L'animazione d'ingresso (fill "both") altrimenti avrebbe la precedenza sul transform inline
    el.style.animation = 'none';
    gesto.current = { y: e.touches[0].clientY, t: Date.now(), dy: 0 };
  }

  function onTouchMove(e) {
    const g = gesto.current;
    const el = foglioRef.current;
    if (!g || !el) return;
    // Verso l'alto resiste (effetto elastico), verso il basso segue il dito
    const grezzo = e.touches[0].clientY - g.y;
    g.dy = grezzo > 0 ? grezzo : grezzo / 6;
    el.style.transition = 'none';
    el.style.transform = `translate3d(0,${g.dy}px,0)`;
  }

  function onTouchEnd() {
    const g = gesto.current;
    const el = foglioRef.current;
    gesto.current = null;
    if (!g || !el) return;
    const velocita = g.dy / Math.max(1, Date.now() - g.t);
    if (g.dy > SOGLIA || (g.dy > 40 && velocita > VELOCITA)) {
      navigator.vibrate?.(8);
      el.style.transition = 'transform 180ms ease-in';
      el.style.transform = 'translate3d(0,100%,0)';
      setTimeout(onClose, 170);
    } else {
      el.style.transition = 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      el.style.transform = '';
    }
  }

  return {
    foglioRef,
    maniglia: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd, style: { touchAction: 'none' } }
  };
}
