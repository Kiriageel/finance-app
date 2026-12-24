// Impostazioni → PIN e Face ID: codice di sblocco, blocco automatico, biometria
import { ShieldCheck, Lock, ScanFace } from 'lucide-react';
import { registerBiometrics, disableBiometrics } from '../../utils/biometrics';

export function SezionePin({
  autoLock, biometricsAvailable, hasBiometrics, hasPin, notify, onLockNow, setAutoLock,
  setHasBiometrics, setHasPin, setShowPinModal, userEmail
}) {
  async function handleToggleBiometrics(checked) {
    if (checked) {
      try {
        const ok = await registerBiometrics(userEmail || 'utente@finance.local');
        if (ok) {
          setHasBiometrics(true);
          notify('Face ID / Biometria attivato!');
        }
      } catch (err) {
        console.error(err);
        notify(err.message || 'Errore durante la registrazione di Face ID', 'error');
      }
    } else {
      disableBiometrics();
      setHasBiometrics(false);
      notify('Face ID / Biometria disattivato.');
    }
  }

  function handleRimuoviPin() {
    if (window.confirm('Sei sicuro di voler rimuovere il PIN di protezione?')) {
      localStorage.removeItem('finance_app_pin_hash');
      setHasPin(false);
      notify('PIN di sicurezza rimosso.');
    }
  }

  function handleToggleAutoLock(checked) {
    setAutoLock(checked);
    localStorage.setItem('finance_app_autolock', checked ? 'true' : 'false');
  }

  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base">
              <Lock className="w-5 h-5 text-amber-400" />
              Sicurezza & blocco PIN
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Proteggi l'applicazione su smartphone con un PIN numerico a 4 cifre per impedire accessi indesiderati.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 whitespace-nowrap ${hasPin ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'}`}>
            {hasPin ? 'Attivo' : 'Non impostato'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {!hasPin ? (
            <button
              onClick={() => setShowPinModal(true)}
              className="py-2.5 px-4 rounded-xl bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <ShieldCheck className="w-4 h-4" /> Imposta PIN di Sicurezza
            </button>
          ) : (
            <>
              <button
                onClick={() => setShowPinModal(true)}
                className="py-2 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 transition"
              >
                Modifica PIN
              </button>
              <button
                onClick={handleRimuoviPin}
                className="py-2 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold transition"
              >
                Rimuovi PIN
              </button>
              {onLockNow && (
                <button
                  onClick={onLockNow}
                  className="py-2 px-3.5 rounded-xl bg-blue-600/15 border border-blue-500/30 text-blue-300 hover:bg-blue-600/25 text-xs font-bold ml-auto transition"
                >
                  🔒 Blocca Subito
                </button>
              )}
            </>
          )}
        </div>

        {hasPin && (
          <label className="flex items-center gap-2.5 pt-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoLock}
              onChange={e => handleToggleAutoLock(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600 bg-zinc-950 border-zinc-700"
            />
            <span>Blocca l'app quando passi ad un'altra schermata o app</span>
          </label>
        )}

        {/* TOGGLE FACE ID / TOUCH ID */}
        <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
              <ScanFace className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-zinc-200">Sblocco con Face ID / Touch ID</p>
              <p className="text-[10px] text-zinc-500">{biometricsAvailable === false && !hasBiometrics ? 'Non disponibile su questo dispositivo' : 'Accedi subito con scansione biometrica nativa'}</p>
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer has-[:disabled]:opacity-40 has-[:disabled]:cursor-not-allowed">
            <input
              type="checkbox"
              checked={hasBiometrics}
              disabled={biometricsAvailable === false && !hasBiometrics}
              aria-label="Sblocco con Face ID / Touch ID"
              onChange={e => handleToggleBiometrics(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition peer-checked:bg-blue-600"></div>
          </label>
        </div>
      </div>
    </>
  );
}
