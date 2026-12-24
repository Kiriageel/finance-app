// Obiettivi (Portafoglio → Obiettivi): nuovo obiettivo e modifica
import React, { useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { assertOk, parseDecimal } from '../../utils/db';
import ManigliaFoglio from '../ManigliaFoglio';

export function AddObiettivoModal({ onClose, onSaved, notify }) {
  const [nome, setNome] = useState('');
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const t = parseDecimal(target, 0);
    if (!nome.trim() || t <= 0) return notify('Inserisci nome e target validi', 'error');
    setSaving(true);
    try {
      assertOk(await supabase.from('obiettivi').insert({ nome: nome.trim(), importo_target: t, importo_attuale: 0 }));
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-sm space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo obiettivo</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Nome (es. Fondo emergenza, viaggio)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input required inputMode="decimal" placeholder="Importo target (€)" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Creazione...' : 'Crea Obiettivo'}
        </button>
      </form>
    </div>
  );
}

export function EditObiettivoModal({ ob, onClose, onSaved, notify }) {
  const [nome, setNome] = useState(ob.nome);
  const [target, setTarget] = useState(String(ob.importo_target));
  const [attuale, setAttuale] = useState(String(ob.importo_attuale ?? 0));
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const t = parseDecimal(target, 0);
    if (!nome.trim() || t <= 0) return notify('Inserisci nome e target validi', 'error');
    setSaving(true);
    try {
      // (la tabella obiettivi non ha una colonna data_scadenza: inviarla faceva fallire l'update)
      assertOk(await supabase.from('obiettivi').update({
        nome: nome.trim(),
        importo_target: t,
        importo_attuale: Math.max(0, parseDecimal(attuale, Number(ob.importo_attuale) || 0))
      }).eq('id', ob.id));
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica obiettivo</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Nome obiettivo</label>
          <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Importo target (€)</label>
          <input required inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-bold" />
        </div>

        <div>
          <label className="text-xs text-zinc-400 block mb-1">Importo già accantonato (€)</label>
          <input inputMode="decimal" value={attuale} onChange={e => setAttuale(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        </div>

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-zinc-800 text-zinc-300 font-semibold text-xs">
            Annulla
          </button>
          <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs">
            {saving ? 'Salvataggio...' : 'Salva Modifiche'}
          </button>
        </div>
      </form>
    </div>
  );
}
