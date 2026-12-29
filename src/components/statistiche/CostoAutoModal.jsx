// Costo dell'auto al mese e al chilometro (utils/costoAuto.js). Caricato con lazy da Analisi → Riepilogo.
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import ManigliaFoglio from '../ManigliaFoglio';
import { formatCurrency } from '../../utils/format';
import { leggiEuro } from '../../utils/acquisto';
import { salvaImpostazione } from '../../utils/impostazioni';
import { calcolaCostoAuto, CHIAVE_AUTO, leggiConfigAuto } from '../../utils/costoAuto';

const COLORI = { svalutazione: '#ABA9FF', carburante: '#FFB06B', annuali: '#6AA2FF', manutenzione: '#4FC7AC', altro: '#8A91A5' };

function Campo({ nome, valore, segnaposto, nascosto, onSalva }) {
  return (
    <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
      <span className="block">{nome}</span>
      <input
        key={`${valore}${nascosto}`} type="text" inputMode="decimal" defaultValue={nascosto ? '' : valore} placeholder={nascosto ? 'Nascosto' : segnaposto} disabled={nascosto}
        onBlur={e => { if (e.target.value !== valore) onSalva(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[9px] text-base text-white"
      />
    </label>
  );
}

export default function CostoAutoModal({ transazioni, categorie, nascondiDati, onClose }) {
  const [config, setConfig] = useState(() => leggiConfigAuto(localStorage.getItem(CHIAVE_AUTO)));
  const r = useMemo(() => calcolaCostoAuto({ transazioni, categorie, config }), [transazioni, categorie, config]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fc = v => formatCurrency(v, nascondiDati);
  function salva(campo, valore) {
    const next = { ...config };
    if (valore === null) delete next[campo]; else next[campo] = valore;
    if (JSON.stringify(next) === JSON.stringify(config)) return;
    setConfig(next);
    salvaImpostazione(CHIAVE_AUTO, JSON.stringify(next));
  }
  function salvaNumero(campo, testo) {
    if (!testo.trim()) return salva(campo, null);
    const v = leggiEuro(testo);
    if (Number.isFinite(v)) salva(campo, v);
  }
  const testo = v => (v === undefined || v === null ? '' : String(v).replace('.', ','));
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
            {(r.pocoStorico || r.senzaAssicurazione) && (
              <p className="text-xs text-zinc-400">
                {r.pocoStorico && 'Hai l\'auto da meno di sei mesi: il costo si assesterà col tempo. '}
                {r.senzaAssicurazione && 'Non trovo assicurazione o bollo: scrivilo nella nota del pagamento, per esempio "Assicurazione auto".'}
              </p>
            )}
          </>
        )}

        <details className="group border-t border-zinc-800 pt-4" open={!r}>
          <summary className="text-sm font-semibold text-blue-400 cursor-pointer min-h-[32px]">Dati dell'auto</summary>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <Campo nome="Prezzo pagato (€)" valore={testo(config.prezzo ?? r?.prezzo)} segnaposto="Prezzo" nascosto={nascondiDati} onSalva={v => salvaNumero('prezzo', v)} />
            <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
              <span className="block">Acquistata il</span>
              <input
                type="date" value={config.data || r?.data || ''} onChange={e => salva('data', e.target.value || null)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[9px] text-base text-white"
              />
            </label>
            <Campo nome="Valore di oggi (€)" valore={testo(config.valore)} segnaposto="Facoltativo" nascosto={nascondiDati} onSalva={v => salvaNumero('valore', v)} />
            <Campo nome="Km fatti da allora" valore={testo(config.km)} segnaposto="Facoltativo" onSalva={v => salvaNumero('km', v)} />
          </div>
          <p className="text-xs text-zinc-400 mt-4 mb-2">Categorie da contare</p>
          <div className="flex flex-wrap gap-2">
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
          <p className="text-[11px] text-zinc-500 mt-4">
            Benzina, tagliandi e assicurazione auto si riconoscono dalla nota anche nelle altre categorie. Senza il valore di oggi la perdita è stimata al 15% l'anno.
          </p>
        </details>
      </div>
    </div>
  );
}
