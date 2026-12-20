// Fondo pensione: proiezione ("finora", "se continui così", "alla pensione") e prelievi possibili
// (Portafoglio → Pensione). Calcoli e regole in utils/prelieviFondo.js. Stime informative, non consulenza.
import React, { useMemo, useState, useEffect } from 'react';
import { CalendarClock, TrendingUp, Info } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import {
  scenariPrelievo, versamentoAnnuoDaCedolini, proiezioneLeggibile, rendimentoStorico,
  REGOLE, INFLAZIONE_IPOTIZZATA
} from '../utils/prelieviFondo';
import { rendimentiComparto, coefficienteRendita, ultimoEstratto } from '../utils/estrattoFondo';

const oggiISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dataIT = (iso, conGiorno = false) => {
  const [a, m, g] = String(iso).split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', conGiorno ? { day: 'numeric', month: 'short', year: 'numeric' } : { month: 'short', year: 'numeric' });
};
const perc = (n) => `${String(n).replace('.', ',')}%`;
const anniMesi = (dal, al) => {
  const [a1, m1] = dal.split('-').map(Number);
  const [a2, m2] = al.split('-').map(Number);
  const mesi = Math.max(0, (a2 - a1) * 12 + (m2 - m1));
  const a = Math.floor(mesi / 12);
  const m = mesi % 12;
  return [a ? `${a} ${a === 1 ? 'anno' : 'anni'}` : '', m ? `${m} ${m === 1 ? 'mese' : 'mesi'}` : ''].filter(Boolean).join(' e ') || 'meno di un mese';
};

export default function PrelieviFondoCard({ config, stato, versamenti, nascondiDati, onCambiaRendimento, onApriDati }) {
  const oggi = oggiISO();
  const euro = (v) => formatCurrency(v, nascondiDati);

  const storico = useMemo(() => (stato && config.iscrizione ? rendimentoStorico({
    iscrizione: config.iscrizione,
    dataFotografia: stato.fotografia.data,
    versato: stato.versatoUfficiale,
    rendimento: stato.rendimento
  }) : null), [stato, config.iscrizione]);
  const rendimento = config.rendimento_atteso ?? storico ?? 2;
  // Dati ufficiali dell'ultimo estratto conto importato (rendimenti del comparto, proiezione COVIP)
  const comparto = useMemo(() => rendimentiComparto(config), [config]);
  const coefficiente = useMemo(() => coefficienteRendita(config), [config]);
  const estratto = useMemo(() => ultimoEstratto(config), [config]);

  const [testoRendimento, setTestoRendimento] = useState(String(rendimento).replace('.', ','));
  useEffect(() => { setTestoRendimento(String(rendimento).replace('.', ',')); }, [rendimento]);

  const versamentoAnnuo = useMemo(() => versamentoAnnuoDaCedolini(versamenti), [versamenti]);
  const dati = useMemo(() => ({
    nascita: config.nascita,
    iscrizione: config.iscrizione,
    etaPensione: config.eta_pensione,
    rendimento,
    versamentoAnnuo: versamentoAnnuo || 0,
    coefficienteRendita: coefficiente,
    oggi
  }), [config.nascita, config.iscrizione, config.eta_pensione, rendimento, versamentoAnnuo, coefficiente, oggi]);
  const posizione = useMemo(() => (stato ? { montante: stato.stima.valore, imponibile: stato.stima.versato } : null), [stato]);
  const risultato = useMemo(() => (posizione ? scenariPrelievo(posizione, dati) : null), [posizione, dati]);
  const futuro = useMemo(() => (posizione ? proiezioneLeggibile(posizione, dati) : null), [posizione, dati]);

  function scegliRendimento(r) {
    const v = Math.round(Math.min(10, Math.max(-5, r)) * 10) / 10;
    // Scegliere il rendimento storico torna al comportamento predefinito (segue i nuovi valori ufficiali)
    onCambiaRendimento(storico !== null && v === storico ? null : v);
  }

  if (!config.nascita || !config.iscrizione || !stato) {
    return (
      <div className="p-5 rounded-3xl bg-zinc-900 border border-white/5">
        <p className="text-sm font-bold flex items-center gap-1.5"><TrendingUp className="w-4 h-4" /> Proiezione e prelievi</p>
        <p className="text-xs text-zinc-400 mt-2">
          {stato ? 'Inserisci data di nascita e data di prima iscrizione al fondo' : 'Inserisci prima il valore della posizione e le date di nascita e di iscrizione'} per
          vedere quanto avrai negli anni e alla pensione, al netto delle tasse, e da quando puoi chiedere anticipi.
        </p>
        <button type="button" onClick={onApriDati} className="mt-3 px-4 py-2 rounded-full bg-lavanda text-inchiostro text-xs font-bold">Inserisci i dati</button>
      </div>
    );
  }
  if (!risultato || !futuro) return null;
  const { tappe, anniOggi, aliquotaOggi, scenari, aliquote } = risultato;
  const { pensione } = futuro;
  const foto = stato.fotografia;

  const scelte = [
    ...(storico !== null ? [{ valore: storico, etichetta: `Come finora (${perc(storico)})` }] : []),
    ...(comparto?.a20 != null ? [{ valore: comparto.a20, etichetta: `Media 20 anni del comparto (${perc(comparto.a20)})` }] : []),
    ...(comparto?.a10 != null ? [{ valore: comparto.a10, etichetta: `Media 10 anni (${perc(comparto.a10)})` }] : []),
    { valore: 2, etichetta: 'Prudente 2%' },
    { valore: 4, etichetta: 'Medio 4%' }
  ].filter((x, i, arr) => arr.findIndex(y => y.valore === x.valore) === i);

  const eventi = [
    { data: tappe.anticipi, testo: `${REGOLE.anniPerAnticipi} anni di iscrizione: anticipi per prima casa (${REGOLE.percAnticipoCasa}%) e ulteriori esigenze (${REGOLE.percAnticipoAltro}%)` },
    { data: tappe.inizioRiduzione, testo: 'L\'aliquota sulle prestazioni inizia a scendere sotto il 15%' },
    { data: tappe.aliquotaMinima, testo: `Aliquota minima del ${REGOLE.aliquotaMinima}% (35 anni di iscrizione)` },
    { data: tappe.rita, testo: 'Da qui è possibile la RITA (rendita anticipata), se hai smesso di lavorare e hai 20 anni di contributi' },
    { data: tappe.pensione, testo: `Pensione di vecchiaia (${config.eta_pensione} anni): ${tappe.anniAllaPensione} anni di iscrizione, aliquota ${perc(tappe.aliquotaAllaPensione)}` }
  ].filter(e => e.data <= tappe.pensione).sort((a, b) => a.data.localeCompare(b.data));

  return (
    <div className="space-y-4">
      {/* PROIEZIONE */}
      <div className="p-5 rounded-3xl bg-zinc-900 border border-white/5 space-y-5">
        <p className="text-sm font-bold flex items-center gap-1.5"><TrendingUp className="w-4 h-4" /> Se continui così</p>

        {/* FINORA */}
        <div className="p-3.5 rounded-2xl bg-zinc-950/60 text-sm leading-relaxed">
          <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wide mb-1">Finora</p>
          In <strong>{anniMesi(config.iscrizione, foto.data)}</strong> sono stati versati <strong>{euro(stato.versatoUfficiale)}</strong>
          {' '}(TFR {euro(foto.tfr)}, tuoi {euro(foto.aderente)}, azienda {euro(foto.azienda)}) e il fondo ha reso
          {' '}<strong className={stato.rendimento >= 0 ? 'text-emerald-400' : 'text-red-400'}>{stato.rendimento >= 0 ? '+' : ''}{euro(stato.rendimento)}</strong>
          {stato.rendimentoPerc !== null && <>: <strong>{stato.rendimentoPerc >= 0 ? '+' : ''}{perc(stato.rendimentoPerc)} in totale</strong></>}
          {storico !== null && <>, circa <strong>{perc(storico)} l'anno</strong></>}.
          {storico !== null && (
            <p className="text-[11px] text-zinc-500 mt-1.5">
              Perché l'annuo non è il totale diviso per gli anni: i soldi sono entrati un po' ogni mese, quindi in media nel fondo
              ce n'era circa la metà. Il dato annuo si aggiorna da solo a ogni nuovo valore ufficiale (con "Come finora").
            </p>
          )}
        </div>

        {/* IPOTESI */}
        <div className="space-y-2">
          <p className="text-xs text-zinc-400">
            Ipotesi: versi {versamentoAnnuo ? <strong className="text-zinc-200">{euro(versamentoAnnuo)} l'anno</strong> : 'come finora (servono 6 mesi di cedolini; ora senza nuovi versamenti)'}
            {versamentoAnnuo ? ' (media degli ultimi cedolini, senza aumenti di stipendio)' : ''} e il fondo rende ogni anno:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {scelte.map(x => (
              <button
                key={x.etichetta}
                type="button"
                onClick={() => scegliRendimento(x.valore)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${rendimento === x.valore ? 'bg-lavanda text-inchiostro' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}
              >
                {x.etichetta}
              </button>
            ))}
            <label className="flex items-center gap-1 text-xs text-zinc-400">
              altro
              <input
                value={testoRendimento}
                onChange={e => setTestoRendimento(e.target.value)}
                onBlur={() => scegliRendimento(parseDecimal(testoRendimento, rendimento))}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                inputMode="decimal"
                aria-label="Rendimento annuo ipotizzato"
                className="w-14 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-zinc-100 text-right"
              />%
            </label>
          </div>
        </div>

        {/* TRA N ANNI */}
        {futuro.righe.length > 0 && (
          <div className="space-y-2">
            {futuro.righe.map(r => (
              <div key={r.anni} className="p-3 rounded-2xl bg-zinc-950/60">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold">Tra {r.anni} anni <span className="text-zinc-500 font-normal capitalize">· {dataIT(r.data)}</span></p>
                  <p className="cifra text-base font-extrabold">{euro(r.valore)}</p>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Versati {euro(r.versato)} + rendimento {euro(r.rendimento)} · se lo riscattassi tutto: <strong className="text-zinc-200">{euro(r.nettoRiscatto)} netti</strong> (23%)
                </p>
                <p className="text-[10px] text-zinc-500">≈ {euro(r.valoreOggi)} in euro di oggi</p>
              </div>
            ))}
          </div>
        )}

        {/* ALLA PENSIONE */}
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-bold">Alla pensione <span className="text-zinc-400 font-normal capitalize">· {dataIT(pensione.data)}</span></p>
            <p className="cifra text-xl font-extrabold">{euro(pensione.valore)}</p>
          </div>
          <p className="text-[11px] text-zinc-400 mt-1">Versati {euro(pensione.versato)} + rendimento {euro(pensione.rendimento)} · tasse {perc(pensione.aliquota)} solo su quanto versato</p>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <div className="p-2.5 rounded-xl bg-zinc-950/60">
              <p className="text-[11px] text-zinc-400">Subito, in capitale ({REGOLE.percCapitalePensione}%)</p>
              <p className="cifra text-lg font-extrabold text-emerald-400">{euro(pensione.capitaleNetto)}</p>
              <p className="text-[10px] text-zinc-500">netti · ≈ {euro(pensione.capitaleNettoOggi)} di oggi</p>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-950/60">
              <p className="text-[11px] text-zinc-400">Poi, ogni mese</p>
              <p className="cifra text-lg font-extrabold text-emerald-400">{euro(pensione.renditaMensileNetta)}</p>
              <p className="text-[10px] text-zinc-500">netti {pensione.renditaVitalizia ? 'per tutta la vita' : `per ${pensione.durataRendita} anni`} · ≈ {euro(pensione.renditaMensileOggi)} di oggi</p>
            </div>
          </div>
          <p className="text-[10px] text-zinc-500 mt-2">
            {pensione.renditaVitalizia ? (
              <>Se scegli tutto in rendita: circa {euro(pensione.renditaSoloMensileNetta)} netti al mese per tutta la vita.
                Rendita vitalizia calcolata con il coefficiente del fondo ({perc(Math.round(coefficiente * 10000) / 100)} l'anno del capitale, dalla proiezione dell'estratto {estratto.anno}).</>
            ) : (
              <>Se scegli tutto in rendita: circa {euro(pensione.renditaSoloMensileNetta)} netti al mese per {pensione.durataRendita} anni.
                Rendita stimata dividendo il capitale in {pensione.durataRendita} anni: importa l'estratto conto per usare il coefficiente del fondo.</>
            )}
          </p>
        </div>

        {/* PROIEZIONE UFFICIALE DEL FONDO (estratto conto, ipotesi COVIP) */}
        {estratto?.covip && (
          <div className="p-3.5 rounded-2xl bg-zinc-950/60">
            <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wide">Proiezione ufficiale del fondo (estratto {estratto.anno})</p>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <div>
                <p className="cifra text-base font-extrabold">{euro(estratto.covip.posizioneFinale)}</p>
                <p className="text-[10px] text-zinc-500">alla pensione, in euro di oggi · la nostra: ≈ {euro(pensione.valoreOggi)}</p>
              </div>
              <div>
                <p className="cifra text-base font-extrabold">{euro(estratto.covip.renditaAnnua / 12)}<span className="text-xs font-semibold text-zinc-400"> /mese</span></p>
                <p className="text-[10px] text-zinc-500">rendita lorda, tutta in rendita ({euro(estratto.covip.renditaAnnua)} l'anno)</p>
              </div>
            </div>
            <p className="text-[10px] text-zinc-500 mt-2">Calcolata dal fondo con le ipotesi COVIP (rendimenti e crescita dei versamenti prudenziali, in termini reali, al lordo delle tasse).</p>
          </div>
        )}
        <p className="text-[10px] text-zinc-500">"In euro di oggi": con un'inflazione ipotizzata del {INFLAZIONE_IPOTIZZATA}% l'anno.</p>
      </div>

      {/* PRELIEVI POSSIBILI */}
      <div className="p-5 rounded-3xl bg-zinc-900 border border-white/5 space-y-5">
        <div>
          <p className="text-sm font-bold flex items-center gap-1.5"><CalendarClock className="w-4 h-4" /> Prima della pensione: quando e quanto</p>
          <p className="text-xs text-zinc-400 mt-1">
            Oggi: {anniOggi} {anniOggi === 1 ? 'anno' : 'anni'} di iscrizione · aliquota agevolata {perc(aliquotaOggi)} · anticipi liberi e riscatto volontario {perc(REGOLE.aliquotaOrdinaria)}
          </p>
        </div>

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

        <div className="space-y-2">
          {scenari.filter(s => s.id !== 'pensione').map(s => (
            <div key={s.id} className="p-3 rounded-2xl bg-zinc-950/60">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{s.titolo}</p>
                  <p className="text-[11px] text-zinc-500 capitalize">{s.data <= oggi ? 'oggi' : dataIT(s.data)}{s.montante ? ` · posizione stimata ${euro(s.montante)}` : ''}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="cifra text-base font-extrabold text-emerald-400">{euro(s.netto)}</p>
                  <p className="text-[10px] text-zinc-500">netti</p>
                </div>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1.5">Lordo {euro(s.lordo)} − tasse {euro(s.tasse)} ({perc(s.aliquota)} sulla parte versata)</p>
              <p className="text-[10px] text-zinc-500 mt-1">{s.nota}</p>
            </div>
          ))}
        </div>

        <div>
          <p className="text-xs font-semibold text-zinc-300">Aspettando paghi meno: netto su 10.000 € tassabili</p>
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[{ aliquota: REGOLE.aliquotaOrdinaria, nettoSu10000: 10000 * (1 - REGOLE.aliquotaOrdinaria / 100), etichetta: 'Anticipo libero / riscatto' },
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

        <p className="text-[11px] text-zinc-500 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
          Stime informative, non consulenza finanziaria. Regole del D.Lgs. 252/2005 aggiornate alla Legge di Bilancio 2026 (verificate il {dataIT(REGOLE.verificate_il, true)}):
          possono cambiare, e il tuo fondo può avere condizioni proprie. I rendimenti sono già tassati dal fondo; si tassano solo TFR e contributi dedotti.
          I rendimenti passati non garantiscono quelli futuri.
        </p>
      </div>
    </div>
  );
}
