// Collezione (Portafoglio → Collezione): nuovo oggetto, modifica/vendita, proiezione del valore
import React, { useState } from 'react';
import { X, Tag } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { formatCurrency, formatDateIT } from '../../utils/format';
import { assertOk, parseDecimal } from '../../utils/db';
import { registraMovimenti } from '../../utils/operazioni';
import ManigliaFoglio from '../ManigliaFoglio';
import { linkPrezzo } from '../../utils/collezione';

export function AddFisicoModal({ categorieInv, onClose, onSaved, notify }) {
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
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <form onSubmit={salva} className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">Nuovo asset fisico</h3>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <input required placeholder="Nome (es. Charizard 151 ITA)" value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <div>
          <label className="text-xs text-zinc-400">Categoria</label>
          <input list="cat-inv-list" required value={categoria} onChange={e => setCategoria(e.target.value)} placeholder="Es. Carte Pokémon, orologi..." className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm mt-1" />
          <datalist id="cat-inv-list">
            {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input required inputMode="decimal" placeholder="Prezzo acquisto (€)" value={prezzo} onChange={e => setPrezzo(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Valore attuale (€)" value={valore} onChange={e => setValore(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>
        <input type="date" value={data} onChange={e => setData(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        <button type="submit" disabled={saving} className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl">
          {saving ? 'Salvataggio...' : 'Salva in collezione'}
        </button>
      </form>
    </div>
  );
}

export function EditFisicoModal({ asset, conti = [], categorieInv, nascondiDati, onClose, onSaved, notify }) {
  const [nome, setNome] = useState(asset.nome);
  const [categoria, setCategoria] = useState(asset.categoria);
  const [valore, setValore] = useState(String(asset.valore_stimato));
  const [saving, setSaving] = useState(false);

  // Modalità Vendita
  const [showVendiForm, setShowVendiForm] = useState(false);
  const [prezzoVendita, setPrezzoVendita] = useState(String(asset.valore_stimato || asset.prezzo_acquisto || ''));
  const [contoAccredito, setContoAccredito] = useState(conti[0]?.id || '');
  const [dataVendita, setDataVendita] = useState(() => new Date().toISOString().split('T')[0]);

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
      notify('Valore aggiornato nello storico');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfermaVendita(e) {
    e.preventDefault();
    const ricavo = parseDecimal(prezzoVendita, 0);
    if (ricavo <= 0) return notify('Inserisci un prezzo di vendita valido', 'error');

    setSaving(true);
    try {
      // 1. Marca asset come venduto
      assertOk(await supabase.from('investimenti_fisici').update({
        is_venduto: true,
        valore_stimato: 0
      }).eq('id', asset.id));

      // 2. Registra storico valore
      assertOk(await supabase.from('storico_valori_fisici').insert({
        investimento_id: asset.id,
        data: new Date(dataVendita).toISOString(),
        valore: ricavo
      }));

      // 3. Se selezionato conto, accredita il ricavo
      if (contoAccredito && conti.some(x => x.id === contoAccredito)) {
        await registraMovimenti({
          transazioni: [{
            conto_id: contoAccredito,
            importo: ricavo,
            data: new Date(dataVendita).toISOString(),
            nota: `Vendita collezione: ${asset.nome}`
          }]
        });
      }

      notify('Oggetto segnato come venduto e ricavo accreditato');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function ripristinaInCollezione() {
    if (!confirm('Ripristinare questo oggetto nella collezione attiva?')) return;
    setSaving(true);
    try {
      assertOk(await supabase.from('investimenti_fisici').update({
        is_venduto: false,
        valore_stimato: asset.prezzo_acquisto
      }).eq('id', asset.id));
      notify('Oggetto ripristinato in collezione');
      onSaved();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const storico = (asset.storico_valori_fisici || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-lg">Dettaglio asset</h3>
            {asset.is_venduto && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold">
                Venduto
              </span>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        {/* Form Vendita Rapida */}
        {showVendiForm ? (
          <form onSubmit={handleConfermaVendita} className="space-y-4 bg-zinc-950 border border-zinc-800 p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <Tag className="w-4 h-4" /> Registra vendita
              </span>
              <button type="button" onClick={() => setShowVendiForm(false)} className="text-xs text-zinc-500 hover:text-zinc-300">
                Annulla
              </button>
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Prezzo effettivo di vendita (€)</label>
              <input required inputMode="decimal" value={prezzoVendita} onChange={e => setPrezzoVendita(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm font-bold" />
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Accredita ricavo su conto</label>
              <select value={contoAccredito} onChange={e => setContoAccredito(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs">
                <option value="">Nessun accredito automatico</option>
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Data vendita</label>
              <input type="date" value={dataVendita} onChange={e => setDataVendita(e.target.value)} className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs" />
            </div>

            <button type="submit" disabled={saving} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition">
              {saving ? 'Registrazione...' : 'Conferma vendita'}
            </button>
          </form>
        ) : (
          <form onSubmit={salva} className="space-y-4">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Nome</label>
              <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
            </div>

            <div>
              <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
              <input list="cat-edit-list" required value={categoria} onChange={e => setCategoria(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
              <datalist id="cat-edit-list">
                {categorieInv.map(c => <option key={c.id} value={c.nome} />)}
              </datalist>
            </div>

            {!asset.is_venduto && (
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Valore attuale stimato (€)</label>
                <input required inputMode="decimal" value={valore} onChange={e => setValore(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-lg font-bold" />
                <p className="text-[11px] text-zinc-500 mt-1">Aggiornando il valore verrà salvato un punto nello storico.</p>
                {(() => {
                  const link = linkPrezzo({ nome, categoria });
                  if (!link) return null;
                  return (
                    <p className="text-[11px] text-zinc-400 mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      <span>Cerca prezzo:</span>
                      <a href={link.cardmarket || link.google} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">{link.cardmarket ? 'Cardmarket' : 'Google'}</a>
                      <a href={link.ebay} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline">eBay venduti</a>
                    </p>
                  );
                })()}
              </div>
            )}

            <div className="flex gap-2">
              {!asset.is_venduto ? (
                <>
                  <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-xs transition">
                    Salva modifiche
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVendiForm(true)}
                    className="px-3.5 py-2.5 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 font-semibold rounded-xl text-xs flex items-center gap-1 transition"
                  >
                    <Tag className="w-3.5 h-3.5" /> Vendi
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={ripristinaInCollezione}
                  className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold rounded-xl text-xs transition"
                >
                  Ripristina in collezione
                </button>
              )}
            </div>
          </form>
        )}

        {/* Storico Valutazioni */}
        {storico.length > 0 && (
          <div className="border-t border-zinc-800 pt-3">
            <p className="text-xs font-semibold text-zinc-400 mb-2">Storico valutazioni</p>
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
      </div>
    </div>
  );
}

export function ProiezioneFisiciModal({ valoreAttuale, spesoAttuale, cagrReale, nascondiDati, onClose }) {
  const calcola = (anni) => {
    const r = cagrReale / 100.0;
    const tot = valoreAttuale * Math.pow(1 + r, anni);
    return { tot, guadagno: tot - spesoAttuale };
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-xl">Apprezzamento collezione</h3>
          <button onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-zinc-400">
          Lasciando maturare i tuoi asset fisici all'attuale tasso storico del <strong className="text-white">{cagrReale.toFixed(1).replace('.', ',')}%</strong> annuo:
        </p>
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300">
          In Italia le plusvalenze da hobby collezionistico privato sono generalmente <strong>esentasse</strong>: rendimento netto.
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
                  <span>Guadagno stimato (esentasse)</span>
                  <span className="font-bold text-emerald-400">{nascondiDati ? '' : '+'}{formatCurrency(d.guadagno, nascondiDati)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-1">
                  <span>Valore collezione</span>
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
