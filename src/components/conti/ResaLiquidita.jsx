// Conti → Saldi: interessi ricevuti nell'anno e guadagno possibile sui soldi fermi (utils/resaLiquidita.js)
import { useMemo, useState } from 'react';
import { Percent } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { parseDecimal } from '../../utils/db';
import { salvaImpostazione } from '../../utils/impostazioni';
import { leggiConfigInteressi } from '../../utils/interessi';
import { useTassiBCE } from '../../utils/useTassiBCE';
import { CHIAVE_CUSCINETTO, cuscinettoSuggerito, resaLiquidita } from '../../utils/resaLiquidita';

const percento = v => `${Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

export function ResaLiquidita({ categorie, cointestati, conti, nascondiDati, transazioni }) {
  const [config] = useState(leggiConfigInteressi);
  // null = mai scelto: si usa il valore suggerito, senza salvarlo
  const [scelto, setScelto] = useState(() => {
    const v = localStorage.getItem(CHIAVE_CUSCINETTO);
    return v !== null && Number(v) >= 0 ? Number(v) : null;
  });
  const serveBCE = Object.values(config).some(v => v?.attivo && v.tipo !== 'fisso');
  const tassi = useTassiBCE(serveBCE);
  const suggerito = useMemo(() => cuscinettoSuggerito(transazioni), [transazioni]);
  const cuscinetto = scelto ?? suggerito;
  const resa = useMemo(
    () => resaLiquidita({ conti, config, cointestati, transazioni, categorie, tassi: tassi || [], cuscinetto }),
    [conti, config, cointestati, transazioni, categorie, tassi, cuscinetto]
  );
  if (!resa) return null;

  const fc = v => formatCurrency(v, nascondiDati);
  function salvaCuscinetto(testo) {
    if (!testo.trim()) return;
    const v = Math.max(0, parseDecimal(testo, cuscinetto));
    if (v === cuscinetto) return;
    setScelto(v);
    salvaImpostazione(CHIAVE_CUSCINETTO, String(v));
  }

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-base text-white flex items-center gap-2">
            <Percent className="w-5 h-5 text-emerald-400 shrink-0" /> Quanto rende la liquidità
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">Interessi ricevuti nel {new Date().getFullYear()}</p>
        </div>
        <span className="cifra text-lg font-bold text-emerald-400 whitespace-nowrap">{fc(resa.ricevutiAnno)}</span>
      </div>

      <ul className="text-xs divide-y divide-zinc-800/60">
        {resa.righe.map(r => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block text-zinc-200 font-semibold truncate">{r.nome}</span>
              <span className="block text-zinc-500">
                {!r.remunerato ? 'Senza interessi' : r.tasso === null ? (serveBCE && tassi === null ? 'Leggo il tasso…' : 'Tasso non disponibile') : `${percento(r.tasso)} lordo · circa ${fc(r.resaAnnua)} netti l'anno`}
              </span>
            </span>
            <span className={`tabular-nums font-semibold whitespace-nowrap ${r.ricevuti > 0 ? 'text-emerald-400' : 'text-zinc-500'}`}>{fc(r.ricevuti)}</span>
          </li>
        ))}
      </ul>

      {resa.altrove > 0 && (
        <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80 space-y-3">
          <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
            <span>
              Da lasciare sugli altri conti
              <span className="block text-zinc-500">{scelto === null ? 'Suggerito: circa un mese di spese' : `Un mese di spese: circa ${fc(suggerito)}`}</span>
            </span>
            <input
              key={cuscinetto}
              type="text"
              inputMode="decimal"
              defaultValue={String(cuscinetto).replace('.', ',')}
              onBlur={e => salvaCuscinetto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              aria-label="Euro da lasciare sugli altri conti"
              className="w-24 shrink-0 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-right text-white"
            />
          </label>
          <p className="text-xs text-zinc-300">
            {resa.fermi <= 0
              ? 'Sugli altri conti non c\'è più del necessario: niente da spostare.'
              : resa.guadagno === null
                ? `Hai ${fc(resa.fermi)} in più del necessario sui conti senza interessi.`
                : <>Spostando {fc(resa.fermi)} su {resa.migliore.nome} riceveresti circa <span className="text-emerald-400 font-semibold">{fc(resa.guadagno)}</span> netti in più all'anno.</>}
          </p>
        </div>
      )}
      <p className="text-[11px] text-zinc-500">
        Stima con il tasso di oggi. Prima di spostare soldi controlla le scadenze in arrivo e le condizioni della banca.
        {Object.keys(cointestati || {}).length > 0 && ' I conti cointestati sono esclusi.'}
      </p>
    </div>
  );
}
