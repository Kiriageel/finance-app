// Home → ricerca, filtri rapidi, tag e pannello filtri della lista movimenti
import { useMemo } from 'react';
import { Search, X, Filter, RotateCcw, Tag } from 'lucide-react';
import SelettoreCategoria from '../SelettoreCategoria';
import { Layers as IconaTutte, ArrowRightLeft as IconaGiroconto } from 'lucide-react';

// Scelte speciali del filtro per categoria
const FILTRI_CATEGORIA = [
  { id: 'tutti', nome: 'Tutte le categorie', icona: IconaTutte, colore: '#A3A9B8' },
  { id: 'giroconto', nome: 'Solo giroconti', icona: IconaGiroconto, colore: '#6AA2FF' }
];

export function RicercaFiltri({
  categorie, conti, filtriAttiviCount, filtriRapidi, filtroCategoria, filtroConto, filtroMese,
  filtroTagAttivo, filtroTipo, resetFiltri, ricerca, setFiltroCategoria, setFiltroConto,
  setFiltroMese, setFiltroTagAttivo, setFiltroTipo, setLimiteVisibili, setRicerca, setShowFiltri,
  showFiltri, transazioni
}) {
  // Estrazione automatica di tutti i #tag presenti nelle note transazioni
  const listaTagDisponibili = useMemo(() => {
    const conteggi = {};
    const tagRegex = /#([\w\u00C0-\u017F]+)/g;
    transazioni.forEach(t => {
      if (!t.nota) return;
      let match;
      while ((match = tagRegex.exec(t.nota)) !== null) {
        const tag = `#${match[1]}`;
        conteggi[tag] = (conteggi[tag] || 0) + 1;
      }
    });
    return Object.entries(conteggi)
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [transazioni]);

  // Lista di tutti i mesi disponibili nelle transazioni per il selettore
  const listaMesi = useMemo(() => {
    const setMesi = new Set();
    transazioni.forEach(t => {
      if (t.data) {
        const ym = t.data.substring(0, 7);
        setMesi.add(ym);
      }
    });
    return Array.from(setMesi).sort().reverse();
  }, [transazioni]);

  return (
    <>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ricerca}
              onChange={e => {
                setRicerca(e.target.value);
                setLimiteVisibili(15);
              }}
              placeholder="Cerca spesa, nota, conto o data..."
              className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
            {ricerca && (
              <button
                onClick={() => setRicerca('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFiltri(!showFiltri)}
            className={`px-3.5 py-3 rounded-2xl border flex items-center gap-1.5 text-sm font-medium transition ${
              filtriAttiviCount > 0 || showFiltri
                ? 'bg-blue-600/15 border-blue-500/30 text-blue-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800'
            }`}
            title="Filtri avanzati"
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filtri</span>
            {filtriAttiviCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                {filtriAttiviCount}
              </span>
            )}
          </button>
        </div>

        {/* FILTRI RAPIDI */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none -mx-1 px-1">
          {filtriRapidi.map(fr => (
            <button
              key={fr.id}
              type="button"
              aria-pressed={fr.attivo}
              onClick={() => { fr.applica(!fr.attivo); setLimiteVisibili(15); }}
              className={`shrink-0 h-8 px-3 rounded-lg text-[13px] border transition-colors active:scale-[0.97] ${
                fr.attivo
                  ? 'bg-zinc-800 border-blue-400/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]'
                  : 'bg-zinc-900 border-white/[0.08] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {fr.label}
            </button>
          ))}
          {filtriAttiviCount > 0 && (
            <button
              type="button"
              onClick={resetFiltri}
              className="shrink-0 h-8 px-2.5 rounded-lg text-[13px] text-zinc-500 hover:text-zinc-200 flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Azzera
            </button>
          )}
        </div>

        {/* CAROSELLO #TAG TRASVERSALI */}
        {listaTagDisponibili.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none pt-0.5">
            <span className="text-[11px] text-zinc-500 font-semibold shrink-0 mr-1 flex items-center gap-1">
              <Tag className="w-3 h-3 text-blue-400" /> Tag:
            </span>
            {filtroTagAttivo && (
              <button
                type="button"
                onClick={() => setFiltroTagAttivo(null)}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white shrink-0 flex items-center gap-1 text-[11px] font-medium transition"
              >
                <X className="w-3 h-3" /> Resetta tag
              </button>
            )}
            {listaTagDisponibili.map(({ tag, count }) => {
              const active = filtroTagAttivo === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => { setFiltroTagAttivo(active ? null : tag); setLimiteVisibili(15); }}
                  className={`px-2.5 py-1 rounded-xl shrink-0 text-[11px] font-semibold flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span>{tag}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${active ? 'bg-blue-700 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* PANNELLO FILTRI ESPANDIBILE */}
        {showFiltri && (
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-semibold text-zinc-400">Filtra movimenti</span>
              {filtriAttiviCount > 0 && (
                <button
                  onClick={resetFiltri}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Resetta
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {/* Conto */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Conto</label>
                <select
                  value={filtroConto}
                  onChange={e => {
                    setFiltroConto(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i conti</option>
                  {conti.map(c => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>

              {/* Categoria */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Categoria</label>
                <SelettoreCategoria
                  categorie={categorie}
                  valore={filtroCategoria}
                  onChange={id => {
                    setFiltroCategoria(id);
                    setLimiteVisibili(15);
                  }}
                  extra={FILTRI_CATEGORIA}
                  titolo="Filtra per categoria"
                  compatto
                />
              </div>

              {/* Tipo */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Tipo movimento</label>
                <select
                  value={filtroTipo}
                  onChange={e => {
                    setFiltroTipo(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i tipi</option>
                  <option value="uscite">Solo uscite (spese)</option>
                  <option value="entrate">Solo entrate</option>
                  <option value="giroconti">Solo giroconti</option>
                </select>
              </div>

              {/* Mese */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Mese</label>
                <select
                  value={filtroMese}
                  onChange={e => {
                    setFiltroMese(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutto lo storico</option>
                  {listaMesi.map(ym => {
                    const [y, m] = ym.split('-');
                    const dateObj = new Date(parseInt(y), parseInt(m) - 1, 1);
                    const label = dateObj.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
                    return (
                      <option key={ym} value={ym}>{label}</option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
