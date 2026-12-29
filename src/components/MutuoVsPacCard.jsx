import React, { useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { importoMensile } from '../utils/date';
import { calcolaDivisioneMutuo } from '../utils/cointestato';
import { confrontoMutuoPac, valoreAttualeRate, ALIQUOTA_DETRAZIONE } from '../utils/mutuo';

const meseAnno = mesi => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + mesi);
  return d.toLocaleDateString('it-IT', { month: 'short', year: 'numeric' });
};
const anniMesi = m => {
  const a = Math.floor(m / 12);
  const r = m % 12;
  return [a ? `${a} ${a === 1 ? 'anno' : 'anni'}` : '', r ? `${r} ${r === 1 ? 'mese' : 'mesi'}` : ''].filter(Boolean).join(' e ') || '0 mesi';
};

/**
 * Conviene continuare il PAC o mettere la stessa cifra ogni mese sul mutuo?
 * Confronto a pari esborso fino alla fine del mutuo (della tua parte, se è diviso).
 */
export default function MutuoVsPacCard({ calcoloMutuo, mutuoConfig, divisioneMutuo, speseRicorrenti = [], quotaDetrazione = 100, nascondiDati }) {
  const pacReale = useMemo(() => Math.round(speseRicorrenti
    .filter(s => s.etf_collegato_id)
    .reduce((t, s) => t + Math.abs(importoMensile(s)), 0) * 100) / 100, [speseRicorrenti]);
  const [pac, setPac] = useState(null); // null = usa il PAC delle automazioni
  const [rendimento, setRendimento] = useState('6');
  const [conDetrazione, setConDetrazione] = useState(true);

  const tan = parseDecimal(mutuoConfig.tan, 2.83);

  // Debito da confrontare: il residuo del mutuo o, se diviso, il valore attuale delle tue rate residue
  const parte = useMemo(() => {
    if (divisioneMutuo?.attiva) {
      const rataMia = parseDecimal(divisioneMutuo.rataMia);
      const div = calcolaDivisioneMutuo({
        quotaMia: parseDecimal(divisioneMutuo.quotaMia),
        quotaPartner: parseDecimal(divisioneMutuo.quotaPartner),
        rataMia,
        rataPartner: parseDecimal(divisioneMutuo.rataPartner),
        rataIntera: parseDecimal(mutuoConfig.rataAttuale, 567.5),
        dataPrimaRata: divisioneMutuo.dataPrimaRata,
        extraMia: parseDecimal(divisioneMutuo.extraMia),
        extraPartner: parseDecimal(divisioneMutuo.extraPartner)
      });
      if (!div || !(div.rateResidueMie > 0)) return null;
      return { diviso: true, rata: rataMia, mesi: div.rateResidueMie, debito: valoreAttualeRate({ rata: rataMia, mesi: div.rateResidueMie, tan }) };
    }
    if (!calcoloMutuo) return null;
    return { diviso: false, rata: parseDecimal(mutuoConfig.rataAttuale, 567.5), mesi: calcoloMutuo.rateRimanentiAttuali, debito: calcoloMutuo.debitoResiduoOggi };
  }, [divisioneMutuo, calcoloMutuo, mutuoConfig.rataAttuale, tan]);

  const pacUsato = pac === null ? pacReale : parseDecimal(pac);
  const risultato = useMemo(() => parte && confrontoMutuoPac({
    ...parte,
    tan,
    pac: pacUsato,
    rendimento: parseDecimal(rendimento),
    detrazione: { attiva: conDetrazione, quota: quotaDetrazione, sullaParte: parte.diviso }
  }), [parte, tan, pacUsato, rendimento, conDetrazione, quotaDetrazione]);

  if (!parte) return null;
  const tanNetto = conDetrazione ? tan * (1 - ALIQUOTA_DETRAZIONE) : tan;

  return (
    <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-4 space-y-4">
      <div>
        <span className="text-xs font-bold text-white flex items-center gap-1.5">
          <Scale className="w-4 h-4 text-purple-400" /> PAC o mutuo?
        </span>
        <p className="text-[11px] text-zinc-500 mt-0.5">
          Continuare il PAC o mettere la stessa cifra ogni mese sul mutuo{parte.diviso ? ' (la tua parte)' : ''}: confronto a pari spesa fino all'ultima rata.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0">
          <span className="text-[11px] text-zinc-400 block mb-1 font-medium">PAC mensile (€){pac === null && pacReale > 0 ? ' · dalle automazioni' : ''}</span>
          <input
            type="text"
            inputMode="decimal"
            value={pac ?? String(pacReale || '')}
            onChange={e => setPac(e.target.value)}
            placeholder="es. 300"
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-purple-500"
          />
        </label>
        <label className="min-w-0">
          <span className="text-[11px] text-zinc-400 block mb-1 font-medium">Rendimento ETF atteso (% annuo)</span>
          <input
            type="text"
            inputMode="decimal"
            value={rendimento}
            onChange={e => setRendimento(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-purple-500"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[11px] text-zinc-400">
        <input type="checkbox" checked={conDetrazione} onChange={e => setConDetrazione(e.target.checked)} className="accent-purple-500 w-4 h-4" />
        Considera la detrazione 730 sugli interessi (anticipando ne recuperi meno)
      </label>

      {!risultato ? (
        <p className="text-xs text-zinc-500">Inserisci un PAC mensile per vedere il confronto.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { chiave: 'pac', titolo: 'Continui il PAC', s: risultato.pac, nota: `Mutuo finito a ${meseAnno(risultato.pac.meseFine || risultato.mesi)}` },
              { chiave: 'mutuo', titolo: 'PAC sul mutuo', s: risultato.mutuo, nota: `Mutuo finito a ${meseAnno(risultato.mutuo.meseFine || risultato.mesi)} (${anniMesi(risultato.mesiAnticipo)} prima), poi investi rata + PAC` }
            ].map(({ chiave, titolo, s, nota }) => (
              <div key={chiave} className={`p-3 rounded-2xl border ${risultato.conviene === chiave ? 'bg-purple-500/10 border-purple-500/40' : 'bg-zinc-900 border-zinc-800'}`}>
                <span className="text-[11px] font-bold text-zinc-400">{titolo}</span>
                <p className="text-lg font-black text-white mt-0.5">{formatCurrency(s.netto, nascondiDati)}</p>
                <p className="text-[11px] text-zinc-500">investiti a {meseAnno(risultato.mesi)}, al netto delle tasse</p>
                <p className="text-[11px] text-zinc-400 mt-1.5">Interessi alla banca: {formatCurrency(s.interessi, nascondiDati)}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">{nota}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-zinc-300">
            {risultato.conviene === 'pari'
              ? 'Con questo rendimento le due scelte si equivalgono.'
              : <>Con un rendimento del {parseDecimal(rendimento)}% conviene <strong className="text-purple-300">{risultato.conviene === 'pac' ? 'continuare il PAC' : 'mettere il PAC sul mutuo'}</strong>: {formatCurrency(Math.abs(risultato.differenza), nascondiDati)} in più a {meseAnno(risultato.mesi)}.</>}
          </p>
          {risultato.pareggio !== null && (
            <p className="text-[11px] text-zinc-400">
              Punto di pareggio: il PAC conviene se l'ETF rende in media più del <strong className="text-white">{risultato.pareggio.toFixed(2).replace('.', ',')}%</strong> l'anno.
              Anticipare il mutuo invece "rende" un {tanNetto.toFixed(2).replace('.', ',')}% certo{conDetrazione ? ' (il TAN al netto della detrazione)' : ''}.
            </p>
          )}
          <p className="text-[11px] text-zinc-500">
            Stima: il rendimento degli ETF non è garantito e varia di anno in anno, mentre anticipare il mutuo è un risparmio certo e riduce il rischio.
            {parte.diviso && ' Con il mutuo diviso il calcolo usa le tue rate e il valore attuale della tua parte.'} Non è consulenza finanziaria.
          </p>
        </>
      )}
    </div>
  );
}
