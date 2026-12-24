// Impostazioni → Valore del tuo tempo: stipendio, ore e costo orario
import { Clock } from 'lucide-react';
import { salvaImpostazione } from '../../utils/impostazioni';

export function SezioneValoreTempo({
  notify, oreMeseCalc, setOreMeseCalc, setStipendioCalc, setTariffaOraria, stipendioCalc,
  tariffaOraria
}) {
  function handleSalvaTariffa(e) {
    e.preventDefault();
    const val = parseFloat(tariffaOraria.replace(',', '.'));
    if (isNaN(val) || val <= 0) {
      salvaImpostazione('finance_app_hourly_rate', null);
      setTariffaOraria('');
      return notify('Valore orario rimosso.');
    }
    salvaImpostazione('finance_app_hourly_rate', String(val));
    notify(`Valore orario salvato: ${val.toFixed(2)} €/ora!`);
  }

  function calcolaDaStipendio() {
    const s = parseFloat(stipendioCalc.replace(',', '.'));
    const o = parseFloat(oreMeseCalc.replace(',', '.'));
    if (!isNaN(s) && !isNaN(o) && o > 0) {
      const ris = (s / o).toFixed(2);
      setTariffaOraria(ris);
      salvaImpostazione('finance_app_hourly_rate', ris);
      salvaImpostazione('finance_app_monthly_salary', String(s));
      salvaImpostazione('finance_app_monthly_hours', String(o));
      notify(`Calcolato e memorizzato: ${ris} €/ora (Stipendio base: ${s} €)!`);
    }
  }

  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base">
              <Clock className="w-5 h-5 text-amber-400" />
              Valore del Tuo Tempo (Costo in Ore di Lavoro)
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Imposta il tuo valore orario netto per visualizzare quante ore o giornate di lavoro costa ogni spesa che inserisci.
            </p>
          </div>
          {tariffaOraria && (
            <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 text-xs font-bold shrink-0">
              {parseFloat(tariffaOraria).toFixed(2)} €/ora
            </span>
          )}
        </div>

        <form onSubmit={handleSalvaTariffa} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Il tuo valore orario netto (€/ora)</label>
              <input
                type="text"
                placeholder="es. 16.50"
                value={tariffaOraria}
                onChange={e => setTariffaOraria(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="py-2.5 px-4 bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-semibold rounded-xl transition"
            >
              Salva valore orario
            </button>
          </div>

          {/* Calcolatore rapido da CCNL bancario / ore mensili */}
          <div className="pt-2 border-t border-zinc-800/80">
            <p className="text-[11px] text-zinc-400 font-medium mb-1.5">Oppure calcola dal tuo stipendio netto (CCNL bancario / indennità):</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Stipendio netto (€)"
                value={stipendioCalc}
                onChange={e => setStipendioCalc(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Ore mensili (es. 150)"
                value={oreMeseCalc}
                onChange={e => setOreMeseCalc(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                title="Nel CCNL bancario l'orario settimanale è 37.5 ore = ~150 ore al mese"
              />
              <button
                type="button"
                onClick={calcolaDaStipendio}
                className="py-1.5 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl transition"
              >
                Calcola e applica
              </button>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
