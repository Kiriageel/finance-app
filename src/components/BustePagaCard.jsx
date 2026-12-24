// Stipendio dalla busta paga (letta dalle email dallo script Google): l'utente conferma con un tocco.
// Registrazione atomica e a prova di doppioni (registra_busta_paga); se sembra già inserito a mano
// il pulsante principale diventa "Già registrato" (nessun movimento).
import React, { useState } from 'react';
import { Briefcase } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { assertOk } from '../utils/db';
import { formatCurrency } from '../utils/format';
import { salvaImpostazione } from '../utils/impostazioni';
import { registraBustaPaga } from '../utils/operazioni';
import { leggiConfigBollette } from '../utils/bollette';
import { configStipendio, movimentoStipendio, stipendioGiaPresente, nomeMeseBusta } from '../utils/bustaPaga';

const dataBreve = (iso) => {
  const [a, m, g] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, g).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
};

export default function BustePagaCard({ bustePaga = [], conti = [], categorie = [], transazioni = [], isOnline = true, nascondiDati, onPatch, onRicarica, notify }) {
  const [lavoro, setLavoro] = useState(null); // mese in lavorazione
  if (!bustePaga.length) return null;

  const cfg = configStipendio(leggiConfigBollette(), conti, categorie);
  const nomeConto = conti.find(c => c.id === cfg.conto_id)?.nome;

  async function registra(b) {
    const tx = movimentoStipendio(b, cfg);
    if (!tx) return notify('Scegli il conto dello stipendio in Conti → Scadenze → Bollette e busta paga', 'error');
    setLavoro(b.mese);
    try {
      const { eseguita, patch } = await registraBustaPaga(b.mese, [tx]);
      if (eseguita) {
        onPatch(patch);
        // Lo stipendio mensile delle impostazioni (indice di salute, 50/30/20) segue l'ultima busta ordinaria
        if (!b.tredicesima) salvaImpostazione('finance_app_monthly_salary', String(Number(b.netto)));
        notify(`Stipendio di ${nomeMeseBusta(b.mese)} registrato: ${formatCurrency(b.netto)}`);
      } else {
        notify('Era già stato registrato da un altro dispositivo');
      }
      onRicarica();
    } catch (err) {
      notify(err.message || 'Errore nella registrazione', 'error');
    } finally {
      setLavoro(null);
    }
  }

  async function giaRegistrato(b) {
    setLavoro(b.mese);
    try {
      assertOk(await supabase.from('buste_paga').update({ ignorata: true }).eq('mese', b.mese).is('registrata_il', null));
      notify('Ok, nessun movimento aggiunto');
      onRicarica();
    } catch (err) {
      notify(err.message || 'Errore', 'error');
    } finally {
      setLavoro(null);
    }
  }

  return (
    <div className="space-y-3">
      {bustePaga.map(b => {
        const doppione = stipendioGiaPresente(b, transazioni, cfg);
        const occupato = lavoro !== null || !isOnline;
        return (
          <div key={b.mese} className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 animate-in fade-in">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-emerald-400 text-inchiostro flex items-center justify-center shrink-0">
                <Briefcase className="w-5 h-5" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold">Stipendio di {nomeMeseBusta(b.mese)}</p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Dalla busta paga · accredito il {dataBreve(b.data_valuta)}{nomeConto ? ` su ${nomeConto}` : ''}{b.tredicesima ? ' · con tredicesima' : ''}
                </p>
              </div>
              <span className="cifra text-base font-extrabold text-emerald-400 whitespace-nowrap">+{formatCurrency(b.netto, nascondiDati)}</span>
            </div>
            {doppione && (
              <p className="text-[11px] text-amber-300 mt-2">
                Sembra già inserito a mano il {new Date(doppione.data).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} ({formatCurrency(doppione.importo, nascondiDati)}).
              </p>
            )}
            {!cfg.conto_id && (
              <p className="text-[11px] text-amber-300 mt-2">Scegli il conto dello stipendio in Conti → Scadenze → Bollette e busta paga.</p>
            )}
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button
                type="button"
                onClick={() => (doppione ? giaRegistrato(b) : registra(b))}
                disabled={occupato || (!doppione && !cfg.conto_id)}
                className="py-2.5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-inchiostro text-sm font-bold transition active:scale-95 disabled:opacity-50"
              >
                {lavoro === b.mese ? '…' : doppione ? 'Già registrato' : 'Registra'}
              </button>
              <button
                type="button"
                onClick={() => (doppione ? registra(b) : giaRegistrato(b))}
                disabled={occupato || (doppione && !cfg.conto_id)}
                className="py-2.5 rounded-full bg-zinc-900 border border-white/[0.08] text-zinc-200 text-sm font-semibold transition active:scale-95 disabled:opacity-50"
              >
                {doppione ? 'Registra comunque' : 'Già inserito a mano'}
              </button>
            </div>
            {!isOnline && <p className="text-[11px] text-zinc-500 mt-2">Serve la connessione per registrarlo.</p>}
          </div>
        );
      })}
    </div>
  );
}
