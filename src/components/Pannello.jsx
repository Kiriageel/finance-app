// Contenitore unico dei pannelli modali: velo scuro + pannello (dal basso su mobile, finestra centrata su md+).
// L'unico figlio è il pannello. onSfondo = cosa fare toccando il velo (senza, il tocco non fa nulla).
//
// Sta in document.body: dentro la scheda ereditava il margine di "space-y-*" (una striscia di pagina restava
// scoperta in alto) e un antenato con transform o filter ne spostava la posizione.
// Finché è aperto la pagina sotto non scorre.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

let aperti = 0;

function bloccaPagina() {
  aperti += 1;
  if (aperti === 1) {
    const radice = document.documentElement;
    // Su PC la barra di scorrimento sparisce: il riempimento evita che la pagina si allarghi di colpo
    const barra = window.innerWidth - radice.clientWidth;
    radice.style.overflow = 'hidden';
    if (barra > 0) radice.style.paddingRight = `${barra}px`;
  }
  return () => {
    aperti -= 1;
    if (aperti === 0) {
      document.documentElement.style.overflow = '';
      document.documentElement.style.paddingRight = '';
    }
  };
}

/** Il dito è su qualcosa che può davvero scorrere (o su un cursore) dentro il pannello? */
function puoScorrere(el, limite) {
  for (let e = el; e && e !== limite; e = e.parentElement) {
    if (e.matches('input[type="range"], textarea')) return true;
    const { overflowX, overflowY } = getComputedStyle(e);
    if (/auto|scroll/.test(overflowY) && e.scrollHeight > e.clientHeight) return true;
    if (/auto|scroll/.test(overflowX) && e.scrollWidth > e.clientWidth) return true;
  }
  return false;
}

export default function Pannello({ onSfondo, sopra = false, children }) {
  const ref = useRef(null);

  useEffect(bloccaPagina, []);

  // Safari su iPhone può far scorrere la pagina anche con overflow: hidden, quando il pannello è più corto dello schermo
  useEffect(() => {
    const el = ref.current;
    const ferma = e => {
      if (e.touches.length === 1 && e.cancelable && e.target instanceof Element && !puoScorrere(e.target, el)) e.preventDefault();
    };
    el.addEventListener('touchmove', ferma, { passive: false });
    return () => el.removeEventListener('touchmove', ferma);
  }, []);

  return createPortal(
    <div
      ref={ref}
      className={`pannello fixed inset-0 ${sopra ? 'z-[60]' : 'z-50'} flex items-end md:items-center justify-center md:p-4`}
      onClick={e => e.stopPropagation()}
    >
      <div className="absolute inset-0 bg-black/75 animate-in fade-in" onClick={onSfondo} aria-hidden="true" />
      {children}
    </div>,
    document.body
  );
}
