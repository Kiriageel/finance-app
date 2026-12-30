// Impostazioni → Notifiche: iscrizione push del dispositivo e preferenze
import { Bell } from 'lucide-react';
import { attivaNotifiche, disattivaNotifiche, aggiornaPreferenzeNotifiche, inviaNotificaProva } from '../../utils/notifiche';

export function SezioneNotifiche({
  apri, notifiche, notificheInCorso, notify, ricaricaNotifiche, setNotifiche, setNotificheInCorso
}) {
  async function eseguiNotifiche(azione, messaggioOk) {
    setNotificheInCorso(true);
    try {
      const esito = await azione();
      if (messaggioOk) notify(typeof messaggioOk === 'function' ? messaggioOk(esito) : messaggioOk);
    } catch (err) {
      notify(err.message || 'Operazione non riuscita', 'error');
    } finally {
      setNotificheInCorso(false);
      ricaricaNotifiche();
    }
  }

  function cambiaPreferenza(campo, valore) {
    const prossime = { scadenze: notifiche.scadenze, reportMensile: notifiche.reportMensile, riepilogo: notifiche.riepilogo, [campo]: valore };
    setNotifiche(n => ({ ...n, [campo]: valore }));
    aggiornaPreferenzeNotifiche(prossime).catch(err => {
      notify(err.message || 'Preferenza non salvata', 'error');
      ricaricaNotifiche();
    });
  }

  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <Bell className="w-5 h-5 text-amber-400" />
              Notifiche
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Scegli cosa ricevere. Si attivano per ogni dispositivo.
            </p>
          </div>
          {notifiche.stato === 'attive' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0 bg-emerald-500/15 text-emerald-400">Attive</span>
          )}
        </div>

        {notifiche.stato === 'installa-app' && (
          <p className="text-xs text-amber-200/90 leading-relaxed">
            Su iPhone e iPad le notifiche funzionano solo con l'app aggiunta alla schermata Home:
            in Safari tocca <strong>Condividi → Aggiungi alla schermata Home</strong>, poi apri l'app da lì.
          </p>
        )}
        {notifiche.stato === 'non-supportate' && (
          <p className="text-xs text-zinc-400">Questo browser non supporta le notifiche push.</p>
        )}
        {notifiche.stato === 'negate' && (
          <p className="text-xs text-amber-200/90">
            Le notifiche sono bloccate per questa app: riattivale dalle impostazioni del sistema (su iPhone: Impostazioni → Notifiche → FinanceApp).
          </p>
        )}
        {notifiche.stato === 'tabella-mancante' && (
          <p className="text-xs text-amber-200/90">
            Esegui su Supabase (SQL Editor) la migrazione <code className="text-[11px] bg-zinc-950 px-1 rounded">supabase/migrations/20261206_notifiche_push.sql</code>, poi riattiva.
          </p>
        )}

        {notifiche.stato === 'attive' && (
          <div className="space-y-2">
            {[
              ['scadenze', 'Scadenze', 'Addebiti automatici il giorno prima, auto e condominio 7 giorni prima'],
              ['riepilogo', 'Riepilogo della settimana', notifiche.riepilogo === undefined
                ? 'Prima esegui su Supabase lo script del riepilogo'
                : 'La domenica sera: quanto hai speso e cosa scade'],
              ['reportMensile', 'Report mensile', 'Il primo di ogni mese']
            ].map(([campo, titolo, descrizione]) => (
              <label key={campo} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer">
                <span>
                  <span className="block text-sm font-semibold text-white">{titolo}</span>
                  <span className="block text-[11px] text-zinc-500">{descrizione}</span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(notifiche[campo])}
                  disabled={notifiche[campo] === undefined}
                  onChange={e => cambiaPreferenza(campo, e.target.checked)}
                  className="w-5 h-5 accent-blue-600 shrink-0"
                />
              </label>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {(notifiche.stato === 'disattive' || notifiche.stato === 'tabella-mancante') && (
            <button
              type="button"
              disabled={notificheInCorso}
              onClick={() => eseguiNotifiche(() => attivaNotifiche(), 'Notifiche attivate su questo dispositivo.')}
              className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold rounded-xl transition flex items-center gap-2 disabled:opacity-50"
            >
              <Bell className="w-4 h-4" /> Attiva su questo dispositivo
            </button>
          )}
          {notifiche.stato === 'attive' && (
            <>
              <button
                type="button"
                disabled={notificheInCorso}
                onClick={() => eseguiNotifiche(inviaNotificaProva, n => (n > 0 ? `Notifica di prova inviata a ${n} dispositiv${n === 1 ? 'o' : 'i'}.` : 'Nessun dispositivo raggiunto.'))}
                className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition disabled:opacity-50"
              >
                Invia una prova
              </button>
              <button
                type="button"
                disabled={notificheInCorso}
                onClick={() => eseguiNotifiche(disattivaNotifiche, 'Notifiche disattivate su questo dispositivo.')}
                className="py-2 px-3.5 text-zinc-400 hover:text-red-400 text-xs font-bold rounded-xl transition disabled:opacity-50"
              >
                Disattiva
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
