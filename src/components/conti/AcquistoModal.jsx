// "Me lo posso permettere?": prova una spesa sulla previsione del saldo. Non registra nulla. Caricato con lazy.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import ManigliaFoglio from '../ManigliaFoglio';
import { formatCurrency } from '../../utils/format';
import { giornoISO } from '../../utils/cruscotto';
import { leggiEuro, MAX_ATTESA, valutaAcquisto } from '../../utils/acquisto';

const ESITI = {
  si: { titolo: 'Sì, ci stai dentro', Icona: CheckCircle2, colore: 'text-emerald-400', riquadro: 'bg-emerald-500/10 border-emerald-500/25' },
  stretto: { titolo: 'Sì, ma intacchi il cuscinetto', Icona: AlertTriangle, colore: 'text-amber-400', riquadro: 'bg-amber-500/10 border-amber-500/25' },
  no: { titolo: 'No, il saldo andrebbe sotto zero', Icona: XCircle, colore: 'text-red-400', riquadro: 'bg-red-500/10 border-red-500/25' }
};
const fra = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); };
const data = n => fra(n).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
const giorniDaOggi = iso => { const [a, m, g] = iso.split('-').map(Number); const o = fra(0); return Math.round((Date.UTC(a, m - 1, g) - Date.UTC(o.getFullYear(), o.getMonth(), o.getDate())) / 86400000); };

export default function AcquistoModal({ serie, prevedi, cuscinetto, nomeConto, nascondiDati, onClose }) {
  const [testo, setTesto] = useState('');
  const [quando, setQuando] = useState(() => giornoISO(new Date()));
  const importo = leggiEuro(testo);
  const tra = quando ? giorniDaOggi(quando) : 0;
  const r = useMemo(() => valutaAcquisto({ serie, importo, tra, cuscinetto }), [serie, importo, tra, cuscinetto]);

  // La somma che porta al punto più basso: saldo di oggi + entrate − uscite − spesa
  const conto = useMemo(() => {
    if (!r) return null;
    const { saldoPartenza, voci } = prevedi(r.giornoMinimo);
    const parte = segno => voci.filter(v => v.totale * segno > 0);
    const nomi = elenco => elenco.map(v => v.nome.replace(' (stima)', '').toLowerCase().replace('pac', 'PAC')).join(', ');
    const entrate = parte(1).reduce((s, v) => s + v.totale, 0);
    return { oggi: saldoPartenza, entrate, uscite: r.senzaSpesa - saldoPartenza - entrate, nomiEntrate: nomi(parte(1)), nomiUscite: nomi(parte(-1)) };
  }, [r, prevedi]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fc = v => formatCurrency(v, nascondiDati);
  const e = r && ESITI[r.esito];

  return (
    <div className="!mt-0 fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4 animate-in fade-in" onClick={onClose}>
      <div
        className="bg-zinc-900 border border-zinc-800 w-full md:max-w-md max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 space-y-5 animate-in slide-in-from-bottom"
        onClick={ev => ev.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Me lo posso permettere?"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white">Me lo posso permettere?</h3>
            <p className="text-xs text-zinc-400 mt-0.5">{nomeConto}. È solo una prova: non registra nulla.</p>
          </div>
          <button type="button" onClick={onClose} className="p-2.5 -m-1 rounded-xl text-zinc-400 hover:bg-zinc-800" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
            <span className="block">Quanto costa (€)</span>
            <input
              type="text" inputMode="decimal" autoFocus value={testo} onChange={ev => setTesto(ev.target.value)} placeholder="1.200"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[11px] text-base text-white"
            />
          </label>
          <label className="text-xs text-zinc-400 space-y-1.5 min-w-0">
            <span className="block">Quando</span>
            <input
              type="date" value={quando} min={giornoISO(fra(0))} max={giornoISO(fra(MAX_ATTESA))} onChange={ev => setQuando(ev.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-[11px] text-base text-white"
            />
          </label>
        </div>

        {tra > MAX_ATTESA || tra < 0 ? (
          <p className="text-sm text-zinc-400">Scegli una data nei prossimi sei mesi: più avanti la previsione non è affidabile.</p>
        ) : !r ? (
          <p className="text-sm text-zinc-400">Scrivi un importo per vedere come cambia il saldo nei due mesi dopo la spesa.</p>
        ) : (
          <div className="space-y-4" aria-live="polite">
            <div className={`rounded-2xl border p-4 ${e.riquadro}`}>
              <p className={`text-base font-bold flex items-center gap-2 ${e.colore}`}><e.Icona className="w-5 h-5 shrink-0" /> {e.titolo}</p>
              {r.quando !== null && <p className="text-sm text-zinc-200 mt-1.5">Se aspetti fino al {data(r.quando)}, il cuscinetto resta intero.</p>}
              {r.quando === null && r.esito !== 'si' && <p className="text-sm text-zinc-200 mt-1.5">Con le entrate e le spese di oggi non basta aspettare sei mesi.</p>}
            </div>
            <dl className="text-sm divide-y divide-zinc-800/60">
              {[
                ['Oggi hai', conto.oggi],
                conto.entrate > 0 && [`Entrate fino al ${data(r.giornoMinimo)}`, conto.entrate, conto.nomiEntrate],
                conto.uscite < 0 && [`Uscite fino al ${data(r.giornoMinimo)}`, conto.uscite, conto.nomiUscite],
                ['Questa spesa', -importo],
                [`Punto più basso, ${data(r.giornoMinimo)}`, r.minimo, `cuscinetto da non toccare: ${fc(cuscinetto)}`, true]
              ].filter(Boolean).map(([nome, valore, nota, totale]) => (
                <div key={nome} className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className={totale ? 'font-semibold text-white' : 'text-zinc-300'}>
                    {nome}
                    {nota && <span className="block text-[11px] font-normal text-zinc-500 first-letter:uppercase">{nota}</span>}
                  </dt>
                  <dd className={`font-semibold tabular-nums whitespace-nowrap ${valore === conto.entrate ? 'text-emerald-400' : 'text-white'}`}>
                    {valore === conto.entrate && !nascondiDati ? '+' : ''}{fc(valore)}
                  </dd>
                </div>
              ))}
            </dl>
            {r.giaSotto && <p className="text-xs text-amber-300">In quel periodo saresti sotto il cuscinetto anche senza questa spesa.</p>}
          </div>
        )}
        <p className="text-[11px] text-zinc-500">Guarda i due mesi dopo la spesa. Tredicesima ed entrate occasionali non sono comprese. Più la data è lontana, meno è precisa.</p>
      </div>
    </div>
  );
}
