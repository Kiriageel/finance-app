// Modifica di un movimento dalla lista della Home (passa da modificaTransazione in utils/operazioni)
import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { parseDecimal } from '../../utils/db';
import { modificaTransazione } from '../../utils/operazioni';
import ManigliaFoglio from '../ManigliaFoglio';
import SelettoreCategoria from '../SelettoreCategoria';

export function EditTransazioneModal({ tx, conti, categorie, onClose, onSaved, notify }) {
  const [importo, setImporto] = useState(String(Math.abs(Number(tx.importo) || 0)));
  const dataOriginale = new Date(tx.data).toISOString().split('T')[0];
  const [data, setData] = useState(dataOriginale);
  const [nota, setNota] = useState(tx.nota || '');
  const [contoId, setContoId] = useState(tx.conto_id || '');
  const [categoriaId, setCategoriaId] = useState(tx.categoria_id || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSave(e) {
    e.preventDefault();
    const val = Math.abs(parseDecimal(importo, 0));
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    const cat = categorie.find(c => c.id === categoriaId);
    const nuovoConto = conti.find(c => c.id === contoId);
    if (!cat || !nuovoConto) return notify('Seleziona conto e categoria', 'error');

    const nuovoImporto = cat.is_entrata ? val : -val;
    setSaving(true);

    try {
      // Aggiornamento atomico: transazione + saldo del vecchio e del nuovo conto
      const patch = await modificaTransazione(tx, {
        importo: nuovoImporto,
        // Se la data non è stata toccata manteniamo l'orario originale (ordine dei movimenti invariato)
        data: data === dataOriginale ? tx.data : new Date(data).toISOString(),
        nota,
        conto_id: nuovoConto.id,
        categoria_id: cat.id
      });
      onSaved(patch);
    } catch (err) {
      notify(err.message || 'Errore salvataggio', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end md:items-center justify-center p-0 md:p-4 animate-in fade-in" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica transazione</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Data</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Conto</label>
              <select
                value={contoId}
                onChange={e => setContoId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              >
                {conti.map(c => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
            <SelettoreCategoria categorie={categorie} valore={categoriaId} onChange={setCategoriaId} />
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Nota (opzionale)</label>
            <input
              type="text"
              value={nota}
              onChange={e => setNota(e.target.value)}
              placeholder="Aggiungi una nota..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 font-semibold text-sm transition"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {saving ? 'Salvataggio...' : 'Salva Modifiche'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
