import React, { useState, useMemo } from 'react';
import {
  Sparkles, Plus, TrendingUp, Trash2, RefreshCw, ChevronRight, Target, X
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT, getCollectibleIcon } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';

export default function InvestimentiTab({
  invFisici, invFinanziari, obiettivi, categorieInv, speseRicorrenti, prezziLive,
  nascondiDati, onRefresh, onRefreshPrices, notify
}) {
  const [subTab, setSubTab] = useState(0); // 0 = Collezionismo, 1 = ETF, 2 = Obiettivi

  const [showAddFisico, setShowAddFisico] = useState(false);
  const [editFisico, setEditFisico] = useState(null);
  const [showProjFisici, setShowProjFisici] = useState(false);

  const [showAddETF, setShowAddETF] = useState(false);
  const [selectedETF, setSelectedETF] = useState(null);
  const [showProjETF, setShowProjETF] = useState(false);
  const [showSimFIRE, setShowSimFIRE] = useState(false);

  const [showAddObiettivo, setShowAddObiettivo] = useState(false);

  const totaleSpesoFisici = invFisici.reduce((s, i) => s + Number(i.prezzo_acquisto || 0), 0);
  const valoreAttualeFisici = invFisici.reduce((s, i) => s + Number(i.valore_stimato || 0), 0);
  const profittoFisici = valoreAttualeFisici - totaleSpesoFisici;

  const cagrFisici = useMemo(() => {
    if (totaleSpesoFisici <= 0 || invFisici.length === 0) return 5.0;
    const minTs = Math.min(...invFisici.map(i => new Date(i.data_acquisto).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeFisici / totaleSpesoFisici;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 20.0);
  }, [invFisici, totaleSpesoFisici, valoreAttualeFisici]);

  const totaleInvestitoETF = invFinanziari.reduce((tot, etf) => {
    return tot + (etf.movimenti_etf || []).reduce((s, m) => s + Number(m.importo_investito || 0), 0);
  }, 0);

  const valoreAttualeETF = invFinanziari.reduce((tot, etf) => {
    const movs = etf.movimenti_etf || [];
    const quote = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
    const fallback = movs.length > 0 ? Number(movs[movs.length - 1].prezzo_eseguito || 0) : 0;
    const p = prezziLive[etf.simbolo] ?? fallback;
    return tot + quote * p;
  }, 0);

  const profittoETF = valoreAttualeETF - totaleInvestitoETF;

  const pacMensileAutomatico = useMemo(() => {
    return speseRicorrenti
      .filter(s => s.etf_collegato_id)
      .reduce((tot, s) => {
        const imp = Number(s.importo || 0);
        if (s.frequenza === 'Trimestrale') return tot + imp / 3;
        if (s.frequenza === 'Semestrale') return tot + imp / 6;
        if (s.frequenza === 'Annuale') return tot + imp / 12;
        return tot + imp;
      }, 0);
  }, [speseRicorrenti]);

  const cagrETF = useMemo(() => {
    const tuttiMov = invFinanziari.flatMap(e => e.movimenti_etf || []);
    if (tuttiMov.length === 0 || totaleInvestitoETF <= 0) return 6.0;
    const minTs = Math.min(...tuttiMov.map(m => new Date(m.data).getTime()));
    const giorni = (Date.now() - minTs) / (1000 * 60 * 60 * 24);
    const anni = Math.max(0.08, giorni / 365.25);
    const rapporto = valoreAttualeETF / totaleInvestitoETF;
    if (rapporto <= 0) return 1.0;
    const cagr = (Math.pow(rapporto, 1.0 / anni) - 1) * 100;
    return Math.min(Math.max(cagr, 1.0), 12.0);
  }, [invFinanziari, totaleInvestitoETF, valoreAttualeETF]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">{subTab === 2 ? 'I Miei Obiettivi' : 'Portafoglio'}</h2>
        <div className="flex items-center gap-2">
          {subTab === 1 && (
            <button
              onClick={() => setShowSimFIRE(true)}
              className="px-3 py-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-bold flex items-center gap-1.5 hover:bg-purple-500/25 transition"
            >
              <Sparkles className="w-4 h-4" /> Simulatore FIRE
            </button>
          )}
          <button
            onClick={() => {
              if (subTab === 0) setShowAddFisico(true);
              else if (subTab === 1) setShowAddETF(true);
              else setShowAddObiettivo(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Aggiungi
          </button>
        </div>
      </div>

      {/* SEGMENTED CONTROL */}
      <div className="grid grid-cols-3 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
        {['Collezionismo', 'ETF & Finanza', 'Obiettivi'].map((lbl, idx) => (
          <button
            key={lbl}
            onClick={() => setSubTab(idx)}
            className={`py-2.5 rounded-lg transition ${subTab === idx ? 'bg-zinc-800 text-white shadow' : 'text-zinc-400'}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* --- SUBTAB 0: COLLEZIONISMO --- */}
      {subTab === 0 && (
        <div className="space-y-4">
          <div
            onClick={() => setShowProjFisici(true)}
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 transition"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-medium">Valore Collezione</span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <p className="text-3xl font-extrabold">{formatCurrency(valoreAttualeFisici, nascondiDati)}</p>
            <div className="flex justify-between items-center mt-3 text-xs">
              <span className="text-zinc-400">Investito: {formatCurrency(totaleSpesoFisici, nascondiDati)}</span>
              <span className={`font-bold text-sm ${profittoFisici >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {profittoFisici >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(profittoFisici, nascondiDati)}
              </span>
            </div>
          </div>

          {invFisici.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun oggetto in collezione.</p>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
              {invFisici.map(item => {
                const crescita = item.prezzo_acquisto > 0
                  ? ((item.valore_stimato - item.prezzo_acquisto) / item.prezzo_acquisto) * 100
                  : 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => setEditFisico(item)}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/50 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                        {getCollectibleIcon(item.categoria)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{item.nome}</p>
                        <span className="inline-block mt-1 px-2 py-0.5 text-[11px] font-medium rounded bg-blue-500/15 text-blue-400">
                          {item.categoria}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-bold text-sm">{formatCurrency(item.valore_stimato, nascondiDati)}</p>
                        <p className={`text-xs font-semibold ${crescita >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {nascondiDati ? '****' : `${crescita >= 0 ? '+' : ''}${crescita.toFixed(1)}%`}
                        </p>
                      </div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!confirm(`Eliminare "${item.nome}"?`)) return;
                          try {
                            assertOk(await supabase.from('investimenti_fisici').delete().eq('id', item.id));
                            notify('Oggetto rimosso');
                            onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="p-1.5 text-zinc-500 hover:text-red-400"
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
      )}

      {/* --- SUBTAB 1: ETF & FINANZA --- */}
      {subTab === 1 && (
        <div className="space-y-4">
          <div
            onClick={() => setShowProjETF(true)}
            className="cursor-pointer bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 rounded-3xl p-6 transition"
          >
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm text-zinc-400 font-medium">Valore Portafoglio ETF</span>
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 text-xs font-bold flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Proiezioni
              </span>
            </div>
            <p className="text-3xl font-extrabold">{formatCurrency(valoreAttualeETF, nascondiDati)}</p>
            <div className="flex justify-between items-center mt-3 text-xs">
              <span className="text-zinc-400">Investito: {formatCurrency(totaleInvestitoETF, nascondiDati)}</span>
              <span className={`font-bold text-sm ${profittoETF >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {profittoETF >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(profittoETF, nascondiDati)}
              </span>
            </div>
          </div>

          <div className="flex justify-end">
            <button onClick={onRefreshPrices} className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5" /> Aggiorna quotazioni Yahoo Finance
            </button>
          </div>

          {invFinanziari.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun ETF registrato.</p>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
              {invFinanziari.map(etf => {
                const movs = etf.movimenti_etf || [];
                const quote = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
                const speso = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);
                const pmc = quote > 0 ? speso / quote : 0;
                const live = prezziLive[etf.simbolo] ?? (movs.length > 0 ? Number(movs[movs.length - 1].prezzo_eseguito) : 0);
                const attuale = quote * live;
                const prof = attuale - speso;

                return (
                  <div
                    key={etf.id}
                    onClick={() => setSelectedETF(etf)}
                    className="p-4 flex items-center justify-between hover:bg-zinc-800/50 cursor-pointer transition"
                  >
                    <div>
                      <p className="font-bold text-base">{etf.simbolo}</p>
                      <p className="text-xs text-zinc-400">{etf.nome}</p>
                      <p className="text-[11px] text-zinc-500 mt-1">
                        Quote: {nascondiDati ? '****' : quote.toFixed(4)} • PMC: {formatCurrency(pmc, nascondiDati)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-bold">{formatCurrency(attuale, nascondiDati)}</p>
                        <p className={`text-xs font-semibold ${prof >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {prof >= 0 && !nascondiDati ? '+' : ''}{formatCurrency(prof, nascondiDati)}
                        </p>
                        <p className="text-[10px] text-blue-400">Live: {formatCurrency(live, nascondiDati)}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SUBTAB 2: OBIETTIVI --- */}
      {subTab === 2 && (
        <div className="space-y-4">
          {obiettivi.length === 0 ? (
            <p className="text-center py-12 text-zinc-500 text-sm">Nessun obiettivo impostato.</p>
          ) : (
            obiettivi.map(ob => {
              const perc = ob.importo_target > 0 ? Math.min(100, (ob.importo_attuale / ob.importo_target) * 100) : 0;
              return (
                <div key={ob.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Target className="w-5 h-5 text-blue-400" />
                      <span className="font-bold">{ob.nome}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          try {
                            assertOk(await supabase.from('obiettivi').update({ importo_attuale: Number(ob.importo_attuale) + 50 }).eq('id', ob.id));
                            onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold hover:bg-emerald-500/30"
                      >
                        + 50€
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm('Eliminare obiettivo?')) return;
                          try {
                            assertOk(await supabase.from('obiettivi').delete().eq('id', ob.id));
                            onRefresh();
                          } catch (err) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="p-1 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${perc >= 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                      style={{ width: `${perc}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-zinc-400">
                    <span>{formatCurrency(ob.importo_attuale, nascondiDati)} messi da parte</span>
                    <span className="font-bold text-zinc-200">Su {formatCurrency(ob.importo_target, nascondiDati)} ({perc.toFixed(0)}%)</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODALI COLLEZIONISMO */}
      {showAddFisico && (
        <AddFisicoModal
          categorieInv={categorieInv}
          onClose={() => setShowAddFisico(false)}
          onSaved={() => { setShowAddFisico(false); onRefresh(); notify('Asset aggiunto alla collezione!'); }}
          notify={notify}
        />
      )}
      {editFisico && (
        <EditFisicoModal
          asset={editFisico}
          categorieInv={categorieInv}
          nascondiDati={nascondiDati}
          onClose={() => setEditFisico(null)}
          onSaved={() => { setEditFisico(null); onRefresh(); notify('Valore aggiornato nello storico!'); }}
          notify={notify}
        />
      )}
      {showProjFisici && (
        <ProiezioneFisiciModal
          valoreAttuale={valoreAttualeFisici}
          spesoAttuale={totaleSpesoFisici}
          cagrReale={cagrFisici}
          nascondiDati={nascondiDati}
          onClose={() => setShowProjFisici(false)}
        />
      )}

      {/* MODALI ETF & SIMULATORE */}
      {showAddETF && (
        <AddETFModal
          onClose={() => setShowAddETF(false)}
          onSaved={() => { setShowAddETF(false); onRefresh(); notify('ETF aggiunto!'); }}
          notify={notify}
        />
      )}
      {selectedETF && (
        <DettaglioETFModal
          etf={invFinanziari.find(e => e.id === selectedETF.id) || selectedETF}
          nascondiDati={nascondiDati}
          onClose={() => setSelectedETF(null)}
          onRefresh={onRefresh}
          notify={notify}
        />
      )}
      {showProjETF && (
        <ProiezioneETFModal
          capitaleAttuale={valoreAttualeETF}
          pacAttuale={pacMensileAutomatico}
          cagrReale={cagrETF}
          nascondiDati={nascondiDati}
          onClose={() => setShowProjETF(false)}
        />
      )}
      {showSimFIRE && (
        <SimulatoreFIREModal
          capitaleAttuale={valoreAttualeETF}
          pacAttuale={pacMensileAutomatico}
          rendimentoIniziale={cagrETF}
          nascondiDati={nascondiDati}
          onClose={() => setShowSimFIRE(false)}
        />
      )}

      {/* MODALE NUOVO OBIETTIVO */}
      {showAddObiettivo && (
        <AddObiettivoModal
          onClose={() => setShowAddObiettivo(false)}
          onSaved={() => { setShowAddObiettivo(false); onRefresh(); notify('Obiettivo creato!'); }}
          notify={notify}
        />
      )}
    </div>
  );
}

function AddFisicoModal({ categorieInv, onClose, onSaved, notify }) {
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState(categorieInv[0]?.nome || 'Carte Pokémon');
  const [prezzo, setPrezzo] = useState('');
  const [valore, setValore] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const p = parseDecimal(prezzo, 0);
    const v = parseDecimal(valore, 0);
    const dataISO = new Date(data).toISOString();
    setSaving(true);

    try {
      const inserted = assertOk(
        await supabase
          .from('investimenti_fisici')
          .insert({ nome, categoria, prezzo_acquisto: p, valore_stimato: v, data_acquisto: dataISO })
          .select()
          .single()
      );
      if (inserted) {
        assertOk(await supabase.from('storico_valori_fisici').insert({
          investimento_id: inserted.id, data: dataISO, valore: v
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo Asset Fisico</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Nome (es. Charizard 151 ITA)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div>
          <label className="text-xs text-zinc-400">Categoria</label>
          <input list="cat-inv-list" required value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Es. Carte Pokémon, Orologi..." className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm mt-1" />
          <datalist id="cat-inv-list">
            {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Prezzo Acquisto (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Valore Attuale (€)" value={valore} onChange={e => setValore(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva in Collezione'}
        </button>
      </form>
    </div>
  );
}

function EditFisicoModal({ asset, categorieInv, nascondiDati, onClose, onSaved, notify }) {
  const [nome, setNome] = useState(asset.nome);
  const [categoria, setCategoria] = useState(asset.categoria);
  const [valore, setValore] = useState(String(asset.valore_stimato));
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const nuovoVal = parseDecimal(valore, asset.valore_stimato);
    setSaving(true);
    try {
      assertOk(await supabase.from('investimenti_fisici').update({ nome, categoria, valore_stimato: nuovoVal }).eq('id', asset.id));
      if (nuovoVal !== Number(asset.valore_stimato)) {
        assertOk(await supabase.from('storico_valori_fisici').insert({
          investimento_id: asset.id, data: new Date().toISOString(), valore: nuovoVal
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const storico = (asset.storico_valori_fisici || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Modifica Asset</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input list="cat-edit-list" required value={categoria} onChange={e => setCategoria(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <datalist id="cat-edit-list">
          {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
        </datalist>
        <div>
          <label className="text-xs text-zinc-400">Valore Stimato Attuale (€)</label>
          <input required inputMode="decimal" value={valore} onChange={e => setValore(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-lg font-bold mt-1" />
          <p className="text-[11px] text-zinc-500 mt-1">Aggiornando il valore verrà salvato un punto nello storico.</p>
        </div>

        {storico.length > 0 && (
          <div className="border-t border-zinc-800 pt-3">
            <p className="text-xs font-semibold text-zinc-400 mb-2">Storico Valutazioni</p>
            <div className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
              {storico.map(s => (
                <div key={s.id} className="flex justify-between text-zinc-300">
                  <span>{formatDateIT(s.data)}</span>
                  <span className="font-semibold">{formatCurrency(s.valore, nascondiDati)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva Modifiche'}
        </button>
      </form>
    </div>
  );
}

function ProiezioneFisiciModal({ valoreAttuale, spesoAttuale, cagrReale, nascondiDati, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const tot = valoreAttuale * Math.pow(1 + r, anni);
    return { tot, guadagno: tot - spesoAttuale };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Apprezzamento Collezione</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Lasciando maturare i tuoi asset fisici all'attuale tasso storico del <strong className="text-white">{cagrReale.toFixed(1)}%</strong> annuo:
        </p>
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300">
          💡 In Italia le plusvalenze da hobby collezionistico privato sono generalmente <strong>esentasse</strong>: rendimento netto!
        </div>
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {[
            { anni: 10, color: 'text-blue-400' },
            { anni: 20, color: 'text-purple-400' },
            { anni: 30, color: 'text-emerald-400' }
          ].map(({ anni, color }) => {
            const d = calcola(anni);
            return (
              <div key={anni} className="p-4 space-y-1">
                <p className={`font-bold text-sm ${color}`}>Tra {anni} Anni</p>
                <div className="flex justify-between text-xs text-zinc-400">
                  <span>Puro Guadagno Est. (Esentasse)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span>Valore Collezione</span>
                  <span>{formatCurrency(d.tot, nascondiDati)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function AddETFModal({ onClose, onSaved, notify }) {
  const [simbolo, setSimbolo] = useState('');
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  async function salva(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Inserisci importo e prezzo validi', 'error');
    setSaving(true);

    try {
      const etf = assertOk(
        await supabase
          .from('investimenti_finanziari')
          .insert({ simbolo: simbolo.trim().toUpperCase(), nome: nome.trim() })
          .select()
          .single()
      );
      if (etf) {
        assertOk(await supabase.from('movimenti_etf').insert({
          etf_id: etf.id,
          data: new Date(data).toISOString(),
          importo_investito: imp,
          prezzo_eseguito: prz,
          quantita_comprata: imp / prz
        }));
      }
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo ETF</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Simbolo Yahoo (es. VWCE.MI)" value={simbolo} onChange={e => setSimbolo(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm uppercase" />
        <input required placeholder="Nome (es. Vanguard All-World)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Importo Primo Lotto (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Prezzo Quota (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva ETF'}
        </button>
      </form>
    </div>
  );
}

function DettaglioETFModal({ etf, nascondiDati, onClose, onRefresh, notify }) {
  const [importo, setImporto] = useState('');
  const [prezzo, setPrezzo] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().split('T')[0]);

  const movs = (etf.movimenti_etf || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));
  const quoteTotali = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
  const spesoTotale = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);

  async function aggiungiLotto(e) {
    e.preventDefault();
    const imp = parseDecimal(importo, 0);
    const prz = parseDecimal(prezzo, 0);
    if (imp <= 0 || prz <= 0) return notify('Importo e prezzo devono essere maggiori di zero', 'error');
    try {
      assertOk(await supabase.from('movimenti_etf').insert({
        etf_id: etf.id,
        data: new Date(data).toISOString(),
        importo_investito: imp,
        prezzo_eseguito: prz,
        quantita_comprata: imp / prz
      }));
      setImporto('');
      setPrezzo('');
      notify('Lotto PAC registrato!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-lg space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-bold text-xl">{etf.simbolo}</h3>
            <p className="text-xs text-zinc-400">{etf.nome}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                if (!confirm(`Eliminare l'intero ETF ${etf.simbolo}?`)) return;
                try {
                  assertOk(await supabase.from('investimenti_finanziari').delete().eq('id', etf.id));
                  onClose();
                  onRefresh();
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
              className="p-2 rounded-lg bg-red-500/15 text-red-400 text-xs"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button onClick={onClose} className="p-2 rounded-lg bg-zinc-800 text-zinc-400"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 text-sm">
          <div>
            <p className="text-zinc-400 text-xs">Quote Accumulate</p>
            <p className="font-bold text-lg">{nascondiDati ? '****' : quoteTotali.toFixed(4)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400 text-xs">Capitale Versato</p>
            <p className="font-bold text-lg">{formatCurrency(spesoTotale, nascondiDati)}</p>
          </div>
        </div>

        <form onSubmit={aggiungiLotto} className="space-y-3 bg-zinc-950/60 border border-zinc-800 rounded-2xl p-4">
          <p className="text-xs font-bold text-zinc-300">Aggiungi Nuovo Lotto PAC</p>
          <div className="grid grid-cols-3 gap-2">
            <input required inputMode="decimal" placeholder="Importo €" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            <input required inputMode="decimal" placeholder="Prezzo €" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            <input type="date" value={data} onChange={e => setData(e.target.value)} className="bg-zinc-900 border border-zinc-800 rounded-xl px-2 py-2 text-xs" />
          </div>
          <button type="submit" className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold">+ Registra Lotto</button>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-400">Storico Lotti ({movs.length})</p>
          <div className="divide-y divide-zinc-800 bg-zinc-950 border border-zinc-800 rounded-2xl">
            {movs.map(lotto => (
              <div key={lotto.id} className="p-3 flex justify-between items-center text-xs">
                <div>
                  <p className="font-semibold">{formatDateIT(lotto.data)}</p>
                  <p className="text-zinc-400">Prezzo: {formatCurrency(lotto.prezzo_eseguito, nascondiDati)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-emerald-400">{nascondiDati ? '****' : `+${Number(lotto.quantita_comprata).toFixed(4)}`}</p>
                    <p className="text-zinc-400">{formatCurrency(lotto.importo_investito, nascondiDati)}</p>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        assertOk(await supabase.from('movimenti_etf').delete().eq('id', lotto.id));
                        onRefresh();
                      } catch (err) {
                        notify(err.message, 'error');
                      }
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProiezioneETFModal({ capitaleAttuale, pacAttuale, cagrReale, nascondiDati, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const n = 12.0;
    const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
    const fvPac = r === 0 ? pacAttuale * n * anni : pacAttuale * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
    const lordo = fvCap + fvPac;
    const versato = capitaleAttuale + pacAttuale * n * anni;
    const tasse = Math.max(0, lordo - versato) * 0.26;
    const netto = lordo - tasse;
    return { versato, guadagno: netto - versato, netto };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Il Tuo Futuro (ETF)</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Versando <strong className="text-white">{nascondiDati ? '****' : pacAttuale.toFixed(0)} € / mese</strong> con il tuo storico del <strong className="text-white">{cagrReale.toFixed(1)}%</strong> annuo (al netto del 26% di tasse):
        </p>
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
          {[
            { anni: 10, color: 'text-blue-400' },
            { anni: 20, color: 'text-purple-400' },
            { anni: 30, color: 'text-emerald-400' }
          ].map(({ anni, color }) => {
            const d = calcola(anni);
            return (
              <div key={anni} className="p-4 space-y-1 text-xs">
                <p className={`font-bold text-sm ${color}`}>Tra {anni} Anni</p>
                <div className="flex justify-between text-zinc-400">
                  <span>Capitale Versato</span>
                  <span>{formatCurrency(d.versato, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Guadagno Netto (dopo tasse 26%)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1 text-white">
                  <span>Totale in Tasca</span>
                  <span>{formatCurrency(d.netto, nascondiDati)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SimulatoreFIREModal({ capitaleAttuale, pacAttuale, rendimentoIniziale, nascondiDati, onClose }) {
  const [pac, setPac] = useState(String(Math.round(pacAttuale)));
  const [anni, setAnni] = useState(20);
  const [rendimento, setRendimento] = useState(Number(rendimentoIniziale.toFixed(1)));

  const r = rendimento / 100.0;
  const n = 12.0;
  const pmt = parseDecimal(pac, 0);
  const fvCap = capitaleAttuale * Math.pow(1 + r / n, n * anni);
  const fvPac = r === 0 ? pmt * n * anni : pmt * (Math.pow(1 + r / n, n * anni) - 1) / (r / n);
  const lordo = fvCap + fvPac;
  const versato = capitaleAttuale + pmt * n * anni;
  const tasse = Math.max(0, lordo - versato) * 0.26;
  const netto = lordo - tasse;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-5">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Simulatore Libero 🔮</h3>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 text-center space-y-3">
          <p className="text-xs text-zinc-400">Capitale Netto Stimato</p>
          <p className="text-4xl font-extrabold text-emerald-400">{formatCurrency(netto, nascondiDati)}</p>
          <div className="border-t border-zinc-800 pt-3 flex justify-between text-xs">
            <div className="text-left">
              <p className="text-zinc-500">Soldi Versati</p>
              <p className="font-bold">{formatCurrency(versato, nascondiDati)}</p>
            </div>
            <div className="text-right">
              <p className="text-zinc-500">Tasse (26%)</p>
              <p className="font-bold text-red-400">{nascondiDati ? '' : '-'}{formatCurrency(tasse, nascondiDati)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm">PAC Mensile (€)</span>
            <input
              type="text"
              inputMode="decimal"
              value={pac}
              onChange={e => setPac(e.target.value)}
              className="w-28 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-right font-bold"
            />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Orizzonte Temporale</span>
              <span className="font-bold text-purple-400">{anni} Anni</span>
            </div>
            <input type="range" min={5} max={40} step={1} value={anni} onChange={e => setAnni(Number(e.target.value))} className="w-full accent-purple-500" />
          </div>

          <div>
            <div className="flex justify-between text-sm mb-1">
              <span>Rendimento Annuo Atteso</span>
              <span className="font-bold text-blue-400">{rendimento.toFixed(1)} %</span>
            </div>
            <input type="range" min={1} max={15} step={0.1} value={rendimento} onChange={e => setRendimento(Number(e.target.value))} className="w-full accent-blue-500" />
          </div>
        </div>
      </div>
    </div>
  );
}

function AddObiettivoModal({ onClose, onSaved, notify }) {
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
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-sm space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo Obiettivo</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>
        <input required placeholder="Nome (es. Fondo Emergenza, Viaggio)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <input required inputMode="decimal" placeholder="Importo Target (€)" value={target} onChange={e => setTarget(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Creazione...' : 'Crea Obiettivo'}
        </button>
      </form>
    </div>
  );
}
