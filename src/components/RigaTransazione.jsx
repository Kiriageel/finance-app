// Riga di un movimento con gesti touch:
//   scorri a SINISTRA → elimina, scorri a DESTRA → duplica a oggi, tocco → modifica.
// Su dispositivi con mouse restano i pulsanti (visibili al passaggio del cursore).
// Il trascinamento aggiorna il transform direttamente sul DOM (nessun render React per frame).
import React, { memo, useRef } from 'react';
import { ArrowLeftRight, Target, Users, Copy, Pencil, Trash2, Clock } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { iconaCategoria, coloreCategoria, sfondoTenue } from '../utils/aspetto';
import { isVersamentoPartner } from '../utils/cointestato';

const SOGLIA = 80;       // px oltre i quali al rilascio parte l'azione
const MAX_SPOSTAMENTO = 120;

function RigaTransazione({ tx, cat, conto, coloreConto, nascondiDati, onEdit, onDuplica, onElimina }) {
  const contenutoRef = useRef(null);
  const sinistraRef = useRef(null);
  const destraRef = useRef(null);
  const gesto = useRef(null);
  const ignoraClick = useRef(false);

  const isGiroconto = !tx.categoria_id;
  const isObiettivo = isGiroconto && tx.nota?.startsWith('Versamento:');
  // Versamento del/della partner sul conto cointestato: si può duplicare (es. il mese dopo)
  const isPartner = isVersamentoPartner(tx);
  const puoDuplicare = !isGiroconto || isPartner;
  const importo = Number(tx.importo) || 0;
  const isPositivo = importo >= 0;
  const puoModificare = !isGiroconto;

  const Icona = isObiettivo ? Target : isPartner ? Users : isGiroconto ? ArrowLeftRight : iconaCategoria(cat);
  const colore = isGiroconto ? '#60a5fa' : coloreCategoria(cat);
  const titolo = isObiettivo ? 'Obiettivo' : isPartner ? 'Conto cointestato' : isGiroconto ? 'Giroconto' : (cat?.nome || 'Senza Categoria');
  const ora = new Date(tx.data);
  const mostraOra = ora.getHours() !== 0 || ora.getMinutes() !== 0;

  function sposta(dx, animato) {
    const el = contenutoRef.current;
    if (!el) return;
    el.style.transition = animato ? 'transform 200ms ease-out' : 'none';
    el.style.transform = dx ? `translate3d(${dx}px,0,0)` : '';
    const forza = Math.min(1, Math.abs(dx) / SOGLIA);
    if (sinistraRef.current) sinistraRef.current.style.opacity = dx > 0 ? String(forza) : '0';
    if (destraRef.current) destraRef.current.style.opacity = dx < 0 ? String(forza) : '0';
  }

  function onTouchStart(e) {
    const t = e.touches[0];
    gesto.current = { x: t.clientX, y: t.clientY, dx: 0, direzione: null, vibrato: false };
  }

  function onTouchMove(e) {
    const g = gesto.current;
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;
    if (!g.direzione) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.direzione = Math.abs(dx) > Math.abs(dy) ? 'orizzontale' : 'verticale';
    }
    if (g.direzione !== 'orizzontale') return;
    // Il duplica (verso destra) non esiste per giroconti e versamenti
    let limitato = Math.max(-MAX_SPOSTAMENTO, Math.min(MAX_SPOSTAMENTO, dx));
    if (limitato > 0 && !puoDuplicare) limitato = Math.min(limitato, 24);
    g.dx = limitato;
    if (!g.vibrato && Math.abs(limitato) >= SOGLIA) {
      g.vibrato = true;
      navigator.vibrate?.(8);
    }
    sposta(limitato, false);
  }

  function onTouchEnd() {
    const g = gesto.current;
    gesto.current = null;
    if (!g || g.direzione !== 'orizzontale') return;
    ignoraClick.current = true;
    setTimeout(() => { ignoraClick.current = false; }, 350);
    sposta(0, true);
    if (g.dx <= -SOGLIA) onElimina(tx);
    else if (g.dx >= SOGLIA && puoDuplicare) onDuplica(tx);
  }

  function onClick() {
    if (ignoraClick.current || !puoModificare) return;
    onEdit(tx);
  }

  return (
    <div className="relative overflow-hidden">
      {/* Azioni rivelate dallo swipe (solo touch) */}
      <div ref={sinistraRef} className="absolute inset-0 bg-emerald-600 flex items-center pl-5 text-white text-xs font-bold gap-2 opacity-0" aria-hidden="true">
        <Copy className="w-4 h-4" /> Duplica
      </div>
      <div ref={destraRef} className="absolute inset-0 bg-red-600 flex items-center justify-end pr-5 text-white text-xs font-bold gap-2 opacity-0" aria-hidden="true">
        Elimina <Trash2 className="w-4 h-4" />
      </div>

      <div
        ref={contenutoRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => { gesto.current = null; sposta(0, true); }}
        onClick={onClick}
        role={puoModificare ? 'button' : undefined}
        tabIndex={puoModificare ? 0 : undefined}
        onKeyDown={e => { if (puoModificare && e.key === 'Enter') onEdit(tx); }}
        style={{ touchAction: 'pan-y' }}
        className={`group relative bg-zinc-900 px-4 py-3 flex items-center justify-between gap-3 transition-colors ${puoModificare ? 'cursor-pointer hover:bg-zinc-800/60 active:bg-zinc-800/80' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: sfondoTenue(colore), color: colore }}
          >
            <Icona className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{titolo}</p>
            <p className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: coloreConto }} />
              <span className="truncate">{conto?.nome || 'Conto'}{mostraOra ? ` · ${ora.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
              {tx._inAttesa && (
                <span className="inline-flex items-center gap-1 text-amber-400 shrink-0" title="Salvata sul dispositivo, in attesa di rete">
                  <Clock className="w-3 h-3" /> in attesa
                </span>
              )}
            </p>
            {tx.nota && <p className="text-xs text-zinc-500 truncate mt-0.5">{tx.nota}</p>}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className={`font-bold text-sm tabular-nums whitespace-nowrap ${isGiroconto ? 'text-zinc-300' : isPositivo ? 'text-emerald-400' : 'text-zinc-100'}`}>
            {isPositivo && !nascondiDati ? '+' : ''}{formatCurrency(importo, nascondiDati)}
          </span>
          {/* Pulsanti per mouse: nascosti sui dispositivi touch (lì si usa lo swipe) */}
          {/* Senza passaggio del mouse occupano larghezza zero: l'importo resta allineato a destra come nelle altre righe */}
          <div className="hidden [@media(hover:hover)]:flex items-center gap-0.5 max-w-0 overflow-hidden opacity-0 group-hover:max-w-[7rem] group-hover:opacity-100 group-hover:ml-1 group-focus-within:max-w-[7rem] group-focus-within:opacity-100 group-focus-within:ml-1 transition-[max-width,opacity] duration-150">
            {puoDuplicare && (
              <button onClick={e => { e.stopPropagation(); onDuplica(tx); }} className="p-1.5 text-zinc-500 hover:text-emerald-400 transition" title="Duplica a oggi" aria-label="Duplica a oggi">
                <Copy className="w-4 h-4" />
              </button>
            )}
            {puoModificare && (
              <button onClick={e => { e.stopPropagation(); onEdit(tx); }} className="p-1.5 text-zinc-500 hover:text-blue-400 transition" title="Modifica" aria-label="Modifica">
                <Pencil className="w-4 h-4" />
              </button>
            )}
            <button onClick={e => { e.stopPropagation(); onElimina(tx); }} className="p-1.5 text-zinc-500 hover:text-red-400 transition" title="Elimina" aria-label="Elimina">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(RigaTransazione);
