// Fondo pensione: quando si può prelevare e quanto resta netto (Portafoglio → Pensione).
// Calcoli e regole in utils/prelieviFondo.js. Sono stime informative, non consulenza.
import React, { useMemo, useState, useEffect } from 'react';
import { CalendarClock, Info } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { scenariPrelievo, versamentoAnnuoDaCedolini, REGOLE } from '../utils/prelieviFondo';

const oggiISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dataIT = (iso, conGiorno = false) => {
  const [a, m, g] = String(iso).split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', conGiorno ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' });
};
const perc = (n) => `${String(n).replace('.', ',')}%`;

export default function PrelieviFondoCard({ config, stato, versamenti, nascondiDati, onCambiaRendimento, onApriDati }) {
  const oggi = oggiISO();
  const [rendimento, setRendimento] = useState(String(config.rendimento_atteso).replace('.', ','));
  useEffect(() => { setRendimento(String(config.rendimento_atteso).replace('.', ',')); }, [config.rendimento_atteso]);

  const versamentoAnnuo = useMemo(() => versamentoAnnuoDaCedolini(versamenti), [versamenti]);
  const risultato = useMemo(() => {
    if (!stato) return null;
    return scenariPrelievo(
      { montante: stato.stima.valore, imponibile: stato.stima.versato },
      {
        nascita: config.nascita,
        iscrizione: config.iscrizione,
        etaPensione: config.eta_pensione,
        rendimento: config.rendimento_atteso,
        versamentoAnnuo: versamentoAnnuo || 0,
        oggi
      }
    );
  }, [stato, config.nascita, config.iscrizione, config.eta_pensione, config.rendimento_atteso, versamentoAnnuo, oggi]);

  const euro = (v) => formatCurrency(v, nascondiDati);

  function confermaRendimento() {
    const r = Math.min(10, Math.max(-5, parseDecimal(rendimento, config.rendimento_atteso)));
    if (r !== config.rendimento_atteso) onCambiaRendimento(Math.round(r * 10) / 10);
    else setRendimento(String(config.rendimento_atteso).replace('.', ','));
  }

  if (!config.nascita || !config.iscrizione || !stato) {
    return (
      <div className="p-5 rounded-3xl bg-zinc-900 border border-white/5">
        <p className="text-sm font-bold flex items-center gap-1.5"><CalendarClock className="w-4 h-4" /> Quando e quanto puoi prelevare</p>
        <p className="text-xs text-zinc-400 mt-2">
          {stato ? 'Inserisci data di nascita e data di prima iscrizione al fondo' : 'Inserisci prima il valore della posizione e le date di nascita e di iscrizione'} per
          vedere da quando puoi chiedere anticipi, quanto ti resterebbe netto e quanto cambia aspettando.
        </p>
        <button type="button" onClick={onApriDati} className="mt-3 px-4 py-2 rounded-full bg-lavanda text-inchiostro text-xs font-bold">Inserisci i dati</button>
      </div>
    );
  }
  if (!risultato) return null;
  const { tappe, anniOggi, aliquotaOggi, scenari, aliquote } = risultato;

  const eventi = [
    { data: tappe.anticipi, testo: `${REGOLE.anniPerAnticipi} anni di iscrizione: anticipi per prima casa (${REGOLE.percAnticipoCasa}%) e ulteriori esigenze (${REGOLE.percAnticipoAltro}%)` },
    { data: tappe.inizioRiduzione, testo: 'L\'aliquota sulle prestazioni inizia a scendere sotto il 15%' },
    { data: tappe.aliquotaMinima, testo: `Aliquota minima del ${REGOLE.aliquotaMinima}% (35 anni di iscrizione)` },
    { data: tappe.rita, testo: 'Da qui è possibile la RITA (rendita anticipata), se hai smesso di lavorare e hai 20 anni di contributi' },
    { data: tappe.pensione, testo: `Pensione di vecchiaia (${config.eta_pensione} anni): ${tappe.anniAllaPensione} anni di iscrizione, aliquota ${perc(tappe.aliquotaAllaPensione)}` }
  ].filter(e => e.data <= tappe.pensione).sort((a, b) => a.data.localeCompare(b.data));

  return (
    <div className="p-5 rounded-3xl bg-zinc-900 border border-white/5 space-y-5">
      <div>
        <p className="text-sm font-bold flex items-center gap-1.5"><CalendarClock className="w-4 h-4" /> Quando e quanto puoi prelevare</p>
        <p className="text-xs text-zinc-400 mt-1">
          Oggi: {anniOggi} {anniOggi === 1 ? 'anno' : 'anni'} di iscrizione · aliquota agevolata {perc(aliquotaOggi)} · anticipi liberi e riscatto volontario {perc(REGOLE.aliquotaOrdinaria)}
        </p>
      </div>

      {/* LINEA DEL TEMPO */}
      <ol className="relative border-l border-white/10 ml-1.5 space-y-3">
        {eventi.map(e => {
          const passato = e.data <= oggi;
          return (
            <li key={e.data + e.testo} className="pl-4 relative">
              <span className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ${passato ? 'bg-emerald-400' : 'bg-lavanda'}`} />
              <p className="text-xs font-bold capitalize">{dataIT(e.data)}{passato ? ' · già possibile' : ''}</p>
              <p className="text-[11px] text-zinc-400">{e.testo}</p>
            </li>
          );
        })}
      </ol>

      {/* SCENARI */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-300">Quanto ti resterebbe</p>
        {scenari.map(s => (
          <div key={s.id} className="p-3 rounded-2xl bg-zinc-950/60">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{s.titolo}</p>
                <p className="text-[11px] text-zinc-500 capitalize">{s.data <= oggi ? 'oggi' : dataIT(s.data)}{s.montante ? ` · posizione stimata ${euro(s.montante)}` : ''}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="cifra text-base font-extrabold text-emerald-400">{euro(s.netto)}</p>
                <p className="text-[10px] text-zinc-500">netto</p>
              </div>
            </div>
            <p className="text-[11px] text-zinc-400 mt-1.5">
              Lordo {euro(s.lordo)} − tasse {euro(s.tasse)} ({perc(s.aliquota)} sulla parte tassabile)
              {s.nettoTotale ? ` · tutta la posizione, fra capitale e rendita: ${euro(s.nettoTotale)} netti` : ''}
            </p>
            <p className="text-[10px] text-zinc-500 mt-1">{s.nota}</p>
          </div>
        ))}
      </div>

      {/* ALIQUOTA NEL TEMPO */}
      <div>
        <p className="text-xs font-semibold text-zinc-300">Aspettando paghi meno: netto su 10.000 € tassabili</p>
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[{ anni: '—', data: null, aliquota: REGOLE.aliquotaOrdinaria, nettoSu10000: 10000 * (1 - REGOLE.aliquotaOrdinaria / 100), etichetta: 'Anticipo libero / riscatto' },
            ...aliquote.filter((x, i, arr) => i === 0 || x.aliquota === 12 || i === arr.length - 1)
              .map((x, i) => ({ ...x, etichetta: `${i === 0 ? 'Oggi' : dataIT(x.data)} · ${x.anni} anni` }))
          ].map(x => (
            <div key={x.etichetta} className="p-2.5 rounded-2xl bg-zinc-950/60">
              <p className="text-[10px] text-zinc-500 capitalize">{x.etichetta}</p>
              <p className="cifra text-sm font-bold mt-0.5">{formatCurrency(x.nettoSu10000)}</p>
              <p className="text-[10px] text-zinc-400">aliquota {perc(x.aliquota)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* IPOTESI */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-zinc-400">
        <label className="flex items-center gap-1.5">
          Rendimento annuo netto ipotizzato
          <input
            value={rendimento}
            onChange={e => setRendimento(e.target.value)}
            onBlur={confermaRendimento}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            inputMode="decimal"
            className="w-14 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-zinc-100 text-right"
          />%
        </label>
        <span>
          Versamenti futuri: {versamentoAnnuo ? `${euro(versamentoAnnuo)} l'anno (ultimi cedolini)` : 'non considerati (servono almeno 6 mesi di cedolini)'}
        </span>
      </div>

      <p className="text-[11px] text-zinc-500 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
        Stime informative, non consulenza finanziaria. Regole del D.Lgs. 252/2005 aggiornate alla Legge di Bilancio 2026 (verificate il {dataIT(REGOLE.verificate_il, true)}):
        possono cambiare, e il tuo fondo può avere condizioni proprie. I rendimenti sono già tassati dal fondo; si tassano solo TFR e contributi dedotti.
        Importi futuri in euro di allora, senza inflazione.
      </p>
    </div>
  );
}
