// Costo dell'auto al mese e al chilometro (utils/costoAuto.js). Caricato con lazy da Analisi → Riepilogo.
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import ManigliaFoglio from '../ManigliaFoglio';
import { formatCurrency, formatEuroIntero } from '../../utils/format';
import { leggiEuro } from '../../utils/acquisto';
import { salvaImpostazione } from '../../utils/impostazioni';
import { calcolaCostoAuto, CHIAVE_AUTO, kmAuto, leggiConfigAuto } from '../../utils/costoAuto';
import { leggiCointestati } from '../../utils/cointestato';
import { CHIAVE_SCADENZE_IRREGOLARI, leggiPiani } from '../../utils/scadenzeIrregolari';
import { annoRevisione, dataScadenzaAuto, impostaScadenzaAuto, propostaScadenza, SCADENZE_AUTO } from '../../utils/scadenzeAuto';
import { datiMancanti, linkAnnunci, stimaDaAggiornare, stimaValoreAuto } from '../../utils/valoreAuto';

const COLORI = { svalutazione: '#ABA9FF', carburante: '#FFB06B', annuali: '#6AA2FF', manutenzione: '#4FC7AC', altro: '#8A91A5' };

function Campo({ nome, valore, segnaposto, nascosto = false, testuale = false, onSalva }) {
  return (
    <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
      <span className="block">{nome}</span>
      <input
        key={`${valore}${nascosto}`} type="text" inputMode={testuale ? 'text' : 'decimal'} defaultValue={nascosto ? '' : valore} placeholder={nascosto ? 'Nascosto' : segnaposto} disabled={nascosto}
        onBlur={e => { if (e.target.value !== valore) onSalva(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[9px] text-base text-white"
      />
    </label>
  );
}

// Le quattro scadenze sono piani dello scadenzario: qui si imposta solo la data, il resto lo fa Conti → Scadenze
function ScadenzeAuto({ transazioni, categorie, anno }) {
  const [piani, setPiani] = useState(leggiPiani);
  const proposte = useMemo(
    () => Object.fromEntries(SCADENZE_AUTO.map(t => [t.id, propostaScadenza({ tipo: t, transazioni, categorie })])),
    [transazioni, categorie]
  );
  function imposta(tipo, data) {
    if (data && !/^20[2-9]\d-/.test(data)) return; // anno ancora a metà mentre si scrive da tastiera
    const nuovi = impostaScadenzaAuto(leggiPiani(), tipo, data, { transazioni, categorie, cointestati: leggiCointestati() });
    setPiani(nuovi);
    salvaImpostazione(CHIAVE_SCADENZE_IRREGOLARI, JSON.stringify(nuovi));
  }
  return (
    <div className="grid grid-cols-2 gap-3 mt-3">
      {SCADENZE_AUTO.map(t => {
        const data = dataScadenzaAuto(piani, t);
        const proposta = proposte[t.id];
        return (
          <div key={t.id} className="min-w-0">
            <label className="text-xs text-zinc-400 space-y-1.5 block">
              <span className="block">{t.etichetta}</span>
              <input
                type="date" value={data} onChange={e => imposta(t, e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[9px] text-base text-white"
              />
            </label>
            {!data && proposta && (
              <button type="button" onClick={() => imposta(t, proposta)} className="text-xs font-semibold text-blue-400 min-h-[36px] text-left">
                Usa {new Date(`${proposta}T12:00:00`).toLocaleDateString('it-IT')}
              </button>
            )}
            {!data && !proposta && t.id === 'revisione' && annoRevisione(anno) && (
              <p className="text-[11px] text-zinc-500 mt-1.5">Di solito nel {annoRevisione(anno)}, nel mese di immatricolazione</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function CostoAutoModal({ transazioni, categorie, nascondiDati, notify, onClose }) {
  const [config, setConfig] = useState(() => leggiConfigAuto(localStorage.getItem(CHIAVE_AUTO)));
  const [caricamento, setCaricamento] = useState(false);
  const [apriDati] = useState(() => !config.modello); // solo la prima volta, poi resta come la lascia l'utente
  const r = useMemo(() => calcolaCostoAuto({ transazioni, categorie, config }), [transazioni, categorie, config]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fc = v => formatCurrency(v, nascondiDati);
  const km = kmAuto(config);
  const stima = r?.daStima ? config.stima : null;
  const mancanti = datiMancanti(config, r);
  const haChiave = Boolean(localStorage.getItem('finance_app_gemini_api_key'));

  function salva(campo, valore) {
    aggiorna({ [campo]: valore });
  }
  // Riparte dai dati salvati: mentre Gemini risponde l'utente può aver cambiato altri campi
  function aggiorna(modifiche) {
    const config = leggiConfigAuto(localStorage.getItem(CHIAVE_AUTO));
    const next = { ...config, ...modifiche };
    for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
    if (JSON.stringify(next) === JSON.stringify(config)) return;
    setConfig(next);
    salvaImpostazione(CHIAVE_AUTO, JSON.stringify(next));
  }
  function salvaNumero(campo, testo) {
    if (!testo.trim()) return salva(campo, null);
    const v = leggiEuro(testo);
    if (Number.isFinite(v)) salva(campo, v);
  }
  function salvaAnno(testo) {
    const v = Number(testo.trim());
    if (!testo.trim()) salva('anno', null);
    else if (Number.isInteger(v) && v >= 1950 && v <= new Date().getFullYear()) salva('anno', v);
    else notify('Scrivi l\'anno con quattro cifre, per esempio 2021', 'error');
  }
  async function chiediStima() {
    if (!navigator.onLine) return notify('Serve la connessione per la stima.', 'error');
    setCaricamento(true);
    try {
      const nuova = await stimaValoreAuto(config, r);
      aggiorna({ stima: nuova, valore: null });
    } catch (err) {
      notify(err.message || 'Stima non riuscita', 'error');
    } finally {
      setCaricamento(false);
    }
  }
  const testo = v => (v === undefined || v === null ? '' : Number(v).toLocaleString('it-IT', { useGrouping: 'always', maximumFractionDigits: 2 }));
  const uscite = categorie.filter(c => !c.is_entrata);

  return (
    <div className="!mt-0 fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4 animate-in fade-in" onClick={onClose}>
      <div
        className="bg-zinc-900 border border-zinc-800 w-full md:max-w-md max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 space-y-5 animate-in slide-in-from-bottom"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Costo dell'auto"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-bold text-white">Quanto ti costa l'auto</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-1 rounded-xl text-zinc-400 hover:bg-zinc-800" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        {r && (
          <>
            <div>
              <p className="cifra text-3xl font-bold text-white">{fc(r.totaleMese)}</p>
              <p className="text-sm text-zinc-400 mt-1">al mese{r.alKm !== null && ` · ${fc(r.alKm)} al chilometro`}</p>
            </div>
            <div className="flex h-2.5 gap-0.5 rounded-full overflow-hidden" aria-hidden="true">
              {r.voci.map(v => <span key={v.chiave} style={{ width: `${(v.mese / r.totaleMese) * 100}%`, backgroundColor: COLORI[v.chiave] }} />)}
            </div>
            <ul className="text-sm divide-y divide-zinc-800/60 !mt-2">
              {r.voci.map(v => (
                <li key={v.chiave} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="flex items-center gap-2.5 text-zinc-300"><span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORI[v.chiave] }} /> {v.nome}</span>
                  <span className="font-semibold text-white tabular-nums whitespace-nowrap">{fc(v.mese)}</span>
                </li>
              ))}
            </ul>
            {(r.pocoStorico || r.senzaAssicurazione || r.senzaCarburante) && (
              <p className="text-xs text-zinc-400">
                {r.pocoStorico && 'Hai l\'auto da meno di sei mesi: il costo si assesterà col tempo. '}
                {r.senzaCarburante && 'Non trovo rifornimenti, quindi il costo reale è più alto: scrivi "Benzina" nella nota quando li registri. '}
                {r.senzaAssicurazione && 'Non trovo assicurazione o bollo: scrivilo nella nota del pagamento, per esempio "Assicurazione auto".'}
              </p>
            )}
          </>
        )}

        {r && (
          <section className="border-t border-zinc-800 pt-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-white">Valore di oggi</h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {r.valoreNoto ? 'Indicato da te' : stima
                    ? `Stima di Gemini del ${new Date(stima.data).toLocaleDateString('it-IT')}`
                    : 'Calcolato al 15% l\'anno in meno'}
                </p>
              </div>
              <div className="text-right">
                <p className="cifra text-xl font-bold text-white whitespace-nowrap">{formatEuroIntero(r.valore, nascondiDati)}</p>
                {stima && <p className="text-[11px] text-zinc-500">tra {formatEuroIntero(stima.minimo, nascondiDati)} e {formatEuroIntero(stima.massimo, nascondiDati)}</p>}
              </div>
            </div>
            {stima && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {stima.proiezione.map(p => (
                    <div key={p.anni} className="bg-zinc-950 rounded-xl px-2 py-2.5 text-center">
                      <p className="text-[11px] text-zinc-400">Tra {p.anni} {p.anni === 1 ? 'anno' : 'anni'}</p>
                      <p className="text-sm font-bold text-white mt-0.5">{formatEuroIntero(p.valore, nascondiDati)}</p>
                    </div>
                  ))}
                </div>
                {stima.commento && !nascondiDati && <p className="text-xs text-zinc-300">{stima.commento}</p>}
                {stimaDaAggiornare(config, r) && <p className="text-xs text-amber-300">I dati sono cambiati o la stima ha più di sei mesi: conviene aggiornarla.</p>}
              </>
            )}
            <button
              type="button" onClick={chiediStima} disabled={caricamento || !haChiave || mancanti.length > 0}
              className="w-full h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-colors"
            >
              {caricamento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {caricamento ? 'Gemini sta valutando…' : config.stima ? 'Aggiorna la stima' : 'Stima il valore con Gemini'}
            </button>
            <p className="text-[11px] text-zinc-500">
              {!haChiave ? 'Configura la chiave Gemini in Altro per attivare la stima.'
                : mancanti.length > 0 ? `Per la stima mancano: ${mancanti.join(', ')}.`
                : <>Gemini riceve solo i dati dell'auto e non vede gli annunci del momento. <a href={linkAnnunci(config)} target="_blank" rel="noopener noreferrer" className="text-blue-400 font-semibold">Confronta con gli annunci</a></>}
            </p>
          </section>
        )}

        <details className="group border-t border-zinc-800 pt-4" open={apriDati}>
          <summary className="text-sm font-semibold text-blue-400 cursor-pointer min-h-[32px]">Dati dell'auto</summary>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <div className="col-span-2">
              <Campo nome="Modello e versione" valore={config.modello || ''} segnaposto="Es. Fiat Panda 1.0 Hybrid" testuale onSalva={v => salva('modello', v.trim().slice(0, 80) || null)} />
            </div>
            <Campo nome="Immatricolata nel" valore={config.anno ? String(config.anno) : ''} segnaposto="Anno" onSalva={salvaAnno} />
            <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
              <span className="block">Acquistata il</span>
              <input
                type="date" value={config.data || r?.data || ''} onChange={e => salva('data', e.target.value || null)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[9px] text-base text-white"
              />
            </label>
            <Campo nome="Km all'acquisto" valore={testo(config.kmAcquisto)} segnaposto="0 se nuova" onSalva={v => salvaNumero('kmAcquisto', v)} />
            <Campo nome="Km di oggi" valore={testo(km.attuali || undefined)} segnaposto="Es. 45.000" onSalva={v => salvaNumero('kmAttuali', v)} />
            <Campo nome="Prezzo pagato (€)" valore={testo(config.prezzo ?? r?.prezzo)} segnaposto="Prezzo" nascosto={nascondiDati} onSalva={v => salvaNumero('prezzo', v)} />
            <Campo nome="Valore di oggi (€)" valore={testo(config.valore)} segnaposto={stima ? 'Usa la stima' : 'Facoltativo'} nascosto={nascondiDati} onSalva={v => salvaNumero('valore', v)} />
          </div>
          {km.acquisto !== null && km.attuali > 0 && km.attuali < km.acquisto && <p className="text-xs text-amber-300 mt-3">I km di oggi sono meno di quelli all'acquisto.</p>}
          <p className="text-[11px] text-zinc-500 mt-3">Se scrivi tu il valore di oggi, vale al posto della stima.</p>
        </details>

        <details className="border-t border-zinc-800 pt-4">
          <summary className="text-sm font-semibold text-blue-400 cursor-pointer min-h-[32px]">Scadenze</summary>
          <ScadenzeAuto transazioni={transazioni} categorie={categorie} anno={Number(config.anno)} />
          <p className="text-[11px] text-zinc-500 mt-3">Compaiono in Conti, Scadenze, con un avviso sette giorni prima. Quando registri il pagamento, la data successiva si imposta da sola.</p>
        </details>

        <details className="border-t border-zinc-800 pt-4">
          <summary className="text-sm font-semibold text-blue-400 cursor-pointer min-h-[32px]">Categorie da contare</summary>
          <div className="flex flex-wrap gap-2 mt-3">
            {uscite.map(c => {
              const attive = r?.categorie || config.categorie || [];
              const attiva = attive.includes(c.id);
              return (
                <button
                  key={c.id} type="button" aria-pressed={attiva}
                  onClick={() => salva('categorie', attiva ? attive.filter(x => x !== c.id) : [...attive, c.id])}
                  className={`h-9 px-3 rounded-[10px] text-xs font-semibold border ${attiva ? 'bg-zinc-800 border-blue-400/40 text-white' : 'border-white/[0.08] text-zinc-400'}`}
                >{c.nome}</button>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-500 mt-4">Benzina, tagliandi e assicurazione auto si riconoscono dalla nota anche nelle altre categorie.</p>
        </details>
      </div>
    </div>
  );
}
