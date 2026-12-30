// Impostazioni → Backup e ripristino: backup JSON/Drive, ripristino con copia per tornare indietro
import { useMemo } from 'react';
import { Download, Upload, Cloud } from 'lucide-react';
import { salvaImpostazione } from '../../utils/impostazioni';
import {
  salvaBackup, scaricaBackup, ultimoBackup, costruisciBackup, preparaRipristino, ripristinaBackup,
  rimappaBudget, preferenzeDaRipristinare, riepilogoRighe, riepilogoBackup, testoRiepilogo, idNuovi,
  scaricaFileJSON
} from '../../utils/backup';
import { CHIAVE_RIPORTO, leggiBudget, leggiRiporto } from '../../utils/budget';
import { salvaCopiaRipristino, leggiCopiaRipristino, cancellaCopiaRipristino } from '../../utils/cacheLocale';

export function SezioneBackup({
  categorie, conti, copiaRipristino, datiBackup, importing, notify, onRefresh, setCopiaRipristino,
  setImporting, setUltimoBackupFatto, transazioni, ultimoBackupFatto
}) {
  function esportaBackupJSON(nomeFile, messaggio = 'Backup JSON esportato!') {
    // Da onClick arriva l'evento: in quel caso nome predefinito
    scaricaBackup(datiBackup, typeof nomeFile === 'string' ? nomeFile : undefined);
    setUltimoBackupFatto(ultimoBackup());
    if (messaggio) notify(messaggio);
  }

  async function salvaBackupSuDrive() {
    const esito = await salvaBackup(datiBackup);
    setUltimoBackupFatto(ultimoBackup());
    if (esito === 'condiviso') notify('Backup condiviso');
    else if (esito === 'salvato') notify('File salvato nella cartella scelta');
    else if (esito === 'scaricato') notify('Backup JSON esportato');
  }

  const riepilogoCopia = useMemo(() => {
    try { return copiaRipristino ? testoRiepilogo(riepilogoBackup(copiaRipristino.backup)) : ''; } catch { return ''; }
  }, [copiaRipristino]);

  async function eseguiRipristino(backup, { conCopia }) {
    setImporting(true);
    try {
      if (conCopia && (conti.length > 0 || transazioni.length > 0)) {
        try {
          // Prima la copia, scritta davvero sul dispositivo: solo dopo si tocca il database
          await salvaCopiaRipristino(costruisciBackup(datiBackup));
        } catch (err) {
          if (!confirm(`Non riesco a salvare sul dispositivo la copia dei dati attuali (${err.message || err}).\n\nProcedere comunque? Senza copia non potrai tornare indietro.`)) return null;
        }
      }
      const budgetPrima = leggiBudget();
      const esito = await ripristinaBackup(backup);
      // Preferenze del backup (budget, mutuo, cointestati, scadenze irregolari…): solo dopo che i dati
      // sono stati ripristinati. I backup vecchi non le hanno: restano quelle attuali.
      const preferenze = preferenzeDaRipristinare(backup?.impostazioni);
      const CHIAVE_BUDGET = 'finance_app_budget_categorie';
      for (const [chiave, valore] of Object.entries(preferenze)) {
        if (chiave !== CHIAVE_BUDGET) salvaImpostazione(chiave, valore);
      }
      // Il budget è legato agli id delle categorie: se sono cambiati, lo si ricollega per nome
      // (partendo da quello del backup, se c'è, con le categorie del backup)
      let budgetBase = budgetPrima;
      let categorieBase = categorie;
      if (preferenze[CHIAVE_BUDGET]) {
        try {
          budgetBase = JSON.parse(preferenze[CHIAVE_BUDGET]) || {};
          categorieBase = (backup.categorie || []).map(c => ({ id: c.id, nome: c.nome, is_entrata: !!c.isEntrata }));
        } catch { /* budget del backup illeggibile: si tiene quello attuale */ }
      }
      const budgetDopo = rimappaBudget(budgetBase, categorieBase, esito.categorie);
      if (JSON.stringify(budgetDopo) !== JSON.stringify(budgetPrima)) {
        salvaImpostazione(CHIAVE_BUDGET, JSON.stringify(budgetDopo));
      }
      // Stesso ricollegamento per il riporto (dopo le preferenze: è già quello del backup, se c'era)
      const riporto = leggiRiporto();
      const riportoDopo = rimappaBudget(riporto, categorieBase, esito.categorie);
      if (JSON.stringify(riportoDopo) !== JSON.stringify(riporto)) salvaImpostazione(CHIAVE_RIPORTO, JSON.stringify(riportoDopo));
      // Le schede che leggono le preferenze al montaggio si riallineano
      window.dispatchEvent(new CustomEvent('finance-impostazioni-aggiornate'));
      return esito;
    } finally {
      setImporting(false);
      setCopiaRipristino(await leggiCopiaRipristino());
      onRefresh();
    }
  }

  function erroreRipristino(err) {
    console.error(err);
    notify(
      `Ripristino non riuscito: ${err.message || err}. ${err.parziale
        ? 'I dati potrebbero essere incompleti: usa «Torna a questi dati» nella copia qui sotto.'
        : 'I dati attuali non sono stati modificati.'}`,
      'error'
    );
  }

  async function importaBackupJSON(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    let backup;
    let preparato;
    try {
      backup = JSON.parse(await file.text());
      preparato = preparaRipristino(backup, { nuovoId: idNuovi }); // solo per controllare e riassumere il file
    } catch (err) {
      notify(err instanceof SyntaxError ? 'Il file non è un JSON valido' : (err.message || 'File non valido'), 'error');
      return;
    }

    const quando = backup.dataEsportazione && !Number.isNaN(Date.parse(backup.dataEsportazione))
      ? ` del ${new Date(backup.dataEsportazione).toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
      : '';
    const messaggio = [
      `Ripristinare il backup${quando}?`,
      `Contiene: ${testoRiepilogo(riepilogoRighe(preparato.righe))}.`,
      preparato.avvisi.length ? `Attenzione: ${preparato.avvisi.join('; ')}.` : '',
      `Sostituirà tutti i dati attuali (${conti.length} conti, ${transazioni.length} movimenti). Prima ne verrà salvata una copia su questo dispositivo, per poter tornare indietro.`
    ].filter(Boolean).join('\n\n');
    if (!confirm(messaggio)) return;

    try {
      const esito = await eseguiRipristino(backup, { conCopia: true });
      if (esito) {
        notify(`Backup ripristinato: ${testoRiepilogo(esito.riepilogo)}.${esito.atomico ? '' : ' Esegui la migrazione 20261209 per un ripristino "tutto o niente".'}`);
      }
    } catch (err) {
      erroreRipristino(err);
    }
  }

  async function tornaAllaCopia() {
    if (!copiaRipristino) return;
    if (!confirm(`Tornare ai dati di prima del ripristino?\n\n${riepilogoCopia}.\n\nI dati attuali verranno sostituiti.`)) return;
    try {
      const esito = await eseguiRipristino(copiaRipristino.backup, { conCopia: false });
      if (esito) notify(`Dati di prima ripristinati: ${testoRiepilogo(esito.riepilogo)}.`);
    } catch (err) {
      erroreRipristino(err);
    }
  }

  async function eliminaCopia() {
    if (!confirm('Eliminare dal dispositivo la copia dei dati di prima del ripristino?')) return;
    await cancellaCopiaRipristino();
    setCopiaRipristino(null);
  }

  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="font-bold">Backup & migrazione dall'App iOS</h3>
          <p className="text-xs text-zinc-400 mt-1">
            Puoi caricare direttamente il file <code>FinanceBackup.json</code> esportato dalla tua vecchia app SwiftUI per ritrovare subito tutti i conti, storico transazioni, collezione ed ETF!
          </p>
          <p className={`text-xs mt-2 font-semibold ${ultimoBackupFatto && Date.now() - ultimoBackupFatto.getTime() < 35 * 86400000 ? 'text-emerald-400' : 'text-amber-300'}`}>
            {ultimoBackupFatto
              ? `Ultimo backup: ${ultimoBackupFatto.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}`
              : 'Nessun backup registrato: ti ricorderemo di farlo ogni mese.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={salvaBackupSuDrive}
            className="py-3 px-4 rounded-xl bg-blue-600/15 border border-blue-500/30 hover:bg-blue-600/25 text-blue-300 text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Cloud className="w-4 h-4 text-blue-400" /> Salva Backup su Google Drive
          </button>

          <button
            onClick={esportaBackupJSON}
            className="py-3 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <Download className="w-4 h-4 text-zinc-400" /> Scarica JSON Locale
          </button>

          <label className="py-3 px-4 rounded-xl bg-blue-600/20 border border-blue-500/30 hover:bg-blue-600/30 text-blue-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition">
            <Upload className="w-4 h-4" />
            {importing ? 'Importazione in corso...' : 'Importa FinanceBackup.json'}
            <input type="file" accept=".json,application/json" onChange={importaBackupJSON} disabled={importing} className="hidden" />
          </label>
        </div>

        {copiaRipristino && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2.5">
            <p className="text-xs text-amber-100/90 leading-relaxed">
              <strong>Copia di prima del ripristino</strong> ({new Date(copiaRipristino.creataIl).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}),
              salvata su questo dispositivo{riepilogoCopia ? `: ${riepilogoCopia}` : ''}. Se il ripristino non ti convince, puoi tornare a questi dati.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={tornaAllaCopia}
                className="py-2 px-3.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold rounded-xl transition disabled:opacity-50"
              >
                Torna a questi dati
              </button>
              <button
                type="button"
                onClick={() => scaricaFileJSON(copiaRipristino.backup, `FinanceBackup_PRIMA_DEL_RIPRISTINO_${new Date(copiaRipristino.creataIl).toISOString().slice(0, 10)}.json`)}
                className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl transition"
              >
                Scarica
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={eliminaCopia}
                className="py-2 px-3.5 text-zinc-400 hover:text-red-400 text-xs font-bold rounded-xl transition disabled:opacity-50"
              >
                Elimina copia
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
