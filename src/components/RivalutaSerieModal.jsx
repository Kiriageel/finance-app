import React, { useEffect, useState } from 'react';
import { X, ExternalLink, Check, SkipForward, Search } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { linkPrezzo, ultimaValutazione } from '../utils/collezione';
import ManigliaFoglio from './ManigliaFoglio';

/**
 * Rivalutazione in serie: un oggetto alla volta, con i link di ricerca del prezzo già compilati.
 * "Valore invariato" registra comunque una valutazione nello storico (così non risulta più da rivalutare).
 * I dati si ricaricano una sola volta alla chiusura.
 */
export default function RivalutaSerieModal({ items, nascondiDati, onClose, notify }) {
  const [indice, setIndice] = useState(0);
  const [valore, setValore] = useState(() => String(items[0]?.valore_stimato ?? ''));
  const [saving, setSaving] = useState(false);
  const [aggiornati, setAggiornati] = useState(0);
  const item = items[indice];

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') chiudi(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });

  function chiudi() {
    onClose(aggiornati > 0);
  }

  function avanti() {
    if (indice + 1 >= items.length) {
      notify(aggiornati > 0 ? `Rivalutazione completata: ${aggiornati} ${aggiornati === 1 ? 'oggetto aggiornato' : 'oggetti aggiornati'}` : 'Rivalutazione completata');
      onClose(aggiornati > 0);
    } else {
      setIndice(indice + 1);
      setValore(String(items[indice + 1].valore_stimato ?? ''));
    }
  }

  async function registra(nuovo) {
    setSaving(true);
    try {
      if (nuovo !== Number(item.valore_stimato)) {
        assertOk(await supabase.from('investimenti_fisici').update({ valore_stimato: nuovo }).eq('id', item.id));
      }
      assertOk(await supabase.from('storico_valori_fisici').insert({
        investimento_id: item.id, data: new Date().toISOString(), valore: nuovo
      }));
      setAggiornati(n => n + 1);
      avanti();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  if (!item) return null;
  const link = linkPrezzo(item);
  const nuovo = parseDecimal(valore, NaN);
  const valido = Number.isFinite(nuovo) && nuovo >= 0;
  const attuale = Number(item.valore_stimato || 0);
  const variazione = valido && attuale > 0 ? ((nuovo - attuale) / attuale) * 100 : null;
  const apri = url => window.open(url, '_blank', 'noopener');

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
        <ManigliaFoglio onClose={chiudi} />
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg">Rivaluta in serie</h3>
            <p className="text-[11px] text-zinc-500">{indice + 1} di {items.length}{aggiornati > 0 ? ` · ${aggiornati} fatti` : ''}</p>
          </div>
          <button type="button" onClick={chiudi} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>
        <div className="h-1 rounded-full bg-zinc-800 overflow-hidden">
          <div className="h-full bg-amber-500" style={{ width: `${(indice / items.length) * 100}%` }} />
        </div>

        <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-2xl space-y-1">
          <p className="font-semibold text-sm text-white break-words">{item.nome}</p>
          <p className="text-[11px] text-zinc-500">
            {item.categoria} · valore attuale <strong className="text-zinc-300">{formatCurrency(attuale, nascondiDati)}</strong>
            {' · '}ultima valutazione {formatDateIT(new Date(ultimaValutazione(item)).toISOString())}
          </p>
        </div>

        {link && (
          <div className="grid grid-cols-2 gap-2">
            {link.cardmarket ? (
              <button type="button" onClick={() => apri(link.cardmarket)} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5" /> Cardmarket
              </button>
            ) : (
              <button type="button" onClick={() => apri(link.google)} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5">
                <Search className="w-3.5 h-3.5" /> Cerca su Google
              </button>
            )}
            <button type="button" onClick={() => apri(link.ebay)} className="py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5">
              <ExternalLink className="w-3.5 h-3.5" /> eBay venduti
            </button>
          </div>
        )}

        <div>
          <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Nuovo valore (€)</label>
          <input
            type="text"
            inputMode="decimal"
            value={valore}
            onChange={e => setValore(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && valido && !saving) registra(nuovo); }}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-3 text-base font-bold text-white focus:outline-none focus:border-amber-500"
          />
          {variazione !== null && Math.abs(variazione) >= 0.05 && (
            <p className={`text-[11px] mt-1 font-semibold ${variazione >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {variazione >= 0 ? '+' : ''}{variazione.toFixed(1).replace('.', ',')}% rispetto al valore attuale
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button type="button" disabled={saving} onClick={avanti} className="py-3 rounded-xl border border-zinc-800 text-xs font-semibold text-zinc-400 hover:text-white flex items-center justify-center gap-1 disabled:opacity-50">
            <SkipForward className="w-3.5 h-3.5" /> Salta
          </button>
          <button type="button" disabled={saving} onClick={() => registra(attuale)} className="py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white disabled:opacity-50">
            Invariato
          </button>
          <button type="button" disabled={saving || !valido} onClick={() => registra(nuovo)} className="py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50">
            <Check className="w-3.5 h-3.5" /> Salva
          </button>
        </div>
        <p className="text-[11px] text-zinc-500">
          "Invariato" conferma il valore attuale come nuova valutazione. Su Cardmarket guarda il prezzo di tendenza nella lingua giusta; su eBay solo le vendite concluse.
        </p>
      </div>
    </div>
  );
}
