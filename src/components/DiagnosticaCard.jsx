import React, { useState, useEffect, useCallback } from 'react';
import { Bug, RefreshCw, Copy, Trash2, ChevronDown } from 'lucide-react';
import { leggiErrori, svuotaErrori, erroriComeTesto, erroriInCoda, inviaErroriInCoda } from '../utils/registroErrori';

const ETICHETTE = { schermata: 'Schermata', globale: 'Imprevisto', promessa: 'Imprevisto', console: 'Operazione' };

// Impostazioni → Diagnostica: gli errori registrati dall'app su tutti i dispositivi
export default function DiagnosticaCard({ notify }) {
  const [stato, setStato] = useState({ caricamento: true, errori: [], tabellaMancante: false });
  const [aperto, setAperto] = useState(null);
  const [inCorso, setInCorso] = useState(false);

  const carica = useCallback(async () => {
    setStato(s => ({ ...s, caricamento: true }));
    try {
      await inviaErroriInCoda();
      const r = await leggiErrori(30);
      setStato({ caricamento: false, ...r });
    } catch (err) {
      setStato({ caricamento: false, errori: [], tabellaMancante: false, errore: err.message || String(err) });
    }
  }, []);

  useEffect(() => { carica(); }, [carica]);

  async function copia() {
    try {
      await navigator.clipboard.writeText(erroriComeTesto(stato.errori));
      notify('Errori copiati: incollali pure dove ti servono.');
    } catch {
      notify('Copia non riuscita su questo dispositivo.', 'error');
    }
  }

  async function svuota() {
    if (!confirm(`Cancellare ${stato.errori.length === 1 ? "l'errore registrato" : `tutti i ${stato.errori.length} errori registrati`} (su tutti i dispositivi)?`)) return;
    setInCorso(true);
    try {
      await svuotaErrori();
      notify('Registro errori svuotato.');
      await carica();
    } catch (err) {
      notify(`Non riuscito: ${err.message || err}`, 'error');
    } finally {
      setInCorso(false);
    }
  }

  const inAttesa = erroriInCoda();
  const { errori } = stato;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold flex items-center gap-2 text-base text-white">
            <Bug className="w-5 h-5 text-rose-400" />
            Diagnostica
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Gli errori imprevisti dell'app, da tutti i dispositivi (ultimi 60 giorni). Se qualcosa non funziona, copiali e inviali.
          </p>
        </div>
        {!stato.caricamento && !stato.tabellaMancante && !stato.errore && (
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${errori.length ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-400'}`}>
            {errori.length ? `${errori.length} ${errori.length === 1 ? 'errore' : 'errori'}` : 'Nessun errore ✓'}
          </span>
        )}
      </div>

      {stato.tabellaMancante && (
        <p className="text-xs text-amber-200/90 leading-relaxed">
          Il registro non è ancora attivo: esegui la migrazione <strong>20261208_registro_errori.sql</strong> nel SQL Editor di Supabase.
          Nel frattempo gli errori restano salvati su questo dispositivo{inAttesa ? ` (${inAttesa} in attesa)` : ''}.
        </p>
      )}
      {stato.errore && <p className="text-xs text-red-400">Lettura non riuscita: {stato.errore}</p>}
      {!stato.tabellaMancante && inAttesa > 0 && (
        <p className="text-xs text-zinc-500">{inAttesa} {inAttesa === 1 ? 'errore' : 'errori'} di questo dispositivo in attesa di invio.</p>
      )}

      {errori.length > 0 && (
        <ul className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto overscroll-contain">
          {errori.map(e => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => setAperto(aperto === e.id ? null : e.id)}
                className="w-full text-left px-3 py-2.5 bg-zinc-950/40 hover:bg-zinc-800/40 transition"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                  <span>
                    {new Date(e.creato_il).toLocaleString('it-IT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    {' · '}{e.dispositivo || '?'}{' · '}{ETICHETTE[e.origine] || e.origine}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition ${aperto === e.id ? 'rotate-180' : ''}`} />
                </div>
                <p className={`text-xs text-zinc-200 font-mono mt-0.5 break-words ${aperto === e.id ? '' : 'line-clamp-2'}`}>{e.messaggio}</p>
              </button>
              {aperto === e.id && (
                <pre className="px-3 pb-3 bg-zinc-950/40 text-[10px] text-zinc-500 font-mono whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                  {[e.pagina && `Pagina: ${e.pagina}`, `Versione: ${e.versione || '?'}`, e.dettagli].filter(Boolean).join('\n')}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={stato.caricamento}
          onClick={carica}
          className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${stato.caricamento ? 'animate-spin' : ''}`} /> Aggiorna
        </button>
        {errori.length > 0 && (
          <>
            <button
              type="button"
              onClick={copia}
              className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" /> Copia
            </button>
            <button
              type="button"
              disabled={inCorso}
              onClick={svuota}
              className="py-2 px-3.5 text-zinc-400 hover:text-red-400 text-xs font-bold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Svuota
            </button>
          </>
        )}
      </div>
    </div>
  );
}
