// Effetto di un versamento straordinario di capitale sulla divisione del mutuo (dentro il calcolatore
// di rimborso anticipato del tab Conti): chi versa, residui prima/dopo, rate, fine e costo totale.
// Calcolo in utils/cointestato.js (simulaVersamentoCapitale): nessuna scrittura.
import React, { useMemo } from 'react';
import { Users, AlertTriangle, ArrowRight } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { simulaVersamentoCapitale } from '../utils/cointestato';

const meseAnno = d => (d ? d.toLocaleDateString('it-IT', { month: 'short', year: 'numeric' }) : '—');

export default function VersamentoCapitaleDivisione({
  divisione, rataIntera, importo, opzione, interessiRisparmiati, rataNuova, chiVersa, onChiVersa, nascondiDati
}) {
  const partner = (divisione.partner || '').trim() || 'Partner';

  const sim = useMemo(() => simulaVersamentoCapitale({
    base: {
      quotaMia: parseDecimal(divisione.quotaMia),
      quotaPartner: parseDecimal(divisione.quotaPartner),
      rataMia: parseDecimal(divisione.rataMia),
      rataPartner: parseDecimal(divisione.rataPartner),
      rataIntera,
      dataPrimaRata: divisione.dataPrimaRata,
      extraMia: parseDecimal(divisione.extraMia),
      extraPartner: parseDecimal(divisione.extraPartner)
    },
    chiVersa,
    importo,
    interessiRisparmiati,
    opzione,
    rataNuova
  }), [divisione, rataIntera, importo, interessiRisparmiati, opzione, rataNuova, chiVersa]);

  if (!sim) return null;
  const { prima, dopo, costoTotale } = sim;
  const nomeVersa = chiVersa === 'mia' ? 'Tu' : partner;

  const persone = [
    {
      chi: 'Tu', colore: 'text-blue-400',
      residuo: [prima.residuoMio, dopo.residuoMio],
      rate: [prima.rateResidueMie, dopo.rateResidueMie],
      fine: [prima.fineMia, dopo.fineMia],
      rata: dopo.prossimaRata?.mia,
      costo: [costoTotale.prima.mia, costoTotale.dopo.mia]
    },
    {
      chi: partner, colore: 'text-pink-400',
      residuo: [prima.residuoPartner, dopo.residuoPartner],
      rate: [prima.rateResiduePartner, dopo.rateResiduePartner],
      fine: [prima.finePartner, dopo.finePartner],
      rata: dopo.prossimaRata?.partner,
      costo: [costoTotale.prima.partner, costoTotale.dopo.partner]
    }
  ];
  const totPrima = prima.residuoMio + prima.residuoPartner;
  const totDopo = dopo.residuoMio + dopo.residuoPartner;
  const perc = (a, t) => (t > 0 ? (a / t) * 100 : 0);

  return (
    <div className="pt-3 border-t border-zinc-800/80 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-white flex items-center gap-1.5">
          <Users className="w-4 h-4 text-pink-400" /> Chi versa il capitale?
        </span>
        <div className="grid grid-cols-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          {[['mia', 'Tu'], ['partner', partner]].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => onChiVersa(val)}
              className={`px-3 py-1.5 rounded-lg transition truncate ${chiVersa === val ? (val === 'mia' ? 'bg-blue-600 text-white' : 'bg-pink-600 text-white') : 'text-zinc-400 hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quota del debito residuo prima → dopo */}
      <div className="space-y-1.5">
        {[['Oggi', prima.residuoMio, totPrima], ['Dopo il versamento', dopo.residuoMio, totDopo]].map(([etichetta, mio, tot]) => (
          <div key={etichetta}>
            <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
              <span>{etichetta}: <span className="text-blue-400 font-semibold">tu {perc(mio, tot).toFixed(0)}%</span></span>
              <span><span className="text-pink-400 font-semibold">{partner} {perc(tot - mio, tot).toFixed(0)}%</span> · residuo {formatCurrency(tot, nascondiDati)}</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden flex bg-zinc-800">
              <div className="h-full bg-blue-500" style={{ width: `${perc(mio, tot)}%` }} />
              <div className="h-full bg-pink-500" style={{ width: `${perc(tot - mio, tot)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        {persone.map(p => (
          <div key={p.chi} className="p-3 bg-zinc-900 rounded-2xl border border-zinc-800/80 space-y-1.5">
            <span className={`text-[10px] uppercase font-bold ${p.colore}`}>{p.chi}</span>
            <Riga etichetta="Da restituire" prima={formatCurrency(p.residuo[0], nascondiDati)} dopo={formatCurrency(p.residuo[1], nascondiDati)} />
            <Riga etichetta="Rate mancanti" prima={p.rate[0]} dopo={p.rate[1]} />
            <Riga etichetta="Fine" prima={meseAnno(p.fine[0])} dopo={meseAnno(p.fine[1])} />
            <Riga etichetta="Costo totale mutuo" prima={formatCurrency(p.costo[0], nascondiDati)} dopo={formatCurrency(p.costo[1], nascondiDati)} />
            {p.rata !== undefined && (
              <p className="text-[10px] text-zinc-500">Prossima rata: <span className="text-zinc-300 font-semibold">{formatCurrency(p.rata, nascondiDati)}</span></p>
            )}
          </div>
        ))}
      </div>

      {sim.eccedenza > 0 && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
          <span>
            Il versamento supera la quota residua di {chiVersa === 'mia' ? 'te' : partner}: {formatCurrency(sim.eccedenza, nascondiDati)} vanno
            a ridurre la quota di {chiVersa === 'mia' ? partner : 'te'} (di fatto un prestito da concordare).
          </span>
        </div>
      )}

      <p className="text-[10px] text-zinc-500">
        Chi versa ({nomeVersa}) riduce la propria quota di {formatCurrency(sim.importo, nascondiDati)} più gli interessi che quel
        versamento fa risparmiare alla banca ({formatCurrency(sim.interessiRisparmiati, nascondiDati)}); la quota dell'altro non cambia.
        {opzione === 'rata'
          ? ' Con "Riduci rata" l\'altro continua a pagare la propria rata e lo sconto sulla rata va a chi ha versato.'
          : ' Con "Riduci anni" le rate restano uguali: chi finisce prima lascia all\'altro la rata intera.'}
        {' '}Il costo totale comprende quanto già pagato, il versamento e il residuo.
      </p>
    </div>
  );
}

function Riga({ etichetta, prima, dopo }) {
  const uguale = String(prima) === String(dopo);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-zinc-500">{etichetta}</span>
      <span className="flex items-center gap-1 tabular-nums text-right">
        {!uguale && <><span className="text-zinc-500 line-through decoration-zinc-600">{prima}</span><ArrowRight className="w-3 h-3 text-zinc-600 shrink-0" /></>}
        <span className={`font-semibold ${uguale ? 'text-zinc-300' : 'text-emerald-300'}`}>{dopo}</span>
      </span>
    </div>
  );
}
