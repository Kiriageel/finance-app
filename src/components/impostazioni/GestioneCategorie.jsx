// Impostazioni → Categorie: categorie di spesa/entrata e categorie della collezione
import React, { useState } from 'react';
import { Trash2, Pencil, Check, X, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { getCollectibleIcon } from '../../utils/format';
import { assertOk } from '../../utils/db';

export function GestioneCategorieView({ categorie, transazioni = [], onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');
  const [isEntrata, setIsEntrata] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editNome, setEditNome] = useState('');
  const [editEntrata, setEditEntrata] = useState(false);

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    try {
      assertOk(await supabase.from('categorie').insert({
        nome: nome.trim(),
        is_entrata: isEntrata,
        icona: isEntrata ? 'arrow.down.circle.fill' : 'cart.fill',
        colore_hex: isEntrata ? '#45DE9C' : '#FF7A6B'
      }));
      setNome('');
      notify('Categoria creata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModifica(id) {
    if (!editNome.trim()) return;
    try {
      assertOk(await supabase.from('categorie').update({
        nome: editNome.trim(),
        is_entrata: editEntrata,
        icona: editEntrata ? 'arrow.down.circle.fill' : 'cart.fill',
        colore_hex: editEntrata ? '#45DE9C' : '#FF7A6B'
      }).eq('id', id));
      setEditingId(null);
      notify('Categoria aggiornata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a impostazioni</button>
      <h3 className="text-xl font-bold">Categorie spese & entrate</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <input required placeholder="Nome (es. Spesa, stipendio, ristoranti)" value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <SceltaTipoCategoria entrata={isEntrata} onChange={setIsEntrata} />
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorie.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between gap-2">
            {editingId === cat.id ? (
              <div className="flex-1 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <input value={editNome} onChange={e => setEditNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
                <SceltaTipoCategoria entrata={editEntrata} onChange={setEditEntrata} />
                <div className="flex items-center gap-2">
                  <button onClick={() => salvaModifica(cat.id)} className="p-2 rounded-lg bg-emerald-600 text-white"><Check className="w-4 h-4" /></button>
                  <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300"><X className="w-4 h-4" /></button>
                </div>
              </div>
            ) : (
              <>
                <span className="font-semibold">{cat.nome}</span>
                <div className="flex items-center gap-3">
                  <span className={`text-xs px-2.5 py-1 rounded-lg font-bold ${cat.is_entrata ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                    {cat.is_entrata ? 'Entrata' : 'Uscita'}
                  </span>
                  <button
                    onClick={() => {
                      setEditingId(cat.id);
                      setEditNome(cat.nome);
                      setEditEntrata(!!cat.is_entrata);
                    }}
                    className="text-zinc-500 hover:text-blue-400"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        const collegate = transazioni.filter(t => t.categoria_id === cat.id).length;
                        if (!confirm(collegate > 0
                          ? `Eliminare la categoria "${cat.nome}"?\n\n${collegate} transazioni resteranno senza categoria e verranno escluse da entrate/uscite e statistiche.`
                          : `Eliminare la categoria "${cat.nome}"?`)) return;
                        assertOk(await supabase.from('categorie').delete().eq('id', cat.id));
                        onRefresh();
                      } catch (err) {
                        notify(err.message, 'error');
                      }
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function GestioneCatInvView({ categorieInv, onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    try {
      assertOk(await supabase.from('categorie_investimento').insert({ nome: nome.trim() }));
      setNome('');
      notify('Categoria asset salvata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a impostazioni</button>
      <h3 className="text-xl font-bold">Categorie collezionismo</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex gap-3">
        <input required placeholder="Es. Carte Pokémon, orologi, lego..." value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorieInv.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getCollectibleIcon(cat.nome)}
              <span className="font-semibold">{cat.nome}</span>
            </div>
            <button
              onClick={async () => {
                try {
                  if (!confirm(`Eliminare la categoria "${cat.nome}"?`)) return;
                  assertOk(await supabase.from('categorie_investimento').delete().eq('id', cat.id));
                  onRefresh();
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
              className="text-zinc-500 hover:text-red-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Uscita / Entrata come due pulsanti affiancati (come in cima al pannello "+"), al posto del menu a tendina
export function SceltaTipoCategoria({ entrata, onChange }) {
  const opzioni = [
    { valore: false, nome: 'Uscita', Icona: ArrowDownRight, attiva: 'bg-red-500/15 text-red-300 ring-1 ring-red-500/40' },
    { valore: true, nome: 'Entrata', Icona: ArrowUpRight, attiva: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40' }
  ];
  return (
    <div className="flex gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-xl shrink-0" role="radiogroup" aria-label="Tipo di categoria">
      {opzioni.map(({ valore, nome, Icona, attiva }) => (
        <button
          key={nome}
          type="button"
          role="radio"
          aria-checked={entrata === valore}
          onClick={() => onChange(valore)}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition ${entrata === valore ? attiva : 'text-zinc-500 hover:text-zinc-300'}`}
        >
          <Icona className="w-4 h-4" /> {nome}
        </button>
      ))}
    </div>
  );
}
