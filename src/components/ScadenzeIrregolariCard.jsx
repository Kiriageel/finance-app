// Scadenze irregolari (condominio, bollette…): date e importi scelti a mano, pagamento registrato
// dall'utente con l'importo vero. Vive nello Scadenzario di ContiTab, che possiede lo stato dei piani
// (serve anche al calendario) e lo salva come preferenza sincronizzata.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Plus, Pencil, Trash2, Copy, X, Check, ChevronDown } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { registraOAccoda } from '../utils/operazioni';
import {
  rateDaPagare, segnaPagata, salvaPianoIn, eliminaPianoDa, duplicaPerAnnoSuccessivo, dataLocaleISO, aggiornaRata
} from '../utils/scadenzeIrregolari';
import ManigliaFoglio from './ManigliaFoglio';
import SelettoreCategoria from './SelettoreCategoria';

const dataBreve = (iso) => {
  const [a, m, g] = iso.split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Modifica di una singola rata (importo e data) senza pagarla. */
function ModificaRata({ rata, onSalva, onAnnulla }) {
  const [importo, setImporto] = useState(rata.importo ? String(rata.importo).replace('.', ',') : '');
  const [data, setData] = useState(rata.data);
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSalva({ data, importo: parseDecimal(importo, 0) || null }); }}
      className="grid grid-cols-2 gap-2 pt-1"
    >
      <div>
        <label className="text-[10px] text-zinc-400 block mb-0.5">Importo (€)</label>
        <input
          autoFocus
          inputMode="decimal"
          value={importo}
          onChange={e => setImporto(e.target.value)}
          placeholder="da definire"
          className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm font-bold"
        />
      </div>
      <div>
        <label className="text-[10px] text-zinc-400 block mb-0.5">Scadenza</label>
        <input type="date" value={data} onChange={e => setData(e.target.value || data)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm" />
      </div>
      <button type="button" onClick={onAnnulla} className="py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-semibold">Annulla</button>
      <button type="submit" className="py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold">Salva rata</button>
    </form>
  );
}

function quando(giorni) {
  if (giorni < 0) return { testo: `in ritardo di ${-giorni} ${giorni === -1 ? 'giorno' : 'giorni'}`, classe: 'text-red-400' };
  if (giorni === 0) return { testo: 'oggi', classe: 'text-amber-400' };
  if (giorni === 1) return { testo: 'domani', classe: 'text-amber-400' };
  return { testo: `tra ${giorni} giorni`, classe: giorni <= 7 ? 'text-amber-400' : 'text-zinc-500' };
}

export default function ScadenzeIrregolariCard({
  piani, onCambia, conti = [], categorie = [], inPagamento, setInPagamento, nascondiDati, onPatch, notify
}) {
  const [editor, setEditor] = useState(null); // piano in modifica (nuovo o esistente)
  const [aperto, setAperto] = useState(null); // id del piano espanso nell'elenco
  const [inModifica, setInModifica] = useState(null); // 'l-<rata>' (elenco da pagare) o 'p-<rata>' (dettaglio piano)

  function salvaRata(pianoId, rataId, valori) {
    onCambia(aggiornaRata(piani, pianoId, rataId, valori));
    setInModifica(null);
    notify('Rata aggiornata');
  }
  const daPagare = useMemo(() => rateDaPagare(piani, new Date(), 60), [piani]);
  const nomeConto = (id) => conti.find(c => c.id === id)?.nome || 'conto non trovato';

  function duplica(piano) {
    const copia = duplicaPerAnnoSuccessivo(piano);
    onCambia(salvaPianoIn(piani, copia));
    notify(`Creato "${copia.nome}": controlla gli importi dopo la riunione.`);
    setEditor(copia);
  }

  function elimina(piano) {
    const pagate = piano.rate.filter(r => r.pagata).length;
    const msg = `Eliminare il piano "${piano.nome}"?` + (pagate ? `\n\nI ${pagate} pagamenti già registrati restano tra i movimenti.` : '');
    if (!confirm(msg)) return;
    onCambia(eliminaPianoDa(piani, piano.id));
    if (aperto === piano.id) setAperto(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="font-bold text-sm text-white flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-violet-400" />
            Scadenze irregolari
          </h4>
          <p className="text-[11px] text-zinc-500 mt-0.5">Condominio, bollette…: date e importi li decidi tu, il pagamento lo confermi tu.</p>
        </div>
        <button
          type="button"
          onClick={() => setEditor({ id: null, nome: '', conto_id: conti[0]?.id || '', categoria_id: '', rate: [] })}
          className="shrink-0 px-3 py-2 rounded-xl bg-violet-500/15 text-violet-300 text-xs font-semibold flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Nuovo piano
        </button>
      </div>

      {daPagare.length > 0 && (
        <div className="rounded-2xl bg-zinc-950 border border-zinc-800 divide-y divide-zinc-800/60">
          {daPagare.map(({ piano, rata, giorni }) => (
            <RigaDaPagare
              key={`${rata.id}-${rata.importo}`}
              piano={piano}
              rata={rata}
              giorni={giorni}
              aperta={inPagamento === rata.id}
              onApri={() => { setInModifica(null); setInPagamento(inPagamento === rata.id ? null : rata.id); }}
              inModifica={inModifica === `l-${rata.id}`}
              onModifica={() => { setInPagamento(null); setInModifica(inModifica === `l-${rata.id}` ? null : `l-${rata.id}`); }}
              onSalvaModifica={(valori) => salvaRata(piano.id, rata.id, valori)}
              conti={conti}
              nascondiDati={nascondiDati}
              onPagata={(pagamento) => {
                onCambia(segnaPagata(piani, piano.id, rata.id, pagamento));
                setInPagamento(null);
              }}
              onPatch={onPatch}
              notify={notify}
            />
          ))}
        </div>
      )}

      {piani.length > 0 ? (
        <div className="space-y-2">
          {piani.map(piano => {
            const pagate = piano.rate.filter(r => r.pagata).length;
            const totale = piano.rate.reduce((s, r) => s + (r.pagata ? r.pagata.importo : (r.importo || 0)), 0);
            const daDefinire = piano.rate.some(r => !r.pagata && !r.importo);
            const espanso = aperto === piano.id;
            return (
              <div key={piano.id} className="rounded-2xl bg-zinc-950/60 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setAperto(espanso ? null : piano.id)}
                  className="w-full p-3 flex items-center justify-between gap-3 text-left"
                  aria-expanded={espanso}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-200 truncate">{piano.nome}</p>
                    <p className="text-[11px] text-zinc-500">
                      {pagate}/{piano.rate.length} pagate · {nomeConto(piano.conto_id)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-zinc-300">{formatCurrency(totale, nascondiDati)}{daDefinire ? '+' : ''}</span>
                    <ChevronDown className={`w-4 h-4 text-zinc-500 transition-transform ${espanso ? 'rotate-180' : ''}`} />
                  </div>
                </button>
                {espanso && (
                  <div className="px-3 pb-3 space-y-2">
                    <div className="divide-y divide-zinc-800/60 text-xs">
                      {piano.rate.length === 0 && <p className="py-2 text-zinc-500">Nessuna rata: tocca Modifica per aggiungerle.</p>}
                      {piano.rate.map(r => (
                        <div key={r.id} className="py-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={r.pagata ? 'text-zinc-500' : 'text-zinc-300'}>{dataBreve(r.data)}</span>
                            <div className="flex items-center gap-1">
                              <span className={r.pagata ? 'text-emerald-400' : r.importo ? 'text-zinc-200 font-semibold' : 'text-zinc-500 italic'}>
                                {r.pagata
                                  ? <>✓ {formatCurrency(r.pagata.importo, nascondiDati)}</>
                                  : r.importo ? formatCurrency(r.importo, nascondiDati) : 'da definire'}
                              </span>
                              {!r.pagata && (
                                <button
                                  type="button"
                                  onClick={() => setInModifica(inModifica === `p-${r.id}` ? null : `p-${r.id}`)}
                                  className="p-2 -my-1 rounded-lg text-zinc-500 hover:text-violet-300"
                                  aria-label="Modifica rata"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                          {inModifica === `p-${r.id}` && !r.pagata && (
                            <ModificaRata rata={r} onSalva={(v) => salvaRata(piano.id, r.id, v)} onAnnulla={() => setInModifica(null)} />
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
                      <button type="button" onClick={() => setEditor(piano)} className="py-2 rounded-xl bg-zinc-800 text-zinc-200 flex items-center justify-center gap-1">
                        <Pencil className="w-3.5 h-3.5" /> Modifica
                      </button>
                      <button type="button" onClick={() => duplica(piano)} className="py-2 rounded-xl bg-zinc-800 text-zinc-200 flex items-center justify-center gap-1" title="Stesse date l'anno dopo, importi da confermare">
                        <Copy className="w-3.5 h-3.5" /> Anno dopo
                      </button>
                      <button type="button" onClick={() => elimina(piano)} className="py-2 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center gap-1">
                        <Trash2 className="w-3.5 h-3.5" /> Elimina
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-zinc-500 text-center py-3 bg-zinc-950/40 border border-dashed border-zinc-800 rounded-2xl">
          Nessun piano. Esempio: "Condominio 2027" con le rate decise in riunione, o "Bolletta luce" ogni 2 mesi.
        </p>
      )}

      {editor && (
        <EditorPiano
          piano={editor}
          conti={conti}
          categorie={categorie}
          onClose={() => setEditor(null)}
          onSalva={(piano) => {
            onCambia(salvaPianoIn(piani, piano));
            setEditor(null);
            notify('Piano salvato');
          }}
        />
      )}
    </div>
  );
}

function RigaDaPagare({ piano, rata, giorni, aperta, onApri, inModifica, onModifica, onSalvaModifica, conti, nascondiDati, onPagata, onPatch, notify }) {
  const q = quando(giorni);
  const [importo, setImporto] = useState(rata.importo ? String(rata.importo).replace('.', ',') : '');
  const [data, setData] = useState(() => dataLocaleISO());
  const [contoId, setContoId] = useState(piano.conto_id || conti[0]?.id || '');
  const [salvo, setSalvo] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (aperta) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [aperta]);

  async function registra(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    if (!(imp > 0)) return notify('Inserisci l\'importo pagato', 'error');
    if (!conti.some(c => c.id === contoId)) return notify('Scegli il conto da cui hai pagato', 'error');
    setSalvo(true);
    try {
      const { patch, inCoda } = await registraOAccoda({
        transazioni: [{
          importo: -imp,
          // mezzogiorno locale: la data resta quella scelta in qualsiasi fuso
          data: new Date(`${data}T12:00:00`).toISOString(),
          nota: `Scadenza: ${piano.nome}`,
          conto_id: contoId,
          categoria_id: piano.categoria_id || null
        }]
      });
      onPatch(patch);
      onPagata({ data, importo: imp });
      notify(inCoda ? 'Pagamento salvato: verrà inviato appena torni online' : `Pagamento di "${piano.nome}" registrato`);
    } catch (err) {
      notify(err.message || 'Errore durante la registrazione', 'error');
    } finally {
      setSalvo(false);
    }
  }

  return (
    <div ref={ref} className="p-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-zinc-200 truncate">{piano.nome}</p>
          <p className="text-[11px]">
            <span className="text-zinc-400">{dataBreve(rata.data)}</span> · <span className={q.classe}>{q.testo}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onModifica}
            className={`text-sm font-bold flex items-center gap-1 rounded-lg px-1.5 py-2 -my-1 ${rata.importo ? 'text-white' : 'text-zinc-500 italic text-xs'} ${inModifica ? 'bg-zinc-800' : ''}`}
            title="Modifica importo e data"
          >
            {rata.importo ? formatCurrency(rata.importo, nascondiDati) : 'importo da inserire'}
            <Pencil className="w-3 h-3 text-zinc-500 not-italic" />
          </button>
          <button
            type="button"
            onClick={onApri}
            className={`px-3 py-2 rounded-lg text-xs font-semibold ${aperta ? 'bg-zinc-800 text-zinc-300' : 'bg-violet-500/15 text-violet-300'}`}
          >
            {aperta ? 'Chiudi' : 'Paga'}
          </button>
        </div>
      </div>
      {inModifica && <ModificaRata rata={rata} onSalva={onSalvaModifica} onAnnulla={onModifica} />}
      {aperta && (
        <form onSubmit={registra} className="grid grid-cols-2 gap-2 pt-1">
          <div className="col-span-2 sm:col-span-1">
            <label className="text-[10px] text-zinc-400 block mb-0.5">Importo pagato (€)</label>
            <input
              autoFocus
              inputMode="decimal"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              placeholder="es. 84,30"
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm font-bold"
            />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className="text-[10px] text-zinc-400 block mb-0.5">Data del pagamento</label>
            <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm" />
          </div>
          <div className="col-span-2">
            <label className="text-[10px] text-zinc-400 block mb-0.5">Dal conto</label>
            <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm">
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <button type="submit" disabled={salvo} className="col-span-2 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-1.5">
            <Check className="w-4 h-4" /> {salvo ? 'Registrazione…' : 'Registra pagamento'}
          </button>
        </form>
      )}
    </div>
  );
}

const PASSI = [
  { id: 1, nome: 'Ogni mese', volte: 12 },
  { id: 2, nome: 'Ogni 2 mesi', volte: 6 },
  { id: 3, nome: 'Ogni 3 mesi', volte: 4 },
  { id: 6, nome: 'Ogni 6 mesi', volte: 2 }
];

function EditorPiano({ piano, conti, categorie, onClose, onSalva }) {
  const [nome, setNome] = useState(piano.nome);
  const [contoId, setContoId] = useState(piano.conto_id || conti[0]?.id || '');
  const [categoriaId, setCategoriaId] = useState(piano.categoria_id || '');
  const [rate, setRate] = useState(() => piano.rate.map(r => ({
    ...r, importoTesto: r.importo ? String(r.importo).replace('.', ',') : ''
  })));
  const [generaDa, setGeneraDa] = useState(() => dataLocaleISO());
  const [passo, setPasso] = useState(2);
  const uscite = useMemo(() => categorie.filter(c => !c.is_entrata), [categorie]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const nuovaRata = (data = dataLocaleISO()) => ({ id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`, data, importo: null, importoTesto: '', pagata: null });

  function genera() {
    const p = PASSI.find(x => x.id === Number(passo));
    const [a, m, g] = generaDa.split('-').map(Number);
    const nuove = Array.from({ length: p.volte }, (_, k) => {
      const mese = m - 1 + k * p.id;
      const ultimo = new Date(a, mese + 1, 0).getDate();
      return nuovaRata(dataLocaleISO(new Date(a, mese, Math.min(g, ultimo))));
    });
    setRate(prev => [...prev, ...nuove]);
  }

  function salva(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    onSalva({
      id: piano.id || undefined,
      nome: nome.trim(),
      conto_id: contoId,
      categoria_id: categoriaId,
      rate: rate.map(r => ({ id: r.id, data: r.data, importo: r.pagata ? r.importo : (parseDecimal(r.importoTesto, 0) || null), pagata: r.pagata }))
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-lg space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">{piano.id ? 'Modifica piano' : 'Nuovo piano di scadenze'}</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <input
          required
          value={nome}
          onChange={e => setNome(e.target.value)}
          placeholder="Nome (es. Condominio 2027, Bolletta luce)"
          className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-zinc-400 block mb-0.5">Conto abituale</label>
            <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-zinc-400 block mb-0.5">Categoria</label>
            <SelettoreCategoria categorie={uscite} valore={categoriaId} onChange={setCategoriaId} compatto />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-300">Rate ({rate.length})</p>
          {rate.length === 0 && <p className="text-[11px] text-zinc-500">Aggiungi le date una per una o generale qui sotto. L'importo puoi lasciarlo vuoto (es. bollette) e inserirlo quando paghi.</p>}
          {rate.map((r, i) => (
            <div key={r.id} className="flex items-center gap-2">
              <input
                type="date"
                value={r.data}
                disabled={!!r.pagata}
                onChange={e => setRate(prev => prev.map((x, k) => (k === i ? { ...x, data: e.target.value || x.data } : x)))}
                className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-sm disabled:opacity-50"
              />
              {r.pagata ? (
                <span className="w-28 text-right text-xs text-emerald-400">✓ {formatCurrency(r.pagata.importo)}</span>
              ) : (
                <input
                  inputMode="decimal"
                  value={r.importoTesto}
                  onChange={e => setRate(prev => prev.map((x, k) => (k === i ? { ...x, importoTesto: e.target.value } : x)))}
                  placeholder="€ da definire"
                  className="w-28 bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-sm"
                />
              )}
              <button
                type="button"
                onClick={() => setRate(prev => prev.filter((_, k) => k !== i))}
                className="p-2 rounded-lg text-zinc-500 hover:text-red-400"
                aria-label="Togli rata"
                title={r.pagata ? 'Toglie la rata dal piano: il movimento registrato resta' : 'Togli rata'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => setRate(prev => [...prev, nuovaRata()])} className="w-full py-2 rounded-xl border border-dashed border-zinc-700 text-zinc-300 text-xs font-semibold">
            + Aggiungi rata
          </button>
          <div className="flex items-end gap-2 p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800">
            <div className="flex-1 min-w-0">
              <label className="text-[10px] text-zinc-400 block mb-0.5">Genera per un anno dal</label>
              <input type="date" value={generaDa} onChange={e => setGeneraDa(e.target.value || generaDa)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-2.5 py-2 text-sm" />
            </div>
            <select value={passo} onChange={e => setPasso(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-sm">
              {PASSI.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            <button type="button" onClick={genera} className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-semibold">Genera</button>
          </div>
        </div>

        <button type="submit" className="w-full py-3 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-xl">Salva piano</button>
      </form>
    </div>
  );
}
