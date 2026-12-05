import React, { useState, useMemo, useEffect } from 'react';
import { useTrascinaPerChiudere } from '../utils/useTrascinaPerChiudere';
import {
  X, Split, Plus, Trash2, CheckCircle2, AlertCircle, Landmark,
  Calendar, Tag, Pencil, Clock, ArrowRightLeft, Target, ArrowDownRight, ArrowUpRight, Sparkles
} from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { evaluateSimpleMath, TASSI_VALUTE } from '../utils/mathParser';
import { Users } from 'lucide-react';
import { parseDecimal } from '../utils/db';
import { registraOAccoda } from '../utils/operazioni';
import { getTasso, isTassoLive } from '../utils/valute';
import { iconaCategoria, coloreCategoria, sfondoTenue } from '../utils/aspetto';
import { creaSuggeritore } from '../utils/categorizer';

export default function AggiungiTransazioneModal({ conti = [], categorie = [], obiettivi = [], transazioni = [], onClose, onSaved, notify }) {
  const { foglioRef, maniglia } = useTrascinaPerChiudere(onClose);
  const [tipo, setTipo] = useState(0); // 0 = Normale, 1 = Giroconto, 2 = Obiettivo
  const [importo, setImporto] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [nota, setNota] = useState('');
  // Preselezioni intelligenti: ultimo conto usato e prima categoria di USCITA (l'operazione più frequente)
  const contoPreferito = (() => {
    const last = localStorage.getItem('finance_app_last_conto');
    return conti.some(c => c.id === last) ? last : (conti[0]?.id || '');
  })();
  const categoriaPreferita = (categorie.find(c => !c.is_entrata) || categorie[0])?.id || '';
  const [contoId, setContoId] = useState(contoPreferito);
  const [categoriaId, setCategoriaId] = useState(categoriaPreferita);
  // Finché l'utente non sceglie a mano, la categoria segue il suggerimento dato dalla nota
  const [categoriaScelta, setCategoriaScelta] = useState(false);
  const [contoOrigineId, setContoOrigineId] = useState(contoPreferito);
  const [contoDestId, setContoDestId] = useState((conti.find(c => c.id !== contoPreferito) || conti[0])?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [isSplit, setIsSplit] = useState(false);
  const [valuta, setValuta] = useState('EUR');
  const [isRimborsabile, setIsRimborsabile] = useState(false);
  const [valoreOrario] = useState(() => {
    const v = parseFloat(localStorage.getItem('finance_app_hourly_rate'));
    return !isNaN(v) && v > 0 ? v : null;
  });
  const [splitRows, setSplitRows] = useState([
    { id: 1, categoriaId: categoriaPreferita, importo: '', nota: '' },
    { id: 2, categoriaId: categoriaPreferita, importo: '', nota: '' }
  ]);

  // Esc chiude il modale (desktop)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleImportoBlur() {
    if (/[+\-*\/]/.test(importo)) {
      const res = evaluateSimpleMath(importo);
      if (res !== null) {
        setImporto(String(res));
      }
    }
  }

  function aggiungiOperatore(op) {
    if (!importo.trim()) return;
    // Se l'espressione contiene già un operatore, prima risolvi
    if (/[+\-*\/]/.test(importo.trim().slice(1))) {
      const res = evaluateSimpleMath(importo);
      if (res !== null) {
        setImporto(`${res} ${op} `);
        return;
      }
    }
    setImporto(prev => `${prev.trim()} ${op} `);
  }

  function calcolaRisultato() {
    if (/[+\-*\/]/.test(importo)) {
      const res = evaluateSimpleMath(importo);
      if (res !== null) {
        setImporto(String(res));
      }
    }
  }

  function aggiungiChip(valore) {
    const cur = parseFloat(importo.replace(',', '.')) || 0;
    const nuovo = Math.max(0, Math.round((cur + valore) * 100) / 100);
    setImporto(String(nuovo));
  }

  function arrotondaImporto() {
    const cur = parseFloat(importo.replace(',', '.')) || 0;
    if (cur > 0) {
      setImporto(String(Math.ceil(cur)));
    }
  }

  // Importo convertito in EUR se valuta estera
  const importoInEUR = useMemo(() => {
    const num = Math.abs(parseDecimal(importo, 0));
    if (num <= 0) return 0;
    if (valuta === 'EUR') return num;
    const tasso = getTasso(valuta) || 1;
    return Math.round((num / tasso) * 100) / 100;
  }, [importo, valuta]);

  // Autocompletamento intelligente delle note basato sulla cronologia delle transazioni
  const suggerimentiNote = useMemo(() => {
    if (!nota || nota.trim().length < 2) return [];
    const query = nota.toLowerCase().trim();
    const conteggi = new Map();

    (transazioni || []).forEach(t => {
      const n = (t.nota || '').trim();
      if (!n || n.length < 2) return;
      if (n.toLowerCase().includes(query) && n.toLowerCase() !== query) {
        if (!conteggi.has(n)) {
          conteggi.set(n, { nota: n, count: 1, categoria_id: t.categoria_id, conto_id: t.conto_id });
        } else {
          conteggi.get(n).count += 1;
        }
      }
    });

    return Array.from(conteggi.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
  }, [transazioni, nota]);

  function applicaSuggerimento(suggerito) {
    setNota(suggerito.nota);
    if (suggerito.categoria_id && !isSplit && tipo === 0) {
      scegliCategoria(suggerito.categoria_id);
    }
  }

  function scegliCategoria(id) {
    setCategoriaId(id);
    setCategoriaScelta(true);
  }

  // Categoria suggerita dalla nota, imparando dalle scelte passate (poi dalle regole fisse)
  const suggerisciCategoria = useMemo(() => creaSuggeritore(transazioni, categorie), [transazioni, categorie]);
  const suggerimentoCategoria = useMemo(() => {
    if (tipo !== 0 || isSplit || nota.trim().length < 3) return null;
    return suggerisciCategoria(nota);
  }, [suggerisciCategoria, nota, tipo, isSplit]);

  useEffect(() => {
    if (!categoriaScelta && suggerimentoCategoria) setCategoriaId(suggerimentoCategoria.categoria.id);
  }, [suggerimentoCategoria, categoriaScelta]);

  // Le 6 categorie più usate negli ultimi 90 giorni: un tocco invece del menu a tendina
  const categorieFrequenti = useMemo(() => {
    const limite = Date.now() - 90 * 86400000;
    const conteggi = new Map();
    for (const t of transazioni || []) {
      if (!t.categoria_id || new Date(t.data).getTime() < limite) continue;
      conteggi.set(t.categoria_id, (conteggi.get(t.categoria_id) || 0) + 1);
    }
    const ordinate = categorie
      .filter(c => conteggi.has(c.id))
      .sort((a, b) => conteggi.get(b.id) - conteggi.get(a.id));
    // Senza storico: le prime categorie di uscita
    const lista = ordinate.length ? ordinate : categorie.filter(c => !c.is_entrata);
    return lista.slice(0, 6);
  }, [transazioni, categorie]);

  const catSelezionata = useMemo(() => {
    return categorie.find(c => c.id === categoriaId) || null;
  }, [categorie, categoriaId]);

  const sommaSplit = useMemo(() => {
    return splitRows.reduce((s, r) => s + Math.abs(parseDecimal(r.importo, 0)), 0);
  }, [splitRows]);

  function addSplitRow() {
    setSplitRows(prev => [
      ...prev,
      { id: Date.now(), categoriaId: categoriaPreferita, importo: '', nota: '' }
    ]);
  }

  function removeSplitRow(id) {
    if (splitRows.length <= 2) return notify('Servono almeno due righe per la divisione', 'error');
    setSplitRows(prev => prev.filter(r => r.id !== id));
  }

  function updateSplitRow(id, field, value) {
    setSplitRows(prev => prev.map(r => r.id === id ? { ...r, [field]: value } : r));
  }

  async function handleSave(e) {
    e.preventDefault();
    if (saving) return; // evita doppio salvataggio con doppio tap

    // Se l'utente ha scritto un'espressione (es. "12,50+8") e preme subito Salva, la risolviamo qui:
    // prima veniva salvato solo il primo numero.
    const espressione = /[+\-*\/]/.test(importo.trim().slice(1)) ? evaluateSimpleMath(importo) : null;
    const rawVal = Math.abs(espressione ?? parseDecimal(importo, 0));
    if (rawVal <= 0) return notify('Inserisci un importo valido', 'error');
    if (espressione !== null) setImporto(String(espressione));

    const tasso = getTasso(valuta) || 1;
    const inEUR = (v) => (valuta === 'EUR' ? v : Math.round((v / tasso) * 100) / 100);
    const val = inEUR(rawVal);

    setSaving(true);
    const dataISO = new Date(data).toISOString();

    // Costruzione della nota finale con tag e valuta estera
    let notaFinale = nota.trim();
    if (valuta !== 'EUR') {
      notaFinale = `[${rawVal.toFixed(2)} ${valuta}] ${notaFinale}`.trim();
    }
    if (tipo === 0 && isRimborsabile && !notaFinale.includes('#rimborsabile')) {
      notaFinale = `${notaFinale} #rimborsabile`.trim();
    }

    // Validazione e costruzione dell'operazione, poi UNA sola scrittura atomica (o coda offline)
    const fallisci = (msg) => { notify(msg, 'error'); setSaving(false); };
    let operazione;

    if (tipo === 0) {
      const conto = conti.find(c => c.id === contoId);
      if (!conto) return fallisci('Seleziona un conto');

      if (isSplit) {
        // Il confronto avviene nella valuta inserita; la conversione in EUR si fa riga per riga
        const simbolo = TASSI_VALUTE[valuta]?.simbolo || '€';
        const diff = Math.abs(rawVal - sommaSplit);
        if (diff > 0.01) {
          return fallisci(`La somma delle quote (${sommaSplit.toFixed(2)} ${simbolo}) non coincide con il totale (${rawVal.toFixed(2)} ${simbolo})`);
        }
        const records = [];
        for (const row of splitRows) {
          const rowVal = inEUR(Math.abs(parseDecimal(row.importo, 0)));
          if (rowVal <= 0) continue;
          const cat = categorie.find(c => c.id === row.categoriaId);
          const rNota = row.nota ? (notaFinale ? `${notaFinale} (${row.nota})` : row.nota) : notaFinale;
          records.push({
            importo: cat?.is_entrata ? rowVal : -rowVal,
            data: dataISO,
            nota: rNota,
            conto_id: conto.id,
            categoria_id: cat ? cat.id : null
          });
        }
        operazione = { transazioni: records };
      } else {
        const cat = categorie.find(c => c.id === categoriaId);
        if (!cat) return fallisci('Seleziona una categoria');
        operazione = {
          transazioni: [{ importo: cat.is_entrata ? val : -val, data: dataISO, nota: notaFinale, conto_id: conto.id, categoria_id: cat.id }]
        };
      }
    } else if (tipo === 1) {
      const orig = conti.find(c => c.id === contoOrigineId);
      const dest = conti.find(c => c.id === contoDestId);
      if (!orig || !dest || orig.id === dest.id) return fallisci('Seleziona due conti diversi');
      operazione = {
        transazioni: [
          { importo: -val, data: dataISO, nota: notaFinale || `Giroconto verso ${dest.nome}`, conto_id: orig.id, categoria_id: null },
          { importo: val, data: dataISO, nota: notaFinale || `Giroconto da ${orig.nome}`, conto_id: dest.id, categoria_id: null }
        ]
      };
    } else {
      const conto = conti.find(c => c.id === contoId);
      const ob = obiettivi.find(o => o.id === obiettivoId);
      if (!conto || !ob) return fallisci('Seleziona conto e obiettivo');
      operazione = {
        transazioni: [{ importo: -val, data: dataISO, nota: notaFinale || `Versamento: ${ob.nome}`, conto_id: conto.id, categoria_id: null }],
        obiettivoId: ob.id,
        obiettivoDelta: val
      };
    }

    try {
      const { patch, inCoda } = await registraOAccoda(operazione);
      localStorage.setItem('finance_app_last_conto', tipo === 1 ? contoOrigineId : contoId);
      onSaved(patch, inCoda);
    } catch (err) {
      notify(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in">
      <div ref={foglioRef} className="bg-zinc-900 border border-zinc-800 w-full max-w-lg rounded-t-[2.5rem] md:rounded-[2.5rem] p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl shadow-black/90 space-y-5 animate-in slide-in-from-bottom">
        
        {/* iOS GRABBER BAR & HEADER: trascinando verso il basso si chiude */}
        <div {...maniglia} className="-mx-6 -mt-6 px-6 pt-3 pb-1 cursor-grab">
          <div className="w-10 h-1.5 rounded-full bg-zinc-600 mx-auto mb-4 md:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight">Nuova Operazione</h3>
              <p className="text-xs text-zinc-400">Registra un movimento nei tuoi conti</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition active:scale-95"
              aria-label="Chiudi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* SEGMENTED CONTROL: NORMALE | GIROCONTO | OBIETTIVO */}
        <div className="bg-zinc-950/80 p-1 rounded-2xl border border-zinc-800/80 grid grid-cols-3 gap-1 shadow-inner">
          {[
            { id: 0, label: 'Spesa / Entrata', icon: ArrowRightLeft },
            { id: 1, label: 'Giroconto', icon: ArrowRightLeft },
            { id: 2, label: 'Obiettivo', icon: Target }
          ].map(item => {
            const active = tipo === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTipo(item.id)}
                className={`py-2.5 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 ${
                  active
                    ? 'bg-gradient-to-b from-zinc-800 to-zinc-900 text-white shadow-md border border-zinc-700/60'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          
          {/* DISPLAY IMPORTO PRINCIPALE (Stile Fintech / Revolut) */}
          <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-3xl p-5 text-center relative focus-within:border-blue-500/60 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all shadow-inner">
            <div className="inline-flex items-center gap-1.5 mb-2 px-3 py-1 rounded-full text-xs font-bold transition">
              {tipo === 0 ? (
                catSelezionata?.is_entrata ? (
                  <span className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5" /> Entrata
                  </span>
                ) : (
                  <span className="bg-zinc-800/80 border border-zinc-700/60 text-zinc-300 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                    <ArrowDownRight className="w-3.5 h-3.5 text-zinc-400" /> Uscita
                  </span>
                )
              ) : tipo === 1 ? (
                <span className="bg-blue-500/15 border border-blue-500/30 text-blue-300 px-2.5 py-0.5 rounded-full">
                  🔄 Giroconto tra conti
                </span>
              ) : (
                <span className="bg-purple-500/15 border border-purple-500/30 text-purple-300 px-2.5 py-0.5 rounded-full">
                  🎯 Versamento salva-salvadanaio
                </span>
              )}
            </div>

            <div className="flex items-center justify-center gap-1">
              {/* Selettore Valuta */}
              <select
                value={valuta}
                onChange={e => setValuta(e.target.value)}
                className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-1 text-sm font-bold text-zinc-300 focus:outline-none cursor-pointer"
                title="Seleziona valuta di spesa"
              >
                {Object.entries(TASSI_VALUTE).map(([cod, info]) => (
                  <option key={cod} value={cod}>{info.simbolo} {cod}</option>
                ))}
              </select>

              <input
                type="text"
                inputMode="decimal"
                required
                autoFocus
                placeholder="0,00"
                value={importo}
                onChange={e => setImporto(e.target.value)}
                onBlur={handleImportoBlur}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === '=') {
                    e.preventDefault();
                    handleImportoBlur();
                  }
                }}
                className="w-44 sm:w-60 text-4xl sm:text-5xl font-black text-white text-center bg-transparent focus:outline-none placeholder-zinc-700 tracking-tight"
              />
            </div>

            {/* Anteprima conversione se valuta estera */}
            {valuta !== 'EUR' && Number(importoInEUR) > 0 && (
              <p className="text-xs text-blue-400 font-semibold mt-1">
                ≈ {formatCurrency(importoInEUR)} (tasso{isTassoLive(valuta) ? ' live' : ''}: 1 € = {Number(getTasso(valuta)).toLocaleString('it-IT', { maximumFractionDigits: 4 })} {valuta})
              </p>
            )}

            {/* BADGE ORE DI LAVORO (Finanza Comportamentale) */}
            {valoreOrario && Number(importoInEUR) > 0 && tipo === 0 && (
              <div className="pt-1.5">
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  Equivale a {(importoInEUR / valoreOrario).toFixed(1)} ore di lavoro
                  {(importoInEUR / valoreOrario) >= 7.5 && ` (~${((importoInEUR / valoreOrario) / 7.5).toFixed(1)} gg)`}
                </span>
              </div>
            )}

            {/* TASTI CALCOLATRICE & OPERATORI MATEMATICI (+, -, ×, ÷, =) */}
            <div className="flex flex-col items-center gap-2 pt-3">
              <div className="flex items-center justify-center gap-1.5">
                {[
                  { label: '+', op: '+' },
                  { label: '−', op: '-' },
                  { label: '×', op: '*' },
                  { label: '÷', op: '/' }
                ].map(({ label, op }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => aggiungiOperatore(op)}
                    className="w-10 h-8 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 font-bold text-sm flex items-center justify-center active:scale-95 transition"
                    title={`Operazione ${label}`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={calcolaRisultato}
                  className="px-3.5 h-8 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 font-bold text-sm flex items-center justify-center active:scale-95 transition"
                  title="Calcola risultato"
                >
                  =
                </button>
                <button
                  type="button"
                  onClick={() => setImporto('')}
                  className="px-2.5 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white font-bold text-xs flex items-center justify-center active:scale-95 transition"
                  title="Azzera importo"
                >
                  C
                </button>
              </div>

              {/* CHIP RAPIDI (+5€, +10€, +20€, +50€, Arrotonda) */}
              <div className="flex items-center justify-center gap-1.5 overflow-x-auto scrollbar-none">
                {[5, 10, 20, 50].map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => aggiungiChip(val)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-zinc-300 active:scale-95 transition"
                  >
                    +{val} {TASSI_VALUTE[valuta].simbolo}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={arrotondaImporto}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-semibold text-zinc-400 active:scale-95 transition"
                >
                  Arrotonda
                </button>
              </div>
            </div>
          </div>

          {/* RAGGRUPPAMENTO CAMPI IN CARD STILE IOS */}
          <div className="bg-zinc-950/70 border border-zinc-800/80 rounded-3xl divide-y divide-zinc-800/80 overflow-hidden shadow-sm">
            
            {/* CELLA 1: CONTO E DATA (Affiancati con spaziatura perfetta) */}
            <div className="grid grid-cols-2 divide-x divide-zinc-800/80">
              <div className="p-3.5 min-w-0">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <Landmark className="w-3 h-3 text-blue-400" /> {tipo === 1 ? 'Da Conto' : 'Conto'}
                </span>
                <select
                  value={tipo === 1 ? contoOrigineId : contoId}
                  onChange={e => tipo === 1 ? setContoOrigineId(e.target.value) : setContoId(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer truncate"
                >
                  <option value="" disabled className="bg-zinc-900 text-zinc-400">Seleziona conto...</option>
                  {conti.map(c => (
                    <option key={c.id} value={c.id} className="bg-zinc-900 text-white">{c.nome}</option>
                  ))}
                </select>
              </div>

              <div className="p-3.5 min-w-0">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <Calendar className="w-3 h-3 text-blue-400" /> Data
                </span>
                <input
                  type="date"
                  value={data}
                  onChange={e => setData(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* TOGGLE SPESA ANTICIPATA / DA RIMBORSARE (ha senso solo per spese normali) */}
            {tipo === 0 && <div className="p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <div>
                  <p className="text-xs font-semibold text-zinc-200">Spesa anticipata per altri</p>
                  <p className="text-[10px] text-zinc-500">Aggiunge il promemoria credito da riscuotere</p>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRimborsabile}
                  onChange={e => setIsRimborsabile(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>}

            {/* CELLA 2: CASO NORMALE -> CATEGORIA & OPZIONE SPLIT */}
            {tipo === 0 && (
              <div className="p-3.5 space-y-2">
                {!isSplit ? (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1">
                        <Tag className="w-3 h-3 text-blue-400" /> Categoria
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsSplit(true)}
                        className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
                      >
                        <Split className="w-3 h-3" /> Dividi spesa
                      </button>
                    </div>
                    {categorieFrequenti.length > 0 && (
                      <div className="grid grid-cols-3 gap-1.5 mb-2" role="radiogroup" aria-label="Categorie più usate">
                        {categorieFrequenti.map(c => {
                          const Icona = iconaCategoria(c);
                          const colore = coloreCategoria(c);
                          const attiva = c.id === categoriaId;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              role="radio"
                              aria-checked={attiva}
                              onClick={() => scegliCategoria(c.id)}
                              className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl border text-[11px] font-semibold transition active:scale-95 ${
                                attiva ? 'border-transparent text-white' : 'border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:bg-zinc-800'
                              }`}
                              style={attiva ? { backgroundColor: sfondoTenue(colore, 0.28), boxShadow: `inset 0 0 0 1.5px ${colore}` } : undefined}
                            >
                              <Icona className="w-5 h-5" style={{ color: colore }} />
                              <span className="truncate max-w-full">{c.nome}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <select
                      value={categoriaId}
                      onChange={e => scegliCategoria(e.target.value)}
                      aria-label="Tutte le categorie"
                      className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer"
                    >
                      <option value="" disabled className="bg-zinc-900 text-zinc-400">Seleziona categoria...</option>
                      {categorie.map(c => (
                        <option key={c.id} value={c.id} className="bg-zinc-900 text-white">
                          {c.is_entrata ? '🟢' : '🔴'} {c.nome}
                        </option>
                      ))}
                    </select>
                    {suggerimentoCategoria && (
                      suggerimentoCategoria.categoria.id === categoriaId ? (
                        !categoriaScelta && (
                          <p className="mt-1.5 text-[11px] text-zinc-500 flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-blue-400 shrink-0" />
                            {suggerimentoCategoria.origine === 'storico' ? 'Scelta in base ai movimenti simili' : 'Scelta in base alla nota'}
                          </p>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => scegliCategoria(suggerimentoCategoria.categoria.id)}
                          className="mt-1.5 text-[11px] font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
                        >
                          <Sparkles className="w-3 h-3 shrink-0" /> Di solito: {suggerimentoCategoria.categoria.nome} — usa questa
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-400 flex items-center gap-1.5">
                        <Split className="w-3.5 h-3.5" /> Divisione Multi-Categoria
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsSplit(false)}
                        className="text-[11px] text-zinc-400 hover:text-white font-medium"
                      >
                        Singola categoria
                      </button>
                    </div>

                    <div className="space-y-2">
                      {splitRows.map(row => (
                        <div key={row.id} className="grid grid-cols-12 gap-2 items-center bg-zinc-900/90 border border-zinc-800 p-2.5 rounded-2xl text-xs">
                          <div className="col-span-5 min-w-0">
                            <select
                              value={row.categoriaId}
                              onChange={e => updateSplitRow(row.id, 'categoriaId', e.target.value)}
                              className="w-full bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                            >
                              {categorie.map(c => (
                                <option key={c.id} value={c.id} className="bg-zinc-900 text-white">{c.nome}</option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-3 min-w-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0,00"
                              value={row.importo}
                              onChange={e => updateSplitRow(row.id, 'importo', e.target.value)}
                              className="w-full bg-zinc-950/80 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-bold text-right text-white focus:outline-none"
                            />
                          </div>
                          <div className="col-span-3 min-w-0">
                            <input
                              type="text"
                              placeholder="Dettaglio..."
                              value={row.nota}
                              onChange={e => updateSplitRow(row.id, 'nota', e.target.value)}
                              className="w-full bg-transparent text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none"
                            />
                          </div>
                          <div className="col-span-1 text-center">
                            {splitRows.length > 2 && (
                              <button
                                type="button"
                                onClick={() => removeSplitRow(row.id)}
                                className="text-zinc-500 hover:text-red-400 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5 mx-auto" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-between items-center pt-1 text-xs">
                      <button
                        type="button"
                        onClick={addSplitRow}
                        className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Aggiungi quota
                      </button>
                      {parseDecimal(importo, 0) > 0 && (
                        <span className={`font-bold ${Math.abs(Math.abs(parseDecimal(importo, 0)) - sommaSplit) < 0.01 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {Math.abs(Math.abs(parseDecimal(importo, 0)) - sommaSplit) < 0.01
                            ? '✓ Pareggiato'
                            : `Rimanente: ${formatCurrency(Math.abs(parseDecimal(importo, 0)) - sommaSplit)}`}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CELLA 2 (GIROCONTO): VERSO CONTO */}
            {tipo === 1 && (
              <div className="p-3.5">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <Landmark className="w-3 h-3 text-emerald-400" /> Verso Conto (Accredito)
                </span>
                <select
                  value={contoDestId}
                  onChange={e => setContoDestId(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer"
                >
                  <option value="" disabled className="bg-zinc-900 text-zinc-400">Seleziona conto di arrivo...</option>
                  {conti.map(c => (
                    <option key={c.id} value={c.id} className="bg-zinc-900 text-white">{c.nome}</option>
                  ))}
                </select>
              </div>
            )}

            {/* CELLA 2 (OBIETTIVO): SELEZIONE TARGET */}
            {tipo === 2 && (
              <div className="p-3.5">
                <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider flex items-center gap-1 mb-1">
                  <Target className="w-3 h-3 text-purple-400" /> Obiettivo di Risparmio
                </span>
                <select
                  value={obiettivoId}
                  onChange={e => setObiettivoId(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-white focus:outline-none cursor-pointer"
                >
                  <option value="" disabled className="bg-zinc-900 text-zinc-400">Seleziona obiettivo...</option>
                  {obiettivi.map(o => (
                    <option key={o.id} value={o.id} className="bg-zinc-900 text-white">{o.nome}</option>
                  ))}
                </select>
              </div>
            )}

            {/* CELLA 3: NOTA / DESCRIZIONE ESTESA CON AUTOCOMPLETAMENTO */}
            <div className="p-3.5 space-y-2">
              <div className="flex items-center gap-2.5">
                <Pencil className="w-4 h-4 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  placeholder="Aggiungi una nota o #tag (opzionale)..."
                  value={nota}
                  onChange={e => setNota(e.target.value)}
                  className="w-full bg-transparent text-sm text-white placeholder-zinc-600 focus:outline-none"
                />
              </div>

              {/* CHIP AUTOCOMPLETAMENTO INTELLIGENTE */}
              {suggerimentiNote.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 border-t border-zinc-800/60">
                  <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider shrink-0">Suggeriti:</span>
                  {suggerimentiNote.map(sug => (
                    <button
                      key={sug.nota}
                      type="button"
                      onClick={() => applicaSuggerimento(sug)}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] font-medium text-blue-300 hover:text-white shrink-0 active:scale-95 transition"
                    >
                      {sug.nota}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* PULSANTE CTA PRINCIPALE */}
          <button
            type="submit"
            disabled={saving}
            className="w-full py-4 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 text-white font-bold text-base tracking-wide rounded-2xl shadow-xl shadow-blue-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            {saving ? 'Registrazione in corso...' : 'Salva Operazione'}
          </button>
        </form>
      </div>
    </div>
  );
}
