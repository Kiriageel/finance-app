// Home → Ancora spendibile: disponibilità del mese, righello dei giorni, cuscinetto, risparmio, ultimi 7 giorni
import { useMemo } from 'react';
import { PiggyBank, Calendar, Shield, Clock } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { stimaSpendibile, spesaSettimanale, mesiCuscinetto, spesaPerGiorno } from '../../utils/cruscotto';
import { coloreCategoria } from '../../utils/aspetto';
import Importo from '../Importo';
import { RighelloMese } from '../dashboard/GraficiHome';

export function AncoraSpendibile({
  liquiditaLibera, mappaCat, nascondiDati, ricAnalisi, riepilogoMese, saldoConti, segno,
  speseInScadenza, speseRimanentiMese, transazioni, txAnalisi
}) {
  // "Ancora spendibile" e quota giornaliera (modello e soglie in utils/cruscotto.js, testati)
  const stimaBudgetOperativo = useMemo(() => stimaSpendibile({
    transazioni: txAnalisi,
    ricorrenti: ricAnalisi || [],
    liquiditaLibera,
    stipendioBase: parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 0,
    oggi: new Date()
  }), [txAnalisi, ricAnalisi, liquiditaLibera]);

  // Spesa degli ultimi 7 giorni contro i 7 precedenti
  const digestSettimanale = useMemo(() => spesaSettimanale(txAnalisi, new Date()), [txAnalisi]);

  // Mesi coperti dalla liquidità (cuscinetto)
  const mesiFondoEmergenza = useMemo(() => mesiCuscinetto(saldoConti, stimaBudgetOperativo), [saldoConti, stimaBudgetOperativo]);

  // Righello del mese: spesa di ogni giorno (alla tua quota) e scadenze dei prossimi giorni
  const righello = useMemo(() => {
    const oggi = new Date();
    const spesaGiorni = spesaPerGiorno(txAnalisi, oggi);
    const giorniMese = spesaGiorni.length;
    const scadenze = {};
    for (const s of speseInScadenza) {
      const g = oggi.getDate() + s.diffDays;
      if (s.diffDays < 0 || g > giorniMese || scadenze[g]) continue;
      scadenze[g] = s.irregolare ? '#D08CF7' : String(s.id).startsWith('bolletta-') ? '#FFB06B'
        : coloreCategoria(mappaCat[s.categoria_id]) || '#ABA9FF';
    }
    return { spesaGiorni, giorniMese, oggi: oggi.getDate(), scadenze };
  }, [txAnalisi, speseInScadenza, mappaCat]);

  return (
    <>
      <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl p-5">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-zinc-400">Ancora spendibile</p>
            <Importo valore={stimaBudgetOperativo.budgetResiduoMese} nascosto={nascondiDati} className={`cifra block text-[28px] leading-none font-medium mt-2 whitespace-nowrap ${stimaBudgetOperativo.isSurplus ? '' : 'text-red-400'}`} />
          </div>
          {speseRimanentiMese > 0 && (
            <div className="text-right min-w-0" title="Liquidità meno le spese fisse ancora da pagare questo mese">
              <p className="text-[13px] text-zinc-400">Liquidità libera</p>
              <Importo valore={liquiditaLibera} nascosto={nascondiDati} className="cifra block text-[15px] font-medium mt-1 whitespace-nowrap" />
            </div>
          )}
        </div>

        <RighelloMese
          spesaGiorni={righello.spesaGiorni}
          oggi={righello.oggi}
          giorniMese={righello.giorniMese}
          scadenze={righello.scadenze}
          nascosto={nascondiDati}
        />
        <div className="relative h-4 text-[11px] text-zinc-500 mt-1.5">
          <span className="absolute left-0">1</span>
          {/* "oggi" sotto la sua tacca, senza uscire dai bordi della card */}
          <span
            className="absolute text-blue-400 whitespace-nowrap -translate-x-1/2"
            style={{ left: `clamp(2rem, ${((righello.oggi - 0.5) / righello.giorniMese) * 100}%, calc(100% - 2.5rem))` }}
          >
            oggi, {righello.oggi}
          </span>
          <span className="absolute right-0">{righello.giorniMese}</span>
        </div>

        <div className="mt-4 pt-2 border-t border-white/[0.08] text-[13px] text-zinc-400">
          <div className="flex items-center justify-between gap-2 min-h-9" title={`Disponibilità residua mese: ${formatCurrency(stimaBudgetOperativo.budgetResiduoMese, nascondiDati)}`}>
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-blue-400/15 text-blue-400"><Calendar className="w-3.5 h-3.5" /></span>
              <span className="truncate">{stimaBudgetOperativo.isSurplus ? `Al giorno, per ${stimaBudgetOperativo.giorniRimanenti} giorni` : `Budget esaurito, ${stimaBudgetOperativo.giorniRimanenti} giorni alla fine`}</span>
            </span>
            {stimaBudgetOperativo.isSurplus && <strong className="font-medium text-zinc-100 whitespace-nowrap">{formatCurrency(stimaBudgetOperativo.budgetGiornaliero, nascondiDati)}</strong>}
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9" title="Copertura spese impreviste in assenza di entrate">
            <span className="flex items-center gap-2.5">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-emerald-400/15 text-emerald-400"><Shield className="w-3.5 h-3.5" /></span>
              Cuscinetto
            </span>
            <strong className="font-medium text-zinc-100 whitespace-nowrap">{mesiFondoEmergenza.toFixed(1).replace('.', ',')} mesi</strong>
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9">
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-teal-400/15 text-teal-400"><PiggyBank className="w-3.5 h-3.5" /></span>
              <span className="truncate">Risparmio del mese</span>
            </span>
            <span className="whitespace-nowrap">
              <strong className={`font-medium ${riepilogoMese.risparmio >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {segno(riepilogoMese.risparmio)}{formatCurrency(riepilogoMese.risparmio, nascondiDati)}
              </strong>
              {/* la percentuale ha senso solo con entrate vere: prima dello stipendio sarebbe enorme */}
              {riepilogoMese.savingRate !== null && Math.abs(riepilogoMese.savingRate) <= 100 && <span className="text-xs text-zinc-500"> · {riepilogoMese.savingRate.toFixed(0)}%</span>}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 min-h-9">
            <span className="flex items-center gap-2.5">
              <span className="w-[26px] h-[26px] rounded-lg flex items-center justify-center shrink-0 bg-orange-400/15 text-orange-400"><Clock className="w-3.5 h-3.5" /></span>
              Ultimi 7 giorni
            </span>
            <span className="whitespace-nowrap">
              <strong className="font-medium text-zinc-100">{formatCurrency(digestSettimanale.spesa7gg, nascondiDati)}</strong>
              {digestSettimanale.deltaPerc !== null && (
                <span className={`text-xs ${digestSettimanale.deltaPerc <= 0 ? 'text-emerald-400' : 'text-amber-400'}`}> {digestSettimanale.deltaPerc > 0 ? '+' : ''}{digestSettimanale.deltaPerc.toFixed(0)}% vs 7 gg prima</span>
              )}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
