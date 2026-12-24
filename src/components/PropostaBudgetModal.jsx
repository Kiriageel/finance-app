import React, { useState, useMemo, useEffect } from 'react';
import { X, Sparkles, Loader2, Check, Info } from 'lucide-react';
import ManigliaFoglio from './ManigliaFoglio';
import { formatCurrency } from '../utils/format';
import { iconaCategoria, coloreCategoria } from '../utils/aspetto';
import { storicoCategorie, propostaDaStorico, costruisciPromptBudget, validaPropostaAI, tettoSpesa } from '../utils/propostaBudget';
import { chiamaGeminiJSON } from '../utils/aiAdvisor';

const MESI_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const RISPARMIO_PERC = 20; // coerente con la regola 50/30/20 della vista dedicata

// "Proponi budget": proposta dallo storico (subito, senza rete) e ritocco facoltativo con Gemini.
// Niente viene salvato finché l'utente non sceglie "Applica".
export default function PropostaBudgetModal({ transazioni, categorie, speseRicorrenti, obiettivi = [], budgetAttuale = {}, nascondiDati, onApplica, onClose, notify }) {
  const storico = useMemo(
    () => storicoCategorie({ transazioni, categorie, speseRicorrenti }),
    [transazioni, categorie, speseRicorrenti]
  );
  const base = useMemo(() => propostaDaStorico(storico), [storico]);
  const [proposta, setProposta] = useState(() => ({ righe: base.map(r => ({ ...r, fonte: 'storico' })), sintesi: '', consigli: [], ridotta: false }));
  const [conAI, setConAI] = useState(false);
  const [caricamento, setCaricamento] = useState(false);
  const [escluse, setEscluse] = useState(() => new Set());
  const haChiave = !!(localStorage.getItem('finance_app_gemini_api_key') || '').trim();
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const [anno, mese] = storico.meseTarget.split('-').map(Number);
  const nomeMese = `${MESI_IT[mese - 1]} ${anno}`;
  const tetto = tettoSpesa({ storico, risparmioPerc: RISPARMIO_PERC });
  const scelte = proposta.righe.filter(r => !escluse.has(r.id));
  const totaleProposto = scelte.reduce((s, r) => s + r.proposto, 0);
  const totaleAttuale = proposta.righe.reduce((s, r) => s + (Number(budgetAttuale[r.id]) || 0), 0);

  async function affinaConGemini() {
    setCaricamento(true);
    try {
      const prompt = costruisciPromptBudget({ storico, base, budgetAttuale, obiettivi, risparmioPerc: RISPARMIO_PERC });
      const risposta = await chiamaGeminiJSON(prompt, undefined, { temperature: 0.2 });
      const valida = validaPropostaAI(risposta, { storico, base, risparmioPerc: RISPARMIO_PERC });
      if (valida.usataBase) {
        notify?.('Gemini non ha dato una proposta utilizzabile: resta quella calcolata dallo storico.', 'error');
        return;
      }
      setProposta(valida);
      setEscluse(new Set());
      setConAI(true);
    } catch (err) {
      notify?.(err.message || 'Errore con Gemini', 'error');
    } finally {
      setCaricamento(false);
    }
  }

  function applica() {
    if (!scelte.length) return;
    onApplica(Object.fromEntries(scelte.map(r => [r.id, r.proposto])));
  }

  function alterna(id) {
    setEscluse(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={onClose}>
      <div
        className="bg-zinc-900 border border-white/[0.08] w-full max-w-lg rounded-t-3xl md:rounded-3xl p-5 md:p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] md:pb-6 animate-in slide-in-from-bottom md:zoom-in-95"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titolo-proposta-budget"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="titolo-proposta-budget" className="text-lg font-extrabold">Proponi budget</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Da {nomeMese}, in base agli ultimi {storico.mesi.length} {storico.mesi.length === 1 ? 'mese' : 'mesi'} di spese
            </p>
          </div>
          <button onClick={onClose} className="w-9 h-9 flex items-center justify-center rounded-full bg-zinc-800 hover:bg-zinc-700 shrink-0" aria-label="Chiudi">
            <X className="w-4 h-4" />
          </button>
        </div>

        {storico.mesi.length === 0 || proposta.righe.length === 0 ? (
          <p className="text-sm text-zinc-400 py-6 text-center">
            Serve almeno un mese completo di movimenti con categoria per proporre dei budget.
          </p>
        ) : (
          <>
            {/* Totali */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-zinc-950/60 rounded-2xl p-2.5">
                <p className="text-[11px] text-zinc-400">Proposto</p>
                <p className="cifra font-extrabold text-sm mt-0.5">{formatCurrency(totaleProposto, nascondiDati)}</p>
              </div>
              <div className="bg-zinc-950/60 rounded-2xl p-2.5">
                <p className="text-[11px] text-zinc-400">Attuale</p>
                <p className="cifra font-bold text-sm mt-0.5 text-zinc-300">{totaleAttuale > 0 ? formatCurrency(totaleAttuale, nascondiDati) : '—'}</p>
              </div>
              <div className="bg-zinc-950/60 rounded-2xl p-2.5" title={`Entrate tipiche meno il ${RISPARMIO_PERC}% di risparmio`}>
                <p className="text-[11px] text-zinc-400">Tetto</p>
                <p className={`cifra font-bold text-sm mt-0.5 ${tetto !== null && totaleProposto > tetto ? 'text-red-400' : 'text-zinc-300'}`}>
                  {tetto !== null ? formatCurrency(tetto, nascondiDati) : '—'}
                </p>
              </div>
            </div>

            {/* Gemini */}
            {conAI ? (
              <div className="rounded-2xl bg-blue-400/10 border border-blue-400/20 p-3 space-y-2 text-xs">
                <p className="font-bold text-blue-400 flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5" /> Proposta affinata da Gemini</p>
                {proposta.sintesi && <p className="text-zinc-200 leading-snug">{proposta.sintesi}</p>}
                {proposta.consigli.length > 0 && (
                  <ul className="space-y-1 text-zinc-300">
                    {proposta.consigli.map((c, i) => <li key={i} className="flex gap-1.5"><Check className="w-3.5 h-3.5 shrink-0 mt-px text-emerald-400" />{c}</li>)}
                  </ul>
                )}
                {proposta.ridotta && (
                  <p className="text-amber-300 flex gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-px" />Il totale superava il tetto: le parti non fisse sono state ridotte in proporzione.</p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={affinaConGemini}
                disabled={!haChiave || caricamento}
                className="w-full py-3 rounded-2xl bg-blue-400/15 hover:bg-blue-400/25 text-blue-400 text-sm font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
                title={haChiave ? undefined : 'Inserisci la chiave Gemini in Altro → Assistente Gemini'}
              >
                {caricamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {caricamento ? 'Gemini sta ragionando…' : haChiave ? 'Affina con Gemini (stagionalità, obiettivi, tetto)' : 'Gemini non configurato'}
              </button>
            )}

            {/* Righe */}
            <div className="divide-y divide-white/5">
              {proposta.righe.map(r => {
                const cat = mappaCat[r.id];
                const Icona = iconaCategoria(cat);
                const colore = coloreCategoria(cat);
                const attuale = Number(budgetAttuale[r.id]) || 0;
                const scelta = !escluse.has(r.id);
                return (
                  <label key={r.id} className={`py-3 flex items-start gap-3 cursor-pointer ${scelta ? '' : 'opacity-50'}`}>
                    <input type="checkbox" checked={scelta} onChange={() => alterna(r.id)} className="mt-2.5 w-4 h-4 accent-[#ABA9FF] shrink-0" />
                    <span className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0" style={{ backgroundColor: `${colore}22`, color: colore }}>
                      <Icona className="w-4 h-4" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold truncate">{r.nome}</span>
                        <span className="text-sm whitespace-nowrap">
                          {attuale > 0 && attuale !== r.proposto && (
                            <span className="text-zinc-500 line-through mr-1.5 cifra">{formatCurrency(attuale, nascondiDati)}</span>
                          )}
                          <strong className="cifra">{formatCurrency(r.proposto, nascondiDati)}</strong>
                        </span>
                      </span>
                      {r.motivo && <span className="block text-[11px] text-zinc-400 mt-0.5 leading-snug">{r.motivo}</span>}
                    </span>
                  </label>
                );
              })}
            </div>

            <p className="text-[10px] text-zinc-500 leading-snug">
              I budget delle categorie non in elenco restano invariati. {conAI ? 'Proposta generata da Gemini e controllata dall\'app. ' : ''}È un aiuto a pianificare, non consulenza finanziaria.
            </p>

            <button
              type="button"
              onClick={applica}
              disabled={!scelte.length}
              className="w-full py-3 rounded-full bg-lavanda hover:bg-blue-300 text-inchiostro font-bold text-sm transition active:scale-[0.98] disabled:opacity-50"
            >
              Applica {scelte.length} {scelte.length === 1 ? 'budget' : 'budget'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
