// Scelta della categoria con una griglia di icone (al posto del menu a tendina di sistema, che su iPhone
// mostra solo testo). Un pulsante mostra la categoria scelta; toccandolo si apre un pannello dal basso con
// le categorie consigliate, poi Uscite ed Entrate, ognuna con la sua icona e il suo colore, e una ricerca.
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X, LayoutGrid } from 'lucide-react';
import ManigliaFoglio from './ManigliaFoglio';
import { iconaCategoria, coloreCategoria, sfondoTenue } from '../utils/aspetto';

function Riquadro({ icona: Icona, colore, nome, attivo, onClick }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={attivo}
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1.5 min-h-[76px] py-3 px-1.5 rounded-2xl border text-[11px] font-semibold leading-tight transition active:scale-95 ${
        attivo ? 'border-transparent text-white' : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
      }`}
      style={attivo ? { backgroundColor: sfondoTenue(colore, 0.28), boxShadow: `inset 0 0 0 1.5px ${colore}` } : undefined}
    >
      <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: sfondoTenue(colore, 0.16) }}>
        <Icona className="w-5 h-5" style={{ color: colore }} />
      </span>
      <span className="line-clamp-2 text-center break-words max-w-full">{nome}</span>
    </button>
  );
}

function Sezione({ titolo, children }) {
  return (
    <section className="space-y-2">
      <h4 className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">{titolo}</h4>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="radiogroup" aria-label={titolo}>{children}</div>
    </section>
  );
}

/**
 * @param categorie   elenco categorie ({ id, nome, is_entrata, ... })
 * @param valore      id scelto ('' = nessuno)
 * @param onChange    (id) => void
 * @param consigliate id da mostrare in cima (suggerimento dalla nota, più usate…)
 * @param extra       scelte speciali in cima, es. [{ id: 'tutti', nome: 'Tutte', icona: Layers, colore: '#71717a' }]
 * @param compatto    pulsante piccolo (filtri, righe di una spesa divisa)
 * @param etichettaVuoto testo del pulsante quando non c'è una scelta (o la scelta è tra `nascondiSe`)
 * @param nascondiSe  id per cui il pulsante non ripete la scelta (es. già evidenziata nei riquadri rapidi)
 */
export default function SelettoreCategoria({
  categorie = [], valore, onChange, consigliate = [], extra = [], compatto = false,
  titolo = 'Scegli categoria', etichettaVuoto = 'Scegli categoria', nascondiSe = []
}) {
  const [aperto, setAperto] = useState(false);
  const [cerca, setCerca] = useState('');

  const perId = useMemo(() => new Map(categorie.map(c => [c.id, c])), [categorie]);
  const speciale = extra.find(x => x.id === valore);
  const scelta = perId.get(valore);
  const mostraScelta = (scelta || speciale) && !nascondiSe.includes(valore);
  const Icona = speciale ? speciale.icona : scelta ? iconaCategoria(scelta) : LayoutGrid;
  const colore = speciale ? speciale.colore : scelta ? coloreCategoria(scelta) : '#71717a';

  function chiudi() {
    setAperto(false);
    setCerca('');
  }

  function scegli(id) {
    onChange(id);
    chiudi();
  }

  // Esc chiude solo questo pannello, non anche quello sotto
  useEffect(() => {
    if (!aperto) return undefined;
    const onKey = e => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      chiudi();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [aperto]);

  const filtro = cerca.trim().toLowerCase();
  const visibili = filtro ? categorie.filter(c => c.nome.toLowerCase().includes(filtro)) : categorie;
  const uscite = visibili.filter(c => !c.is_entrata);
  const entrate = visibili.filter(c => c.is_entrata);
  const listaConsigliate = filtro ? [] : [...new Set(consigliate)].map(id => perId.get(id)).filter(Boolean).slice(0, 6);
  const riquadro = c => (
    <Riquadro key={c.id} icona={iconaCategoria(c)} colore={coloreCategoria(c)} nome={c.nome} attivo={c.id === valore} onClick={() => scegli(c.id)} />
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setAperto(true)}
        className={`w-full flex items-center gap-2.5 text-left rounded-xl border border-zinc-800 bg-zinc-950 hover:bg-zinc-900 transition ${compatto ? 'px-2 py-1.5' : 'px-3 py-2.5'}`}
        aria-haspopup="dialog"
      >
        <span className={`rounded-lg flex items-center justify-center shrink-0 ${compatto ? 'w-6 h-6' : 'w-8 h-8'}`} style={{ backgroundColor: sfondoTenue(colore, 0.16) }}>
          <Icona className={compatto ? 'w-3.5 h-3.5' : 'w-4 h-4'} style={{ color: colore }} />
        </span>
        <span className={`flex-1 min-w-0 truncate font-semibold ${compatto ? 'text-xs' : 'text-sm'} ${mostraScelta ? 'text-white' : 'text-zinc-400'}`}>
          {mostraScelta ? (speciale ? speciale.nome : scelta.nome) : etichettaVuoto}
        </span>
        <ChevronDown className="w-4 h-4 text-zinc-500 shrink-0" />
      </button>

      {/* Fuori dal pannello che lo contiene: un antenato con transform romperebbe il position: fixed */}
      {aperto && createPortal(
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={e => { e.stopPropagation(); chiudi(); }}>
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl w-full max-w-lg p-6 space-y-4 max-h-[85vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom"
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={titolo}
          >
            <ManigliaFoglio onClose={chiudi} />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">{titolo}</h3>
              <button type="button" onClick={chiudi} className="p-2 -mr-2 text-zinc-400 hover:text-white" aria-label="Chiudi">
                <X className="w-5 h-5" />
              </button>
            </div>

            {categorie.length > 8 && (
              <label className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5">
                <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                <input
                  type="search"
                  value={cerca}
                  onChange={e => setCerca(e.target.value)}
                  placeholder="Cerca categoria..."
                  className="w-full bg-transparent text-sm text-white placeholder-zinc-600 focus:outline-none"
                />
              </label>
            )}

            {!filtro && extra.length > 0 && (
              <Sezione titolo="Filtri">
                {extra.map(x => (
                  <Riquadro key={x.id} icona={x.icona} colore={x.colore} nome={x.nome} attivo={x.id === valore} onClick={() => scegli(x.id)} />
                ))}
              </Sezione>
            )}
            {listaConsigliate.length > 0 && <Sezione titolo="Consigliate">{listaConsigliate.map(riquadro)}</Sezione>}
            {uscite.length > 0 && <Sezione titolo="Uscite">{uscite.map(riquadro)}</Sezione>}
            {entrate.length > 0 && <Sezione titolo="Entrate">{entrate.map(riquadro)}</Sezione>}
            {filtro && !visibili.length && (
              <p className="text-sm text-zinc-500 text-center py-6">Nessuna categoria contiene «{cerca.trim()}»</p>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
