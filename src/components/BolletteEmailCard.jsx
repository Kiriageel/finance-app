// Bollette lette dalle email (Illumia): configurazione (conto, categorie), collegamento con lo script
// Google Apps Script dell'utente ed elenco delle bollette. Le domiciliate le registra App all'avvio.
import React, { useEffect, useState } from 'react';
import { Mail, Copy, Check, RefreshCw, AlertTriangle } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { assertOk } from '../utils/db';
import { formatCurrency } from '../utils/format';
import { salvaImpostazione } from '../utils/impostazioni';
import { pagaBolletta } from '../utils/operazioni';
import {
  CHIAVE_BOLLETTE, NOMI_FORNITURA, leggiConfigBollette, movimentoBolletta, generaCodice, improntaCodice, scriptApps
} from '../utils/bollette';
import SelettoreCategoria from './SelettoreCategoria';
import { configStipendio } from '../utils/bustaPaga';

// Indirizzo che lo script chiamerà: sempre il dominio di produzione (pubblico), anche se l'app è aperta
// dall'indirizzo di un singolo deploy (protetto da Vercel → 401). In sviluppo: l'indirizzo attuale.
const urlApp = () => (typeof __URL_PRODUZIONE__ !== 'undefined' && __URL_PRODUZIONE__) || window.location.origin;

const dataBreve = (iso) => {
  const [a, m, g] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function BolletteEmailCard({ bollette = [], stato, conti = [], categorie = [], onRicarica, onPatch, nascondiDati, notify }) {
  const [config, setConfig] = useState(leggiConfigBollette);
  const [collegata, setCollegata] = useState(null); // data di attivazione, false se mai collegata
  const [script, setScript] = useState('');
  const [copiato, setCopiato] = useState(false);
  const [lavoro, setLavoro] = useState(null); // 'codice' | id bolletta in pagamento
  const [mostraConfig, setMostraConfig] = useState(false);
  const [mostraStorico, setMostraStorico] = useState(false); // tutte le registrate, non solo le ultime 4

  useEffect(() => {
    if (stato !== 'attiva') return;
    let vivo = true;
    supabase.from('token_bollette').select('created_at').maybeSingle()
      .then(({ data }) => { if (vivo) setCollegata(data?.created_at || false); });
    return () => { vivo = false; };
  }, [stato]);

  function cambiaConfig(next) {
    setConfig(next);
    salvaImpostazione(CHIAVE_BOLLETTE, JSON.stringify(next));
  }

  async function generaScript() {
    if (collegata && !confirm('Generare un nuovo codice? Lo script già installato smetterà di funzionare finché non incolli quello nuovo.')) return;
    setLavoro('codice');
    try {
      const codice = generaCodice();
      const token_hash = await improntaCodice(codice);
      assertOk(await supabase.from('token_bollette').upsert({ token_hash }, { onConflict: 'user_id' }).select('created_at'));
      const { data } = await supabase.from('token_bollette').select('created_at').maybeSingle();
      setCollegata(data?.created_at || new Date().toISOString());
      setScript(scriptApps({ url: urlApp(), codice }));
      setCopiato(false);
    } catch (err) {
      notify(err.message || 'Errore nella creazione del codice', 'error');
    } finally {
      setLavoro(null);
    }
  }

  async function copia() {
    try {
      await navigator.clipboard.writeText(script);
      setCopiato(true);
    } catch {
      notify('Copia non riuscita: seleziona il testo e copialo a mano', 'error');
    }
  }

  async function paga(b) {
    const tx = movimentoBolletta(b, config, conti);
    if (!tx) return notify('Scegli prima il conto delle bollette (Impostazioni bollette)', 'error');
    if (!confirm(`Registrare il pagamento della bolletta ${b.fornitore} ${NOMI_FORNITURA[b.fornitura] || ''} da ${formatCurrency(b.importo)}?`)) return;
    setLavoro(b.id);
    try {
      const { eseguita, patch } = await pagaBolletta(b.id, [tx]);
      if (eseguita) {
        onPatch(patch);
        notify('Bolletta registrata');
      } else {
        notify('Era già stata registrata da un altro dispositivo');
      }
      onRicarica();
    } catch (err) {
      notify(err.message || 'Errore nella registrazione', 'error');
    } finally {
      setLavoro(null);
    }
  }

  if (stato === 'mancante') {
    return (
      <div className="p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800 text-xs text-zinc-400 flex gap-2">
        <Mail className="w-4 h-4 text-teal-400 shrink-0" />
        <span>
          <strong className="text-zinc-200">Bollette da email</strong>: per attivarle esegui nel SQL Editor di Supabase la migrazione
          <code className="text-zinc-300"> 20261210_bollette_email.sql</code>, poi ricarica l'app.
        </span>
      </div>
    );
  }
  if (stato !== 'attiva') return null;

  const daPagare = bollette.filter(b => !b.pagata_il).sort((a, b) => a.scadenza.localeCompare(b.scadenza));
  const registrate = bollette.filter(b => b.pagata_il); // già dalla più recente (ordine per scadenza)
  const recenti = mostraStorico ? registrate : registrate.slice(0, 4);
  const fattura = (b) => (b.data_emissione ? `fattura del ${dataBreve(b.data_emissione)} · ` : '');
  const uscite = categorie.filter(c => !c.is_entrata);
  const entrate = categorie.filter(c => c.is_entrata);
  const stipendio = configStipendio(config, conti, categorie); // scelta dell'utente o predefiniti (Conto Personale, Stipendio)

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="font-bold text-sm text-white flex items-center gap-2">
            <Mail className="w-4 h-4 shrink-0 text-teal-400" />
            Bollette e busta paga da email
          </h4>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            {collegata
              ? `Gmail collegata dal ${dataBreve(collegata)} · le domiciliate si registrano da sole alla scadenza`
              : 'Le bollette Illumia e la busta paga arrivano dalla tua Gmail.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMostraConfig(v => !v)}
          className="shrink-0 px-3 py-2 rounded-xl bg-teal-500/15 text-teal-300 text-xs font-semibold"
          aria-expanded={mostraConfig}
        >
          {collegata ? 'Impostazioni' : 'Collega Gmail'}
        </button>
      </div>

      {!config.conto_id && collegata && (
        <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Scegli il conto di addebito: senza, le domiciliate non vengono registrate.
        </p>
      )}

      {mostraConfig && (
        <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
          <div>
            <label className="text-[11px] text-zinc-400 block mb-0.5">Conto su cui sono domiciliate</label>
            <select
              value={config.conto_id}
              onChange={e => cambiaConfig({ ...config, conto_id: e.target.value })}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
            >
              <option value="">Scegli il conto…</option>
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {['gas', 'luce'].map(f => (
              <div key={f}>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Categoria {NOMI_FORNITURA[f]}</label>
                <SelettoreCategoria
                  categorie={uscite}
                  valore={config.categorie[f] || ''}
                  onChange={id => cambiaConfig({ ...config, categorie: { ...config.categorie, [f]: id } })}
                  compatto
                />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <p className="text-xs font-semibold text-zinc-300">Stipendio dalla busta paga</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Conto di accredito</label>
                <select
                  value={stipendio.conto_id}
                  onChange={e => cambiaConfig({ ...config, stipendio: { ...config.stipendio, conto_id: e.target.value } })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
                >
                  <option value="">Scegli il conto…</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-0.5">Categoria</label>
                <SelettoreCategoria
                  categorie={entrate}
                  valore={stipendio.categoria_id}
                  onChange={id => cambiaConfig({ ...config, stipendio: { ...config.stipendio, categoria_id: id } })}
                  compatto
                />
              </div>
            </div>
            <p className="text-[11px] text-zinc-500">
              La busta compare in Dashboard e la registri tu con un tocco, alla data valuta. Per attivarla serve lo script nuovo
              (qui sotto) e la migrazione <code className="text-zinc-400">20261220_buste_paga_email.sql</code> su Supabase.
            </p>
          </div>

          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <p className="text-xs font-semibold text-zinc-300">Collegamento con Gmail</p>
            {!script ? (
              <button
                type="button"
                onClick={generaScript}
                disabled={lavoro === 'codice'}
                className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-semibold"
              >
                {lavoro === 'codice' ? 'Creazione…' : collegata ? 'Genera un nuovo script' : 'Crea lo script per Gmail'}
              </button>
            ) : (
              <>
                <ol className="text-[11px] text-zinc-400 list-decimal pl-4 space-y-0.5">
                  <li>Copia lo script qui sotto (contiene il tuo codice personale: compare solo ora).</li>
                  <li>Dal PC apri <strong className="text-zinc-200">script.google.com</strong> → Nuovo progetto, cancella il testo presente e incolla.</li>
                  <li>Per la busta paga: a sinistra <strong className="text-zinc-200">Servizi (+)</strong> → <strong className="text-zinc-200">Drive API</strong> → Aggiungi.</li>
                  <li>Salva, scegli la funzione <strong className="text-zinc-200">installa</strong> e premi <strong className="text-zinc-200">Esegui</strong>; consenti l'accesso a Gmail e Drive.</li>
                  <li>Fatto: ogni 6 ore lo script controlla le nuove bollette e i cedolini.</li>
                  <li>La busta paga non compare? Esegui <strong className="text-zinc-200">diagnosiBustaPaga</strong> e guarda il registro: dice cosa trova e perché.</li>
                  <li>Per i confronti con gli anni passati: scegli <strong className="text-zinc-200">importaStorico</strong> e premi Esegui una volta. Le fatture già scadute entrano solo nelle statistiche, senza movimenti.</li>
                </ol>
                <textarea
                  readOnly
                  value={script}
                  onFocus={e => e.target.select()}
                  className="w-full h-28 bg-zinc-900 border border-zinc-800 rounded-xl p-2 text-[11px] font-mono text-zinc-400"
                />
                <button type="button" onClick={copia} className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                  {copiato ? <><Check className="w-4 h-4" /> Copiato</> : <><Copy className="w-4 h-4" /> Copia script</>}
                </button>
              </>
            )}
            <p className="text-[11px] text-zinc-500">
              Lo script gira nel tuo account Google e invia all'app solo le email di Illumia e, dei cedolini, solo mese, netto e data valuta
              (il PDF resta in Gmail). Nel database c'è solo l'impronta del codice.
              Le bollette scadute prima del collegamento vengono considerate già registrate.
            </p>
          </div>
        </div>
      )}

      {(daPagare.length > 0 || recenti.length > 0) && (
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 divide-y divide-zinc-800/60">
          {daPagare.map(b => (
            <div key={b.id} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-200 truncate">{b.fornitore} {NOMI_FORNITURA[b.fornitura] || ''}</p>
                <p className="text-[11px] text-zinc-500">
                  {fattura(b)}scade il {dataBreve(b.scadenza)} · {b.domiciliata ? <span className="text-teal-300">addebito automatico</span> : 'da pagare'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-sm font-bold text-white">{formatCurrency(b.importo, nascondiDati)}</span>
                {!b.domiciliata && (
                  <button
                    type="button"
                    onClick={() => paga(b)}
                    disabled={lavoro !== null}
                    className="px-3 py-2 rounded-lg bg-teal-500/15 text-teal-300 text-xs font-semibold disabled:opacity-40"
                  >
                    {lavoro === b.id ? '…' : 'Paga'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {recenti.map(b => (
            <div key={b.id} className="p-3 flex items-center justify-between gap-3 text-zinc-500">
              <div className="min-w-0">
                <p className="text-sm truncate">{b.fornitore} {NOMI_FORNITURA[b.fornitura] || ''}</p>
                <p className="text-[11px]">
                  {fattura(b)}scadenza {dataBreve(b.scadenza)}{b.storica ? ' · precedente al collegamento' : ''}
                </p>
              </div>
              <span className="text-sm text-emerald-400/80 shrink-0">✓ {formatCurrency(b.importo, nascondiDati)}</span>
            </div>
          ))}
          {registrate.length > 4 && (
            <button
              type="button"
              onClick={() => setMostraStorico(v => !v)}
              className="w-full p-3 text-xs font-semibold text-zinc-400 hover:text-zinc-200"
              aria-expanded={mostraStorico}
            >
              {mostraStorico ? 'Mostra solo le ultime' : `Mostra tutte le registrate (${registrate.length})`}
            </button>
          )}
        </div>
      )}

      {collegata && (
        <button type="button" onClick={onRicarica} className="text-[11px] text-zinc-500 flex items-center gap-1 hover:text-zinc-300">
          <RefreshCw className="w-3 h-3" /> Aggiorna elenco
        </button>
      )}
    </div>
  );
}
