// Impostazioni → Sincronizzazione: stato delle preferenze tra dispositivi
import { RefreshCw } from 'lucide-react';
import { riprovaSincronizzazione } from '../../utils/impostazioni';

export function SezioneSincronizzazione({
  apri, conti, setSyncInCorso, statoSync, syncInCorso
}) {
  async function sincronizzaOra() {
    setSyncInCorso(true);
    try {
      await riprovaSincronizzazione();
    } finally {
      setSyncInCorso(false);
    }
  }

  return (
    <>
      <div className={`border rounded-2xl p-5 space-y-3 shadow-lg ${
        statoSync.stato === 'non-configurata' || statoSync.stato === 'errore' ? 'bg-amber-500/5 border-amber-500/30' : 'bg-zinc-900 border-zinc-800'
      }`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <RefreshCw className="w-5 h-5 shrink-0 text-blue-400" />
              Sincronizzazione tra dispositivi
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Chiave Gemini, budget, mutuo, stipendio, pesi ETF e colori dei conti sono condivisi tra tutti i dispositivi del tuo account.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 whitespace-nowrap ${
            statoSync.stato === 'attiva' ? 'bg-emerald-500/15 text-emerald-400'
              : statoSync.stato === 'sconosciuto' ? 'bg-zinc-800 text-zinc-400'
              : 'bg-amber-500/15 text-amber-300'
          }`}>
            {statoSync.stato === 'attiva' ? 'Attiva' : statoSync.stato === 'non-configurata' ? 'Non attiva' : statoSync.stato === 'errore' ? 'Errore' : 'In verifica…'}
          </span>
        </div>

        {statoSync.stato === 'non-configurata' && (
          <div className="text-xs text-amber-200/90 space-y-1.5 leading-relaxed">
            <p>Il database non ha ancora la tabella delle impostazioni condivise. Per attivarla (una volta sola):</p>
            <ol className="list-decimal pl-5 space-y-0.5 text-zinc-300">
              <li>apri il progetto su <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">supabase.com</a> → <strong>SQL Editor</strong>;</li>
              <li>incolla il contenuto di <code className="text-[11px] bg-zinc-950 px-1 rounded">supabase/migrations/20261205_operazioni_atomiche.sql</code> e premi <strong>Run</strong>;</li>
              <li>torna qui e premi <strong>Riprova</strong>.</li>
            </ol>
          </div>
        )}
        {statoSync.stato === 'errore' && statoSync.errore && (
          <p className="text-xs text-amber-300 break-words">{statoSync.errore}</p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60">
          <span className="text-[11px] text-zinc-500">
            {statoSync.ultimaSync ? `Ultima sincronizzazione: ${new Date(statoSync.ultimaSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </span>
          <button
            type="button"
            onClick={sincronizzaOra}
            disabled={syncInCorso}
            className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncInCorso ? 'animate-spin' : ''}`} />
            {statoSync.stato === 'non-configurata' ? 'Riprova' : 'Sincronizza ora'}
          </button>
        </div>
      </div>
    </>
  );
}
