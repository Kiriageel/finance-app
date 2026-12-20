// Indipendenza finanziaria (Analisi → Patrimonio): quando il patrimonio basterebbe a coprire le spese.
// Calcoli in utils/indipendenza.js; grafico SVG leggero (niente Recharts).
import React, { useMemo, useState } from 'react';
import { Flag, Info } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { flussoAnnuo, annoFineMutuo, simulaIndipendenza, scenari, PRELIEVO_PREDEFINITO, RENDIMENTO_REALE_PREDEFINITO } from '../utils/indipendenza';
import { leggiConfigFondo } from '../utils/fondoPensione';

const RENDIMENTI = [
  { valore: 2, etichetta: 'Prudente 2%' },
  { valore: 3, etichetta: 'Medio 3%' },
  { valore: 4, etichetta: 'Ottimista 4%' }
];

function leggiMutuo() {
  try { return JSON.parse(localStorage.getItem('finance_app_mutuo_config') || '{}') || {}; } catch { return {}; }
}

export default function IndipendenzaCard({ transazioni, categorie, patrimonio, nascondiDati }) {
  const [rendimento, setRendimento] = useState(RENDIMENTO_REALE_PREDEFINITO);
  const [prelievo, setPrelievo] = useState(PRELIEVO_PREDEFINITO);
  const [extra, setExtra] = useState(0);
  const [taglio, setTaglio] = useState(0);
  const [info, setInfo] = useState(false);

  const euro = (v) => formatCurrency(v, nascondiDati);
  const annoOggi = new Date().getFullYear();
  const flusso = useMemo(() => flussoAnnuo(transazioni, categorie), [transazioni, categorie]);
  const fineMutuo = useMemo(() => annoFineMutuo(leggiMutuo()), []);
  const nascita = useMemo(() => leggiConfigFondo().nascita, []);
  const eta = (anno) => (nascita ? anno - Number(nascita.slice(0, 4)) : null);

  const base = useMemo(() => ({
    patrimonio: Math.max(0, patrimonio),
    spese: flusso.spese,
    risparmio: flusso.risparmio,
    mutuo: fineMutuo && fineMutuo > annoOggi ? flusso.mutuo : 0,
    fineMutuo,
    rendimento,
    prelievo,
    annoInizio: annoOggi
  }), [patrimonio, flusso, fineMutuo, rendimento, prelievo, annoOggi]);

  const conScelte = useMemo(() => ({ ...base, extraMensile: extra, taglioSpese: taglio }), [base, extra, taglio]);
  const sim = useMemo(() => simulaIndipendenza(conScelte), [conScelte]);
  const ipotesi = useMemo(() => scenari(base, [
    { id: 'piu100', testo: 'Risparmi 100 € in più al mese', modifica: { extraMensile: 100 } },
    { id: 'piu300', testo: 'Risparmi 300 € in più al mese', modifica: { extraMensile: 300 } },
    { id: 'taglio10', testo: 'Spendi il 10% in meno', modifica: { taglioSpese: 10 } },
    { id: 'prudente', testo: 'I mercati rendono meno (2%)', modifica: { rendimento: 2 } }
  ]), [base]);
  const ipotesiBase = useMemo(() => simulaIndipendenza(base), [base]);

  if (flusso.mesi < 6 || flusso.entrate <= 0) {
    return (
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
        <h3 className="text-lg font-bold text-white flex items-center gap-2"><Flag className="w-5 h-5 text-lavanda" /> Indipendenza finanziaria</h3>
        <p className="text-sm text-zinc-400 mt-2">Servono almeno 6 mesi di entrate e spese registrate per fare una stima.</p>
      </div>
    );
  }

  const etaArrivo = sim.anno !== null ? eta(sim.anno) : null;
  const durataTesto = sim.anni === 0 ? 'già adesso' : sim.anni === 1 ? 'tra 1 anno' : `tra ${sim.anni} anni`;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2"><Flag className="w-5 h-5 text-lavanda" /> Indipendenza finanziaria</h3>
          <p className="text-xs text-zinc-400 mt-0.5">Quando i tuoi soldi basterebbero a mantenerti senza stipendio</p>
        </div>
        <button type="button" onClick={() => setInfo(v => !v)} aria-label="Come funziona" aria-expanded={info} className="p-2 rounded-full hover:bg-zinc-800 text-zinc-400"><Info className="w-5 h-5" /></button>
      </div>

      {info && (
        <div className="text-xs text-zinc-300 bg-zinc-950/60 rounded-2xl p-4 space-y-2">
          <p><strong>L'obiettivo.</strong> Se investi un patrimonio e ne prelevi il {String(prelievo).replace('.', ',')}% l'anno, storicamente dura per decenni. Quindi ti serve circa <strong>{Math.round(100 / prelievo)} volte le spese di un anno</strong>.</p>
          <p><strong>Da dove parti.</strong> Liquidità ed ETF (la tua quota dei conti cointestati). Collezione e fondo pensione non sono contati: il fondo si sblocca solo alla pensione.</p>
          <p><strong>Come cresce.</strong> Ogni anno aggiungi quello che risparmi (entrate − spese degli ultimi 12 mesi, il PAC conta come risparmio) e il patrimonio rende il {String(rendimento).replace('.', ',')}% oltre l'inflazione. Tutti gli importi sono in euro di oggi.</p>
          {base.mutuo > 0 && <p><strong>Il mutuo.</strong> Finisce nel {fineMutuo}: da lì le spese scendono di {euro(base.mutuo)} l'anno e quella cifra diventa risparmio.</p>}
          <p className="text-zinc-500">Stima con ipotesi semplici (rendimento e spese costanti): non è consulenza finanziaria.</p>
        </div>
      )}

      {/* RISULTATO */}
      <div className="rounded-2xl bg-lavanda/10 border border-lavanda/20 p-4">
        {sim.anno !== null ? (
          <>
            <p className="text-xs text-zinc-400">A questo ritmo ce la faresti</p>
            <p className="text-3xl font-extrabold text-white mt-1">nel {sim.anno}</p>
            <p className="text-sm text-zinc-300 mt-0.5">{durataTesto}{etaArrivo ? `, a ${etaArrivo} anni` : ''}</p>
          </>
        ) : (
          <>
            <p className="text-xs text-zinc-400">A questo ritmo</p>
            <p className="text-xl font-extrabold text-white mt-1">non nei prossimi 60 anni</p>
            <p className="text-sm text-zinc-300 mt-0.5">Prova gli scenari qui sotto per vedere cosa cambia</p>
          </>
        )}
      </div>

      {/* AVANZAMENTO */}
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-zinc-400">Oggi hai <strong className="text-white">{euro(base.patrimonio)}</strong></span>
          <span className="text-zinc-400">obiettivo <strong className="text-white">{euro(sim.obiettivoOggi)}</strong></span>
        </div>
        <div className="h-3 rounded-full bg-zinc-800 overflow-hidden">
          <div className="h-full bg-lavanda rounded-full" style={{ width: `${Math.max(1, sim.avanzamento)}%` }} />
        </div>
        <p className="text-[11px] text-zinc-500 mt-1.5">
          Sei al {String(sim.avanzamento).replace('.', ',')}% · spese {euro(Math.round(flusso.spese * (1 - taglio / 100)))} l'anno × {Math.round(100 / prelievo)}
          {sim.obiettivoDopoMutuo ? ` · dal ${fineMutuo}, senza mutuo, ${euro(sim.obiettivoDopoMutuo)}` : ''}
        </p>
      </div>

      {/* NUMERI DI PARTENZA */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-zinc-950/60 p-3">
          <p className="text-[10px] text-zinc-500">Entrate / anno</p>
          <p className="cifra text-sm font-bold text-white">{euro(flusso.entrate)}</p>
        </div>
        <div className="rounded-2xl bg-zinc-950/60 p-3">
          <p className="text-[10px] text-zinc-500">Spese / anno</p>
          <p className="cifra text-sm font-bold text-white">{euro(flusso.spese)}</p>
        </div>
        <div className="rounded-2xl bg-zinc-950/60 p-3">
          <p className="text-[10px] text-zinc-500">Risparmi / mese</p>
          <p className={`cifra text-sm font-bold ${flusso.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{euro(Math.round(flusso.risparmio / 12))}</p>
        </div>
      </div>

      {/* GRAFICO */}
      <GraficoIndipendenza serie={sim.serie} anno={sim.anno} nascondiDati={nascondiDati} />

      {/* IPOTESI */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">Rendimento oltre l'inflazione</p>
        <div className="flex flex-wrap gap-2">
          {RENDIMENTI.map(r => (
            <button key={r.valore} type="button" onClick={() => setRendimento(r.valore)} aria-pressed={rendimento === r.valore}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${rendimento === r.valore ? 'bg-lavanda border-lavanda text-inchiostro' : 'bg-zinc-950 border-white/10 text-zinc-300'}`}>
              {r.etichetta}
            </button>
          ))}
          <button type="button" onClick={() => setPrelievo(p => (p === 4 ? 3.5 : 4))}
            className="px-3 py-1.5 rounded-full text-xs font-semibold border bg-zinc-950 border-white/10 text-zinc-300">
            Prelievo {String(prelievo).replace('.', ',')}%{prelievo === 3.5 ? ' (più prudente)' : ''}
          </button>
        </div>
      </div>

      {/* E SE…? */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">E se…?</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-950/60 px-4">
          {ipotesi.map(h => (
            <div key={h.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
              <span className="text-zinc-300">{h.testo}</span>
              <span className={`cifra font-bold shrink-0 ${h.anniGuadagnati > 0 ? 'text-emerald-400' : h.anniGuadagnati < 0 ? 'text-red-400' : 'text-zinc-400'}`}>
                {h.anno === null ? 'oltre 60 anni' : h.anniGuadagnati === null ? `nel ${h.anno}` : h.anniGuadagnati === 0 ? 'stesso anno' : `${Math.abs(h.anniGuadagnati)} ${Math.abs(h.anniGuadagnati) === 1 ? 'anno' : 'anni'} ${h.anniGuadagnati > 0 ? 'prima' : 'dopo'}`}
              </span>
            </div>
          ))}
        </div>
        {ipotesiBase.anno !== null && <p className="text-[11px] text-zinc-500">Rispetto a oggi (nel {ipotesiBase.anno}).</p>}
      </div>

      {/* PROVA TU */}
      <div className="space-y-3 rounded-2xl bg-zinc-950/60 p-4">
        <p className="text-xs font-semibold text-zinc-300">Prova tu</p>
        <label className="block text-xs text-zinc-400">
          Risparmio in più al mese: <strong className="text-white">{euro(extra)}</strong>
          <input type="range" min="0" max="1000" step="50" value={extra} onChange={e => setExtra(Number(e.target.value))} className="w-full mt-1 accent-[#ABA9FF]" />
        </label>
        <label className="block text-xs text-zinc-400">
          Spese in meno: <strong className="text-white">{taglio}%</strong>
          <input type="range" min="0" max="30" step="5" value={taglio} onChange={e => setTaglio(Number(e.target.value))} className="w-full mt-1 accent-[#ABA9FF]" />
        </label>
        {(extra > 0 || taglio > 0) && (
          <button type="button" onClick={() => { setExtra(0); setTaglio(0); }} className="text-xs text-lavanda font-semibold">Torna alla situazione attuale</button>
        )}
      </div>
    </div>
  );
}

// Patrimonio (linea piena) verso l'obiettivo (tratteggiata): SVG leggero
function GraficoIndipendenza({ serie, anno, nascondiDati }) {
  if (serie.length < 2) return null;
  const L = 320;
  const H = 120;
  const max = Math.max(...serie.map(s => Math.max(s.patrimonio, s.obiettivo))) || 1;
  const x = (i) => (i / (serie.length - 1)) * L;
  const y = (v) => H - 4 - (Math.max(0, v) / max) * (H - 12);
  const linea = (k) => serie.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(s[k]).toFixed(1)}`).join(' ');
  const iArrivo = anno !== null ? serie.findIndex(s => s.anno === anno) : -1;
  const primo = serie[0].anno;
  const ultimo = serie[serie.length - 1].anno;
  return (
    <div>
      <svg viewBox={`0 0 ${L} ${H}`} className="w-full h-32" preserveAspectRatio="none" role="img"
        aria-label={`Patrimonio dal ${primo} al ${ultimo} rispetto all'obiettivo`}>
        <path d={`${linea('patrimonio')} L${L} ${H} L0 ${H} Z`} fill="#ABA9FF" opacity="0.12" />
        <path d={linea('obiettivo')} fill="none" stroke="#a1a1aa" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <path d={linea('patrimonio')} fill="none" stroke="#ABA9FF" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        {iArrivo >= 0 && <line x1={x(iArrivo)} x2={x(iArrivo)} y1="0" y2={H} stroke="#34d399" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
        <span>{primo}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-lavanda inline-block" /> patrimonio</span>
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 border-t border-dashed border-zinc-400 inline-block" /> obiettivo</span>
        </span>
        <span>{ultimo}</span>
      </div>
      {nascondiDati ? null : <p className="sr-only">Massimo {Math.round(max)} euro</p>}
    </div>
  );
}
