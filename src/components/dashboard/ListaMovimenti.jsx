// Home → lista dei movimenti raggruppati per giorno, con paginazione
import { useMemo, useCallback } from 'react';
import { X, Hand } from 'lucide-react';
import { formatCurrency, formatDateIT } from '../../utils/format';
import { mappaColoriConti } from '../../utils/aspetto';
import RigaTransazione from '../RigaTransazione';

function chiaveGiorno(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ListaMovimenti({
  azioniRef, conti, filtriAttiviCount, filtroCategoria, filtroConto, filtroGiorni, filtroMese,
  filtroMinimo, filtroTagAttivo, filtroTipo, limiteVisibili, mappaCat, mostraSuggerimentoSwipe,
  nascondiDati, resetFiltri, ricerca, ricercaAttiva, ricercaDeferred, setLimiteVisibili,
  setMostraSuggerimentoSwipe, transazioni
}) {
  const mappaConti = useMemo(() => Object.fromEntries(conti.map(c => [c.id, c])), [conti]);

  // Indice testuale costruito una sola volta (non ad ogni tasto premuto)
  const indiceRicerca = useMemo(() => {
    if (!ricercaAttiva) return null;
    const idx = new Map();
    for (const t of transazioni) {
      const catNome = mappaCat[t.categoria_id]?.nome || 'giroconto';
      const contoNome = mappaConti[t.conto_id]?.nome || '';
      idx.set(t.id, `${catNome}\u0000${contoNome}\u0000${t.nota || ''}\u0000${formatDateIT(t.data)}`.toLowerCase());
    }
    return idx;
  }, [ricercaAttiva, transazioni, mappaCat, mappaConti]);

  // Filtro transazioni
  const transazioniFiltrateTutte = useMemo(() => {
    const q = ricercaDeferred.trim().toLowerCase();
    const tagRegex = filtroTagAttivo
      ? new RegExp(`${filtroTagAttivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w\\u00C0-\\u017F])`, 'i')
      : null;

    let dataMinima = null;
    if (filtroGiorni > 0) {
      dataMinima = new Date();
      dataMinima.setHours(0, 0, 0, 0);
      dataMinima.setDate(dataMinima.getDate() - (filtroGiorni - 1));
    }

    return transazioni.filter(t => {
      // Ricerca testo
      if (q && indiceRicerca && !indiceRicerca.get(t.id)?.includes(q)) return false;

      // Filtro Conto
      if (filtroConto !== 'tutti' && t.conto_id !== filtroConto) return false;

      // Filtro Categoria
      if (filtroCategoria !== 'tutti') {
        if (filtroCategoria === 'giroconto') {
          if (t.categoria_id) return false;
        } else if (t.categoria_id !== filtroCategoria) {
          return false;
        }
      }

      // Filtro Tipo
      if (filtroTipo === 'entrate' && (!t.categoria_id || Number(t.importo) <= 0)) return false;
      if (filtroTipo === 'uscite' && (!t.categoria_id || Number(t.importo) >= 0)) return false;
      if (filtroTipo === 'giroconti' && t.categoria_id) return false;

      // Filtro Mese
      if (filtroMese !== 'tutti' && (!t.data || !t.data.startsWith(filtroMese))) return false;

      // Filtri rapidi
      if (dataMinima && (!t.data || new Date(t.data) < dataMinima)) return false;
      if (filtroMinimo > 0 && Math.abs(Number(t.importo) || 0) < filtroMinimo) return false;

      // Filtro per #Tag
      // (match esatto: "#casa" non deve includere "#casalinghi")
      if (tagRegex && !tagRegex.test(t.nota || '')) return false;

      return true;
    });
  }, [transazioni, ricercaDeferred, indiceRicerca, filtroConto, filtroCategoria, filtroTipo, filtroMese, filtroTagAttivo, filtroGiorni, filtroMinimo]);

  const txVisibili = useMemo(() => {
    return transazioniFiltrateTutte.slice(0, limiteVisibili);
  }, [transazioniFiltrateTutte, limiteVisibili]);

  const coloriConti = useMemo(() => mappaColoriConti(conti), [conti]);

  // Movimenti visibili raggruppati per giorno (intestazione + totale del giorno, giroconti esclusi)
  const gruppiGiorno = useMemo(() => {
    const oggi = new Date();
    const ieri = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 1);
    const kOggi = chiaveGiorno(oggi);
    const kIeri = chiaveGiorno(ieri);
    const gruppi = [];
    let corrente = null;
    for (const tx of txVisibili) {
      const d = new Date(tx.data);
      const k = chiaveGiorno(d);
      if (!corrente || corrente.chiave !== k) {
        const etichetta = k === kOggi ? 'Oggi' : k === kIeri ? 'Ieri'
          : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== oggi.getFullYear() ? { year: 'numeric' } : {}) });
        corrente = { chiave: k, etichetta, totale: 0, items: [] };
        gruppi.push(corrente);
      }
      corrente.items.push(tx);
      if (tx.categoria_id) corrente.totale += Number(tx.importo) || 0;
    }
    return gruppi;
  }, [txVisibili]);

  function chiudiSuggerimentoSwipe() {
    localStorage.setItem('finance_app_hint_swipe', '1');
    setMostraSuggerimentoSwipe(false);
  }

  // azioniRef è un ref stabile della Home: le righe (memo) ricevono sempre le stesse funzioni
  const onModificaRiga = useCallback(tx => azioniRef.current.modifica(tx), [azioniRef]);

  const onDuplicaRiga = useCallback(tx => azioniRef.current.duplica(tx), [azioniRef]);

  const onEliminaRiga = useCallback(tx => azioniRef.current.elimina(tx), [azioniRef]);

  return (
    <>
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[17px] font-medium">
            {ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Movimenti filtrati' : 'Movimenti'}
          </h3>
          <span className="text-xs text-zinc-400">
            {transazioniFiltrateTutte.length} {transazioniFiltrateTutte.length === 1 ? 'operazione' : 'operazioni'}
          </span>
        </div>

        {transazioniFiltrateTutte.length === 0 ? (
          <div className="text-center py-12 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl text-zinc-500 text-sm space-y-2">
            <p>{ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Nessun risultato con i filtri correnti.' : 'Nessuna transazione registrata.'}</p>
            {(ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo) && (
              <button
                onClick={resetFiltri}
                className="text-xs text-blue-400 hover:underline font-semibold"
              >
                Ripristina tutti i filtri
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {mostraSuggerimentoSwipe && (
              <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 animate-in fade-in">
                <Hand className="w-4 h-4 shrink-0 text-blue-400" />
                <span className="flex-1">Tocca un movimento per modificarlo. Scorri a <strong>destra</strong> per duplicarlo, a <strong>sinistra</strong> per eliminarlo.</span>
                <button onClick={chiudiSuggerimentoSwipe} className="p-1 rounded-lg hover:bg-blue-500/20" aria-label="Chiudi suggerimento">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {gruppiGiorno.map(g => (
              <section key={g.chiave}>
                <div className="flex items-baseline justify-between px-1 mb-1.5">
                  <h4 className="text-xs font-semibold text-zinc-300 first-letter:uppercase">{g.etichetta}</h4>
                  {g.totale !== 0 && (
                    <span className={`text-xs font-semibold tabular-nums ${g.totale > 0 ? 'text-emerald-400/90' : 'text-zinc-500'}`}>
                      {g.totale > 0 && !nascondiDati ? '+' : ''}{formatCurrency(g.totale, nascondiDati)}
                    </span>
                  )}
                </div>
                <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl overflow-hidden divide-y divide-white/[0.06]">
                  {g.items.map(tx => (
                    <RigaTransazione
                      key={tx.id}
                      tx={tx}
                      cat={mappaCat[tx.categoria_id]}
                      conto={mappaConti[tx.conto_id]}
                      coloreConto={coloriConti[tx.conto_id] || '#2C2F42'}
                      nascondiDati={nascondiDati}
                      onEdit={onModificaRiga}
                      onDuplica={onDuplicaRiga}
                      onElimina={onEliminaRiga}
                    />
                  ))}
                </div>
              </section>
            ))}

            {/* BARRA PAGINAZIONE / MOSTRA ALTRE */}
            {transazioniFiltrateTutte.length > txVisibili.length && (
              <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-400">
                <span>
                  Visualizzate <strong className="text-zinc-200">{txVisibili.length}</strong> di <strong className="text-zinc-200">{transazioniFiltrateTutte.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLimiteVisibili(prev => prev + 15)}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl font-medium transition"
                  >
                    Mostra altre (+15)
                  </button>
                  <button
                    onClick={() => setLimiteVisibili(transazioniFiltrateTutte.length)}
                    className="px-3 py-2 text-blue-400 hover:text-blue-300 font-medium transition"
                  >
                    Mostra tutte ({transazioniFiltrateTutte.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
