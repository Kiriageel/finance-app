// Impostazioni → Assistente Gemini: chiave API (sincronizzata) e prova
import { Sparkles } from 'lucide-react';
import { salvaImpostazione } from '../../utils/impostazioni';

export function SezioneGemini({
  geminiApiKey, notify, setGeminiApiKey, setShowGeminiKey, showGeminiKey
}) {
  async function handleSalvaGeminiKey(e) {
    e.preventDefault();
    const k = geminiApiKey.trim();
    // forza: l'invio al cloud parte anche se la chiave era già salvata su questo dispositivo
    const esito = await salvaImpostazione('finance_app_gemini_api_key', k || null, { forza: true });
    if (!k) setGeminiApiKey('');
    if (esito?.stato === 'attiva') {
      notify(k ? 'Chiave API Gemini salvata e sincronizzata su tutti i tuoi dispositivi.' : 'Chiave API Gemini rimossa da tutti i dispositivi.');
    } else if (esito?.stato === 'non-configurata') {
      notify('Chiave salvata solo su questo dispositivo: per sincronizzarla esegui la migrazione SQL su Supabase (vedi "Sincronizzazione tra dispositivi").', 'error');
    } else {
      notify(`Chiave salvata su questo dispositivo, ma la sincronizzazione non è riuscita${esito?.errore ? `: ${esito.errore}` : ''}.`, 'error');
    }
  }

  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <Sparkles className="w-5 h-5 text-blue-400" />
              Google Gemini AI (Consulente Finanziario)
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Collega la tua chiave API gratuita di Google AI Studio per attivare l'analisi intelligente della Knowledge Base e i consigli personalizzati.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 whitespace-nowrap ${
            geminiApiKey ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
          }`}>
            {geminiApiKey ? 'Collegata ✓' : 'Non configurata'}
          </span>
        </div>

        <form onSubmit={handleSalvaGeminiKey} className="space-y-3">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Chiave API Google Gemini (AI Studio)</label>
            <div className="relative">
              <input
                type={showGeminiKey ? 'text' : 'password'}
                placeholder="Incolla qui la tua API key..."
                value={geminiApiKey}
                onChange={e => setGeminiApiKey(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white pr-20 font-mono focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowGeminiKey(!showGeminiKey)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400 hover:text-white px-2 py-1 rounded-md bg-zinc-900"
              >
                {showGeminiKey ? 'Nascondi' : 'Mostra'}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-800/60">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-400 hover:underline flex items-center gap-1"
            >
              🔑 Ottieni chiave gratuita su Google AI Studio ↗
            </a>
            <button
              type="submit"
              className="w-full sm:w-auto py-2 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition active:scale-95"
            >
              Salva chiave API
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
