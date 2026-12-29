// Riepilogo dell'anno: numeri di utils/reportAnnuale.js (locali, anche offline) + commento di Gemini su richiesta. Caricato con lazy.
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTrascinaPerChiudere } from '../utils/useTrascinaPerChiudere';
import { formatCurrency, formatDateIT } from '../utils/format';
import { coloreCategoria } from '../utils/aspetto';
import { CHIAVE_FOTOGRAFIE, leggiFotografie } from '../utils/cruscotto';
import { anniDisponibili, annoDaMostrare, calcolaReportAnnuale } from '../utils/reportAnnuale';
import { generaCommentoAnnuale, improntaAnnuale, leggiCommentoAnnuale } from '../utils/commentoReport';
import BadgeCategoria from './BadgeCategoria';
import CommentoGemini from './CommentoGemini';
import NotaQuotaCointestato from './NotaQuotaCointestato';
import { CurvaPatrimonio } from './dashboard/GraficiHome';

const nomeMese = ym => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'long' });

function Differenza({ attuale, prima, spesa = false, nascosto }) {
  if (!(prima > 0)) return null;
  const perc = Math.round(((attuale - prima) / prima) * 100);
  if (perc === 0) return <span className="text-[11px] text-zinc-500">stabile</span>;
  return (
    <span className={`text-[11px] font-semibold ${(perc > 0) !== spesa ? 'text-emerald-400' : 'text-amber-400'}`}>
      {nascosto ? '••' : `${perc > 0 ? '+' : ''}${perc}%`}
    </span>
  );
}

// Entrate e uscite di ogni mese: semplici barre, niente Recharts
function BarreMesi({ mesi }) {
  const max = Math.max(1, ...mesi.flatMap(m => [m.entrate, m.uscite]));
  return (
    <div className="space-y-1.5">
      <div className="flex items-end gap-1.5 h-24" aria-hidden="true">
        {mesi.map(m => (
          <div key={m.mese} className="flex-1 max-w-[44px] h-full flex items-end gap-0.5">
            <span className="flex-1 rounded-t-sm bg-emerald-400" style={{ height: `${(m.entrate / max) * 100}%` }} />
            <span className="flex-1 rounded-t-sm bg-red-400" style={{ height: `${(m.uscite / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5 text-[11px] text-zinc-500" aria-hidden="true">
        {mesi.map(m => <span key={m.mese} className="flex-1 max-w-[44px] text-center uppercase">{nomeMese(m.mese)[0]}</span>)}
      </div>
      <p className="text-[11px] text-zinc-500 flex gap-3">
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400" /> Entrate</span>
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400" /> Uscite</span>
      </p>
    </div>
  );
}

export default function ReportAnnualeModal({ transazioni, categorie, patrimonioNetto, nascondiDati, notify, onClose }) {
  const anni = useMemo(() => anniDisponibili(transazioni), [transazioni]);
  const [anno, setAnno] = useState(() => annoDaMostrare(transazioni));
  // Commenti generati in questa apertura, per anno: una risposta arrivata dopo aver cambiato anno resta al suo
  const [generati, setGenerati] = useState({});
  const salvato = generati[anno] || leggiCommentoAnnuale(anno);
  const { foglioRef, maniglia } = useTrascinaPerChiudere(onClose);
  const perId = useMemo(() => new Map(categorie.map(c => [c.id, c])), [categorie]);
  const r = useMemo(() => calcolaReportAnnuale({
    transazioni, categorie, anno, patrimonio: patrimonioNetto, fotografie: leggiFotografie(localStorage.getItem(CHIAVE_FOTOGRAFIE))
  }), [transazioni, categorie, anno, patrimonioNetto]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fc = v => formatCurrency(v, nascondiDati);
  const segno = v => (v > 0 && !nascondiDati ? '+' : '');
  const i = anni.indexOf(anno);
  const confronti = [['Hai speso di più', r.cresciute, 'text-amber-400'], ['Hai speso di meno', r.calate, 'text-emerald-400']].filter(([, l]) => l.length);

  return (
    <div className="!mt-0 fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4 animate-in fade-in" onClick={onClose}>
      <div
        ref={foglioRef}
        className="bg-zinc-950 border border-zinc-800 w-full md:max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl shadow-2xl animate-in slide-in-from-bottom pb-[env(safe-area-inset-bottom)]"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Riepilogo dell'anno"
      >
        <div {...maniglia} className="sticky top-0 z-10 bg-zinc-950 border-b border-zinc-800/70 px-5 pt-2 pb-4">
          <div className="w-10 h-1.5 rounded-full bg-zinc-600 mx-auto mb-2 md:hidden" />
          <div className="flex items-center justify-between gap-2">
            <button onClick={() => setAnno(anni[i + 1])} disabled={i >= anni.length - 1} className="p-2.5 rounded-xl hover:bg-zinc-800 text-zinc-400 disabled:opacity-25" aria-label="Anno precedente">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="text-center">
              <h3 className="text-lg font-bold text-white">Il tuo {anno}</h3>
              <p className="text-[11px] text-zinc-500">{r.inCorso ? `Fino a oggi, ${formatDateIT(r.fine)}` : 'Anno intero'}</p>
            </div>
            <div className="flex items-center">
              <button onClick={() => setAnno(anni[i - 1])} disabled={i <= 0} className="p-2.5 rounded-xl hover:bg-zinc-800 text-zinc-400 disabled:opacity-25" aria-label="Anno successivo">
                <ChevronRight className="w-5 h-5" />
              </button>
              <button onClick={onClose} className="p-2.5 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-6">
          {r.vuoto ? <p className="text-sm text-zinc-400 text-center py-10">Nessun movimento nel {anno}.</p> : (
            <>
              <NotaQuotaCointestato />
              <div className={`rounded-2xl border p-4 ${r.risparmio >= 0 ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-red-500/10 border-red-500/25'}`}>
                <p className="text-xs text-zinc-400">{r.risparmio >= 0 ? 'Hai risparmiato' : 'Hai speso più di quanto è entrato'}</p>
                <p className={`cifra text-3xl font-bold mt-1 ${r.risparmio >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fc(Math.abs(r.risparmio))}</p>
                {r.tassoRisparmio !== null && r.risparmio >= 0 && <p className="text-xs text-zinc-400 mt-1">{nascondiDati ? '••' : `${String(r.tassoRisparmio).replace('.', ',')}%`} delle entrate</p>}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[['Entrate', r.entrate, r.annoPrima?.entrate, false], ['Uscite', r.uscite, r.annoPrima?.uscite, true], ['Interessi', r.interessi, r.annoPrima?.interessi, false]].map(([nome, v, prima, spesa]) => (
                  <div key={nome} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3 min-w-0">
                    <p className="text-[11px] text-zinc-500">{nome}</p>
                    <p className="text-sm font-bold text-white mt-0.5 truncate tabular-nums">{fc(v)}</p>
                    <Differenza attuale={v} prima={prima} spesa={spesa} nascosto={nascondiDati} />
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500 !mt-2">
                {r.annoPrima
                  ? `Percentuali: confronto con ${r.inCorso ? `lo stesso periodo del ${anno - 1}` : `il ${anno - 1}`}.`
                  : `Il confronto con il ${anno - 1} manca perché i movimenti non coprono tutto quell'anno.`}
                {r.parzialeDa && ` I dati del ${anno} partono da ${nomeMese(r.parzialeDa)}.`}
              </p>

              {!nascondiDati && <BarreMesi mesi={r.mesi} />}
              {r.meseMigliore && (
                <p className="text-xs text-zinc-300 !mt-3">
                  Mese migliore: {nomeMese(r.meseMigliore.mese)} ({segno(r.meseMigliore.risparmio)}{fc(r.meseMigliore.risparmio)}). Più difficile: {nomeMese(r.mesePeggiore.mese)} ({segno(r.mesePeggiore.risparmio)}{fc(r.mesePeggiore.risparmio)}).
                </p>
              )}

              {r.patrimonio && (
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <h4 className="text-sm font-bold text-white">Patrimonio</h4>
                    <span className={`text-sm font-bold tabular-nums ${r.patrimonio.variazione >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{segno(r.patrimonio.variazione)}{fc(r.patrimonio.variazione)}</span>
                  </div>
                  {!nascondiDati && r.patrimonio.serie.length > 1 && <CurvaPatrimonio valori={r.patrimonio.serie} />}
                  <p className="text-xs text-zinc-400">
                    Da {fc(r.patrimonio.inizio)} a {fc(r.patrimonio.fine)}.{r.patrimonio.stimato && ' Valori in parte ricostruiti dai movimenti.'}
                  </p>
                </div>
              )}

              {confronti.map(([titolo, lista, colore]) => (
                <div key={titolo}>
                  <h4 className="text-sm font-bold text-white mb-1">{titolo}</h4>
                  <ul className="divide-y divide-zinc-800/60">
                    {lista.map(c => (
                      <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <span className="flex items-center gap-2 min-w-0">
                          <BadgeCategoria categoria={perId.get(c.id) || { nome: c.nome }} dimensione="piccolo" />
                          <span className="min-w-0">
                            <span className="block text-zinc-200 font-semibold truncate">{c.nome}</span>
                            <span className="block text-zinc-500">{fc(c.annoPrima)} → {fc(c.totale)}</span>
                          </span>
                        </span>
                        <span className={`font-semibold tabular-nums whitespace-nowrap ${colore}`}>{segno(c.differenza)}{fc(c.differenza)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              {r.categorieTop.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-sm font-bold text-white">Dove sono andati i soldi</h4>
                  {r.categorieTop.slice(0, 8).map(c => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex justify-between gap-3 text-xs">
                        <span className="text-zinc-200 truncate">{c.nome}</span>
                        <span className="text-white font-semibold tabular-nums whitespace-nowrap">{fc(c.totale)}</span>
                      </div>
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${Math.max(2, c.quota)}%`, backgroundColor: coloreCategoria(perId.get(c.id)) }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {r.speseMaggiori.length > 0 && (
                <div>
                  <h4 className="text-sm font-bold text-white mb-1">Spese più alte</h4>
                  <ul className="divide-y divide-zinc-800/60">
                    {r.speseMaggiori.map(s => (
                      <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                        <span className="min-w-0">
                          <span className="block text-zinc-200 font-semibold truncate">{s.nota || s.categoria}</span>
                          <span className="block text-zinc-500">{formatDateIT(s.data)}{s.nota ? ` · ${s.categoria}` : ''}</span>
                        </span>
                        <span className="text-white font-semibold tabular-nums whitespace-nowrap">{fc(s.importo)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <CommentoGemini
                key={anno}
                salvato={salvato}
                superato={Boolean(salvato) && salvato.impronta !== improntaAnnuale(r)}
                avvisoSuperato="Dopo questo commento i numeri dell'anno sono cambiati: aggiornalo."
                invito="Gemini legge i numeri qui sopra e ti dice com'è andato l'anno, cosa tenere d'occhio e su cosa puntare."
                genera={() => generaCommentoAnnuale(r)}
                onGenerato={v => setGenerati(g => ({ ...g, [anno]: v }))}
                notify={notify}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
