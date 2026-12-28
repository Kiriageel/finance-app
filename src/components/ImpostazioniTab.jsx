import React, { useState, useEffect, useCallback } from 'react';
import {
  Download, Upload, X, FileSpreadsheet, ShieldCheck, RefreshCw, Lock, Database, FileUp, Cloud,
  Briefcase, Sparkles, Bell, Tag, Star, Repeat, Percent
} from 'lucide-react';
import { isBiometricsAvailable, isBiometricsEnabled } from '../utils/biometrics';
import ImportCSVModal from './ImportCSVModal';
import DiagnosticaCard from './DiagnosticaCard';
import { hashPin } from './PinLockScreen';
import { supabase } from '../supabaseClient';
import { formatDateIT } from '../utils/format';
import { ultimoPrezzoEseguito } from '../utils/etf';
import { getStatoSincronizzazione } from '../utils/impostazioni';
import { leggiStatoNotifiche } from '../utils/notifiche';
import ManigliaFoglio from './ManigliaFoglio';
import { ultimoBackup } from '../utils/backup';
import { leggiCopiaRipristino } from '../utils/cacheLocale';
import { GruppoImpostazioni, RigaImpostazione } from './impostazioni/Righe';
import { GestioneCategorieView, GestioneCatInvView } from './impostazioni/GestioneCategorie';
import { GestioneAutomazioniView } from './impostazioni/GestioneAutomazioni';
import { SezioneBackup } from './impostazioni/SezioneBackup';
import { SezioneSincronizzazione } from './impostazioni/SezioneSincronizzazione';
import { SezionePin } from './impostazioni/SezionePin';
import { SezioneRiconciliazione } from './impostazioni/SezioneRiconciliazione';
import { SezioneNotifiche } from './impostazioni/SezioneNotifiche';
import { SezioneGemini } from './impostazioni/SezioneGemini';
import { SezioneValoreTempo } from './impostazioni/SezioneValoreTempo';
import { SezioneInteressi } from './impostazioni/SezioneInteressi';

export default function ImpostazioniTab({
  conti = [], categorie = [], categorieInv = [], transazioni = [], invFisici = [], invFinanziari = [], obiettivi = [], speseRicorrenti = [],
  onRefresh, notify, userEmail, onLockNow, vistaIniziale = null
}) {
  // vistaIniziale (solo anteprima): una sottopagina (categorie, catInv, automazioni) o la riga da aprire
  const SOTTOPAGINE = ['categorie', 'catInv', 'automazioni'];
  const [sezione, setSezione] = useState(SOTTOPAGINE.includes(vistaIniziale) ? vistaIniziale : 'menu');
  // Pannello aperto nell'elenco (uno alla volta)
  const [aperta, setAperta] = useState(SOTTOPAGINE.includes(vistaIniziale) ? null : vistaIniziale);
  const apri = (id) => setAperta(a => (a === id ? null : id));
  const [importing, setImporting] = useState(false);
  const [showImportCSV, setShowImportCSV] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [hasPin, setHasPin] = useState(() => Boolean(localStorage.getItem('finance_app_pin_hash')));
  const [autoLock, setAutoLock] = useState(() => localStorage.getItem('finance_app_autolock') !== 'false');
  const [tariffaOraria, setTariffaOraria] = useState(() => localStorage.getItem('finance_app_hourly_rate') || '');
  const [stipendioCalc, setStipendioCalc] = useState(() => localStorage.getItem('finance_app_monthly_salary') || '2180');
  const [oreMeseCalc, setOreMeseCalc] = useState(() => localStorage.getItem('finance_app_monthly_hours') || '160');
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('finance_app_gemini_api_key') || '');
  const [showGeminiKey, setShowGeminiKey] = useState(false);

  // Stato della sincronizzazione tra dispositivi (aggiornato dagli eventi del modulo impostazioni)
  const [statoSync, setStatoSync] = useState(getStatoSincronizzazione);
  const [syncInCorso, setSyncInCorso] = useState(false);
  useEffect(() => {
    const onStato = (e) => setStatoSync(e.detail);
    window.addEventListener('finance-sync-stato', onStato);
    return () => window.removeEventListener('finance-sync-stato', onStato);
  }, []);

  // Notifiche push di questo dispositivo
  const [notifiche, setNotifiche] = useState({ stato: 'caricamento' });
  const [notificheInCorso, setNotificheInCorso] = useState(false);
  const ricaricaNotifiche = useCallback(() => {
    leggiStatoNotifiche().then(setNotifiche, () => setNotifiche({ stato: 'disattive' }));
  }, []);
  useEffect(() => { ricaricaNotifiche(); }, [ricaricaNotifiche]);

  const [hasBiometrics, setHasBiometrics] = useState(() => isBiometricsEnabled());
  const [biometricsAvailable, setBiometricsAvailable] = useState(null); // null = verifica in corso

  React.useEffect(() => {
    isBiometricsAvailable().then(setBiometricsAvailable);
  }, []);

  async function handleSalvaPin(e) {
    e.preventDefault();
    if (pinValue.length !== 4 || !/^\d{4}$/.test(pinValue)) {
      return notify('Il PIN deve essere esattamente di 4 cifre numeriche', 'error');
    }
    if (pinValue !== pinConfirm) {
      return notify('I due PIN inseriti non corrispondono', 'error');
    }
    const h = await hashPin(pinValue);
    localStorage.setItem('finance_app_pin_hash', h);
    setHasPin(true);
    setShowPinModal(false);
    setPinValue('');
    setPinConfirm('');
    notify('PIN di sicurezza attivato con successo!');
  }

  // Backup: contenuto e salvataggio in utils/backup.js (condivisi con il promemoria mensile)
  const datiBackup = { conti, categorie, transazioni, categorieInv, invFisici, invFinanziari, obiettivi, speseRicorrenti };
  const [ultimoBackupFatto, setUltimoBackupFatto] = useState(ultimoBackup);

  function esportaTransazioniCSV() {
    const mappaContiId = Object.fromEntries(conti.map(c => [c.id, c.nome]));
    const mappaCatId = Object.fromEntries(categorie.map(c => [c.id, c.nome]));

    // Intestazioni con delimitatore punto e virgola per Excel italiano
    const headers = ['Data', 'Conto', 'Categoria', 'Tipo', 'Importo (€)', 'Nota'];
    const rows = transazioni.map(t => {
      const dataStr = t.data ? t.data.split('T')[0] : '';
      const conto = mappaContiId[t.conto_id] || 'Conto';
      const cat = t.categoria_id ? (mappaCatId[t.categoria_id] || 'Senza Categoria') : 'Giroconto';
      const isPos = Number(t.importo) >= 0;
      const tipo = !t.categoria_id ? 'Giroconto' : (isPos ? 'Entrata' : 'Uscita');
      const importoStr = Number(t.importo).toFixed(2).replace('.', ',');
      const nota = (t.nota || '').replace(/"/g, '""');

      return [
        dataStr,
        `"${conto}"`,
        `"${cat}"`,
        tipo,
        `"${importoStr}"`,
        `"${nota}"`
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Transazioni_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Transazioni esportate in CSV per Excel!');
  }

  function esportaPortafoglioCSV() {
    const headers = ['Tipo Asset', 'Nome', 'Simbolo/Categoria', 'Quantità/Pezzi', 'Prezzo Acquisto/PMC (€)', 'Valore Attuale (€)', 'Stato'];
    const rows = [];

    // 1. ETF
    invFinanziari.forEach(etf => {
      const movs = etf.movimenti_etf || [];
      const quote = movs.reduce((s, m) => s + Number(m.quantita_comprata || 0), 0);
      const speso = movs.reduce((s, m) => s + Number(m.importo_investito || 0), 0);
      const pmc = quote > 0 ? (speso / quote).toFixed(2).replace('.', ',') : '0,00';
      const fallback = ultimoPrezzoEseguito(movs);
      const valAtt = (quote * fallback).toFixed(2).replace('.', ',');

      rows.push([
        'ETF/Finanza',
        `"${etf.nome || etf.simbolo}"`,
        etf.simbolo,
        quote.toFixed(4).replace('.', ','),
        `"${pmc}"`,
        `"${valAtt}"`,
        'Attivo'
      ].join(';'));
    });

    // 2. Fisici / Collezionismo
    invFisici.forEach(f => {
      rows.push([
        'Collezionismo',
        `"${f.nome}"`,
        `"${f.categoria}"`,
        '1',
        Number(f.prezzo_acquisto || 0).toFixed(2).replace('.', ','),
        Number(f.valore_stimato || 0).toFixed(2).replace('.', ','),
        f.is_venduto ? 'Venduto' : 'In Collezione'
      ].join(';'));
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Portafoglio_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Portafoglio esportato in CSV per Excel!');
  }

  // Copia dei dati di prima dell'ultimo ripristino (salvata sul dispositivo) per poter tornare indietro
  const [copiaRipristino, setCopiaRipristino] = useState(null);
  useEffect(() => { leggiCopiaRipristino().then(setCopiaRipristino); }, []);

  /** Sostituisce i dati con il backup. Ritorna l'esito, o null se l'utente rinuncia. */

  if (sezione === 'categorie') {
    return <GestioneCategorieView categorie={categorie} transazioni={transazioni} onBack={() => setSezione('menu')} onRefresh={onRefresh} notify={notify} />;
  }
  if (sezione === 'catInv') {
    return <GestioneCatInvView categorieInv={categorieInv} onBack={() => setSezione('menu')} onRefresh={onRefresh} notify={notify} />;
  }
  if (sezione === 'automazioni') {
    return (
      <GestioneAutomazioniView
        spese={speseRicorrenti}
        conti={conti}
        categorie={categorie}
        etfList={invFinanziari}
        obiettivi={obiettivi}
        onBack={() => setSezione('menu')}
        onRefresh={onRefresh}
        notify={notify}
      />
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="titolo-grande">Altro</h2>

      {/* PROFILO (mockup) */}
      <div className="bg-zinc-900 border border-white/[0.08] rounded-2xl p-4 flex items-center gap-3">
        <img src="/icon-192.png" alt="" className="w-12 h-12 rounded-full shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-[15px] truncate">{userEmail}</p>
          <p className="text-xs text-zinc-500">Connesso su Supabase cloud</p>
        </div>
        <button
          onClick={() => supabase.auth.signOut()}
          className="shrink-0 h-9 px-4 rounded-[10px] bg-red-500/15 text-red-400 text-[13px] font-medium hover:bg-red-500/25 transition-colors"
        >
          Disconnetti
        </button>
      </div>

      {/* Elenco raggruppato in stile Impostazioni di iOS: ogni riga apre il suo pannello */}
      <GruppoImpostazioni titolo="Gestione">
        <RigaImpostazione Icona={Tag} colore="#6AA2FF" titolo="Categorie entrate e uscite" valore={categorie.length} onClick={() => setSezione('categorie')} />
        <RigaImpostazione Icona={Star} colore="#F5D565" titolo="Categorie collezionismo" valore={categorieInv.length} onClick={() => setSezione('catInv')} />
        <RigaImpostazione Icona={Repeat} colore="#45DE9C" titolo="Spese fisse, abbonamenti e PAC" valore={speseRicorrenti.length} onClick={() => setSezione('automazioni')} />
        <RigaImpostazione Icona={Percent} colore="#4FC7AC" titolo="Interessi sui conti" aperta={aperta === 'interessi'} onClick={() => apri('interessi')}>
          <SezioneInteressi conti={conti} categorie={categorie} transazioni={transazioni} speseRicorrenti={speseRicorrenti} onRefresh={onRefresh} notify={notify} />
        </RigaImpostazione>
      </GruppoImpostazioni>

      <GruppoImpostazioni titolo="Dati">
        <RigaImpostazione Icona={Cloud} colore="#6AA2FF" titolo="Backup e ripristino" valore={ultimoBackupFatto ? formatDateIT(ultimoBackupFatto.toISOString()) : 'Mai'} aperta={aperta === 'backup'} onClick={() => apri('backup')}>
          <SezioneBackup
            categorie={categorie}
            conti={conti}
            copiaRipristino={copiaRipristino}
            datiBackup={datiBackup}
            importing={importing}
            notify={notify}
            onRefresh={onRefresh}
            setCopiaRipristino={setCopiaRipristino}
            setImporting={setImporting}
            setUltimoBackupFatto={setUltimoBackupFatto}
            transazioni={transazioni}
            ultimoBackupFatto={ultimoBackupFatto}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={RefreshCw} colore="#4FC7AC" titolo="Sincronizzazione" valore={statoSync.stato === 'non-configurata' || statoSync.stato === 'errore' ? '⚠︎' : null} aperta={aperta === 'sync'} onClick={() => apri('sync')}>
          <SezioneSincronizzazione
            apri={apri}
            conti={conti}
            setSyncInCorso={setSyncInCorso}
            statoSync={statoSync}
            syncInCorso={syncInCorso}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={FileSpreadsheet} colore="#45DE9C" titolo="Esporta in Excel / Fogli" aperta={aperta === 'csv'} onClick={() => apri('csv')}>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
            <div>
              <h3 className="font-bold flex items-center gap-2 text-base">
                <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                Esportazione Excel & Fogli Google (CSV)
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Esporta i tuoi dati in formato CSV compatibile al 100% con Microsoft Excel e Google Fogli (codifica UTF-8 con delimitatore italiano <code>;</code>).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={esportaTransazioniCSV}
                className="py-3 px-4 rounded-xl bg-emerald-600/15 border border-emerald-500/30 hover:bg-emerald-600/25 text-emerald-300 text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4" /> Esporta Transazioni (CSV)
              </button>
              <button
                onClick={esportaPortafoglioCSV}
                className="py-3 px-4 rounded-xl bg-blue-600/15 border border-blue-500/30 hover:bg-blue-600/25 text-blue-300 text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4" /> Esporta Portafoglio (CSV)
              </button>
            </div>
          </div>
        </RigaImpostazione>
        <RigaImpostazione Icona={FileUp} colore="#FFB06B" titolo="Importa estratto conto" aperta={aperta === 'importa'} onClick={() => apri('importa')}>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold flex items-center gap-2 text-base text-white">
                  <FileUp className="w-5 h-5 text-blue-400" />
                  Importazione Estratto Conto (CSV)
                </h3>
                <p className="text-xs text-zinc-400 mt-1">
                  Importa in blocco le spese e gli accrediti dal file CSV della tua banca (Revolut, BPM, Fineco, Intesa).
                </p>
              </div>
              <button
                onClick={() => setShowImportCSV(true)}
                className="w-full sm:w-auto py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition shrink-0 active:scale-95"
              >
                <Upload className="w-4 h-4" /> Importa CSV Banca
              </button>
            </div>
          </div>
        </RigaImpostazione>
      </GruppoImpostazioni>

      <GruppoImpostazioni titolo="Sicurezza">
        <RigaImpostazione Icona={Lock} colore="#FF7A6B" titolo="PIN e Face ID" aperta={aperta === 'pin'} onClick={() => apri('pin')}>
          <SezionePin
            autoLock={autoLock}
            biometricsAvailable={biometricsAvailable}
            hasBiometrics={hasBiometrics}
            hasPin={hasPin}
            notify={notify}
            onLockNow={onLockNow}
            setAutoLock={setAutoLock}
            setHasBiometrics={setHasBiometrics}
            setHasPin={setHasPin}
            setShowPinModal={setShowPinModal}
            userEmail={userEmail}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={Database} colore="#ABA9FF" titolo="Riconciliazione saldi" aperta={aperta === 'riconcilia'} onClick={() => apri('riconcilia')}>
          <SezioneRiconciliazione
            conti={conti}
            invFinanziari={invFinanziari}
            invFisici={invFisici}
            transazioni={transazioni}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={ShieldCheck} colore="#8A91A5" titolo="Registro errori" aperta={aperta === 'diagnostica'} onClick={() => apri('diagnostica')}>
          <DiagnosticaCard notify={notify} />
        </RigaImpostazione>
      </GruppoImpostazioni>

      <GruppoImpostazioni titolo="Assistente e avvisi">
        <RigaImpostazione Icona={Bell} colore="#F59BB1" titolo="Notifiche" aperta={aperta === 'notifiche'} onClick={() => apri('notifiche')}>
          <SezioneNotifiche
            apri={apri}
            notifiche={notifiche}
            notificheInCorso={notificheInCorso}
            notify={notify}
            ricaricaNotifiche={ricaricaNotifiche}
            setNotifiche={setNotifiche}
            setNotificheInCorso={setNotificheInCorso}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={Sparkles} colore="#D08CF7" titolo="Assistente Gemini" aperta={aperta === 'gemini'} onClick={() => apri('gemini')}>
          <SezioneGemini
            geminiApiKey={geminiApiKey}
            notify={notify}
            setGeminiApiKey={setGeminiApiKey}
            setShowGeminiKey={setShowGeminiKey}
            showGeminiKey={showGeminiKey}
          />
        </RigaImpostazione>
        <RigaImpostazione Icona={Briefcase} colore="#F5D565" titolo="Valore del tuo tempo" aperta={aperta === 'orario'} onClick={() => apri('orario')}>
          <SezioneValoreTempo
            notify={notify}
            oreMeseCalc={oreMeseCalc}
            setOreMeseCalc={setOreMeseCalc}
            setStipendioCalc={setStipendioCalc}
            setTariffaOraria={setTariffaOraria}
            stipendioCalc={stipendioCalc}
            tariffaOraria={tariffaOraria}
          />
        </RigaImpostazione>
      </GruppoImpostazioni>

      {/* MODALE IMPORT CSV BANCA */}
      {showImportCSV && (
        <ImportCSVModal
          conti={conti}
          categorie={categorie}
          transazioni={transazioni}
          onClose={() => setShowImportCSV(false)}
          onImported={() => {
            setShowImportCSV(false);
            onRefresh();
          }}
          notify={notify}
        />
      )}

      {/* MODALE IMPOSTAZIONE PIN */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-sm space-y-4 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom">
            <ManigliaFoglio onClose={() => setShowPinModal(false)} />
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg text-white">Imposta PIN di sicurezza</h3>
              <button onClick={() => setShowPinModal(false)} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSalvaPin} className="space-y-4">
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Nuovo PIN a 4 cifre</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  placeholder="••••"
                  value={pinValue}
                  onChange={e => setPinValue(e.target.value.replace(/\D/g, ''))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-center text-lg tracking-widest font-mono text-white"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400 block mb-1">Conferma PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  placeholder="••••"
                  value={pinConfirm}
                  onChange={e => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-center text-lg tracking-widest font-mono text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition"
              >
                Salva PIN
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
