// Indipendenza finanziaria (Analisi → Patrimonio): quando il patrimonio basterebbe a coprire le spese,
// più una valutazione facoltativa di Gemini. Calcoli in utils/indipendenza.js; grafico SVG leggero.
import React, { useMemo, useState } from 'react';
import { Flag, Info, Sparkles, RefreshCw, ChevronDown } from 'lucide-react';
import { formatCurrency, formatEuroIntero } from '../utils/format';
import {
  flussoAnnuo, mutuoAnnuo, annoFineMutuo, simulaIndipendenza, scenari, PRELIEVO_PREDEFINITO, RENDIMENTO_REALE_PREDEFINITO,
  improntaIndipendenza, costruisciPromptIndipendenza, validaValutazioneIndipendenza
} from '../utils/indipendenza';
import { leggiConfigFondo, ultimaFotografia } from '../utils/fondoPensione';
import { ultimoEstratto } from '../utils/estrattoFondo';
import { rataMutuoPersonale } from '../utils/cointestato';
import { chiamaGeminiJSON } from '../utils/aiAdvisor';
import { salvaImpostazione } from '../utils/impostazioni';
import { CHIAVE_STRAORDINARI, normalizzaScelte, cambiaScelta } from '../utils/indipendenza';

const CHIAVE_AI = 'finance_app_ai_indipendenza';
const RENDIMENTI = [
  { valore: 2, etichetta: 'Prudente 2%' },
  { valore: 3, etichetta: 'Medio 3%' },
  { valore: 4, etichetta: 'Ottimista 4%' }
];

function leggiJSON(chiave, ripiego) {
  try { return JSON.parse(localStorage.getItem(chiave) || 'null') ?? ripiego; } catch { return ripiego; }
}
const perc = (v) => `${String(v).replace('.', ',')}%`;

export default function IndipendenzaCard({ transazioni, categorie, speseRicorrenti = [], patrimonio, nascondiDati }) {
  const [rendimento, setRendimento] = useState(RENDIMENTO_REALE_PREDEFINITO);
  const [prelievo, setPrelievo] = useState(PRELIEVO_PREDEFINITO);
  const [extra, setExtra] = useState(0);
  const [taglio, setTaglio] = useState(0);
  const [info, setInfo] = useState(false);
  const [mostraCategorie, setMostraCategorie] = useState(false);
  const [scelte, setScelte] = useState(() => normalizzaScelte(leggiJSON(CHIAVE_STRAORDINARI, null)));
  const [gestisci, setGestisci] = useState(false);
  const scegli = (id, stato) => {
    const nuove = cambiaScelta(scelte, id, stato);
    setScelte(nuove);
    salvaImpostazione(CHIAVE_STRAORDINARI, JSON.stringify(nuove));
  };
  const [ai, setAi] = useState(() => leggiJSON(CHIAVE_AI, null));
  const [aiStato, setAiStato] = useState({ caricamento: false, errore: '' });

  const euro = (v) => formatCurrency(v, nascondiDati);
  const annoOggi = new Date().getFullYear();

  // Categorie usate dalle automazioni del PAC: sono risparmio anche se il nome non lo dice
  const categorieRisparmio = useMemo(
    () => new Set(speseRicorrenti.filter(s => s.etf_collegato_id && s.categoria_id).map(s => s.categoria_id)),
    [speseRicorrenti]
  );
  const categorieFisse = useMemo(() => new Set(speseRicorrenti.filter(s => s.categoria_id).map(s => s.categoria_id)), [speseRicorrenti]);
  const flusso = useMemo(
    () => flussoAnnuo(transazioni, categorie, new Date(), categorieRisparmio, { categorieFisse, scelte }),
    [transazioni, categorie, categorieRisparmio, categorieFisse, scelte]
  );
  const configMutuo = useMemo(() => leggiJSON('finance_app_mutuo_config', {}), []);
  const fineMutuo = useMemo(() => annoFineMutuo(configMutuo), [configMutuo]);
  const mutuo = useMemo(
    () => (fineMutuo && fineMutuo > annoOggi ? mutuoAnnuo(flusso, configMutuo, rataMutuoPersonale()) : 0),
    [flusso, configMutuo, fineMutuo, annoOggi]
  );
  const fondo = useMemo(() => {
    const c = leggiConfigFondo();
    const foto = ultimaFotografia(c);
    const est = ultimoEstratto(c);
    return {
      nascita: c.nascita,
      dati: foto ? { valore: Number(foto.controvalore) || 0, renditaMensileLorda: est?.covip ? est.covip.renditaAnnua / 12 : null } : null
    };
  }, []);
  const eta = (anno) => (fondo.nascita ? anno - Number(fondo.nascita.slice(0, 4)) : null);

  const base = useMemo(() => ({
    patrimonio: Math.max(0, patrimonio),
    spese: flusso.spese,
    risparmio: flusso.risparmio,
    mutuo,
    fineMutuo,
    rendimento,
    prelievo,
    annoInizio: annoOggi
  }), [patrimonio, flusso, mutuo, fineMutuo, rendimento, prelievo, annoOggi]);

  const conScelte = extra > 0 || taglio > 0;
  const simBase = useMemo(() => simulaIndipendenza(base), [base]);
  const sim = useMemo(() => (conScelte ? simulaIndipendenza({ ...base, extraMensile: extra, taglioSpese: taglio }) : simBase), [base, extra, taglio, conScelte, simBase]);
  const ipotesi = useMemo(() => scenari(base, [
    { id: 'piu100', testo: 'Risparmi 100 € in più al mese', modifica: { extraMensile: 100 } },
    { id: 'piu300', testo: 'Risparmi 300 € in più al mese', modifica: { extraMensile: 300 } },
    { id: 'taglio10', testo: 'Spendi il 10% in meno', modifica: { taglioSpese: 10 } },
    { id: 'prudente', testo: 'I mercati rendono meno (2%)', modifica: { rendimento: 2 } }
  ]), [base]);

  const impronta = useMemo(() => improntaIndipendenza({ patrimonio: base.patrimonio, spese: base.spese, risparmio: base.risparmio, annoBase: simBase.anno, rendimento, prelievo }), [base, simBase.anno, rendimento, prelievo]);

  async function chiediGemini() {
    setAiStato({ caricamento: true, errore: '' });
    try {
      const prompt = costruisciPromptIndipendenza({
        eta: eta(annoOggi), patrimonio: base.patrimonio, entrate: flusso.entrate, spese: flusso.spese, risparmio: flusso.risparmio,
        mutuo, fineMutuo, perCategoria: flusso.perCategoria, straordinarie: flusso.straordinarie.filter(x => x.stato !== 'inclusa'), annoBase: simBase.anno, rendimento, prelievo,
        obiettivo: simBase.obiettivoOggi, fondo: fondo.dati, scenari: ipotesi
      });
      const grezza = await chiamaGeminiJSON(prompt, undefined, { temperature: 0.3 });
      const valutazione = validaValutazioneIndipendenza(grezza);
      if (!valutazione) {
        console.warn('[indipendenza] risposta Gemini scartata, chiavi:', Array.isArray(grezza) ? 'array' : Object.keys(grezza || {}).join(','));
        throw new Error('Risposta di Gemini non utilizzabile: riprova.');
      }
      const salvata = { impronta, data: new Date().toISOString(), valutazione };
      localStorage.setItem(CHIAVE_AI, JSON.stringify(salvata));
      setAi(salvata);
      setAiStato({ caricamento: false, errore: '' });
    } catch (err) {
      setAiStato({ caricamento: false, errore: err.message || 'Gemini non ha risposto' });
    }
  }

  if (flusso.mesi < 6 || flusso.entrate <= 0) {
    return (
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <h3 className="text-lg font-bold text-white flex items-center gap-2"><Flag className="w-5 h-5 text-lavanda" /> Indipendenza finanziaria</h3>
        <p className="text-sm text-zinc-400 mt-2">Servono almeno 6 mesi di entrate e spese registrate per fare una stima.</p>
      </div>
    );
  }

  const testoAnni = (n) => (n === 0 ? 'già adesso' : n === 1 ? 'tra 1 anno' : `tra ${n} anni`);
  const etaArrivo = sim.anno !== null ? eta(sim.anno) : null;
  const scelteTesto = [extra > 0 ? `+${euro(extra)} al mese` : null, taglio > 0 ? `spese −${taglio}%` : null].filter(Boolean).join(' e ');
  const aiSuperata = ai && ai.impronta !== impronta;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2"><Flag className="w-5 h-5 text-lavanda" /> Indipendenza finanziaria</h3>
          <p className="text-xs text-zinc-400 mt-0.5">Quando i tuoi soldi basterebbero a mantenerti senza stipendio</p>
        </div>
        <button type="button" onClick={() => setInfo(v => !v)} aria-label="Come funziona" aria-expanded={info} className="p-2 rounded-full hover:bg-zinc-800 text-zinc-400"><Info className="w-5 h-5" /></button>
      </div>

      {info && (
        <div className="text-xs text-zinc-300 bg-zinc-950/60 rounded-2xl p-4 space-y-2">
          <p><strong>L'obiettivo.</strong> Se investi un patrimonio e ne prelevi il {perc(prelievo)} l'anno, storicamente dura per decenni. Quindi ti serve circa <strong>{Math.round(100 / prelievo)} volte le spese di un anno</strong>.</p>
          <p><strong>Da dove parti.</strong> Liquidità ed ETF (la tua quota dei conti cointestati). Collezione e fondo pensione non sono contati: il fondo si sblocca solo alla pensione.</p>
          <p><strong>Come cresce.</strong> Ogni anno aggiungi quello che risparmi (entrate − spese degli ultimi 12 mesi; il PAC conta come risparmio) e il patrimonio rende il {perc(rendimento)} oltre l'inflazione. Importi in euro di oggi.</p>
          {mutuo > 0 && <p><strong>Il mutuo.</strong> Finisce nel {fineMutuo}: da lì le spese scendono di {euro(mutuo)} l'anno e quella cifra diventa risparmio.</p>}
          <p><strong>Cosa non conta.</strong> La pensione pubblica e il fondo pensione: dopo i 67 anni ti serve molto meno. Per questo la data è prudente.</p>
          <p className="text-zinc-500">Stima con ipotesi semplici: non è consulenza finanziaria.</p>
        </div>
      )}

      {/* RISULTATO */}
      <div className="rounded-2xl bg-lavanda/10 border border-lavanda/20 p-4">
        <p className="text-xs text-zinc-400">{conScelte ? `Con ${scelteTesto} ce la faresti` : 'Al ritmo di oggi ce la faresti'}</p>
        {sim.anno !== null ? (
          <>
            <p className="text-3xl font-extrabold text-white mt-1">nel {sim.anno}</p>
            <p className="text-sm text-zinc-300 mt-0.5">{testoAnni(sim.anni)}{etaArrivo ? `, a ${etaArrivo} anni` : ''}</p>
          </>
        ) : (
          <p className="text-xl font-extrabold text-white mt-1">non nei prossimi 60 anni</p>
        )}
        {conScelte && (
          <p className="text-xs text-zinc-400 mt-2 pt-2 border-t border-white/10">
            Al ritmo di oggi: {simBase.anno !== null ? `nel ${simBase.anno}` : 'oltre 60 anni'}
            {sim.anno !== null && simBase.anno !== null && simBase.anno > sim.anno ? ` · ${simBase.anno - sim.anno} anni prima` : ''}
          </p>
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
          Sei al {perc(sim.avanzamento)} · spese {euro(Math.round(sim.obiettivoOggi * prelievo / 100))} l'anno × {Math.round(100 / prelievo)}
          {sim.obiettivoDopoMutuo ? ` · dal ${fineMutuo}, finito il mutuo: ${euro(sim.obiettivoDopoMutuo)}` : ''}
        </p>
      </div>

      {/* NUMERI DI PARTENZA */}
      <div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-zinc-950/60 px-1.5 py-3">
            <p className="text-[11px] text-zinc-500">Entrate l'anno</p>
            <p className="cifra text-sm font-bold text-white">{formatEuroIntero(flusso.entrate, nascondiDati)}</p>
          </div>
          <div className="rounded-2xl bg-zinc-950/60 px-1.5 py-3">
            <p className="text-[11px] text-zinc-500">Spese l'anno</p>
            <p className="cifra text-sm font-bold text-white">{formatEuroIntero(flusso.spese, nascondiDati)}</p>
          </div>
          <div className="rounded-2xl bg-zinc-950/60 px-1.5 py-3">
            <p className="text-[11px] text-zinc-500">Risparmi al mese</p>
            <p className={`cifra text-sm font-bold ${flusso.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatEuroIntero(flusso.risparmio / 12, nascondiDati)}</p>
          </div>
        </div>
        <Straordinarie elenco={flusso.straordinarie} soglia={flusso.soglia} euro={euro} onScegli={scegli} gestisci={gestisci} setGestisci={setGestisci} />
        <button type="button" onClick={() => setMostraCategorie(v => !v)} aria-expanded={mostraCategorie}
          className="mt-2 text-xs text-lavanda font-semibold flex items-center gap-1">
          Cosa conto come spesa e come risparmio <ChevronDown className={`w-3.5 h-3.5 transition-transform ${mostraCategorie ? 'rotate-180' : ''}`} />
        </button>
        {mostraCategorie && (
          <div className="mt-2 rounded-2xl bg-zinc-950/60 px-4 py-2 text-xs divide-y divide-white/5">
            {flusso.perCategoria.map(c => (
              <div key={`${c.tipo}-${c.nome}`} className="py-1.5 flex justify-between gap-3">
                <span className="text-zinc-300 truncate">{c.nome}</span>
                <span className="shrink-0 flex items-center gap-2">
                  <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${c.tipo === 'risparmio' ? 'bg-emerald-500/15 text-emerald-400' : c.tipo === 'entrata' ? 'bg-sky-500/15 text-sky-300' : 'bg-zinc-800 text-zinc-400'}`}>{c.tipo}</span>
                  <span className="cifra text-white">{euro(c.totale)}</span>
                </span>
              </div>
            ))}
            <p className="py-2 text-[11px] text-zinc-500">Ultimi 12 mesi completi, al netto di rimborsi e vendite nella stessa categoria. Contano come risparmio le categorie delle automazioni collegate a un ETF e quelle con "invest", "ETF", "PAC" o "risparmio" nel nome.</p>
          </div>
        )}
      </div>

      {/* GRAFICO */}
      <GraficoIndipendenza serie={sim.serie} anno={sim.anno} />

      {/* IPOTESI */}
      <div className="space-y-3">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Quanto rendono gli investimenti, oltre l'inflazione</p>
          <div className="flex flex-wrap gap-2">
            {RENDIMENTI.map(r => (
              <button key={r.valore} type="button" onClick={() => setRendimento(r.valore)} aria-pressed={rendimento === r.valore}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${rendimento === r.valore ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-950 border-white/10 text-zinc-300'}`}>
                {r.etichetta}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Quanto prelevi ogni anno dal patrimonio</p>
          <div className="flex flex-wrap gap-2">
            {[{ v: 4, t: '4% (classico)' }, { v: 3.5, t: '3,5% (più prudente)' }].map(o => (
              <button key={o.v} type="button" onClick={() => setPrelievo(o.v)} aria-pressed={prelievo === o.v}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${prelievo === o.v ? 'bg-zinc-800 border-blue-400/40 text-white' : 'bg-zinc-950 border-white/10 text-zinc-300'}`}>
                {o.t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* E SE…? */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">E se…? <span className="font-normal text-zinc-500">(rispetto a oggi: {simBase.anno !== null ? `nel ${simBase.anno}` : 'oltre 60 anni'})</span></p>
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
      </div>

      {/* PROVA TU */}
      <div className="space-y-3 rounded-2xl bg-zinc-950/60 p-4">
        <p className="text-xs font-semibold text-zinc-300">Prova tu <span className="font-normal text-zinc-500">(cambia il risultato in alto)</span></p>
        <label className="block text-xs text-zinc-400">
          Risparmio in più al mese, oltre ai {euro(Math.round(flusso.risparmio / 12))} di oggi: <strong className="text-white">{euro(extra)}</strong>
          <input type="range" min="0" max="1000" step="50" value={extra} onChange={e => setExtra(Number(e.target.value))} className="w-full mt-1 accent-[#ABA9FF]" />
        </label>
        <label className="block text-xs text-zinc-400">
          Spese in meno: <strong className="text-white">{taglio}%</strong>
          <input type="range" min="0" max="30" step="5" value={taglio} onChange={e => setTaglio(Number(e.target.value))} className="w-full mt-1 accent-[#ABA9FF]" />
        </label>
        {conScelte && (
          <button type="button" onClick={() => { setExtra(0); setTaglio(0); }} className="text-xs text-lavanda font-semibold">Torna alla situazione di oggi</button>
        )}
      </div>

      {/* VALUTAZIONE GEMINI */}
      <div className="rounded-2xl border border-lavanda/20 bg-zinc-950/60 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-white flex items-center gap-2"><Sparkles className="w-4 h-4 text-lavanda" /> Il parere di Gemini</p>
          <button type="button" onClick={chiediGemini} disabled={aiStato.caricamento}
            className="px-3 py-1.5 rounded-full bg-lavanda text-inchiostro text-xs font-bold flex items-center gap-1.5 disabled:opacity-60">
            {aiStato.caricamento ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
            {aiStato.caricamento ? 'Analisi…' : ai ? 'Aggiorna' : 'Chiedi a Gemini'}
          </button>
        </div>
        {!ai && !aiStato.caricamento && (
          <p className="text-xs text-zinc-400">Un giudizio sulla tua situazione, un traguardo intermedio più vicino e le leve che pesano di più. Riceve solo i totali qui sopra e le spese per categoria.</p>
        )}
        {aiStato.errore && <p className="text-xs text-red-400">{aiStato.errore}</p>}
        {ai && (
          <div className={`space-y-3 text-sm ${aiStato.caricamento ? 'opacity-50' : ''}`}>
            {aiSuperata && <p className="text-[11px] text-amber-300">I tuoi numeri sono cambiati da questa valutazione: premi Aggiorna.</p>}
            <p className="text-zinc-200">{ai.valutazione.giudizio}</p>
            {ai.valutazione.traguardo && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3">
                <p className="text-xs font-bold text-emerald-400">Traguardo intermedio: {ai.valutazione.traguardo.titolo}</p>
                <p className="text-xs text-zinc-300 mt-1">{ai.valutazione.traguardo.descrizione}</p>
              </div>
            )}
            {ai.valutazione.leve.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-300">Le leve che pesano di più</p>
                {ai.valutazione.leve.map((l, i) => (
                  <div key={i} className="flex justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-white">{l.titolo}</p>
                      {l.dettaglio && <p className="text-zinc-400">{l.dettaglio}</p>}
                    </div>
                    {l.euroMese !== null && <span className="cifra shrink-0 font-bold text-emerald-400">+{euro(l.euroMese)}/mese</span>}
                  </div>
                ))}
              </div>
            )}
            {ai.valutazione.dubbi.length > 0 && (
              <div className="text-xs text-amber-200/90 space-y-1">
                {ai.valutazione.dubbi.map((d, i) => <p key={i}>{d}</p>)}
              </div>
            )}
            <p className="text-[11px] text-zinc-500">
              {new Date(ai.data).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })} · generato da AI, può sbagliare · non è consulenza finanziaria
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// Patrimonio (linea piena) verso l'obiettivo (tratteggiata): SVG leggero
function GraficoIndipendenza({ serie, anno }) {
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
      <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
        <span>{primo}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-lavanda inline-block" /> patrimonio</span>
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 border-t border-dashed border-zinc-400 inline-block" /> obiettivo</span>
        </span>
        <span>{ultimo}</span>
      </div>
    </div>
  );
}

// Movimenti straordinari: quelli da decidere in evidenza; quelli già decisi in una riga discreta
function Straordinarie({ elenco, soglia, euro, onScegli, gestisci, setGestisci }) {
  const daDecidere = elenco.filter(x => x.stato === 'da-decidere');
  const decisi = elenco.filter(x => x.stato !== 'da-decidere');
  const riga = (x, azioni) => (
    <div key={`${x.id}-${x.data}-${x.importo}`} className="py-1.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-zinc-300 truncate">{x.nome}{x.nota ? ` · ${x.nota}` : ''}</p>
        <p className="text-[11px] text-zinc-500">{x.data.split('-').reverse().join('/')} · <span className={x.importo < 0 ? 'text-zinc-300' : 'text-emerald-400'}>{x.importo > 0 ? '+' : ''}{euro(x.importo)}</span></p>
      </div>
      <div className="flex gap-1.5 shrink-0">{azioni}</div>
    </div>
  );
  const btn = (testo, onClick, primario) => (
    <button type="button" onClick={onClick} className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${primario ? 'bg-lavanda text-inchiostro' : 'bg-zinc-800 text-zinc-300'}`}>{testo}</button>
  );
  return (
    <>
      {daDecidere.length > 0 && (
        <div className="mt-2 rounded-2xl bg-amber-500/10 border border-amber-500/20 p-3 text-xs space-y-1.5">
          <p className="text-amber-200">
            {daDecidere.length === 1 ? 'Questo movimento sembra straordinario' : `Questi ${daDecidere.length} movimenti sembrano straordinari`} (spese oltre {euro(soglia)} o entrate fuori dal normale): per ora non li conto. Decidi tu e non te lo chiedo più.
          </p>
          <div className="divide-y divide-white/5">
            {daDecidere.map(x => riga(x, x.id != null ? <>{btn('Escludi', () => onScegli(x.id, 'esclusa'), true)}{btn('È normale', () => onScegli(x.id, 'inclusa'))}</> : null))}
          </div>
        </div>
      )}
      {decisi.length > 0 && (
        <div className="mt-2 text-xs">
          <button type="button" onClick={() => setGestisci(v => !v)} aria-expanded={gestisci} className="text-zinc-400 flex items-center gap-1">
            {decisi.filter(x => x.stato === 'esclusa').length} esclusi come straordinari{decisi.some(x => x.stato === 'inclusa') ? `, ${decisi.filter(x => x.stato === 'inclusa').length} contati come normali` : ''} · <span className="text-lavanda font-semibold">Gestisci</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${gestisci ? 'rotate-180' : ''}`} />
          </button>
          {gestisci && (
            <div className="mt-2 rounded-2xl bg-zinc-950/60 px-3 py-1 divide-y divide-white/5">
              {decisi.map(x => riga(x, <>
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full self-center ${x.stato === 'esclusa' ? 'bg-amber-500/15 text-amber-200' : 'bg-zinc-800 text-zinc-400'}`}>{x.stato === 'esclusa' ? 'escluso' : 'normale'}</span>
                {btn(x.stato === 'esclusa' ? 'Conta' : 'Escludi', () => onScegli(x.id, x.stato === 'esclusa' ? 'inclusa' : 'esclusa'))}
              </>))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
