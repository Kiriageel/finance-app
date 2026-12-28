// Riquadro "Commento di Gemini" dei report mensile e annuale: generato solo su richiesta, salvato da chi lo genera.
import { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle, CheckCircle2, Lightbulb } from 'lucide-react';

export default function CommentoGemini({ salvato, superato, avvisoSuperato, invito, genera, onGenerato, notify }) {
  const [caricamento, setCaricamento] = useState(false);
  const haChiave = Boolean(localStorage.getItem('finance_app_gemini_api_key'));
  const c = salvato?.commento;

  async function generaCommento() {
    if (!navigator.onLine) return notify('Serve la connessione per il commento AI.', 'error');
    setCaricamento(true);
    try {
      onGenerato(await genera());
    } catch (err) {
      notify(err.message || 'Commento AI non riuscito', 'error');
    } finally {
      setCaricamento(false);
    }
  }

  return (
    <div className="rounded-2xl border border-violet-500/25 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-violet-200 flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> Commento di Gemini</p>
        {c && <span className="text-[10px] text-zinc-500">{new Date(salvato.data).toLocaleDateString('it-IT')}</span>}
      </div>

      {c ? (
        <div className="space-y-2.5 text-xs leading-relaxed">
          {superato && (
            <p className="text-[11px] text-amber-300">{avvisoSuperato}</p>
          )}
          {c.titolo && <p className="text-base font-black text-white">{c.titolo}</p>}
          {c.sintesi && <p className="text-zinc-300">{c.sintesi}</p>}
          {c.bene.length > 0 && (
            <ul className="space-y-1">
              {c.bene.map((x, i) => <li key={i} className="flex gap-1.5 text-emerald-200/90"><CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-400" />{x}</li>)}
            </ul>
          )}
          {c.attenzione.length > 0 && (
            <ul className="space-y-1">
              {c.attenzione.map((x, i) => <li key={i} className="flex gap-1.5 text-amber-200/90"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />{x}</li>)}
            </ul>
          )}
          {c.consigli.length > 0 && (
            <ul className="space-y-1">
              {c.consigli.map((x, i) => <li key={i} className="flex gap-1.5 text-zinc-200"><Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-400" />{x}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-400">
          {invito}
        </p>
      )}

      <button
            type="button"
        onClick={generaCommento}
        disabled={caricamento || !haChiave}
        className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:opacity-90 transition disabled:opacity-40 flex items-center justify-center gap-2"
      >
        {caricamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {caricamento ? 'Gemini sta scrivendo…' : c ? 'Rigenera commento' : 'Genera commento AI'}
      </button>
      {!haChiave && <p className="text-[11px] text-zinc-500 text-center">Configura la chiave Gemini in impostazioni per il commento AI.</p>}
      <p className="text-[10px] text-zinc-500 text-center">Generato da un'AI: non è consulenza finanziaria.</p>
    </div>
  );
}
