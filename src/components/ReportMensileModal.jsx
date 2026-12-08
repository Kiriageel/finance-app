// Report mensile: numeri del mese (calcolati in locale) + commento di Gemini generato su richiesta.
import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Sparkles, Loader2, TrendingUp, TrendingDown, AlertTriangle, CheckCircle2, Lightbulb } from 'lucide-react';
import { formatCurrency, formatDateIT } from '../utils/format';
import { useTrascinaPerChiudere } from '../utils/useTrascinaPerChiudere';
import { coloreCategoria } from '../utils/aspetto';
import {
  calcolaReportMensile, improntaReport, leggiCommentoSalvato, generaCommentoReport,
  meseDaRiportare, nomeMese, spostaMese, segnaReportVisto, serieRisparmio
} from '../utils/reportMensile';
import GraficoRisparmio from './GraficoRisparmio';
import BadgeCategoria from './BadgeCategoria';
import NotaQuotaCointestato from './NotaQuotaCointestato';
import { NOMI_FORNITURA } from '../utils/bollette';
import TendenzaBolletta from './TendenzaBolletta';

/** Bollette luce e gas del mese: confronto con lo stesso mese dell'anno prima e tra finestre di 12 mesi. */
function SezioneBollette({ analisi, fc, nascondiDati }) {
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs uppercase font-bold tracking-wider text-zinc-500">Bollette luce e gas</h4>
      {Object.entries(analisi.perFornitura).map(([f, d]) => (
        <div key={f} className="text-xs py-1.5 border-b border-zinc-800/60 last:border-0 space-y-0.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-200 font-semibold">{NOMI_FORNITURA[f] || f}</span>
            <span className="tabular-nums text-zinc-300">
              fatture del mese <strong className="text-white">{fc(d.nelMese)}</strong>
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 flex flex-wrap gap-x-3">
            <span>
              stesso mese anno prima: {d.stessoMeseAnnoPrima === null ? 'n.d.' : <>{fc(d.stessoMeseAnnoPrima)} <Variazione attuale={d.nelMese} riferimento={d.stessoMeseAnnoPrima} inverti nascondiDati={nascondiDati} /></>}
            </span>
            <span>
              12 mesi: {fc(d.ultimi12)}{d.precedenti12 !== null && <> <Variazione attuale={d.ultimi12} riferimento={d.precedenti12} inverti nascondiDati={nascondiDati} /></>}
            </span>
          </p>
          <TendenzaBolletta dati={d} fc={fc} nascondiDati={nascondiDati} />
        </div>
      ))}
      <p className="text-[10px] text-zinc-500">Importi interi delle fatture per mese di emissione. Il gas va confrontato con lo stesso mese dell'anno prima (stagionalità).</p>
    </div>
  );
}

function Variazione({ attuale, riferimento, inverti = false, nascondiDati }) {
  if (!(riferimento > 0)) return null;
  const perc = ((attuale - riferimento) / riferimento) * 100;
  if (Math.abs(perc) < 1) return <span className="text-[11px] text-zinc-500">stabile</span>;
  const buono = inverti ? perc < 0 : perc > 0;
  const Icona = perc > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`text-[11px] font-semibold inline-flex items-center gap-0.5 ${buono ? 'text-emerald-400' : 'text-amber-400'}`}>
      <Icona className="w-3 h-3" />
      {nascondiDati ? '••' : `${perc > 0 ? '+' : ''}${perc.toFixed(0)}%`}
    </span>
  );
}

export default function ReportMensileModal({ meseIniziale, transazioni, categorie, bollette = [], nascondiDati, onClose, notify }) {
  const [mese, setMese] = useState(meseIniziale || meseDaRiportare());
  const [salvato, setSalvato] = useState(() => leggiCommentoSalvato(meseIniziale || meseDaRiportare()));
  const [caricamento, setCaricamento] = useState(false);
  const { foglioRef, maniglia } = useTrascinaPerChiudere(onClose);
  const ultimoMese = meseDaRiportare();
  const haChiave = Boolean(localStorage.getItem('finance_app_gemini_api_key'));

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    segnaReportVisto(mese);
    setSalvato(leggiCommentoSalvato(mese));
  }, [mese]);

  const report = useMemo(() => {
    let budget = {};
    try { budget = JSON.parse(localStorage.getItem('finance_app_budget_categorie') || '{}') || {}; } catch { budget = {}; }
    return calcolaReportMensile({ transazioni, categorie, budget, mese, bollette });
  }, [transazioni, categorie, mese, bollette]);

  // Andamento: ultimi 12 mesi conclusi (fisso, così toccando una barra il grafico non "scorre")
  const serie = useMemo(() => serieRisparmio({ transazioni, fino: ultimoMese }), [transazioni, ultimoMese]);

  const categoriePerId = useMemo(() => new Map(categorie.map(c => [c.id, c])), [categorie]);
  const superato = salvato && salvato.impronta !== improntaReport(report);
  const fc = v => formatCurrency(v, nascondiDati);

  async function generaCommento() {
    if (!navigator.onLine) return notify('Serve la connessione per il commento AI.', 'error');
    setCaricamento(true);
    try {
      setSalvato(await generaCommentoReport(report));
    } catch (err) {
      notify(err.message || 'Commento AI non riuscito', 'error');
    } finally {
      setCaricamento(false);
    }
  }

  const c = salvato?.commento;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center animate-in fade-in" onClick={onClose}>
      <div
        ref={foglioRef}
        className="bg-zinc-950 border border-zinc-800 w-full sm:max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl shadow-2xl animate-in slide-in-from-bottom"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Report mensile"
      >
        {/* Intestazione con selettore del mese */}
        <div {...maniglia} className="sticky top-0 z-10 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/70 px-5 pt-2 pb-4">
          <div className="w-10 h-1.5 rounded-full bg-zinc-600 mx-auto mb-2 sm:hidden" />
          <div className="flex items-center justify-between gap-2">
          <button onClick={() => setMese(m => spostaMese(m, -1))} className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Mese precedente">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Report mensile</p>
            <h3 className="text-lg font-black text-white capitalize">{nomeMese(mese)}</h3>
          </div>
          <div className="flex items-center">
            <button
              onClick={() => setMese(m => spostaMese(m, 1))}
              disabled={mese >= ultimoMese}
              className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400 disabled:opacity-25"
              aria-label="Mese successivo"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button onClick={onClose} className="p-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
              <X className="w-5 h-5" />
            </button>
          </div>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {report.vuoto ? (
            <p className="text-sm text-zinc-400 text-center py-10">Nessun movimento registrato in {nomeMese(mese)}.</p>
          ) : (
            <>
              <NotaQuotaCointestato />

              {/* Numeri principali */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3">
                  <p className="text-[10px] uppercase font-bold text-zinc-500">Entrate</p>
                  <p className="text-sm font-black text-emerald-400 mt-0.5 truncate">{fc(report.entrate)}</p>
                  <Variazione attuale={report.entrate} riferimento={report.mesePrima.entrate} nascondiDati={nascondiDati} />
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3">
                  <p className="text-[10px] uppercase font-bold text-zinc-500">Uscite</p>
                  <p className="text-sm font-black text-white mt-0.5 truncate">{fc(report.uscite)}</p>
                  <Variazione attuale={report.uscite} riferimento={report.mesePrima.uscite} inverti nascondiDati={nascondiDati} />
                </div>
                <div className={`border rounded-2xl p-3 ${report.risparmio >= 0 ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-red-500/10 border-red-500/25'}`}>
                  <p className="text-[10px] uppercase font-bold text-zinc-500">Risparmio</p>
                  <p className={`text-sm font-black mt-0.5 truncate ${report.risparmio >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fc(report.risparmio)}</p>
                  {report.tassoRisparmio !== null && (
                    <span className="text-[11px] text-zinc-400">{nascondiDati ? '••' : `${report.tassoRisparmio}%`} delle entrate</span>
                  )}
                </div>
              </div>
              {report.mediaUscite3 !== null && (
                <p className="text-xs text-zinc-400 -mt-2">
                  Media uscite dei 3 mesi precedenti: <strong className="text-zinc-200">{fc(report.mediaUscite3)}</strong>
                  {report.uscite < report.mediaUscite3 ? ' — hai speso meno del solito.' : report.uscite > report.mediaUscite3 * 1.1 ? ' — hai speso più del solito.' : '.'}
                </p>
              )}

              <GraficoRisparmio serie={serie} meseSelezionato={mese} onSelezionaMese={setMese} nascondiDati={nascondiDati} />

              {/* Categorie */}
              {report.categorieTop.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs uppercase font-bold tracking-wider text-zinc-500">Dove sono andati i soldi</h4>
                  {report.categorieTop.slice(0, 6).map(cat => {
                    const colore = coloreCategoria(categoriePerId.get(cat.id));
                    return (
                      <div key={cat.id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="flex items-center gap-2 min-w-0">
                            <BadgeCategoria categoria={categoriePerId.get(cat.id) || { nome: cat.nome }} dimensione="piccolo" />
                            <span className="font-semibold text-zinc-200 truncate">{cat.nome}</span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <Variazione attuale={cat.totale} riferimento={cat.media3 ?? 0} inverti nascondiDati={nascondiDati} />
                            <strong className="text-white tabular-nums">{fc(cat.totale)}</strong>
                          </span>
                        </div>
                        <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${Math.max(2, cat.quota)}%`, backgroundColor: colore }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-[10px] text-zinc-500">Percentuale accanto: confronto con la media dei 3 mesi precedenti.</p>
                </div>
              )}

              {report.budgetSuperati.length > 0 && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-1">
                  <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> Budget superati</p>
                  {report.budgetSuperati.map(b => (
                    <p key={b.nome} className="text-xs text-amber-100/90">{b.nome}: {fc(b.speso)} su {fc(b.limite)}</p>
                  ))}
                </div>
              )}

              {report.bollette && <SezioneBollette analisi={report.bollette} fc={fc} nascondiDati={nascondiDati} />}

              {report.speseMaggiori.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs uppercase font-bold tracking-wider text-zinc-500">Spese più alte</h4>
                  {report.speseMaggiori.map(s => (
                    <div key={s.id} className="flex items-center justify-between gap-3 text-xs py-1.5 border-b border-zinc-800/60 last:border-0">
                      <div className="min-w-0">
                        <p className="text-zinc-200 font-semibold truncate">{s.nota || s.categoria}</p>
                        <p className="text-[10px] text-zinc-500">{formatDateIT(s.data)}{s.nota ? ` · ${s.categoria}` : ''}</p>
                      </div>
                      <strong className="text-white shrink-0 tabular-nums">{fc(s.importo)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {/* Commento AI */}
              <div className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-500/10 to-blue-500/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-violet-200 flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> Commento di Gemini</p>
                  {c && <span className="text-[10px] text-zinc-500">{new Date(salvato.data).toLocaleDateString('it-IT')}</span>}
                </div>

                {c ? (
                  <div className="space-y-2.5 text-xs leading-relaxed">
                    {superato && (
                      <p className="text-[11px] text-amber-300">I movimenti del mese sono cambiati dopo il commento: aggiornalo.</p>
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
                    Gemini legge i numeri qui sopra e ti dice in poche righe com'è andato il mese e cosa migliorare.
                  </p>
                )}

                <button
                  onClick={generaCommento}
                  disabled={caricamento || !haChiave}
                  className="w-full py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-violet-600 to-blue-600 hover:opacity-90 transition disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {caricamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {caricamento ? 'Gemini sta scrivendo…' : c ? 'Rigenera commento' : 'Genera commento AI'}
                </button>
                {!haChiave && <p className="text-[11px] text-zinc-500 text-center">Configura la chiave Gemini in impostazioni per il commento AI.</p>}
                <p className="text-[10px] text-zinc-500 text-center">Generato da un'AI: non è consulenza finanziaria.</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
