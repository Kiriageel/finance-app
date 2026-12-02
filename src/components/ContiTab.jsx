import React, { useState } from 'react';
import { Landmark, Trash2, Pencil, Check, X } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';

export default function ContiTab({ conti, nascondiDati, onRefresh, notify }) {
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editNome, setEditNome] = useState('');
  const [editSaldo, setEditSaldo] = useState('');

  async function aggiungiConto(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    const s = parseDecimal(saldo, 0);
    try {
      assertOk(await supabase.from('conti').insert({ nome: nome.trim(), saldo_iniziale: s }));
      setNome('');
      setSaldo('');
      notify('Conto aggiunto!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModifica(id) {
    if (!editNome.trim()) return;
    const s = parseDecimal(editSaldo, 0);
    try {
      assertOk(await supabase.from('conti').update({
        nome: editNome.trim(),
        saldo_iniziale: s
      }).eq('id', id));
      setEditingId(null);
      notify('Conto aggiornato!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function eliminaConto(id) {
    if (!confirm('Eliminare questo conto e tutte le sue transazioni collegate?')) return;
    try {
      assertOk(await supabase.from('conti').delete().eq('id', id));
      notify('Conto eliminato');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">I Miei Conti</h2>

      <form onSubmit={aggiungiConto} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <input
          type="text"
          placeholder="Nome Conto (es. Intesa, Revolut)"
          value={nome}
          onChange={e => setNome(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <input
          type="text"
          inputMode="decimal"
          placeholder="Saldo Attuale (€)"
          value={saldo}
          onChange={e => setSaldo(e.target.value)}
          className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm"
        />
        <button type="submit" className="bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl py-2.5 text-sm">
          + Aggiungi Conto
        </button>
      </form>

      {conti.length === 0 ? (
        <p className="text-center text-zinc-500 py-10 text-sm">Nessun conto presente. Creane uno qui sopra!</p>
      ) : (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {conti.map(conto => (
            <div key={conto.id} className="p-4 flex items-center justify-between gap-3">
              {editingId === conto.id ? (
                <div className="flex-1 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <input
                    value={editNome}
                    onChange={e => setEditNome(e.target.value)}
                    className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm"
                  />
                  <input
                    inputMode="decimal"
                    value={editSaldo}
                    onChange={e => setEditSaldo(e.target.value)}
                    className="sm:w-36 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm"
                  />
                  <div className="flex items-center gap-2">
                    <button onClick={() => salvaModifica(conto.id)} className="p-2 rounded-lg bg-emerald-600 text-white" title="Salva">
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300" title="Annulla">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center">
                      <Landmark className="w-5 h-5" />
                    </div>
                    <span className="font-semibold">{conto.nome}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-lg">{formatCurrency(conto.saldo_iniziale, nascondiDati)}</span>
                    <button
                      onClick={() => {
                        setEditingId(conto.id);
                        setEditNome(conto.nome);
                        setEditSaldo(String(conto.saldo_iniziale));
                      }}
                      className="text-zinc-500 hover:text-blue-400"
                      title="Modifica conto"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => eliminaConto(conto.id)} className="text-zinc-500 hover:text-red-400" title="Elimina conto">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
