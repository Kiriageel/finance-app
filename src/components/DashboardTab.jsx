import React, { useState, useMemo } from 'react';
import {
  RefreshCw, Settings, Eye, EyeOff, Search, ArrowLeftRight, TrendingUp, Trash2, Pencil, X
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';

export default function DashboardTab({
  conti, categorie, transazioni, obiettivi, saldoConti, valoreFisici, valoreETF, patrimonioNetto,
  nascondiDati, setNascondiDati, onRefresh, loading, notify, onOpenSettings
}) {
  const [ricerca, setRicerca] = useState('');
  const [editTx, setEditTx] = useState(null);

  const mappaConti = useMemo(() => Object.fromEntries(conti.map(c => [c.id, c])), [conti]);
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  const txFiltrate = useMemo(() => {
    if (!ricerca.trim()) return transazioni.slice(0, 15);
    const q = ricerca.toLowerCase();
    return transazioni.filter(t => {
      const catNome = mappaCat[t.categoria_id]?.nome?.toLowerCase() || 'giroconto';
      const contoNome = mappaConti[t.conto_id]?.nome?.toLowerCase() || '';
      const nota = (t.nota || '').toLowerCase();
      const dataStr = formatDateIT(t.data).toLowerCase();
      return catNome.includes(q) || contoNome.includes(q) || nota.includes(q) || dataStr.includes(q);
    }).slice(0, 30);
  }, [transazioni, ricerca, mappaCat, mappaConti]);

  async function eliminaTx(tx) {
    const isVersamentoObiettivo = !tx.categoria_id && tx.nota?.startsWith('Versamento: ');
    const gemellaGiroconto = !tx.categoria_id && !isVersamentoObiettivo
      ? transazioni.find(other =>
          other.id !== tx.id &&
          !other.categoria_id &&
          other.conto_id !== tx.conto_id &&
          other.data === tx.data &&
          Math.abs(Number(other.importo) + Number(tx.importo)) < 0.0001
        )
      : null;

    const msg = gemellaGiroconto
      ? 'Eliminare entrambe le parti di questo giroconto e ripristinare i saldi dei due conti?'
      : 'Eliminare questa transazione e ripristinare il saldo del conto?';
    if (!confirm(msg)) return;

    try {
      if (tx.conto_id && mappaConti[tx.conto_id]) {
        const nuovoSaldo = Number(mappaConti[tx.conto_id].saldo_iniziale) - Number(tx.importo);
        assertOk(await supabase.from('conti').update({ saldo_iniziale: nuovoSaldo }).eq('id', tx.conto_id));
      }
      assertOk(await supabase.from('transazioni').delete().eq('id', tx.id));

      if (gemellaGiroconto) {
        if (gemellaGiroconto.conto_id && mappaConti[gemellaGiroconto.conto_id]) {
          const saldoGemella = Number(mappaConti[gemellaGiroconto.conto_id].saldo_iniziale) - Number(gemellaGiroconto.importo);
          assertOk(await supabase.from('conti').update({ saldo_iniziale: saldoGemella }).eq('id', gemellaGiroconto.conto_id));
        }
        assertOk(await supabase.from('transazioni').delete().eq('id', gemellaGiroconto.id));
      }

      if (isVersamentoObiettivo && obiettivi?.length) {
        const nomeOb = tx.nota.replace(/^Versamento:\s*/, '').trim();
        const ob = obiettivi.find(o => o.nome === nomeOb);
        if (ob) {
          const nuovoOb = Math.max(0, Number(ob.importo_attuale) - Math.abs(Number(tx.importo)));
          assertOk(await supabase.from('obiettivi').update({ importo_attuale: nuovoOb }).eq('id', ob.id));
        }
      }

      notify(gemellaGiroconto ? 'Giroconto eliminato' : 'Transazione eliminata');
      onRefresh();
    } catch (err) {
      notify(err.message || 'Errore durante eliminazione', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Dashboard</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Aggiorna dati e prezzi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : 'text-zinc-300'}`} />
          </button>
          <button
            onClick={onOpenSettings}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Backup & Impostazioni"
          >
            <Settings className="w-4 h-4 text-zinc-300" />
          </button>
        </div>
      </div>

      {/* CARD PATRIMONIO NETTO */}
      <div className="bg-gradient-to-br from-zinc-900 to-zinc-900/60 border border-zinc-800 rounded-3xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-zinc-400">Patrimonio Netto</span>
          <button
            onClick={() => setNascondiDati(!nascondiDati)}
            className="p-2 rounded-xl hover:bg-zinc-800 text-blue-400 transition"
            title={nascondiDati ? 'Mostra importi' : 'Nascondi importi'}
          >
            {nascondiDati ? <EyeOff className="w-5 h-5 text-zinc-400" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        <div className={`text-4xl md:text-5xl font-extrabold tracking-tight my-2 ${patrimonioNetto < 0 ? 'text-red-400' : 'text-white'}`}>
          {formatCurrency(patrimonioNetto, nascondiDati)}
        </div>
        <div className="border-t border-zinc-800 my-4" />
        <div className="grid grid-cols-3 gap-2 text-xs md:text-sm">
          <div>
            <p className="text-zinc-400">Liquidità</p>
            <p className="font-bold mt-0.5">{formatCurrency(saldoConti, nascondiDati)}</p>
          </div>
          <div className="text-center">
            <p className="text-zinc-400">Collezioni</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreFisici, nascondiDati)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400">Finanza (ETF)</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreETF, nascondiDati)}</p>
          </div>
        </div>
      </div>

      {/* BARRA DI RICERCA */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={ricerca}
          onChange={e => setRicerca(e.target.value)}
          placeholder="Cerca spesa, nota, conto o data..."
          className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500"
        />
      </div>

      {/* LISTA TRANSAZIONI */}
      <div>
        <h3 className="text-lg font-bold mb-3">
          {ricerca.trim() ? 'Risultati Ricerca' : 'Ultime Transazioni'}
        </h3>

        {txFiltrate.length === 0 ? (
          <div className="text-center py-12 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl text-zinc-500 text-sm">
            {ricerca.trim() ? 'Nessun risultato trovato.' : 'Nessuna transazione registrata.'}
          </div>
        ) : (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800/70">
            {txFiltrate.map(tx => {
              const cat = mappaCat[tx.categoria_id];
              const conto = mappaConti[tx.conto_id];
              const isGiroconto = !tx.categoria_id;
              const isPositivo = Number(tx.importo) >= 0;

              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isGiroconto ? 'bg-blue-500/15 text-blue-400' : isPositivo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                    }`}>
                      {isGiroconto ? <ArrowLeftRight className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {isGiroconto ? (tx.nota?.startsWith('Versamento:') ? 'Obiettivo' : 'Giroconto') : (cat?.nome || 'Senza Categoria')}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {formatDateIT(tx.data)} • {conto?.nome || 'Conto'}
                      </p>
                      {tx.nota && <p className="text-xs text-zinc-500 truncate mt-0.5">{tx.nota}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`font-bold text-sm mr-1 ${
                      isGiroconto ? 'text-zinc-200' : isPositivo ? 'text-emerald-400' : 'text-zinc-100'
                    }`}>
                      {isPositivo && !nascondiDati ? '+' : ''}{formatCurrency(tx.importo, nascondiDati)}
                    </span>
                    {!isGiroconto && (
                      <button
                        onClick={() => setEditTx(tx)}
                        className="p-1.5 text-zinc-500 hover:text-blue-400 transition"
                        title="Modifica"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => eliminaTx(tx)}
                      className="p-1.5 text-zinc-500 hover:text-red-400 transition"
                      title="Elimina"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {editTx && (
        <EditTransazioneModal
          tx={editTx}
          conti={conti}
          categorie={categorie}
          onClose={() => setEditTx(null)}
          onSaved={() => {
            setEditTx(null);
            onRefresh();
            notify('Transazione aggiornata!');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

function EditTransazioneModal({ tx, conti, categorie, onClose, onSaved, notify }) {
  const [importo, setImporto] = useState(String(Math.abs(Number(tx.importo) || 0)));
  const [data, setData] = useState(() => new Date(tx.data).toISOString().split('T')[0]);
  const [nota, setNota] = useState(tx.nota || '');
  const [contoId, setContoId] = useState(tx.conto_id || '');
  const [categoriaId, setCategoriaId] = useState(tx.categoria_id || '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    const val = Math.abs(parseDecimal(importo, 0));
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    const cat = categorie.find(c => c.id === categoriaId);
    const nuovoConto = conti.find(c => c.id === contoId);
    if (!cat || !nuovoConto) return notify('Seleziona conto e categoria', 'error');

    const vecchioImporto = Number(tx.importo) || 0;
    const nuovoImporto = cat.is_entrata ? val : -val;
    setSaving(true);

    try {
      assertOk(await supabase.from('transazioni').update({
        importo: nuovoImporto,
        data: new Date(data).toISOString(),
        nota,
        conto_id: nuovoConto.id,
        categoria_id: cat.id
      }).eq('id', tx.id));

      if (tx.conto_id === nuovoConto.id) {
        const diff = nuovoImporto - vecchioImporto;
        if (diff !== 0) {
          assertOk(await supabase.from('conti').update({
            saldo_iniziale: Number(nuovoConto.saldo_iniziale) + diff
          }).eq('id', nuovoConto.id));
        }
      } else {
        const vecchioConto = conti.find(c => c.id === tx.conto_id);
        if (vecchioConto) {
          assertOk(await supabase.from('conti').update({
            saldo_iniziale: Number(vecchioConto.saldo_iniziale) - vecchioImporto
          }).eq('id', vecchioConto.id));
        }
        assertOk(await supabase.from('conti').update({
          saldo_iniziale: Number(nuovoConto.saldo_iniziale) + nuovoImporto
        }).eq('id', nuovoConto.id));
      }

      onSaved();
    } catch (err) {
      notify(err.message || 'Errore aggiornamento transazione', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 w-full max-w-lg rounded-t-3xl md:rounded-3xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">Modifica Transazione</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-2xl font-bold focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Data</label>
              <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nota</label>
              <input type="text" value={nota} onChange={e => setNota(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Conto</label>
              <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Categoria</label>
              <select value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
                {categorie.map(c => (
                  <option key={c.id} value={c.id}>{c.is_entrata ? '🟢' : '🔴'} {c.nome}</option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl"
          >
            {saving ? 'Salvataggio...' : 'Salva Modifiche'}
          </button>
        </form>
      </div>
    </div>
  );
}
