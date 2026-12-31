// Analisi → Riepilogo: la settimana, report mensile, riepilogo dell'anno, indice di salute con checkup Gemini, bollette
import { lazy, Suspense, useMemo, useState } from 'react';
import { Sparkles, FileText, ChevronRight, CalendarDays, CalendarRange, Car } from 'lucide-react';
import { meseDaRiportare, nomeMese } from '../../utils/reportMensile';
import { acquistoAuto, CHIAVE_AUTO, leggiConfigAuto } from '../../utils/costoAuto';
import { annoDaMostrare } from '../../utils/reportAnnuale';
import BolletteStatisticheCard from '../BolletteStatisticheCard';

const ReportAnnualeModal = lazy(() => import('../ReportAnnualeModal'));
const CostoAutoModal = lazy(() => import('./CostoAutoModal'));

function RigaResoconto({ Icona, tono, titolo, testo, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full p-4 flex items-center gap-3 text-left hover:bg-zinc-800/50 transition-colors">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tono}`}><Icona className="w-5 h-5" /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-bold text-white">{titolo}</span>
        <span className="block text-xs text-zinc-400 first-letter:uppercase">{testo}</span>
      </span>
      <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
    </button>
  );
}

// Colore del punteggio di salute secondo la fascia (prima era sempre verde, anche con un voto basso)
function toniPunteggio(score) {
  const n = Number(score) || 0;
  if (n >= 70) return { testo: 'text-emerald-400', badge: 'bg-emerald-500/15 text-emerald-300' };
  if (n >= 55) return { testo: 'text-amber-400', badge: 'bg-amber-500/15 text-amber-300' };
  return { testo: 'text-red-400', badge: 'bg-red-500/15 text-red-300' };
}

export function VistaRiepilogo({
  aiCheckup, bollette, categorie, eseguiCheckupAI, healthScore, loadingAI, nascondiDati, notify, onApriReport, onApriSettimana,
  patrimonioNetto, punteggio, setPilastroDettaglio, transazioni
}) {
  const [annoAperto, setAnnoAperto] = useState(false);
  const [autoAperta, setAutoAperta] = useState(false);
  // La riga compare solo se tra i movimenti c'è un'auto (o i suoi dati sono già stati inseriti)
  const haAuto = useMemo(
    () => Boolean(leggiConfigAuto(localStorage.getItem(CHIAVE_AUTO)).data || acquistoAuto(transazioni, categorie)),
    [transazioni, categorie]
  );
  return (
    <>
    <div className="space-y-6">
    {/* Resoconti: un solo elenco, ognuno si apre nel suo pannello */}
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl shadow-lg divide-y divide-zinc-800/70 overflow-hidden">
      {onApriSettimana && (
        <RigaResoconto Icona={CalendarDays} tono="bg-orange-400/15 text-orange-400" titolo="La tua settimana"
          testo="Quanto hai speso e cosa scade" onClick={onApriSettimana} />
      )}
      {onApriReport && (
        <RigaResoconto Icona={FileText} tono="bg-violet-500/15 text-violet-300" titolo="Report mensile"
          testo={`${nomeMese(meseDaRiportare())} e mesi precedenti`} onClick={() => onApriReport(meseDaRiportare())} />
      )}
      <RigaResoconto Icona={CalendarRange} tono="bg-emerald-500/15 text-emerald-400" titolo={`Il tuo ${annoDaMostrare(transazioni)}`}
        testo="Risparmio, categorie e patrimonio" onClick={() => setAnnoAperto(true)} />
      {haAuto && (
        <RigaResoconto Icona={Car} tono="bg-blue-500/15 text-blue-300" titolo="Quanto ti costa l'auto"
          testo="Al mese, tutto compreso" onClick={() => setAutoAperta(true)} />
      )}
    </div>
    {autoAperta && (
      <Suspense fallback={null}>
        <CostoAutoModal categorie={categorie} nascondiDati={nascondiDati} notify={notify} onClose={() => setAutoAperta(false)} transazioni={transazioni} />
      </Suspense>
    )}
    {annoAperto && (
      <Suspense fallback={null}>
        <ReportAnnualeModal
          categorie={categorie}
          nascondiDati={nascondiDati}
          notify={notify}
          onClose={() => setAnnoAperto(false)}
          patrimonioNetto={patrimonioNetto}
          transazioni={transazioni}
        />
      </Suspense>
    )}

    <BolletteStatisticheCard bollette={bollette} nascondiDati={nascondiDati} />

    {/* CARD FINANCIAL HEALTH SCORE (POWERED BY GEMINI AI WEALTH ADVISOR) */}
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-6 h-6 text-blue-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">Indice di salute finanziaria</h3>
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap ${toniPunteggio(punteggio).badge}`}>
                {aiCheckup ? aiCheckup.giudizio : healthScore.giudizio}
              </span>
              {aiCheckup && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 font-bold hidden sm:inline">
                  Gemini AI
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {aiCheckup
                ? `Analisi AI della Knowledge Base aggiornata al ${new Date(aiCheckup.dataCheckup).toLocaleDateString('it-IT')}`
                : 'Valutazione basata sui parametri contrattuali e flussi reali'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <div>
            <span className={`cifra text-4xl font-bold ${toniPunteggio(punteggio).testo}`}>{punteggio}</span>
            <span className="text-zinc-500 font-bold text-sm"> / 100</span>
          </div>
          <button
            type="button"
            disabled={loadingAI}
            onClick={eseguiCheckupAI}
            className="py-2 px-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
          >
            <Sparkles className={`w-3.5 h-3.5 ${loadingAI ? 'animate-spin' : ''}`} />
            {loadingAI ? 'Analisi...' : 'Checkup AI'}
          </button>
        </div>
      </div>

      {/* NARRATIVA DELL'AI PRIVATE BANKER (Se presente) */}
      {aiCheckup?.sintesi && (
        <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 text-xs text-zinc-300 space-y-1">
          <span className="text-[11px] font-bold text-blue-400 block">
            Consulenza dell'Analista AI
          </span>
          <p className="leading-relaxed text-zinc-200">{aiCheckup.sintesi}</p>
        </div>
      )}

      {/* 4 PILASTRI DI CONTROLLO INTERATTIVI (Clicca per leggere l'analisi completa) */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
          {(aiCheckup?.pilastri || healthScore.checks).map((c, idx) => (
            <button
              type="button"
              key={idx}
              onClick={() => setPilastroDettaglio(c)}
              title="Leggi l'analisi completa"
              className="w-full text-left p-3.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-800/80 hover:border-blue-500/50 rounded-2xl flex items-start gap-3 cursor-pointer transition active:scale-[0.99] group shadow-sm"
            >
              <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${c.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <p className="font-bold text-zinc-200 group-hover:text-blue-300 transition text-xs">{c.label}</p>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                    c.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                  }`}>
                    {c.status}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                  {c.dettaglio || c.desc}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 mt-0.5 text-zinc-600 group-hover:text-blue-400 shrink-0 transition" />
            </button>
          ))}
        </div>
      </div>

      {/* 3 CONSIGLI PRATICI PERSONALIZZATI DALL'AI */}
      {aiCheckup?.consigliPratici?.length > 0 && (
        <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 space-y-2 text-xs">
          <span className="text-[11px] font-bold text-blue-400 block">
            Consigli strategici personalizzati:
          </span>
          <ul className="space-y-1.5 text-zinc-300">
            {aiCheckup.consigliPratici.map((consiglio, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-blue-400 font-bold">•</span>
                <span>{consiglio}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
    </div>
    </>
  );
}
