// ETF (Portafoglio → ETF): nuovo ETF, dettaglio con acquisto/vendita e tasse, proiezione, simulatore FIRE
import React, { useState, lazy, Suspense } from 'react';
import { Trash2, X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { formatCurrency, formatDateIT } from '../../utils/format';
import { assertOk, parseDecimal } from '../../utils/db';
import { registraMovimenti } from '../../utils/operazioni';
import { simulaVendita, quotePerNetto, confrontaVenditaPerNetto } from '../../utils/etf';
import ManigliaFoglio from '../ManigliaFoglio';
import Pannello from '../Pannello';

const quoteIt = v => Number(v || 0).toLocaleString('it-IT', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

// Grafico storico: carica Recharts solo quando si apre il dettaglio di un ETF
const GraficoStoricoETF = lazy(() => import('../GraficoStoricoETF'));

export function AddETFModal({ onClose, onSaved, notify }) {
  const [simbolo, setSimbolo] = useState('');
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Inserisci importo e prezzo validi', 'error');
    setSaving(true);

    try {
      const etf = assertOk(
        await supabase
          .from('investimenti_finanziari')
          .insert({ simbolo: simbolo.trim().toUpperCase(), nome: nome.trim() })
          .select()
          .single()
      );
      if (etf) {
        assertOk(await supabase.from('movimenti_etf').insert({
          etf_id: etf.id,
          data: new Date(data).toISOString(),
          importo_investito: imp,
          prezzo_eseguito: prz,
          quantita_comprata: imp / prz
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Pannello>
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo ETF</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Simbolo Yahoo (es. VWCE.MI)" value={simbolo} onChange={e => setSimbolo(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm uppercase" />
        <input required placeholder="Nome (es. Vanguard All-World)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Importo primo lotto (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Prezzo quota (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva ETF'}
        </button>
      </form>
    </Pannello>
  );
}

export function DettaglioETFModal({ etf, conti = [], valutaLive = 'EUR', prezzoLive = 0, resa = null, altriETF = [], nascondiDati, onClose, onRefresh, notify }) {
  const [modalita, setModalita] = useState('acquisto'); // 'acquisto' | 'vendita'

  // Input Acquisto
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  // Input Vendita
  const [quoteVendita, setQuoteVendita] = useState('');
  const [prezzoVendita, setPrezzoVendita] = useState(() => (prezzoLive > 0 ? String(Math.round(prezzoLive * 10000) / 10000) : ''));
  const [contoAccredito, setContoAccredito] = useState(conti[0]?.id || '');
  const [nettoDesiderato, setNettoDesiderato] = useState('');
  // Regime amministrato: il broker trattiene il 26% sulla plusvalenza e accredita il netto
  const [tasseTrattenute, setTasseTrattenute] = useState(true);

  const movs = (etf.movimenti_etf || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));
  const quoteTotali = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
  const spesoTotale = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);
  const pmcAttuale = quoteTotali > 0 ? spesoTotale / quoteTotali : 0;
  const prezzoSim = parseDecimal(prezzoVendita, 0);
  const posizione = { quote: quoteTotali, pmc: pmcAttuale, prezzo: prezzoSim };
  const simVendita = simulaVendita(posizione, parseDecimal(quoteVendita, 0));
  const nettoRichiesto = parseDecimal(nettoDesiderato, 0);
  const quoteBastano = quotePerNetto(posizione, nettoRichiesto).sufficiente;
  const confrontoETF = nettoRichiesto > 0 && altriETF.length > 0
    ? confrontaVenditaPerNetto([{ id: etf.id, simbolo: etf.simbolo, ...posizione }, ...altriETF], nettoRichiesto)
    : [];

  function impostaNetto(valore) {
    setNettoDesiderato(valore);
    const n = parseDecimal(valore, 0);
    if (!(n > 0) || !(prezzoSim > 0)) return;
    const { quote } = quotePerNetto(posizione, n);
    if (quote > 0) setQuoteVendita(String(quote));
  }

  async function aggiungiLotto(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Importo e prezzo devono essere maggiori di zero', 'error');
    try {
      assertOk(await supabase.from('movimenti_etf').insert({
        etf_id: etf.id,
        data: new Date(data).toISOString(),
        importo_investito: imp,
        prezzo_eseguito: prz,
        quantita_comprata: imp / prz
      }));
      setImporto('');
      setPrezzo('');
      notify('Lotto PAC registrato');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function disinvesti(e) {
    e.preventDefault();
    const qVendute = parseDecimal(quoteVendita, 0);
    const prz = parseDecimal(prezzoVendita, 0);
    if (qVendute <= 0 || qVendute > quoteTotali) {
      return notify(`Quote non valide (disponibili: ${quoteIt(quoteTotali)})`, 'error');
    }
    if (prz <= 0) return notify('Inserisci un prezzo di vendita valido', 'error');

    const ricavo = qVendute * prz;
    // Il capitale versato si riduce del COSTO delle quote vendute (al PMC), non del ricavo:
    // altrimenti dopo una vendita in guadagno PMC e plusvalenza latente risultano falsati.
    const pmc = quoteTotali > 0 ? spesoTotale / quoteTotali : prz;
    const costoQuoteVendute = Math.round(qVendute * pmc * 100) / 100;

    try {
      // Lotto di vendita + accredito sul conto in un'unica operazione atomica
      const accredita = contoAccredito && conti.some(x => x.id === contoAccredito);
      const sim = simulaVendita({ quote: quoteTotali, pmc, prezzo: prz }, qVendute);
      const trattieni = tasseTrattenute && sim.tasse > 0;
      await registraMovimenti({
        transazioni: accredita ? [{
          conto_id: contoAccredito,
          importo: trattieni ? sim.netto : Math.round(ricavo * 100) / 100,
          data: new Date(data).toISOString(),
          nota: `Disinvestimento ETF ${etf.simbolo} (${qVendute.toFixed(4)} quote)${trattieni ? ` · tasse stimate ${sim.tasse.toFixed(2)} €` : ''}`
        }] : [],
        movimentiEtf: [{
          etf_id: etf.id,
          data: new Date(data).toISOString(),
          importo_investito: -costoQuoteVendute,
          prezzo_eseguito: prz,
          quantita_comprata: -qVendute
        }]
      });

      setQuoteVendita('');
      setNettoDesiderato('');
      notify('Vendita ETF registrata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <Pannello>
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-lg space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xl">{etf.simbolo}</h3>
              {valutaLive !== 'EUR' && (
                <span
                  className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold"
                  title="Quotato in valuta estera: prezzi e valori sono convertiti in € al cambio live"
                >
                  {valutaLive} → €
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">{etf.nome}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (!confirm(`Eliminare l'intero ETF ${etf.simbolo}?`)) return;
                try {
                  assertOk(await supabase.from('investimenti_finanziari').delete().eq('id', etf.id));
                  onClose();
                  onRefresh();
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
              className="p-2 rounded-lg bg-red-500/15 text-red-400 text-xs"
              title="Elimina ETF"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-sm">
          <div>
            <p className="text-zinc-400 text-xs">Quote nette accumulate</p>
            <p className="font-bold text-lg">{nascondiDati ? '****' : quoteIt(quoteTotali)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400 text-xs">Capitale versato netto</p>
            <p className="font-bold text-lg">{formatCurrency(spesoTotale, nascondiDati)}</p>
          </div>
          {resa && (resa.perc !== null || resa.motivo === 'storia') && (
            <div className="col-span-2 flex items-center justify-between gap-3 border-t border-zinc-800 pt-3">
              <p className="text-zinc-400 text-xs">
                {resa.perc !== null ? 'Resa annua, prima delle tasse' : 'La resa annua compare dopo un anno dal primo acquisto'}
              </p>
              {resa.perc !== null && (
                <p className={`font-bold whitespace-nowrap ${resa.perc >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {resa.perc >= 0 ? '+' : ''}{resa.perc.toFixed(1).replace('.', ',')}%
                </p>
              )}
            </div>
          )}
        </div>

        <Suspense fallback={<div className="h-64 rounded-2xl bg-zinc-950/60 border border-zinc-800 animate-pulse" />}>
          <GraficoStoricoETF
            simbolo={etf.simbolo}
            movimenti={etf.movimenti_etf || []}
            pmc={quoteTotali > 0 ? spesoTotale / quoteTotali : 0}
            nascondiDati={nascondiDati}
          />
        </Suspense>

        {/* Toggle Operazione: Acquisto vs Vendita */}
        <div className="grid grid-cols-2 bg-zinc-950 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setModalita('acquisto')}
            className={`py-2 rounded-lg transition ${modalita === 'acquisto' ? 'bg-blue-600 text-white shadow' : 'text-zinc-400'}`}
          >
            + Acquisto (Lotto PAC)
          </button>
          <button
            type="button"
            onClick={() => setModalita('vendita')}
            className={`py-2 rounded-lg transition ${modalita === 'vendita' ? 'bg-red-600 text-white shadow' : 'text-zinc-400'}`}
          >
            - Vendita (Disinvesti)
          </button>
        </div>

        {modalita === 'acquisto' ? (
          <form onSubmit={aggiungiLotto} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-zinc-300">Aggiungi nuovo lotto PAC</p>
            <div className="grid grid-cols-3 gap-2">
              <input required inputMode="decimal" placeholder="Importo €" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
              <input required inputMode="decimal" placeholder="Prezzo €" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
              <input type="date" value={data} onChange={e => setData(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
            </div>
            <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold">+ Registra lotto</button>
          </form>
        ) : (
          <form onSubmit={disinvesti} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
            <p className="text-xs font-bold text-red-400">Registra disinvestimento / vendita</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Quote da vendere (Max: {quoteIt(quoteTotali)})</label>
                <input
                  required
                  inputMode="decimal"
                  placeholder="0.0000"
                  value={quoteVendita}
                  onChange={e => setQuoteVendita(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Prezzo eseguito (€)</label>
                <input
                  required
                  inputMode="decimal"
                  placeholder="Prezzo per quota"
                  value={prezzoVendita}
                  onChange={e => setPrezzoVendita(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Accredita ricavo su conto</label>
                <select value={contoAccredito} onChange={e => setContoAccredito(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs">
                  <option value="">Nessun accredito conto</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Data esecuzione</label>
                <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
              </div>
            </div>

            <div>
              <label className="text-[11px] text-zinc-400 block mb-0.5">Oppure: voglio incassare netti (€)</label>
              <input
                inputMode="decimal"
                placeholder="Calcola le quote da vendere"
                value={nettoDesiderato}
                onChange={e => impostaNetto(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs"
              />
              {nettoRichiesto > 0 && prezzoSim > 0 && !quoteBastano && (
                <p className="text-[11px] text-amber-400 mt-1">
                  Le quote di {etf.simbolo} non bastano: vendendole tutte incassi {formatCurrency(simulaVendita(posizione, quoteTotali).netto, nascondiDati)} netti.
                </p>
              )}
            </div>

            {simVendita.quote > 0 && prezzoSim > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between"><span className="text-zinc-400">Ricavo lordo</span><span>{formatCurrency(simVendita.lordo, nascondiDati)}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Costo al PMC ({formatCurrency(pmcAttuale, nascondiDati)})</span><span>{formatCurrency(simVendita.costo, nascondiDati)}</span></div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">{simVendita.plusvalenza >= 0 ? 'Plusvalenza' : 'Minusvalenza'}</span>
                  <span className={simVendita.plusvalenza >= 0 ? 'text-emerald-400' : 'text-red-400'}>{formatCurrency(simVendita.plusvalenza, nascondiDati)}</span>
                </div>
                <div className="flex justify-between"><span className="text-zinc-400">Tasse stimate (26%)</span><span className="text-red-400">{formatCurrency(-simVendita.tasse, nascondiDati)}</span></div>
                <div className="flex justify-between pt-1 border-t border-zinc-800 font-bold"><span>Netto stimato</span><span className="text-white">{formatCurrency(simVendita.netto, nascondiDati)}</span></div>
                {simVendita.plusvalenza < 0 && (
                  <p className="text-[11px] text-zinc-500 pt-1">
                    Niente tasse. La minusvalenza di un ETF non si compensa con i guadagni di altri ETF, solo con plusvalenze su azioni, ETC o certificati entro 4 anni.
                  </p>
                )}
              </div>
            )}

            {confrontoETF.length > 1 && (
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs space-y-1.5">
                <p className="text-zinc-300 font-semibold">Per incassare {formatCurrency(nettoRichiesto, nascondiDati)} netti vendendo da…</p>
                {confrontoETF.map((r, i) => (
                  <div key={r.id} className="flex justify-between gap-2">
                    <span className={r.id === etf.id ? 'text-white font-semibold' : 'text-zinc-400'}>
                      {i === 0 && r.sufficiente ? '★ ' : ''}{r.simbolo}{r.sufficiente ? '' : ' (quote insufficienti)'}
                    </span>
                    <span className={r.tasse > 0 ? 'text-red-400' : 'text-emerald-400'}>tasse {formatCurrency(r.tasse, nascondiDati)}</span>
                  </div>
                ))}
                <p className="text-[11px] text-zinc-500">★ = meno tasse. Vendere da un ETF cambia i pesi del portafoglio: controlla il ribilanciamento.</p>
              </div>
            )}

            <label className="flex items-start gap-2 text-[11px] text-zinc-400">
              <input type="checkbox" checked={tasseTrattenute} onChange={e => setTasseTrattenute(e.target.checked)} className="mt-0.5" />
              <span>
                Il broker trattiene le tasse (regime amministrato): sul conto accredito il netto stimato. Se l'ETF contiene titoli di Stato le tasse reali sono un po' più basse: fa fede il fissato bollato.
              </span>
            </label>

            <button type="submit" className="w-full py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition">
              Registra vendita
            </button>
          </form>
        )}

        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-400">Storico Lotti & Vendite ({movs.length})</p>
          <div className="divide-y divide-zinc-800 bg-zinc-950 border border-zinc-800 rounded-2xl max-h-48 overflow-y-auto">
            {movs.map(lotto => {
              const isVendita = Number(lotto.quantita_comprata) < 0;
              return (
                <div key={lotto.id} className="p-3 flex justify-between items-center text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold">{formatDateIT(lotto.data)}</p>
                      <span className={`text-[11px] px-1.5 py-0.2 rounded font-bold ${
                        isVendita ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'
                      }`}>
                        {isVendita ? 'Vendita' : 'Acquisto'}
                      </span>
                    </div>
                    <p className="text-zinc-400">Prezzo: {formatCurrency(lotto.prezzo_eseguito, nascondiDati)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className={`font-bold ${isVendita ? 'text-red-400' : 'text-emerald-400'}`}>
                        {nascondiDati ? '****' : `${isVendita ? '' : '+'}${quoteIt(lotto.quantita_comprata)}`}
                      </p>
                      <p className="text-zinc-400">
                        {formatCurrency(
                          isVendita
                            ? Math.abs(Number(lotto.quantita_comprata) * Number(lotto.prezzo_eseguito))
                            : Math.abs(Number(lotto.importo_investito)),
                          nascondiDati
                        )}
                      </p>
                    </div>
                    <button
                      aria-label="Elimina movimento"
                      onClick={async () => {
                        if (!confirm(`Eliminare il movimento del ${formatDateIT(lotto.data)}?`)) return;
                        try {
                          assertOk(await supabase.from('movimenti_etf').delete().eq('id', lotto.id));
                          onRefresh();
                        } catch (err) {
                          notify(err.message, 'error');
                        }
                      }}
                      className="text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Pannello>
  );
}

export function ProiezioneETFModal({ capitaleAttuale, pacAttuale, cagrReale, nascondiDati, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const n = 12.0;
    const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
    const fvPac = r === 0 ? pacAttuale * n * anni : pacAttuale * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
    const lordo = fvCap + fvPac;
    const versato = capitaleAttuale + pacAttuale * n * anni;
    const tasse = Math.max(0, lordo - versato) * 0.26;
    const netto = lordo - tasse;
    return { versato, guadagno: netto - versato, netto };
  };

  return (
    <Pannello>
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Il tuo futuro (ETF)</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Versando <strong className="text-white">{nascondiDati ? '****' : pacAttuale.toFixed(0)} € / mese</strong> con una resa prudente del <strong className="text-white">{cagrReale.toFixed(1).replace('.', ',')}%</strong> annuo (al netto del 26% di tasse):
        </p>
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {[
            { anni: 10, color: 'text-blue-400' },
            { anni: 20, color: 'text-purple-400' },
            { anni: 30, color: 'text-emerald-400' }
          ].map(({ anni, color }) => {
            const d = calcola(anni);
            return (
              <div key={anni} className="p-4 space-y-1 text-xs">
                <p className={`font-bold text-sm ${color}`}>Tra {anni} anni</p>
                <div className="flex justify-between text-zinc-400">
                  <span>Capitale versato</span>
                  <span>{formatCurrency(d.versato, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Guadagno netto (dopo tasse 26%)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1 text-white">
                  <span>Totale in tasca</span>
                  <span>{formatCurrency(d.netto, nascondiDati)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Pannello>
  );
}

export function SimulatoreFIREModal({ capitaleAttuale, pacAttuale, rendimentoIniziale, nascondiDati, onClose }) {
  const [pac, setPac] = useState(String(Math.round(pacAttuale)));
  const [anni, setAnni] = useState(20);
  const [rendimento, setRendimento] = useState(Number(rendimentoIniziale.toFixed(1)));

  const r = rendimento / 100.0;
  const n = 12.0;
  const pmt = parseDecimal(pac, 0);
  const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
  const fvPac = r === 0 ? pmt * n * anni : pmt * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
  const lordo = fvCap + fvPac;
  const versato = capitaleAttuale + pmt * n * anni;
  const tasse = Math.max(0, lordo - versato) * 0.26;
  const netto = lordo - tasse;

  return (
    <Pannello>
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Simulatore libero</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 text-center space-y-3">
          <p className="text-xs text-zinc-400">Capitale netto stimato</p>
          <p className="cifra text-4xl font-bold text-emerald-400">{formatCurrency(netto, nascondiDati)}</p>
          <div className="border-t border-zinc-800 pt-3 flex justify-between text-xs">
            <div className="text-left">
              <p className="text-zinc-500">Soldi versati</p>
              <p className="font-bold">{formatCurrency(versato, nascondiDati)}</p>
            </div>
            <div className="text-right">
              <p className="text-zinc-500">Tasse (26%)</p>
              <p className="font-bold text-red-400">{nascondiDati ? '' : '-'}{formatCurrency(tasse, nascondiDati)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm">PAC mensile (€)</span>
            <input
              type="text"
              inputMode="decimal"
              value={pac}
              onChange={e => setPac(e.target.value)}
              className="w-28 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-right font-bold"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Orizzonte temporale</span>
              <span className="font-bold text-purple-400">{anni} anni</span>
            </div>
            <input type="range" min={5} max={40} step={1} value={anni} onChange={e => setAnni(Number(e.target.value))} className="w-full accent-purple-500" />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Rendimento annuo atteso</span>
              <span className="font-bold text-blue-400">{rendimento.toFixed(1).replace('.', ',')} %</span>
            </div>
            <input type="range" min={1} max={15} step={0.1} value={rendimento} onChange={e => setRendimento(Number(e.target.value))} className="w-full accent-blue-500" />
          </div>
        </div>
      </div>
    </Pannello>
  );
}
