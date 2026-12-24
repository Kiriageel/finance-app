// Fondo pensione (Portafoglio → Pensione): posizione stimata, composizione, deducibilità e versamenti dai cedolini.
// Tenuto FUORI dal patrimonio netto: non è prelevabile fino alla pensione.
// Valori ufficiali copiati a mano dall'area riservata del fondo ("fotografia"); versamenti mensili dal cedolino
// (tabella fondo_versamenti, scritta dallo script Google). Tutti i calcoli sono in utils/fondoPensione.js.
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Landmark, Pencil, X, Info, RefreshCw, FileUp, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { salvaImpostazione } from '../utils/impostazioni';
import {
  CHIAVE_FONDO, leggiConfigFondo, statoFondo, deducibilitaAnno, effettoContributo,
  validaFotografia, aggiungiFotografia, divisioneContributi
} from '../utils/fondoPensione';
import ManigliaFoglio from './ManigliaFoglio';
import PrelieviFondoCard from './PrelieviFondoCard';
import { leggiEstrattoConto, applicaEstratto, storicoAnni, serieValoreQuota } from '../utils/estrattoFondo';
import Importo from './Importo';

const COLORI = { tfr: '#6AA2FF', aderente: '#4FC7AC', azienda: '#ABA9FF', rendimento: '#F5D565' };
const ETICHETTE = { tfr: 'TFR', aderente: 'Tuoi contributi', azienda: 'Contributi azienda', rendimento: 'Rendimento' };
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

const dataIT = (iso) => {
  const [a, m, g] = String(iso).split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
};
const meseIT = (ym) => {
  const [a, m] = String(ym).split('-').map(Number);
  return `${MESI_BREVI[m - 1]} ${a}`;
};
const oggiISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function FondoPensioneSezione({ nascondiDati, notify, apriModifica = 0 }) {
  const [config, setConfig] = useState(leggiConfigFondo);
  const [versamenti, setVersamenti] = useState([]);
  const [statoTabella, setStatoTabella] = useState('caricamento'); // 'attiva' | 'mancante' | 'errore'
  const [modifica, setModifica] = useState(false);

  // Il pulsante "+" dell'intestazione del Portafoglio apre l'aggiornamento
  useEffect(() => { if (apriModifica) setModifica(true); }, [apriModifica]);

  // Preferenza aggiornata da un altro dispositivo
  useEffect(() => {
    const aggiorna = () => setConfig(leggiConfigFondo());
    window.addEventListener('finance-impostazioni-aggiornate', aggiorna);
    window.addEventListener('storage', aggiorna);
    return () => {
      window.removeEventListener('finance-impostazioni-aggiornate', aggiorna);
      window.removeEventListener('storage', aggiorna);
    };
  }, []);

  const caricaVersamenti = useCallback(async () => {
    const res = await supabase.from('fondo_versamenti').select('mese, tfr, contributi, deducibile').order('mese', { ascending: false }).limit(240);
    if (res.error) {
      const mancante = ['42P01', 'PGRST205'].includes(res.error.code) || /does not exist|could not find the table/i.test(res.error.message || '');
      setStatoTabella(mancante ? 'mancante' : 'errore');
      if (!mancante) console.warn('[fondo pensione]', res.error.message);
      return;
    }
    setVersamenti(res.data || []);
    setStatoTabella('attiva');
  }, []);

  useEffect(() => { caricaVersamenti(); }, [caricaVersamenti]);

  const stato = useMemo(() => statoFondo(config, versamenti), [config, versamenti]);
  const anno = new Date().getFullYear();
  const deduc = useMemo(() => deducibilitaAnno(config, versamenti, anno), [config, versamenti, anno]);
  const effetto = useMemo(() => effettoContributo(config), [config]);

  function salva(nuova) {
    setConfig(nuova);
    salvaImpostazione(CHIAVE_FONDO, JSON.stringify(nuova));
  }

  const euro = (v) => formatCurrency(v, nascondiDati);

  return (
    <div className="space-y-4">
      {/* POSIZIONE STIMATA */}
      <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-zinc-400 font-semibold flex items-center gap-1.5">
              <Landmark className="w-4 h-4" /> {config.nome}{config.profilo ? ` · ${config.profilo}` : ''}
            </p>
            {stato ? (
              <Importo valore={stato.stima.valore} nascosto={nascondiDati} className="cifra block text-4xl font-extrabold leading-tight mt-1" />
            ) : (
              <p className="text-2xl font-extrabold mt-1">—</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setModifica(true)}
            className="px-3 py-2 rounded-full bg-zinc-800 border border-white/[0.08] text-xs font-bold flex items-center gap-1.5 hover:bg-zinc-700 transition whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" /> Aggiorna
          </button>
        </div>

        {stato ? (
          <>
            <p className="text-xs text-zinc-400 mt-2">
              Valore ufficiale {euro(stato.fotografia.controvalore)} al {dataIT(stato.fotografia.data)}
              {stato.nuovi.totale > 0 && <> + {euro(stato.nuovi.totale)} versati dopo (dai cedolini)</>}
            </p>
            <div className="flex flex-wrap gap-2 mt-3 text-xs">
              <span className={`px-2.5 py-1 rounded-full font-bold ${stato.rendimento >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                Rendimento {stato.rendimento >= 0 ? '+' : ''}{euro(stato.rendimento)}{stato.rendimentoPerc !== null && !nascondiDati ? ` (${stato.rendimentoPerc >= 0 ? '+' : ''}${String(stato.rendimentoPerc).replace('.', ',')}%)` : ''}
              </span>
              {stato.valoreQuota && (
                <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-300 font-semibold">
                  Quota {nascondiDati ? '****' : stato.valoreQuota.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} €
                </span>
              )}
            </div>

            {/* COMPOSIZIONE */}
            <Composizione stima={stato.stima} euro={euro} />

            {stato.periodo && (
              <p className="text-[11px] text-zinc-500 mt-3">
                Dal {dataIT(stato.periodo.dal)} al {dataIT(stato.periodo.al)}: versati {euro(stato.periodo.versato)},
                rendimento del periodo {stato.periodo.rendimento >= 0 ? '+' : ''}{euro(stato.periodo.rendimento)}.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-zinc-400 mt-3">
            Copia dall'area riservata del fondo il controvalore e la divisione TFR / aderente / azienda: da lì l'app
            aggiunge da sola i versamenti letti dai cedolini.
          </p>
        )}
        <p className="text-[11px] text-zinc-500 mt-3 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
          Non incluso nel patrimonio netto: non è prelevabile fino alla pensione. La stima non aggiunge rendimenti ai versamenti successivi all'ultimo valore ufficiale.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* DEDUCIBILITÀ */}
        <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08]">
          <p className="text-sm font-bold">Deducibilità {deduc.anno}</p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="cifra text-xl font-extrabold">{euro(deduc.dedotti)}</span>
            <span className="text-xs text-zinc-400">su {euro(deduc.limite)}</span>
          </div>
          <div className="h-2.5 rounded-full bg-zinc-800 overflow-hidden mt-2">
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${deduc.perc}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
            <div className="p-2.5 rounded-2xl bg-zinc-950/60">
              <p className="text-zinc-400">Spazio residuo</p>
              <p className="cifra font-bold mt-0.5">{euro(deduc.residuo)}</p>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-950/60">
              <p className="text-zinc-400">Risparmio IRPEF stimato</p>
              <p className="cifra font-bold text-emerald-400 mt-0.5">{euro(deduc.risparmioStimato)}</p>
            </div>
          </div>
          {deduc.oltreLimite > 0 && (
            <p className="text-[11px] text-amber-300 mt-2">
              Superato il limite di {euro(deduc.oltreLimite)}: va indicato al fondo come contributo non dedotto.
            </p>
          )}
          <p className="text-[11px] text-zinc-500 mt-2">
            {deduc.daSito ? `${euro(config.dedotti.importo)} dal sito (al ${dataIT(config.dedotti.data)})` : 'Dai cedolini dell\'anno'}
            {deduc.daSito && deduc.daCedolini > 0 ? ` + ${euro(deduc.daCedolini)} dai cedolini successivi` : ''}.
            {' '}Aliquota marginale usata: {deduc.aliquota}%. I contributi trattenuti in busta sono già dedotti nel netto.
          </p>
        </div>

        {/* EFFETTO DEL CONTRIBUTO */}
        <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08]">
          <p className="text-sm font-bold">Contribuzione</p>
          <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
            <div className="p-2.5 rounded-2xl bg-zinc-950/60">
              <p className="text-zinc-400">Tua (aderente)</p>
              <p className="font-bold text-base mt-0.5" style={{ color: COLORI.aderente }}>{String(config.aliquote.aderente).replace('.', ',')}%</p>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-950/60">
              <p className="text-zinc-400">Azienda</p>
              <p className="font-bold text-base mt-0.5" style={{ color: COLORI.azienda }}>{String(config.aliquote.azienda).replace('.', ',')}%</p>
            </div>
          </div>
          {effetto && (
            <p className="text-xs text-zinc-300 mt-3 leading-relaxed">
              Per ogni <strong>100 €</strong> che versi tu, l'azienda ne aggiunge <strong>{formatCurrency(effetto.azienda)}</strong> e
              risparmi circa <strong>{formatCurrency(effetto.risparmio)}</strong> di IRPEF: nel fondo entrano {formatCurrency(effetto.totaleNelFondo)} a
              un costo netto per te di circa {formatCurrency(effetto.costoNetto)}.
            </p>
          )}
          <p className="text-[11px] text-zinc-500 mt-2">Stime a scopo informativo, non consulenza finanziaria. Il TFR non è deducibile.</p>
        </div>
      </div>

      {/* ANNO PER ANNO (dagli estratti conto) */}
      <StoricoFondo config={config} euro={euro} onImporta={() => setModifica(true)} />

      {/* VERSAMENTI DAI CEDOLINI */}
      <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold">Versamenti dai cedolini</p>
          {statoTabella !== 'mancante' && (
            <button type="button" onClick={caricaVersamenti} aria-label="Aggiorna elenco" className="p-2 rounded-full text-zinc-400 hover:text-zinc-200">
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
        {statoTabella === 'mancante' ? (
          <p className="text-xs text-zinc-400 mt-2">
            Esegui su Supabase la migrazione <code className="text-zinc-300">20261220_fondo_pensione.sql</code>, poi aggiorna lo script Google
            (Conti → Scadenze → Bollette e busta paga) ed esegui <strong>installa</strong>: recupera anche i mesi passati.
          </p>
        ) : versamenti.length === 0 ? (
          <p className="text-xs text-zinc-400 mt-2">
            {statoTabella === 'caricamento' ? 'Caricamento…' : 'Nessun versamento ancora: arrivano con la prossima busta paga (o eseguendo di nuovo "installa" nello script Google).'}
          </p>
        ) : (
          <div className="mt-2 divide-y divide-white/5">
            {versamenti.slice(0, 12).map(v => {
              const div = divisioneContributi(v.contributi, config.aliquote);
              const dopoFoto = stato && v.mese > stato.fotografia.data.slice(0, 7);
              return (
                <div key={v.mese} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold capitalize">{meseIT(v.mese)}</p>
                    <p className="text-[11px] text-zinc-500">
                      TFR {euro(v.tfr)} · tuoi ~{euro(div.aderente)} · azienda ~{euro(div.azienda)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="cifra font-bold">{euro(Number(v.tfr) + Number(v.contributi))}</p>
                    <p className={`text-[10px] ${dopoFoto ? 'text-emerald-400' : 'text-zinc-500'}`}>{dopoFoto ? 'aggiunto alla stima' : 'già nel valore ufficiale'}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-zinc-500 mt-2">La divisione dei contributi fra te e l'azienda è stimata dalle aliquote ({config.aliquote.aderente}% e {config.aliquote.azienda}%).</p>
      </div>

      {/* QUANDO E QUANTO PUOI PRELEVARE */}
      <PrelieviFondoCard
        config={config}
        stato={stato}
        versamenti={versamenti}
        nascondiDati={nascondiDati}
        onCambiaRendimento={(r) => salva({ ...config, rendimento_atteso: r })}
        onApriDati={() => setModifica(true)}
      />

      {modifica && (
        <AggiornaFondoModal
          config={config}
          onClose={() => setModifica(false)}
          onSalva={(nuova) => { salva(nuova); setModifica(false); notify?.('Fondo pensione aggiornato'); }}
        />
      )}
    </div>
  );
}

function Composizione({ stima, euro }) {
  const voci = ['tfr', 'aderente', 'azienda', 'rendimento'];
  const positivi = voci.map(k => Math.max(0, stima[k]));
  const tot = positivi.reduce((t, v) => t + v, 0) || 1;
  return (
    <div className="mt-4">
      <div className="h-3 rounded-full overflow-hidden flex bg-zinc-800">
        {voci.map((k, i) => (
          <div key={k} style={{ width: `${positivi[i] / tot * 100}%`, background: COLORI[k] }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-3 text-xs">
        {voci.map(k => (
          <div key={k} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-zinc-400 min-w-0">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: COLORI[k] }} />
              <span className="truncate">{ETICHETTE[k]}</span>
            </span>
            <span className="cifra font-semibold">{euro(stima[k])}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Aggiornamento dal sito del fondo: posizione (fotografia), dedotti dell'anno, aliquote e impostazioni.
function AggiornaFondoModal({ config, onClose, onSalva }) {
  const ultima = config.fotografie[config.fotografie.length - 1];
  const testo = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  const [f, setF] = useState(() => ({
    nome: config.nome === 'Fondo pensione' ? '' : config.nome,
    profilo: config.profilo,
    data: ultima?.data || '',
    controvalore: testo(ultima?.controvalore),
    quote: testo(ultima?.quote),
    tfr: testo(ultima?.tfr),
    aderente: testo(ultima?.aderente),
    azienda: testo(ultima?.azienda),
    dedotti: testo(config.dedotti?.importo),
    aliqAderente: testo(config.aliquote.aderente),
    aliqAzienda: testo(config.aliquote.azienda),
    irpef: testo(config.aliquota_irpef),
    nascita: config.nascita,
    iscrizione: config.iscrizione,
    etaPensione: testo(config.eta_pensione)
  }));
  const [errore, setErrore] = useState('');

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const imposta = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));

  function conferma(e) {
    e.preventDefault();
    let nuova = {
      ...config,
      nome: f.nome.trim() || 'Fondo pensione',
      profilo: f.profilo.trim(),
      aliquote: { aderente: parseDecimal(f.aliqAderente, config.aliquote.aderente), azienda: parseDecimal(f.aliqAzienda, config.aliquote.azienda) },
      aliquota_irpef: Math.min(60, Math.max(0, parseDecimal(f.irpef, config.aliquota_irpef))),
      nascita: f.nascita || '',
      iscrizione: f.iscrizione || '',
      eta_pensione: Math.min(75, Math.max(57, Math.round(parseDecimal(f.etaPensione, config.eta_pensione))))
    };
    if (nuova.nascita && nuova.iscrizione && nuova.iscrizione < nuova.nascita) { setErrore('La data di iscrizione precede la data di nascita'); return; }
    const posizioneCompilata = f.data || f.controvalore;
    if (posizioneCompilata) {
      const v = validaFotografia({
        data: f.data,
        controvalore: parseDecimal(f.controvalore, NaN),
        quote: parseDecimal(f.quote, NaN),
        tfr: parseDecimal(f.tfr, 0),
        aderente: parseDecimal(f.aderente, 0),
        azienda: parseDecimal(f.azienda, 0)
      });
      if (!v.ok) { setErrore(v.motivo); return; }
      nuova = aggiungiFotografia(nuova, v.fotografia);
    }
    if (String(f.dedotti).trim() !== '') {
      const d = parseDecimal(f.dedotti, NaN);
      if (!Number.isFinite(d) || d < 0) { setErrore('Importo dei contributi dedotti non valido'); return; }
      const cambiato = !config.dedotti || Math.abs(config.dedotti.importo - d) > 0.004;
      nuova.dedotti = { importo: Math.round(d * 100) / 100, data: cambiato ? oggiISO() : config.dedotti.data };
    } else {
      nuova.dedotti = null;
    }
    onSalva(nuova);
  }

  const campo = (k, etichetta, props = {}) => (
    <label className="block">
      <span className="text-[11px] text-zinc-400 block mb-0.5">{etichetta}</span>
      <input
        value={f[k]}
        onChange={imposta(k)}
        inputMode="decimal"
        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:border-lavanda outline-none"
        {...props}
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={onClose}>
      <form
        onSubmit={conferma}
        onClick={e => e.stopPropagation()}
        className="w-full md:max-w-lg max-h-[92vh] overflow-y-auto overscroll-contain bg-zinc-900 border border-white/[0.08] rounded-t-3xl md:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 animate-in slide-in-from-bottom md:zoom-in-95"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">Aggiorna fondo pensione</h3>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="p-2 rounded-full hover:bg-zinc-800"><X className="w-5 h-5" /></button>
        </div>

        <ImportaEstratto config={config} onApplica={onSalva} />

        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Posizione (Home dell'area riservata)</p>
          <div className="grid grid-cols-2 gap-2">
            {campo('data', 'Posizione al', { type: 'date', inputMode: undefined })}
            {campo('controvalore', 'Controvalore (€)')}
            {campo('tfr', 'TFR (€)')}
            {campo('aderente', 'Aderente (€)')}
            {campo('azienda', 'Azienda (€)')}
            {campo('quote', 'Numero quote')}
          </div>
          <p className="text-[11px] text-zinc-500">Il rendimento si calcola da solo: controvalore − versato. Ogni aggiornamento resta nello storico.</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Contribuzione (pagina Contribuzione)</p>
          <div className="grid grid-cols-3 gap-2">
            {campo('aliqAderente', 'Tua %')}
            {campo('aliqAzienda', 'Azienda %')}
            {campo('dedotti', 'Dedotti quest\'anno (€)')}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Per calcolare i prelievi</p>
          <div className="grid grid-cols-3 gap-2">
            {campo('nascita', 'Data di nascita', { type: 'date', inputMode: undefined })}
            {campo('iscrizione', 'Prima iscrizione', { type: 'date', inputMode: undefined })}
            {campo('etaPensione', 'Età pensione')}
          </div>
          <p className="text-[11px] text-zinc-500">Prima iscrizione a un qualsiasi fondo pensione (conta anche un fondo precedente trasferito). Restano solo nelle tue impostazioni.</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Altro</p>
          <div className="grid grid-cols-3 gap-2">
            {campo('nome', 'Nome', { inputMode: 'text', placeholder: 'Fondo pensione' })}
            {campo('profilo', 'Profilo', { inputMode: 'text', placeholder: 'es. Crescita' })}
            {campo('irpef', 'Aliquota IRPEF %')}
          </div>
          <p className="text-[11px] text-zinc-500">Aliquota marginale per stimare il risparmio fiscale (33% fra 28.000 e 50.000 € nel 2026, più le addizionali).</p>
        </div>

        {errore && <p className="text-xs text-red-400">{errore}</p>}
        <button type="submit" className="w-full py-3 rounded-full bg-lavanda hover:bg-blue-300 text-inchiostro font-bold transition active:scale-95">
          Salva
        </button>
      </form>
    </div>
  );
}

// Import degli estratti conto annuali (PDF): pdf.js si scarica SOLO qui, al primo uso, e il file non lascia il dispositivo.
function ImportaEstratto({ config, onApplica }) {
  const [stato, setStato] = useState('pronto'); // pronto | lettura | anteprima
  const [risultati, setRisultati] = useState([]); // [{ nome, ok, estratto?, motivo? }]

  async function scegli(e) {
    const files = [...(e.target.files || [])].slice(0, 5);
    e.target.value = '';
    if (!files.length) return;
    setStato('lettura');
    const esiti = [];
    try {
      const { testoDaPdf } = await import('../utils/pdfTesto');
      for (const file of files) {
        try {
          const testo = await testoDaPdf(await file.arrayBuffer());
          esiti.push({ nome: file.name, ...leggiEstrattoConto(testo) });
        } catch (err) {
          esiti.push({ nome: file.name, ok: false, motivo: 'PDF non leggibile' });
          console.warn('[estratto fondo]', err);
        }
      }
    } catch (err) {
      console.warn('[estratto fondo] lettore PDF non disponibile', err);
      esiti.push({ nome: '', ok: false, motivo: 'Impossibile caricare il lettore PDF: controlla la connessione' });
    }
    setRisultati(esiti);
    setStato('anteprima');
  }

  const validi = useMemo(() => risultati.filter(r => r.ok).sort((a, b) => a.estratto.anno - b.estratto.anno), [risultati]);
  const anteprima = useMemo(() => validi.reduce((c, r) => applicaEstratto(c, r.estratto), config), [validi, config]);
  const fmt = (v) => formatCurrency(v);
  const dataIT = (iso) => iso ? iso.split('-').reverse().join('/') : '';

  if (stato !== 'anteprima') {
    return (
      <label className={`flex items-center gap-3 p-3.5 rounded-2xl border border-dashed border-lavanda/40 bg-lavanda/5 cursor-pointer hover:bg-lavanda/10 transition ${stato === 'lettura' ? 'opacity-70 pointer-events-none' : ''}`}>
        {stato === 'lettura' ? <Loader2 className="w-5 h-5 text-lavanda animate-spin" /> : <FileUp className="w-5 h-5 text-lavanda" />}
        <span className="min-w-0">
          <span className="block text-sm font-bold">{stato === 'lettura' ? 'Lettura in corso…' : 'Importa estratto conto (PDF)'}</span>
          <span className="block text-[11px] text-zinc-400">Prospetto annuale dall'area riservata (Documentazione). Puoi sceglierne più di uno. Il file resta sul dispositivo.</span>
        </span>
        <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={scegli} />
      </label>
    );
  }

  return (
    <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-white/[0.08] space-y-3">
      {risultati.map((r, i) => (
        <div key={i} className="text-xs">
          {r.ok ? (
            <div className="space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-emerald-400"><CheckCircle2 className="w-4 h-4" /> Estratto {r.estratto.anno}</p>
              <p className="text-zinc-300">
                Posizione al 31/12: <strong>{fmt(r.estratto.posizione)}</strong> · versato {fmt(r.estratto.versato)} · risultato {fmt(r.estratto.risultato)}
              </p>
              <p className="text-zinc-400">
                {r.estratto.divisione ? `TFR ${fmt(r.estratto.divisione.tfr)}, tuoi ${fmt(r.estratto.divisione.aderente)}, azienda ${fmt(r.estratto.divisione.azienda)}` : 'Divisione TFR/tuoi/azienda non leggibile: niente valore ufficiale da questo estratto'}
                {r.estratto.profilo ? ` · ${r.estratto.profilo}: ${r.estratto.quote} quote a ${String(r.estratto.valoreQuota).replace('.', ',')} €` : ''}
              </p>
              {r.estratto.covip && <p className="text-zinc-400">Proiezione del fondo: {fmt(r.estratto.covip.posizioneFinale)} alla pensione, rendita {fmt(r.estratto.covip.renditaAnnua)} l'anno</p>}
            </div>
          ) : (
            <p className="flex items-start gap-1.5 text-amber-300"><AlertCircle className="w-4 h-4 shrink-0" /> {r.nome ? `${r.nome}: ` : ''}{r.motivo}</p>
          )}
        </div>
      ))}
      {validi.length > 0 && anteprima.iscrizione !== config.iscrizione && (
        <p className="text-[11px] text-zinc-300">Data di adesione corretta: <strong>{dataIT(anteprima.iscrizione)}</strong>{config.iscrizione ? ` (prima ${dataIT(config.iscrizione)})` : ''}</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setRisultati([]); setStato('pronto'); }} className="py-2.5 rounded-full bg-zinc-800 text-sm font-semibold">Annulla</button>
        <button type="button" disabled={!validi.length} onClick={() => onApplica(anteprima)} className="py-2.5 rounded-full bg-lavanda text-inchiostro text-sm font-bold disabled:opacity-40">
          Applica {validi.length > 1 ? `${validi.length} estratti` : ''}
        </button>
      </div>
    </div>
  );
}

// Anno per anno: posizione e risultato da ogni estratto, andamento dell'anno in corso e valore quota
function StoricoFondo({ config, euro, onImporta }) {
  const { righe, inCorso } = useMemo(() => storicoAnni(config), [config]);
  const serie = useMemo(() => serieValoreQuota(config), [config]);
  if (!righe.length) {
    return (
      <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08]">
        <p className="text-sm font-bold">Anno per anno</p>
        <p className="text-xs text-zinc-400 mt-2">Importa gli estratti conto annuali (area riservata → Documentazione) per vedere com'è andato ogni anno, il valore della quota e la proiezione ufficiale del fondo.</p>
        <button type="button" onClick={onImporta} className="mt-3 px-4 py-2 rounded-full bg-lavanda text-inchiostro text-xs font-bold">Importa estratto conto</button>
      </div>
    );
  }
  return (
    <div className="p-5 rounded-2xl bg-zinc-900 border border-white/[0.08] space-y-3">
      <p className="text-sm font-bold">Anno per anno</p>
      <div className="divide-y divide-white/5">
        {righe.map(r => (
          <div key={r.anno} className="py-2.5 flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{r.anno}</p>
              <p className="text-[11px] text-zinc-500">
                Posizione al 31/12: {euro(r.posizione)}{r.rendimentoComparto !== null ? ` · comparto ${r.profilo.toLowerCase()} ${r.rendimentoComparto >= 0 ? '+' : ''}${String(r.rendimentoComparto).replace('.', ',')}%` : ''}
              </p>
            </div>
            {r.risultatoAnno !== null && r.risultatoAnno !== undefined && (
              <div className="text-right shrink-0">
                <p className={`cifra font-bold ${r.risultatoAnno >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{r.risultatoAnno >= 0 ? '+' : ''}{euro(r.risultatoAnno)}</p>
                <p className="text-[10px] text-zinc-500">risultato dell'anno</p>
              </div>
            )}
          </div>
        ))}
        {inCorso && (
          <div className="py-2.5 flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{inCorso.al.slice(0, 4)} finora</p>
              <p className="text-[11px] text-zinc-500">Valore quota da {String(inCorso.da).replace('.', ',')} a {String(inCorso.valoreQuota).replace('.', ',')} € (al {inCorso.al.split('-').reverse().join('/')})</p>
            </div>
            <p className={`cifra font-bold shrink-0 ${inCorso.variazioneQuota >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {inCorso.variazioneQuota >= 0 ? '+' : ''}{String(inCorso.variazioneQuota).replace('.', ',')}%
            </p>
          </div>
        )}
      </div>
      {serie.length >= 3 && <GraficoQuota serie={serie} />}
    </div>
  );
}

// Valore quota nel tempo: SVG leggero (niente Recharts, niente peso in più)
function GraficoQuota({ serie }) {
  const L = 300;
  const H = 70;
  const valori = serie.map(([, v]) => v);
  const min = Math.min(...valori);
  const max = Math.max(...valori);
  const span = max - min || 1;
  const punti = serie.map(([, v], i) => [i / (serie.length - 1) * L, H - 6 - (v - min) / span * (H - 12)]);
  const d = punti.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const primo = serie[0];
  const ultimo = serie[serie.length - 1];
  const dataBreve = (iso) => { const [a, m] = iso.split('-'); return `${m}/${a.slice(2)}`; };
  return (
    <div>
      <p className="text-[11px] text-zinc-400">Valore della quota</p>
      <svg viewBox={`0 0 ${L} ${H}`} className="w-full h-20 mt-1" preserveAspectRatio="none" role="img" aria-label={`Valore quota da ${primo[1]} a ${ultimo[1]} euro`}>
        <path d={`${d} L${L} ${H} L0 ${H} Z`} fill="#ABA9FF" opacity="0.12" />
        <path d={d} fill="none" stroke="#ABA9FF" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[10px] text-zinc-500">
        <span>{dataBreve(primo[0])} · {String(primo[1]).replace('.', ',')} €</span>
        <span>{dataBreve(ultimo[0])} · {String(ultimo[1]).replace('.', ',')} €</span>
      </div>
    </div>
  );
}
