// Home → crediti da riscuotere (spese anticipate per altri)
import { supabase } from '../../supabaseClient';
import { formatCurrency, formatDateIT } from '../../utils/format';
import { assertOk } from '../../utils/db';

export function CreditiHome({
  creditiDaRiscuotere, nascondiDati, notify, onPatch, richiedeRete, totaleCrediti, transazioni
}) {
  async function segnaComeRimborsato(tx) {
    if (richiedeRete(tx)) return;
    try {
      const nuovaNota = (tx.nota || '').replace(/#rimborsabile/gi, '#rimborsato').trim();
      assertOk(await supabase.from('transazioni').update({ nota: nuovaNota }).eq('id', tx.id));
      onPatch({ transazioniModificate: [{ id: tx.id, nota: nuovaNota }] });
      notify('Segnato come rimborsato!');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <>
    <div className="p-4 md:p-5 rounded-2xl bg-zinc-900 border border-white/[0.08] space-y-2.5 animate-in fade-in duration-200">
      <div className="flex items-center justify-between">
        <span className="text-[17px] font-medium">Crediti da riscuotere</span>
        <span className="cifra text-[15px] font-medium text-blue-400">
          {formatCurrency(totaleCrediti, nascondiDati)}
        </span>
      </div>
      <div className="divide-y divide-white/5 text-sm">
        {creditiDaRiscuotere.map(t => (
          <div key={t.id} className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium text-zinc-100 truncate">{t.nota.replace(/#rimborsabile/gi, '').trim() || 'Anticipo per altri'}</p>
              <p className="text-[11px] text-zinc-500">{formatDateIT(t.data)}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-medium cifra">{formatCurrency(t.importoAssoluto, nascondiDati)}</span>
              <button
                type="button"
                onClick={() => segnaComeRimborsato(t)}
                className="h-8 px-3 rounded-lg bg-blue-400/15 hover:bg-blue-400/25 text-blue-400 text-xs font-medium transition-[background-color,transform] active:scale-[0.97]"
                title="Segna come incassato/rimborsato"
              >
                Rimborsato
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
    </>
  );
}
