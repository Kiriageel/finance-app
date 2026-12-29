// Divisione del mutuo con il/la partner (sezione Mutuo del tab Conti), come nel foglio
// "Andamentale Rate Mutuo": quote del totale da restituire, rata mensile di ciascuno, residui,
// rate mancanti e data da cui chi resta paga la rata intera. Calcolo in utils/cointestato.js.
import React, { useEffect, useMemo, useState } from 'react';
import { Users, CalendarClock, Check, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { avanzaScadenza } from '../utils/date';
import { salvaImpostazione } from '../utils/impostazioni';
import { CHIAVE_DIVISIONE_MUTUO, leggiDivisioneMutuo, calcolaDivisioneMutuo } from '../utils/cointestato';

const meseAnno = d => (d ? d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : '—');
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function DivisioneMutuoCard({ mutuoConfig, nomePartnerSuggerito = '', nascondiDati, onCambia }) {
  const rataIntera = parseDecimal(mutuoConfig.rataAttuale, 567.5);
  const rateTotali = Math.round(parseDecimal(mutuoConfig.durataAnni, 30) * 12);

  // Valori proposti finché l'utente non attiva la divisione (non vengono salvati da soli)
  const proposta = useMemo(() => {
    const stipula = new Date(mutuoConfig.dataStipula || '2025-04-28');
    const prima = isNaN(stipula) ? null : avanzaScadenza(stipula, 'Mensile');
    // Metà esatta della rata (567,50 → 283,75): la somma delle due rate deve fare la rata del mutuo
    const meta = Math.round((rataIntera / 2) * 100) / 100;
    const totale = rataIntera * rateTotali;
    return {
      attiva: false,
      partner: nomePartnerSuggerito,
      quotaMia: String(Math.round(totale / 2 * 100) / 100),
      quotaPartner: String(Math.round(totale / 2 * 100) / 100),
      rataMia: String(meta),
      rataPartner: String(meta),
      dataPrimaRata: prima ? ymd(prima) : '',
      extraMia: '0',
      extraPartner: '0'
    };
  }, [mutuoConfig.dataStipula, rataIntera, rateTotali, nomePartnerSuggerito]);

  const [cfg, setCfg] = useState(() => {
    const salvata = leggiDivisioneMutuo();
    return Object.keys(salvata).length ? salvata : null;
  });
  const valori = cfg || proposta;

  // Salvataggio automatico a ogni modifica (anche sugli altri dispositivi): conferma visibile per 2 s
  const [salvato, setSalvato] = useState(0);
  useEffect(() => {
    if (!salvato) return undefined;
    const t = setTimeout(() => setSalvato(0), 2000);
    return () => clearTimeout(t);
  }, [salvato]);

  function aggiorna(campi) {
    const next = { ...valori, ...campi };
    setCfg(next);
    salvaImpostazione(CHIAVE_DIVISIONE_MUTUO, JSON.stringify(next));
    setSalvato(Date.now());
    onCambia?.(next);
  }

  const calcolo = useMemo(() => calcolaDivisioneMutuo({
    quotaMia: parseDecimal(valori.quotaMia),
    quotaPartner: parseDecimal(valori.quotaPartner),
    rataMia: parseDecimal(valori.rataMia),
    rataPartner: parseDecimal(valori.rataPartner),
    rataIntera,
    dataPrimaRata: valori.dataPrimaRata,
    extraMia: parseDecimal(valori.extraMia),
    extraPartner: parseDecimal(valori.extraPartner)
  }), [valori, rataIntera]);

  const partner = (valori.partner || '').trim() || 'Partner';

  if (!valori.attiva) {
    return (
      <div className="p-4 bg-zinc-950 rounded-2xl border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-white flex items-center gap-2"><Users className="w-4 h-4 text-pink-400" /> Mutuo cointestato?</p>
          <p className="text-xs text-zinc-400 mt-0.5">Dividi le rate con il/la partner, anche con quote diverse (es. chi ha anticipato più capitale).</p>
        </div>
        <button
          type="button"
          onClick={() => aggiorna({ attiva: true })}
          className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl px-4 py-2.5 text-sm shrink-0"
        >
          Dividi il mutuo
        </button>
      </div>
    );
  }

  const campo = (chiave, etichetta, props = {}) => (
    <label className="text-[11px] text-zinc-400 space-y-1">
      <span>{etichetta}</span>
      <input
        inputMode={props.type ? undefined : 'decimal'}
        value={valori[chiave] ?? ''}
        onChange={e => aggiorna({ [chiave]: e.target.value })}
        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white"
        {...props}
      />
    </label>
  );

  const totaleQuote = parseDecimal(valori.quotaMia) + parseDecimal(valori.quotaPartner);
  const totaleRate = rataIntera * rateTotali;
  const sommaRate = parseDecimal(valori.rataMia) + parseDecimal(valori.rataPartner);
  const rateNonTornano = Math.abs(sommaRate - rataIntera) >= 0.005;
  const meta = Math.round((rataIntera / 2) * 100) / 100;

  return (
    <div className="p-4 bg-zinc-950 rounded-2xl border border-zinc-800/80 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-white flex items-center gap-2"><Users className="w-4 h-4 text-pink-400" /> Divisione con {partner}</p>
        {salvato > 0 && (
          <span className="text-[11px] text-emerald-400 flex items-center gap-1 animate-in fade-in" role="status">
            <Check className="w-3.5 h-3.5" /> Salvato
          </span>
        )}
        <button
          type="button"
          onClick={() => { if (confirm('Disattivare la divisione del mutuo? I valori inseriti restano salvati.')) aggiorna({ attiva: false }); }}
          className="text-[11px] text-zinc-500 hover:text-red-400"
        >
          Disattiva
        </button>
      </div>

      {calcolo ? (
        <>
          <div>
            <div className="flex justify-between text-[11px] font-semibold mb-1">
              <span className="text-blue-400">Tu {calcolo.percMia.toFixed(1).replace('.', ',')}%</span>
              <span className="text-pink-400">{partner} {calcolo.percPartner.toFixed(1).replace('.', ',')}%</span>
            </div>
            <div className="h-2.5 rounded-full overflow-hidden flex bg-zinc-800">
              <div className="h-full bg-blue-500" style={{ width: `${calcolo.percMia}%` }} />
              <div className="h-full bg-pink-500" style={{ width: `${calcolo.percPartner}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              { chi: 'Tu', colore: 'text-blue-400', residuo: calcolo.residuoMio, pagato: calcolo.pagatoMio, rate: calcolo.rateResidueMie, fine: calcolo.fineMia },
              { chi: partner, colore: 'text-pink-400', residuo: calcolo.residuoPartner, pagato: calcolo.pagatoPartner, rate: calcolo.rateResiduePartner, fine: calcolo.finePartner }
            ].map(p => (
              <div key={p.chi} className="p-3 bg-zinc-900 rounded-2xl border border-zinc-800/80 space-y-0.5">
                <span className={`text-[11px] font-bold ${p.colore}`}>{p.chi}: da restituire</span>
                <p className="text-base font-extrabold text-white">{formatCurrency(p.residuo, nascondiDati)}</p>
                <p className="text-[11px] text-zinc-500">Pagato: {formatCurrency(p.pagato, nascondiDati)}</p>
                <p className="text-[11px] text-zinc-500">{p.rate} rate · fine {meseAnno(p.fine)}</p>
              </div>
            ))}
          </div>

          {calcolo.primaFinisce && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2">
              <CalendarClock className="w-4 h-4 shrink-0 mt-px" />
              <span>
                {calcolo.primaFinisce === 'partner'
                  ? `${partner} finisce la sua quota a ${meseAnno(calcolo.finePartner)}: da lì paghi tu la rata intera (${formatCurrency(rataIntera, nascondiDati)}).`
                  : `Finisci la tua quota a ${meseAnno(calcolo.fineMia)}: da lì ${partner} paga la rata intera (${formatCurrency(rataIntera, nascondiDati)}).`}
              </span>
            </div>
          )}
          <p className="text-[11px] text-zinc-500">
            {calcolo.ratePagate} rate pagate dal {new Date(valori.dataPrimaRata).toLocaleDateString('it-IT')}.
            {calcolo.prossimaRata && ` Prossima: ${calcolo.prossimaRata.data.toLocaleDateString('it-IT')} (tu ${formatCurrency(calcolo.prossimaRata.mia, nascondiDati)}, ${partner} ${formatCurrency(calcolo.prossimaRata.partner, nascondiDati)}).`}
          </p>
        </>
      ) : (
        <p className="text-xs text-red-400">Completa quote, rate e data della prima rata per vedere la divisione.</p>
      )}

      {rateNonTornano && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex flex-wrap items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-[12rem]">
            Le due rate sommano {formatCurrency(sommaRate, nascondiDati)}, ma la rata del mutuo è {formatCurrency(rataIntera, nascondiDati)}.
          </span>
          <button
            type="button"
            onClick={() => aggiorna({ rataMia: String(meta), rataPartner: String(Math.round((rataIntera - meta) * 100) / 100) })}
            className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-semibold rounded-lg px-2.5 py-1.5"
          >
            Usa {formatCurrency(meta)} a testa
          </button>
        </div>
      )}

      <details className="group">
        <summary className="text-[11px] text-zinc-400 font-semibold cursor-pointer select-none py-1">Modifica i dati della divisione</summary>
        <div className="grid grid-cols-2 gap-2 pt-2">
          {campo('partner', 'Nome partner', { type: 'text', placeholder: 'Nome' })}
          {campo('dataPrimaRata', 'Prima rata', { type: 'date' })}
          {campo('quotaMia', 'Tua quota (€)')}
          {campo('quotaPartner', `Quota ${partner} (€)`)}
          {campo('rataMia', 'Tua rata mensile (€)')}
          {campo('rataPartner', `Rata ${partner} (€)`)}
          {campo('extraMia', 'Tuoi versamenti extra (€)')}
          {campo('extraPartner', `Extra ${partner} (€)`)}
        </div>
        <p className="text-[11px] text-zinc-500 mt-2">
          Le quote sono la parte del totale da restituire (rate × numero di rate, interessi compresi) a carico di ciascuno.
          Totale delle quote: {formatCurrency(totaleQuote, nascondiDati)}; rate del mutuo: {formatCurrency(totaleRate, nascondiDati)}.
          Gli extra sono somme già versate in più sulla propria quota (es. rate anticipate).
          Ogni modifica si salva da sola ed è sincronizzata sugli altri dispositivi.
        </p>
      </details>
    </div>
  );
}
