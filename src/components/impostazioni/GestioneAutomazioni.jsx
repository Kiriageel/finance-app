// Impostazioni → Automazioni: spese ricorrenti, giroconti automatici, PAC e versamenti
import React, { useState, useMemo } from 'react';
import { Trash2, Pencil, Check, X } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { supabase } from '../../supabaseClient';
import { formatCurrency, formatDateIT } from '../../utils/format';
import { assertOk, parseDecimal } from '../../utils/db';
import SelettoreCategoria from '../SelettoreCategoria';

export function GestioneAutomazioniView({ spese, conti, categorie, etfList, obiettivi, onBack, onRefresh, notify }) {
  const [tipo, setTipo] = useState(0); // 0=Bolletta, 1=Giroconto, 2=PAC ETF, 3=Obiettivo
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [frequenza, setFrequenza] = useState('Mensile');
  const [scadenza, setScadenza] = useState(() => new Date().toISOString().split('T')[0]);
  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [contoDestId, setContoDestId] = useState(conti[1]?.id || '');
  const [categoriaId, setCategoriaId] = useState(categorie[0]?.id || '');
  const [etfId, setEtfId] = useState(etfList[0]?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');

  const [editingId, setEditingId] = useState(null);
  const [editNome, setEditNome] = useState('');
  const [editImporto, setEditImporto] = useState('');
  const [editFrequenza, setEditFrequenza] = useState('Mensile');
  const [editScadenza, setEditScadenza] = useState('');

  const mappaConti = Object.fromEntries(conti.map(c => [c.id, c.nome]));

  const impMensile = (s) => {
    const v = Number(s.importo || 0);
    if (s.frequenza === 'Trimestrale') return v / 3;
    if (s.frequenza === 'Semestrale') return v / 6;
    if (s.frequenza === 'Annuale') return v / 12;
    return v;
  };

  const impegniReali = spese.filter(s => !s.conto_destinazione_id);
  const totaleMensile = impegniReali.reduce((acc, s) => acc + impMensile(s), 0);

  const chartData = useMemo(() => {
    const perConto = {};
    for (const s of impegniReali) {
      const cNome = mappaConti[s.conto_id] || 'Altro';
      perConto[cNome] = (perConto[cNome] || 0) + impMensile(s);
    }
    return Object.entries(perConto).map(([conto, totale]) => ({ conto, totale: Number(totale.toFixed(2)) }));
  }, [impegniReali, mappaConti]);

  async function salvaAutomazione(e) {
    e.preventDefault();
    const val = parseDecimal(importo, 0);
    if (!nome.trim() || val <= 0 || !contoId) return notify('Compila nome, importo e conto', 'error');

    try {
      assertOk(await supabase.from('spese_ricorrenti').insert({
        nome: nome.trim(),
        importo: val,
        frequenza,
        data_prossima_scadenza: new Date(scadenza).toISOString(),
        conto_id: contoId,
        categoria_id: tipo === 0 ? categoriaId || null : null,
        conto_destinazione_id: tipo === 1 ? contoDestId || null : null,
        etf_collegato_id: tipo === 2 ? etfId || null : null,
        obiettivo_collegato_id: tipo === 3 ? obiettivoId || null : null
      }));

      setNome('');
      setImporto('');
      notify('Automazione salvata!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModificaAuto(id) {
    const val = parseDecimal(editImporto, 0);
    if (!editNome.trim() || val <= 0) return notify('Nome e importo non validi', 'error');
    try {
      assertOk(await supabase.from('spese_ricorrenti').update({
        nome: editNome.trim(),
        importo: val,
        frequenza: editFrequenza,
        data_prossima_scadenza: new Date(editScadenza).toISOString()
      }).eq('id', id));
      setEditingId(null);
      notify('Automazione aggiornata!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a impostazioni</button>
      <h3 className="text-2xl font-bold">Le tue automazioni</h3>

      {impegniReali.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <p className="text-xs text-zinc-400">Impegni totali (uscite + PAC + Risparmi)</p>
          <p className="cifra text-3xl font-bold">{formatCurrency(totaleMensile)} / mese</p>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="conto" width={100} stroke="#A3A9B8" fontSize={12} />
                <RechartsTooltip formatter={(v) => formatCurrency(v)} contentStyle={{ backgroundColor: '#13141F', borderColor: '#1C1E2C', borderRadius: '10px' }} itemStyle={{ color: '#EEF0F5' }} labelStyle={{ color: '#A3A9B8' }} />
                <Bar dataKey="totale" fill="#7B78FF" radius={[0, 4, 4, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <form onSubmit={salvaAutomazione} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <p className="font-bold text-sm">Aggiungi nuova automazione</p>
        <div className="grid grid-cols-4 gap-1 bg-zinc-950 p-1 rounded-xl text-xs font-semibold">
          {['Bolletta', 'Giroconto', 'PAC ETF', 'Obiettivo'].map((l, idx) => (
            <button type="button" key={l} onClick={() => setTipo(idx)} className={`py-2 rounded-lg ${tipo === idx ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>{l}</button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Nome (es. Netflix, PAC VWCE)" value={nome} onChange={e => setNome(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Importo (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <select value={frequenza} onChange={e => setFrequenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
            {['Mensile', 'Trimestrale', 'Semestrale', 'Annuale'].map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <input type="date" value={scadenza} onChange={e => setScadenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-zinc-400">Da conto</label>
            <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>

          {tipo === 0 && (
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
              <SelettoreCategoria categorie={categorie} valore={categoriaId} onChange={setCategoriaId} />
            </div>
          )}
          {tipo === 1 && (
            <div>
              <label className="text-xs text-zinc-400">Verso conto</label>
              <select value={contoDestId} onChange={e => setContoDestId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          {tipo === 2 && (
            <div>
              <label className="text-xs text-zinc-400">Compra ETF</label>
              <select value={etfId} onChange={e => setEtfId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {etfList.map(e => <option key={e.id} value={e.id}>{e.simbolo}</option>)}
              </select>
            </div>
          )}
          {tipo === 3 && (
            <div>
              <label className="text-xs text-zinc-400">Versa in obiettivo</label>
              <select value={obiettivoId} onChange={e => setObiettivoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {obiettivi.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </div>
          )}
        </div>

        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-sm">
          + Salva Automazione
        </button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {spese.map(s => (
          <div key={s.id} className="p-4">
            {editingId === s.id ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input value={editNome} onChange={e => setEditNome(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                  <input inputMode="decimal" value={editImporto} onChange={e => setEditImporto(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                </div>
                <div className="flex gap-2 items-center">
                  <select value={editFrequenza} onChange={e => setEditFrequenza(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs flex-1">
                    {['Mensile', 'Trimestrale', 'Semestrale', 'Annuale'].map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <input type="date" value={editScadenza} onChange={e => setEditScadenza(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs flex-1" />
                  <button onClick={() => salvaModificaAuto(s.id)} className="p-2 rounded-lg bg-emerald-600 text-white"><Check className="w-4 h-4" /></button>
                  <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300"><X className="w-4 h-4" /></button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{s.nome}</p>
                  <p className="text-xs text-blue-400">
                    {s.conto_destinazione_id ? '🔄 Giroconto Automatico' : s.etf_collegato_id ? '📈 Investimento PAC' : s.obiettivo_collegato_id ? '🎯 Risparmio Obiettivo' : '💳 Spesa Fissa'}
                    {' • '}Prossima: {formatDateIT(s.data_prossima_scadenza)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-sm">{formatCurrency(s.importo)}</p>
                    <p className="text-[11px] text-zinc-400">{s.frequenza}</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingId(s.id);
                      setEditNome(s.nome);
                      setEditImporto(String(s.importo));
                      setEditFrequenza(s.frequenza);
                      setEditScadenza(new Date(s.data_prossima_scadenza).toISOString().split('T')[0]);
                    }}
                    className="text-zinc-500 hover:text-blue-400"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        if (!confirm(`Eliminare l'automazione "${s.nome}"?`)) return;
                        assertOk(await supabase.from('spese_ricorrenti').delete().eq('id', s.id));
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
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
