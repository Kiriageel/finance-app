// Analisi → Abbonamenti: costo annuo delle spese fisse, rincari e addebiti mensili non registrati (utils/abbonamenti.js)
import { useMemo, useState } from 'react';
import { Repeat, SearchCheck, TrendingUp } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { salvaImpostazione } from '../../utils/impostazioni';
import { abbonamentiNascosti, CHIAVE_ABBONAMENTI_IGNORATI, leggiIgnorati, speseFisse } from '../../utils/abbonamenti';
import BadgeCategoria from '../BadgeCategoria';

const meseAnno = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

function Voce({ voce, categoria, dettaglio, fc, nascondiDati, azione }) {
  return (
    <li className="py-3 flex items-start gap-3">
      <BadgeCategoria categoria={categoria || { nome: voce.nome }} dimensione="piccolo" />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold text-zinc-100 truncate">{voce.nome}</span>
          <span className="text-sm font-semibold text-white tabular-nums whitespace-nowrap">{fc(voce.annuo)}</span>
        </div>
        <p className="text-xs text-zinc-500">{dettaglio}</p>
        {voce.rincaro && (
          <p className="text-xs text-amber-400 flex items-center gap-1 mt-0.5">
            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            {nascondiDati ? 'Aumentato' : `Da ${fc(voce.rincaro.da)} a ${fc(voce.rincaro.a)} (+${String(voce.rincaro.perc).replace('.', ',')}%)`} rispetto a {meseAnno(voce.rincaro.dal)}
          </p>
        )}
        {azione}
      </div>
    </li>
  );
}

export function VistaAbbonamenti({ mappaCat, nascondiDati, speseRicorrenti, transazioni }) {
  const [ignorati, setIgnorati] = useState(leggiIgnorati);
  const fisse = useMemo(() => speseFisse({ ricorrenti: speseRicorrenti, transazioni }), [speseRicorrenti, transazioni]);
  const nascosti = useMemo(() => abbonamentiNascosti({ transazioni, ricorrenti: speseRicorrenti, ignorati }), [transazioni, speseRicorrenti, ignorati]);
  const fc = v => formatCurrency(v, nascondiDati);
  const annuo = fisse.reduce((s, f) => s + f.annuo, 0);

  function cambiaIgnorati(next) {
    setIgnorati(next);
    salvaImpostazione(CHIAVE_ABBONAMENTI_IGNORATI, JSON.stringify(next));
  }

  return (
    <div className="space-y-6">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 shadow-xl">
        <h3 className="font-bold text-base text-white flex items-center gap-2">
          <Repeat className="w-5 h-5 text-blue-400 shrink-0" /> Abbonamenti e spese fisse
        </h3>
        {fisse.length === 0 ? (
          <p className="text-sm text-zinc-400 mt-3">Non hai ancora spese fisse. Aggiungile in Altro → Spese fisse, abbonamenti e PAC.</p>
        ) : (
          <>
            <p className="cifra text-3xl font-bold text-white mt-3">{fc(annuo)}</p>
            <p className="text-xs text-zinc-400 mt-1">all'anno, circa {fc(annuo / 12)} al mese</p>
            <ul className="mt-3 divide-y divide-zinc-800/60">
              {fisse.map(f => (
                <Voce key={f.id} voce={f} categoria={mappaCat[f.categoria_id]} fc={fc} nascondiDati={nascondiDati} dettaglio={`${fc(f.importo)} · ${f.frequenza.toLowerCase()}`} />
              ))}
            </ul>
            <p className="text-[11px] text-zinc-500 mt-2">Importi all'anno. PAC, giroconti e versamenti agli obiettivi non sono compresi: sono risparmio.</p>
          </>
        )}
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 shadow-xl">
        <h3 className="font-bold text-base text-white flex items-center gap-2">
          <SearchCheck className="w-5 h-5 text-amber-400 shrink-0" /> Si ripetono ogni mese
        </h3>
        <p className="text-xs text-zinc-400 mt-1">Pagamenti regolari che non sono tra le tue spese fisse.</p>
        {nascosti.length === 0 ? (
          <p className="text-sm text-zinc-400 mt-3">Nessuno: è tutto registrato.</p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-800/60">
            {nascosti.map(a => (
              <Voce
                key={a.chiave} voce={a} categoria={mappaCat[a.categoria_id]} fc={fc} nascondiDati={nascondiDati}
                dettaglio={`${fc(a.importo)} al mese · ${a.volte} volte nell'ultimo anno`}
                azione={(
                  <button type="button" onClick={() => cambiaIgnorati([...ignorati, a.chiave])} className="min-h-[40px] pr-3 text-xs font-semibold text-blue-400 hover:text-blue-300">
                    Non è un abbonamento
                  </button>
                )}
              />
            ))}
          </ul>
        )}
        {ignorati.length > 0 && (
          <button type="button" onClick={() => cambiaIgnorati([])} className="min-h-[40px] text-xs text-zinc-400 hover:text-zinc-200">
            Mostra di nuovo quelli nascosti ({ignorati.length})
          </button>
        )}
        {nascosti.length > 0 && (
          <p className="text-[11px] text-zinc-500 mt-2">Se ne aggiungi uno alle spese fisse, l'app lo registrerà da sola: da quel momento non inserirlo più a mano.</p>
        )}
      </div>
    </div>
  );
}
