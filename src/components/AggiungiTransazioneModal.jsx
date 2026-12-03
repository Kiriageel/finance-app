import React, { useState, useMemo } from 'react';
import { X, Split, Plus, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { supabase } from '../supabaseClient';
import { assertOk, parseDecimal } from '../utils/db';

export default function AggiungiTransazioneModal({ conti, categorie, obiettivi, onClose, onSaved, notify }) {
  const [tipo, setTipo] = useState(0); // 0 = Normale, 1 = Giroconto, 2 = Obiettivo
  const [importo, setImporto] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [nota, setNota] = useState('');
  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [categoriaId, setCategoriaId] = useState(categorie[0]?.id || '');
  const [contoOrigineId, setContoOrigineId] = useState(conti[0]?.id || '');
  const [contoDestId, setContoDestId] = useState(conti[1]?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');
  const [saving, setSaving] = useState(false);
  const [isSplit, setIsSplit] = useState(false);
  const [splitRows, setSplitRows] = useState([
    { id: 1, categoriaId: categorie[0]?.id || '', importo: '', nota: '' },
    { id: 2, categoriaId: categorie[1]?.id || categorie[0]?.id || '', importo: '', nota: '' }
  ]);

  const sommaSplit = useMemo(() => {
    return splitRows.reduce((s, r) => s + Math.abs(parseDecimal(r.importo, 0)), 0);
  }, [splitRows]);

  function addSplitRow() {
    setSplitRows(prev => [
      ...prev,
      { id: Date.now(), categoriaId: categorie[0]?.id || '', importo: '', nota: '' }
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
    const val = Math.abs(parseDecimal(importo, 0));
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    setSaving(true);
    const dataISO = new Date(data).toISOString();

    try {
      if (tipo === 0) {
        const conto = conti.find(c => c.id === contoId);
        if (!conto) return notify('Seleziona un conto', 'error');

        if (isSplit) {
          // Validazione somma split vs importo totale
          const diff = Math.abs(val - sommaSplit);
          if (diff > 0.01) {
            return notify(`La somma delle quote split (${sommaSplit.toFixed(2)}€) non coincide con il totale (${val.toFixed(2)}€)`, 'error');
          }

          let deltaConto = 0;
          const records = [];

          for (const row of splitRows) {
            const rowVal = Math.abs(parseDecimal(row.importo, 0));
            if (rowVal <= 0) continue;
            const cat = categorie.find(c => c.id === row.categoriaId);
            const impFinale = cat?.is_entrata ? rowVal : -rowVal;
            deltaConto += impFinale;
            const rNota = row.nota ? (nota ? `${nota} (${row.nota})` : row.nota) : nota;
            records.push({
              importo: impFinale,
              data: dataISO,
              nota: rNota,
              conto_id: conto.id,
              categoria_id: cat ? cat.id : null
            });
          }

          assertOk(await supabase.from('transazioni').insert(records));
          assertOk(await supabase.from('conti').update({
            saldo_iniziale: Number(conto.saldo_iniziale) + deltaConto
          }).eq('id', conto.id));
        } else {
          const cat = categorie.find(c => c.id === categoriaId);
          if (!cat) return notify('Seleziona una categoria', 'error');
          const impFinale = cat.is_entrata ? val : -val;

          assertOk(await supabase.from('transazioni').insert({
            importo: impFinale, data: dataISO, nota, conto_id: conto.id, categoria_id: cat.id
          }));
          assertOk(await supabase.from('conti').update({
            saldo_iniziale: Number(conto.saldo_iniziale) + impFinale
          }).eq('id', conto.id));
        }
      } else if (tipo === 1) {
        const orig = conti.find(c => c.id === contoOrigineId);
        const dest = conti.find(c => c.id === contoDestId);
        if (!orig || !dest || orig.id === dest.id) return notify('Seleziona due conti diversi', 'error');

        assertOk(await supabase.from('transazioni').insert([
          { importo: -val, data: dataISO, nota: nota || `Giroconto verso ${dest.nome}`, conto_id: orig.id, categoria_id: null },
          { importo: val, data: dataISO, nota: nota || `Giroconto da ${orig.nome}`, conto_id: dest.id, categoria_id: null }
        ]));
        assertOk(await supabase.from('conti').update({
          saldo_iniziale: Number(orig.saldo_iniziale) - val
        }).eq('id', orig.id));
        assertOk(await supabase.from('conti').update({
          saldo_iniziale: Number(dest.saldo_iniziale) + val
        }).eq('id', dest.id));
      } else {
        const conto = conti.find(c => c.id === contoId);
        const ob = obiettivi.find(o => o.id === obiettivoId);
        if (!conto || !ob) return notify('Seleziona conto e obiettivo', 'error');

        assertOk(await supabase.from('transazioni').insert({
          importo: -val, data: dataISO, nota: nota || `Versamento: ${ob.nome}`, conto_id: conto.id, categoria_id: null
        }));
        assertOk(await supabase.from('conti').update({
          saldo_iniziale: Number(conto.saldo_iniziale) - val
        }).eq('id', conto.id));
        assertOk(await supabase.from('obiettivi').update({
          importo_attuale: Number(ob.importo_attuale) + val
        }).eq('id', ob.id));
      }

      onSaved();
    } catch (err) {
      notify(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 w-full max-w-lg rounded-t-3xl md:rounded-3xl p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">
            {tipo === 0 ? 'Nuova Transazione' : tipo === 1 ? 'Nuovo Giroconto' : 'Versamento Obiettivo'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 bg-zinc-800 p-1 rounded-xl mb-5 text-xs font-semibold">
          {['Normale', 'Giroconto', 'A Obiettivo'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setTipo(idx)}
              className={`py-2 rounded-lg transition ${tipo === idx ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="0,00"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-2xl font-bold focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Data</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nota</label>
              <input
                type="text"
                placeholder="Descrizione..."
                value={nota}
                onChange={e => setNota(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          {tipo === 0 && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Conto</label>
                  <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                    <option value="">Seleziona...</option>
                    {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </div>
                {!isSplit && (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Categoria</label>
                    <select value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                      <option value="">Seleziona...</option>
                      {categorie.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.is_entrata ? '🟢' : '🔴'} {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* TOGGLE OPZIONALE PER SPLIT MULTI-CATEGORIA */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setIsSplit(!isSplit)}
                  className={`text-xs font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition ${
                    isSplit
                      ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                      : 'bg-zinc-950 border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Split className="w-3.5 h-3.5" />
                  {isSplit ? 'Rimuovi divisione (torna a singola categoria)' : 'Dividi spesa su più categorie (Split)'}
                </button>
              </div>

              {isSplit && (
                <div className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                      <Split className="w-3.5 h-3.5 text-blue-400" />
                      Ripartizione Quote Spesa
                    </span>
                    <button
                      type="button"
                      onClick={addSplitRow}
                      className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Aggiungi quota
                    </button>
                  </div>

                  <div className="space-y-2">
                    {splitRows.map((row, idx) => (
                      <div key={row.id} className="grid grid-cols-12 gap-2 items-center bg-zinc-900/90 border border-zinc-800 p-2 rounded-xl text-xs">
                        <div className="col-span-5">
                          <select
                            value={row.categoriaId}
                            onChange={e => updateSplitRow(row.id, 'categoriaId', e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white"
                          >
                            {categorie.map(c => (
                              <option key={c.id} value={c.id}>{c.nome}</option>
                            ))}
                          </select>
                        </div>
                        <div className="col-span-3">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="€ 0,00"
                            value={row.importo}
                            onChange={e => updateSplitRow(row.id, 'importo', e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-semibold text-right text-white"
                          />
                        </div>
                        <div className="col-span-3">
                          <input
                            type="text"
                            placeholder="Dettaglio..."
                            value={row.nota}
                            onChange={e => updateSplitRow(row.id, 'nota', e.target.value)}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300"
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

                  {/* BILANCIAMENTO SPLIT */}
                  {Number(importo) > 0 && (
                    <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between text-xs">
                      <span>Totale quote: <strong className="text-white">{formatCurrency(sommaSplit)}</strong> / {formatCurrency(Math.abs(parseDecimal(importo, 0)))}</span>
                      {Math.abs(Math.abs(parseDecimal(importo, 0)) - sommaSplit) < 0.01 ? (
                        <span className="text-emerald-400 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Allineato
                        </span>
                      ) : (
                        <span className="text-amber-400 font-bold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" /> Diff: {formatCurrency(Math.abs(parseDecimal(importo, 0)) - sommaSplit)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tipo === 1 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Da Conto</label>
                <select value={contoOrigineId} onChange={e => setContoOrigineId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Verso Conto</label>
                <select value={contoDestId} onChange={e => setContoDestId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            </div>
          )}

          {tipo === 2 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Preleva dal Conto</label>
                <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Versa nell'Obiettivo</label>
                <select value={obiettivoId} onChange={e => setObiettivoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                  <option value="">Seleziona...</option>
                  {obiettivi.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl shadow-lg transition mt-2"
          >
            {saving ? 'Salvataggio...' : 'Salva Operazione'}
          </button>
        </form>
      </div>
    </div>
  );
}
