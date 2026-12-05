import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ChevronRight, Download, Upload, Trash2, Pencil, Check, X, FileSpreadsheet, ShieldCheck, RefreshCw, Lock, Database, FileUp, ScanFace, Cloud, Share2, Briefcase, Clock, Sparkles, Key, Bell
} from 'lucide-react';
import { isBiometricsAvailable, isBiometricsEnabled, registerBiometrics, disableBiometrics } from '../utils/biometrics';
import ImportCSVModal from './ImportCSVModal';
import { hashPin } from './PinLockScreen';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip as RechartsTooltip } from 'recharts';
import { supabase } from '../supabaseClient';
import { parseAppleOrISODate, formatCurrency, formatDateIT, getCollectibleIcon } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { ultimoPrezzoEseguito } from '../utils/etf';
import { salvaImpostazione, riprovaSincronizzazione, getStatoSincronizzazione } from '../utils/impostazioni';
import { leggiStatoNotifiche, attivaNotifiche, disattivaNotifiche, aggiornaPreferenzeNotifiche, inviaNotificaProva } from '../utils/notifiche';

export default function ImpostazioniTab({
  conti = [], categorie = [], categorieInv = [], transazioni = [], invFisici = [], invFinanziari = [], obiettivi = [], speseRicorrenti = [],
  onRefresh, notify, userEmail, onLockNow
}) {
  const [sezione, setSezione] = useState('menu');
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

  async function sincronizzaOra() {
    setSyncInCorso(true);
    try {
      await riprovaSincronizzazione();
    } finally {
      setSyncInCorso(false);
    }
  }

  // Notifiche push di questo dispositivo
  const [notifiche, setNotifiche] = useState({ stato: 'caricamento' });
  const [notificheInCorso, setNotificheInCorso] = useState(false);
  const ricaricaNotifiche = useCallback(() => {
    leggiStatoNotifiche().then(setNotifiche, () => setNotifiche({ stato: 'disattive' }));
  }, []);
  useEffect(() => { ricaricaNotifiche(); }, [ricaricaNotifiche]);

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
    const prossime = { scadenze: notifiche.scadenze, reportMensile: notifiche.reportMensile, [campo]: valore };
    setNotifiche(n => ({ ...n, [campo]: valore }));
    aggiornaPreferenzeNotifiche(prossime).catch(err => {
      notify(err.message || 'Preferenza non salvata', 'error');
      ricaricaNotifiche();
    });
  }

  async function handleSalvaGeminiKey(e) {
    e.preventDefault();
    const k = geminiApiKey.trim();
    // forza: l'invio al cloud parte anche se la chiave era già salvata su questo dispositivo
    const esito = await salvaImpostazione('finance_app_gemini_api_key', k || null, { forza: true });
    if (!k) setGeminiApiKey('');
    if (esito?.stato === 'attiva') {
      notify(k ? 'Chiave API Gemini salvata e sincronizzata su tutti i tuoi dispositivi.' : 'Chiave API Gemini rimossa da tutti i dispositivi.');
    } else if (esito?.stato === 'non-configurata') {
      notify('Chiave salvata solo su questo dispositivo: per sincronizzarla esegui la migrazione SQL su Supabase (vedi "Sincronizzazione tra dispositivi").', 'error');
    } else {
      notify(`Chiave salvata su questo dispositivo, ma la sincronizzazione non è riuscita${esito?.errore ? `: ${esito.errore}` : ''}.`, 'error');
    }
  }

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
  const [hasBiometrics, setHasBiometrics] = useState(() => isBiometricsEnabled());
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);

  React.useEffect(() => {
    isBiometricsAvailable().then(setBiometricsAvailable);
  }, []);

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

  // Unica fonte per il contenuto del backup (download locale e Google Drive usano lo stesso formato completo)
  function costruisciBackup() {
    const mappaContiId = Object.fromEntries(conti.map(c => [c.id, c.nome]));
    const mappaCatId = Object.fromEntries(categorie.map(c => [c.id, c.nome]));
    const mappaEtfId = Object.fromEntries(invFinanziari.map(e => [e.id, e.simbolo]));
    const mappaObId = Object.fromEntries(obiettivi.map(o => [o.id, o.nome]));

    return {
      dataEsportazione: new Date().toISOString(),
      categorie: categorie.map(c => ({ nome: c.nome, isEntrata: c.is_entrata, icona: c.icona, coloreHex: c.colore_hex })),
      conti: conti.map(c => ({ nome: c.nome, saldoIniziale: c.saldo_iniziale })),
      transazioni: transazioni.map(t => ({
        importo: t.importo,
        data: t.data,
        nota: t.nota || '',
        tags: t.tags || [],
        contoNome: mappaContiId[t.conto_id] || null,
        categoriaNome: mappaCatId[t.categoria_id] || null
      })),
      categorieInvestimento: categorieInv.map(c => ({ nome: c.nome })),
      investimentiFisici: invFisici.map(f => ({
        nome: f.nome,
        categoria: f.categoria,
        prezzoAcquisto: f.prezzo_acquisto,
        dataAcquisto: f.data_acquisto,
        valoreStimato: f.valore_stimato,
        isVenduto: f.is_venduto,
        storicoValori: (f.storico_valori_fisici || []).map(s => ({ data: s.data, valore: s.valore }))
      })),
      investimentiFinanziari: invFinanziari.map(e => ({
        simbolo: e.simbolo,
        nome: e.nome,
        movimenti: (e.movimenti_etf || []).map(m => ({
          data: m.data,
          importoInvestito: m.importo_investito,
          prezzoEseguito: m.prezzo_eseguito,
          quantitaComprata: m.quantita_comprata
        }))
      })),
      obiettivi: obiettivi.map(o => ({
        nome: o.nome,
        importoTarget: o.importo_target,
        importoAttuale: o.importo_attuale
      })),
      speseRicorrenti: speseRicorrenti.map(s => ({
        nome: s.nome,
        importo: s.importo,
        frequenza: s.frequenza,
        dataProssimaScadenza: s.data_prossima_scadenza,
        contoNome: mappaContiId[s.conto_id] || null,
        categoriaNome: mappaCatId[s.categoria_id] || null,
        contoDestinazioneNome: mappaContiId[s.conto_destinazione_id] || null,
        etfSimbolo: mappaEtfId[s.etf_collegato_id] || null,
        obiettivoNome: mappaObId[s.obiettivo_collegato_id] || null
      }))
    };
  }

  function esportaBackupJSON(nomeFile, messaggio = 'Backup JSON esportato!') {
    const blob = new Blob([JSON.stringify(costruisciBackup(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = typeof nomeFile === 'string' ? nomeFile : `FinanceBackup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (messaggio) notify(messaggio);
  }

  async function salvaBackupSuDrive() {
    const jsonStr = JSON.stringify(costruisciBackup(), null, 2);
    const fileName = `FinanceBackup_${new Date().toISOString().slice(0, 10)}.json`;

    // 1. Su mobile (iOS/Android): apre il foglio di condivisione nativo (dove selezionare Google Drive)
    if (typeof navigator !== 'undefined' && navigator.canShare) {
      try {
        const file = new File([jsonStr], fileName, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Backup FinanceApp',
            text: 'Backup dati personali FinanceApp per Google Drive',
            files: [file]
          });
          return notify('Backup condiviso con successo!');
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    // 2. Su Desktop: permette di scegliere direttamente la cartella Google Drive sincronizzata
    if (typeof window !== 'undefined' && window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [{
            description: 'Backup JSON',
            accept: { 'application/json': ['.json'] }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(jsonStr);
        await writable.close();
        return notify('File salvato direttamente nella cartella Google Drive!');
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    // Fallback: download standard del file
    esportaBackupJSON();
  }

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

  async function importaBackupJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    let backup;
    try {
      const text = await file.text();
      backup = JSON.parse(text);
      if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
        throw new Error('Struttura JSON non riconosciuta');
      }
    } catch (err) {
      notify(err.message || 'File JSON non valido', 'error');
      e.target.value = '';
      return;
    }

    if (!confirm('Importare il file JSON? I dati attuali verranno sostituiti con quelli del backup.\n\nPrima del ripristino verrà scaricata automaticamente una copia di sicurezza dei dati attuali.')) {
      e.target.value = '';
      return;
    }

    setImporting(true);
    try {
      // Rete di sicurezza: il ripristino cancella tutto e reinserisce riga per riga;
      // se si interrompe a metà (rete, file parziale) i dati attuali restano recuperabili.
      if (conti.length > 0 || transazioni.length > 0) {
        esportaBackupJSON(`FinanceBackup_PRIMA_DEL_RIPRISTINO_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, null);
      }

      const emptyUuid = '00000000-0000-0000-0000-000000000000';
      assertOk(await supabase.from('transazioni').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('spese_ricorrenti').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('investimenti_fisici').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('investimenti_finanziari').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('categorie_investimento').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('obiettivi').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('conti').delete().neq('id', emptyUuid));
      assertOk(await supabase.from('categorie').delete().neq('id', emptyUuid));

      // 1. Conti
      const mappaConti = {};
      for (const c of backup.conti || []) {
        const data = assertOk(await supabase.from('conti').insert({
          nome: c.nome,
          saldo_iniziale: c.saldoIniziale ?? 0
        }).select().single());
        if (data) mappaConti[c.nome] = data.id;
      }

      // 2. Categorie
      const mappaCat = {};
      for (const cat of backup.categorie || []) {
        const data = assertOk(await supabase.from('categorie').insert({
          nome: cat.nome,
          is_entrata: !!cat.isEntrata,
          icona: cat.icona || 'tag',
          colore_hex: cat.coloreHex || '#3B82F6'
        }).select().single());
        if (data) mappaCat[cat.nome] = data.id;
      }

      // 3. Transazioni
      const txPayload = (backup.transazioni || []).map(t => ({
        importo: t.importo,
        data: parseAppleOrISODate(t.data),
        nota: t.nota || '',
        tags: t.tags || [],
        conto_id: t.contoNome ? mappaConti[t.contoNome] || null : null,
        categoria_id: t.categoriaNome ? mappaCat[t.categoriaNome] || null : null
      }));
      if (txPayload.length > 0) {
        assertOk(await supabase.from('transazioni').insert(txPayload));
      }

      // 4. Investimenti Fisici + Categorie Collezione
      const catFisicheSet = new Set((backup.categorieInvestimento || []).map(c => c.nome).filter(Boolean));
      for (const f of backup.investimentiFisici || []) {
        if (f.categoria) catFisicheSet.add(f.categoria);
        const dataAcq = parseAppleOrISODate(f.dataAcquisto);
        const fIns = assertOk(await supabase.from('investimenti_fisici').insert({
          nome: f.nome,
          categoria: f.categoria || 'Collezionismo',
          prezzo_acquisto: f.prezzoAcquisto ?? 0,
          data_acquisto: dataAcq,
          valore_stimato: f.valoreStimato ?? 0,
          is_venduto: f.isVenduto || false
        }).select().single());

        if (fIns) {
          const storicoRows = Array.isArray(f.storicoValori) && f.storicoValori.length > 0
            ? f.storicoValori.map(s => ({
                investimento_id: fIns.id,
                data: parseAppleOrISODate(s.data),
                valore: s.valore ?? 0
              }))
            : [{ investimento_id: fIns.id, data: dataAcq, valore: f.valoreStimato ?? 0 }];
          assertOk(await supabase.from('storico_valori_fisici').insert(storicoRows));
        }
      }
      for (const nomeCatInv of catFisicheSet) {
        assertOk(await supabase.from('categorie_investimento').insert({ nome: nomeCatInv }));
      }

      // 5. ETF + Lotti
      const mappaEtf = {};
      for (const etf of backup.investimentiFinanziari || []) {
        const eIns = assertOk(await supabase.from('investimenti_finanziari').insert({
          simbolo: etf.simbolo, nome: etf.nome
        }).select().single());
        if (eIns) {
          mappaEtf[etf.simbolo] = eIns.id;
          if (etf.movimenti?.length) {
            const movPayload = etf.movimenti.map(m => ({
              etf_id: eIns.id,
              data: parseAppleOrISODate(m.data),
              importo_investito: m.importoInvestito,
              prezzo_eseguito: m.prezzoEseguito,
              quantita_comprata: m.quantitaComprata
            }));
            assertOk(await supabase.from('movimenti_etf').insert(movPayload));
          }
        }
      }

      // 6. Obiettivi
      const mappaOb = {};
      for (const ob of backup.obiettivi || []) {
        const oIns = assertOk(await supabase.from('obiettivi').insert({
          nome: ob.nome, importo_target: ob.importoTarget ?? 0, importo_attuale: ob.importoAttuale ?? 0
        }).select().single());
        if (oIns) mappaOb[ob.nome] = oIns.id;
      }

      // 7. Spese ricorrenti (se presenti nel backup)
      if (Array.isArray(backup.speseRicorrenti) && backup.speseRicorrenti.length > 0) {
        const spesePayload = backup.speseRicorrenti
          .filter(s => s.contoNome && mappaConti[s.contoNome])
          .map(s => ({
            nome: s.nome,
            importo: s.importo,
            frequenza: s.frequenza || 'Mensile',
            data_prossima_scadenza: parseAppleOrISODate(s.dataProssimaScadenza),
            conto_id: mappaConti[s.contoNome],
            categoria_id: s.categoriaNome ? mappaCat[s.categoriaNome] || null : null,
            conto_destinazione_id: s.contoDestinazioneNome ? mappaConti[s.contoDestinazioneNome] || null : null,
            etf_collegato_id: s.etfSimbolo ? mappaEtf[s.etfSimbolo] || null : null,
            obiettivo_collegato_id: s.obiettivoNome ? mappaOb[s.obiettivoNome] || null : null
          }));
        if (spesePayload.length > 0) {
          assertOk(await supabase.from('spese_ricorrenti').insert(spesePayload));
        }
      }

      notify('Backup ripristinato con successo sul Cloud!');
      onRefresh();
    } catch (err) {
      console.error(err);
      notify(err.message || 'Errore durante importazione backup', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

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
      <h2 className="text-2xl font-bold">Impostazioni & Backup</h2>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        <button onClick={() => setSezione('categorie')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">🏷️ Categorie Entrate / Uscite ({categorie.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
        <button onClick={() => setSezione('catInv')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">⭐ Categorie Collezionismo ({categorieInv.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
        <button onClick={() => setSezione('automazioni')} className="w-full p-4 flex items-center justify-between hover:bg-zinc-800/50 transition">
          <span className="font-medium">🔄 Spese Fisse, Abbonamenti & PAC ({speseRicorrenti.length})</span>
          <ChevronRight className="w-4 h-4 text-zinc-500" />
        </button>
      </div>

      {/* ESPORTAZIONE CSV PER EXCEL / FOGLI GOOGLE */}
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

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="font-bold">Backup & Migrazione dall'App iOS</h3>
          <p className="text-xs text-zinc-400 mt-1">
            Puoi caricare direttamente il file <code>FinanceBackup.json</code> esportato dalla tua vecchia app SwiftUI per ritrovare subito tutti i conti, storico transazioni, collezione ed ETF!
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
      </div>

      {/* VALORE ORARIO LAVORATIVO (CCNL & COSTO DEL TEMPO) */}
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
              <label className="text-xs text-zinc-400 block mb-1">Il tuo Valore Orario Netto (€/ora)</label>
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
              Salva Valore Orario
            </button>
          </div>

          {/* Calcolatore rapido da CCNL bancario / ore mensili */}
          <div className="pt-2 border-t border-zinc-800/80">
            <p className="text-[11px] text-zinc-400 font-medium mb-1.5">Oppure calcola dal tuo stipendio netto (CCNL Bancario / indennità):</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="Stipendio Netto (€)"
                value={stipendioCalc}
                onChange={e => setStipendioCalc(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Ore Mensili (es. 150)"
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
                Calcola e Applica
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* SINCRONIZZAZIONE TRA DISPOSITIVI */}
      <div className={`border rounded-2xl p-5 space-y-3 shadow-lg ${
        statoSync.stato === 'non-configurata' || statoSync.stato === 'errore' ? 'bg-amber-500/5 border-amber-500/30' : 'bg-zinc-900 border-zinc-800'
      }`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <RefreshCw className="w-5 h-5 text-blue-400" />
              Sincronizzazione tra dispositivi
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Chiave Gemini, budget, mutuo, stipendio, pesi ETF e colori dei conti sono condivisi tra tutti i dispositivi del tuo account.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
            statoSync.stato === 'attiva' ? 'bg-emerald-500/15 text-emerald-400'
              : statoSync.stato === 'sconosciuto' ? 'bg-zinc-800 text-zinc-400'
              : 'bg-amber-500/15 text-amber-300'
          }`}>
            {statoSync.stato === 'attiva' ? 'Attiva ✓' : statoSync.stato === 'non-configurata' ? 'Non attiva' : statoSync.stato === 'errore' ? 'Errore' : 'In verifica…'}
          </span>
        </div>

        {statoSync.stato === 'non-configurata' && (
          <div className="text-xs text-amber-200/90 space-y-1.5 leading-relaxed">
            <p>Il database non ha ancora la tabella delle impostazioni condivise. Per attivarla (una volta sola):</p>
            <ol className="list-decimal pl-5 space-y-0.5 text-zinc-300">
              <li>apri il progetto su <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">supabase.com</a> → <strong>SQL Editor</strong>;</li>
              <li>incolla il contenuto di <code className="text-[11px] bg-zinc-950 px-1 rounded">supabase/migrations/20261205_operazioni_atomiche.sql</code> e premi <strong>Run</strong>;</li>
              <li>torna qui e premi <strong>Riprova</strong>.</li>
            </ol>
          </div>
        )}
        {statoSync.stato === 'errore' && statoSync.errore && (
          <p className="text-xs text-amber-300 break-words">{statoSync.errore}</p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60">
          <span className="text-[11px] text-zinc-500">
            {statoSync.ultimaSync ? `Ultima sincronizzazione: ${new Date(statoSync.ultimaSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </span>
          <button
            type="button"
            onClick={sincronizzaOra}
            disabled={syncInCorso}
            className="py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncInCorso ? 'animate-spin' : ''}`} />
            {statoSync.stato === 'non-configurata' ? 'Riprova' : 'Sincronizza ora'}
          </button>
        </div>
      </div>

      {/* NOTIFICHE */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <Bell className="w-5 h-5 text-amber-400" />
              Notifiche
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Promemoria il giorno prima di ogni addebito automatico e, il primo del mese, l'avviso che il report è pronto.
              Si attivano per ogni dispositivo.
            </p>
          </div>
          {notifiche.stato === 'attive' && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0 bg-emerald-500/15 text-emerald-400">Attive ✓</span>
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
              ['scadenze', 'Addebiti di domani', 'Abbonamenti, PAC, rate e bollette automatiche'],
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

      {/* INTELLIGENZA ARTIFICIALE (GOOGLE GEMINI AI WEALTH ADVISOR) */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base text-white">
              <Sparkles className="w-5 h-5 text-blue-400" />
              Google Gemini AI (Consulente Finanziario)
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Collega la tua chiave API gratuita di Google AI Studio per attivare l'analisi intelligente della Knowledge Base e i consigli personalizzati.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
            geminiApiKey ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
          }`}>
            {geminiApiKey ? 'Collegata ✓' : 'Non configurata'}
          </span>
        </div>

        <form onSubmit={handleSalvaGeminiKey} className="space-y-3">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Chiave API Google Gemini (AI Studio)</label>
            <div className="relative">
              <input
                type={showGeminiKey ? 'text' : 'password'}
                placeholder="Incolla qui la tua API Key..."
                value={geminiApiKey}
                onChange={e => setGeminiApiKey(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white pr-20 font-mono focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowGeminiKey(!showGeminiKey)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400 hover:text-white px-2 py-1 rounded-md bg-zinc-900"
              >
                {showGeminiKey ? 'Nascondi' : 'Mostra'}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-800/60">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-400 hover:underline flex items-center gap-1"
            >
              🔑 Ottieni chiave gratuita su Google AI Studio ↗
            </a>
            <button
              type="submit"
              className="w-full sm:w-auto py-2 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-600/20 transition active:scale-95"
            >
              Salva Chiave API
            </button>
          </div>
        </form>
      </div>

      {/* IMPORTAZIONE ESTRATTO CONTO BANCARIO (CSV) */}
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
            className="w-full sm:w-auto py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition shrink-0 active:scale-95"
          >
            <Upload className="w-4 h-4" /> Importa CSV Banca
          </button>
        </div>
      </div>

      {/* SICUREZZA & BLOCCO PIN */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-bold flex items-center gap-2 text-base">
              <Lock className="w-5 h-5 text-amber-400" />
              Sicurezza & Blocco PIN
            </h3>
            <p className="text-xs text-zinc-400 mt-1">
              Proteggi l'applicazione su smartphone con un PIN numerico a 4 cifre per impedire accessi indesiderati.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${hasPin ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'}`}>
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
              <p className="text-[10px] text-zinc-500">Accedi subito con scansione biometrica nativa</p>
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={hasBiometrics}
              onChange={e => handleToggleBiometrics(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>
      </div>

      {/* DIAGNOSTICA & RICONCILIAZIONE SALDI */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div>
          <h3 className="font-bold flex items-center gap-2 text-base">
            <Database className="w-5 h-5 text-indigo-400" />
            Diagnostica Dati & Riconciliazione Saldi
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Verifica l'integrità del database e la corrispondenza tra saldi dei conti e transazioni collegate.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Conti</p>
            <p className="font-bold text-sm text-white mt-0.5">{conti.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Transazioni</p>
            <p className="font-bold text-sm text-white mt-0.5">{transazioni.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Collezione</p>
            <p className="font-bold text-sm text-white mt-0.5">{invFisici.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">ETF & Titoli</p>
            <p className="font-bold text-sm text-white mt-0.5">{invFinanziari.length}</p>
          </div>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 text-xs">
          {conti.map(c => {
            const movs = transazioni.filter(t => t.conto_id === c.id);
            const sommaMov = movs.reduce((s, t) => s + Number(t.importo || 0), 0);
            return (
              <div key={c.id} className="p-3 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-zinc-200">{c.nome}</p>
                  <p className="text-[10px] text-zinc-500">{movs.length} transazioni collegate</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-white">Saldo: {formatCurrency(c.saldo_iniziale)}</p>
                  <p className="text-[10px] text-zinc-400">Movimenti: {sommaMov >= 0 ? '+' : ''}{formatCurrency(sommaMov)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex items-center justify-between">
        <div>
          <p className="text-xs text-zinc-400">Connesso su Supabase Cloud</p>
          <p className="font-semibold text-sm">{userEmail}</p>
        </div>
        <button
          onClick={() => supabase.auth.signOut()}
          className="px-4 py-2 rounded-xl bg-red-500/15 text-red-400 text-xs font-bold hover:bg-red-500/25"
        >
          Disconnetti
        </button>
      </div>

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
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-sm space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg text-white">Imposta PIN di Sicurezza</h3>
              <button onClick={() => setShowPinModal(false)}><X className="w-5 h-5 text-zinc-400" /></button>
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
                className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-blue-600/20 transition"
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

function GestioneCategorieView({ categorie, transazioni = [], onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');
  const [isEntrata, setIsEntrata] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editNome, setEditNome] = useState('');
  const [editEntrata, setEditEntrata] = useState(false);

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    try {
      assertOk(await supabase.from('categorie').insert({
        nome: nome.trim(),
        is_entrata: isEntrata,
        icona: isEntrata ? 'arrow.down.circle.fill' : 'cart.fill',
        colore_hex: isEntrata ? '#34C759' : '#FF3B30'
      }));
      setNome('');
      notify('Categoria creata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModifica(id) {
    if (!editNome.trim()) return;
    try {
      assertOk(await supabase.from('categorie').update({
        nome: editNome.trim(),
        is_entrata: editEntrata,
        icona: editEntrata ? 'arrow.down.circle.fill' : 'cart.fill',
        colore_hex: editEntrata ? '#34C759' : '#FF3B30'
      }).eq('id', id));
      setEditingId(null);
      notify('Categoria aggiornata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-xl font-bold">Categorie Spese & Entrate</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <input required placeholder="Nome (es. Spesa, Stipendio, Ristoranti)" value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <select value={isEntrata ? '1' : '0'} onChange={e => setIsEntrata(e.target.value === '1')} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
          <option value="0">🔴 Uscita</option>
          <option value="1">🟢 Entrata</option>
        </select>
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorie.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between gap-2">
            {editingId === cat.id ? (
              <div className="flex-1 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <input value={editNome} onChange={e => setEditNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
                <select value={editEntrata ? '1' : '0'} onChange={e => setEditEntrata(e.target.value === '1')} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm">
                  <option value="0">🔴 Uscita</option>
                  <option value="1">🟢 Entrata</option>
                </select>
                <div className="flex items-center gap-2">
                  <button onClick={() => salvaModifica(cat.id)} className="p-2 rounded-lg bg-emerald-600 text-white"><Check className="w-4 h-4" /></button>
                  <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300"><X className="w-4 h-4" /></button>
                </div>
              </div>
            ) : (
              <>
                <span className="font-semibold">{cat.nome}</span>
                <div className="flex items-center gap-3">
                  <span className={`text-xs px-2.5 py-1 rounded-lg font-bold ${cat.is_entrata ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                    {cat.is_entrata ? 'Entrata' : 'Uscita'}
                  </span>
                  <button
                    onClick={() => {
                      setEditingId(cat.id);
                      setEditNome(cat.nome);
                      setEditEntrata(!!cat.is_entrata);
                    }}
                    className="text-zinc-500 hover:text-blue-400"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        const collegate = transazioni.filter(t => t.categoria_id === cat.id).length;
                        if (!confirm(collegate > 0
                          ? `Eliminare la categoria "${cat.nome}"?\n\n${collegate} transazioni resteranno senza categoria e verranno escluse da entrate/uscite e statistiche.`
                          : `Eliminare la categoria "${cat.nome}"?`)) return;
                        assertOk(await supabase.from('categorie').delete().eq('id', cat.id));
                        onRefresh();
                      } catch (err) {
                        notify(err.message, 'error');
                      }
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function GestioneCatInvView({ categorieInv, onBack, onRefresh, notify }) {
  const [nome, setNome] = useState('');

  async function aggiungi(e) {
    e.preventDefault();
    if (!nome.trim()) return;
    try {
      assertOk(await supabase.from('categorie_investimento').insert({ nome: nome.trim() }));
      setNome('');
      notify('Categoria asset salvata');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-5">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-xl font-bold">Categorie Collezionismo</h3>

      <form onSubmit={aggiungi} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex gap-3">
        <input required placeholder="Es. Carte Pokémon, Orologi, Lego..." value={nome} onChange={e => setNome(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm" />
        <button type="submit" className="bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-xl text-sm">Salva</button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {categorieInv.map(cat => (
          <div key={cat.id} className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getCollectibleIcon(cat.nome)}
              <span className="font-semibold">{cat.nome}</span>
            </div>
            <button
              onClick={async () => {
                try {
                  if (!confirm(`Eliminare la categoria "${cat.nome}"?`)) return;
                  assertOk(await supabase.from('categorie_investimento').delete().eq('id', cat.id));
                  onRefresh();
                } catch (err) {
                  notify(err.message, 'error');
                }
              }}
              className="text-zinc-500 hover:text-red-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function GestioneAutomazioniView({ spese, conti, categorie, etfList, obiettivi, onBack, onRefresh, notify }) {
  const [tipo, setTipo] = useState(0); // 0=Bolletta, 1=Giroconto, 2=PAC ETF, 3=Obiettivo
  const [nome, setNome] = useState('');
  const [importo, setImporto] = useState('');
  const [frequenza, setFrequenza] = useState('Mensile');
  const [scadenza, setScadenza] = useState(() => new Date().toISOString().split('T')[0]);
  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [contoDestId, setContoDestId] = useState(conti[1]?.id || '');
  const [categoriaId, setCategoriaId] = useState(categorie[0]?.id || '');
  const [etfId, setEtfId] = useState(etfList[0]?.id || '');
  const [obiettivoId, setObiettivoId] = useState(obiettivi[0]?.id || '');

  const [editingId, setEditingId] = useState(null);
  const [editNome, setEditNome] = useState('');
  const [editImporto, setEditImporto] = useState('');
  const [editFrequenza, setEditFrequenza] = useState('Mensile');
  const [editScadenza, setEditScadenza] = useState('');

  const mappaConti = Object.fromEntries(conti.map(c => [c.id, c.nome]));

  const impMensile = (s) => {
    const v = Number(s.importo || 0);
    if (s.frequenza === 'Trimestrale') return v / 3;
    if (s.frequenza === 'Semestrale') return v / 6;
    if (s.frequenza === 'Annuale') return v / 12;
    return v;
  };

  const impegniReali = spese.filter(s => !s.conto_destinazione_id);
  const totaleMensile = impegniReali.reduce((acc, s) => acc + impMensile(s), 0);

  const chartData = useMemo(() => {
    const perConto = {};
    for (const s of impegniReali) {
      const cNome = mappaConti[s.conto_id] || 'Altro';
      perConto[cNome] = (perConto[cNome] || 0) + impMensile(s);
    }
    return Object.entries(perConto).map(([conto, totale]) => ({ conto, totale: Number(totale.toFixed(2)) }));
  }, [impegniReali, mappaConti]);

  async function salvaAutomazione(e) {
    e.preventDefault();
    const val = parseDecimal(importo, 0);
    if (!nome.trim() || val <= 0 || !contoId) return notify('Compila nome, importo e conto', 'error');

    try {
      assertOk(await supabase.from('spese_ricorrenti').insert({
        nome: nome.trim(),
        importo: val,
        frequenza,
        data_prossima_scadenza: new Date(scadenza).toISOString(),
        conto_id: contoId,
        categoria_id: tipo === 0 ? categoriaId || null : null,
        conto_destinazione_id: tipo === 1 ? contoDestId || null : null,
        etf_collegato_id: tipo === 2 ? etfId || null : null,
        obiettivo_collegato_id: tipo === 3 ? obiettivoId || null : null
      }));

      setNome('');
      setImporto('');
      notify('Automazione salvata!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function salvaModificaAuto(id) {
    const val = parseDecimal(editImporto, 0);
    if (!editNome.trim() || val <= 0) return notify('Nome e importo non validi', 'error');
    try {
      assertOk(await supabase.from('spese_ricorrenti').update({
        nome: editNome.trim(),
        importo: val,
        frequenza: editFrequenza,
        data_prossima_scadenza: new Date(editScadenza).toISOString()
      }).eq('id', id));
      setEditingId(null);
      notify('Automazione aggiornata!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-blue-400 font-semibold">← Torna a Impostazioni</button>
      <h3 className="text-2xl font-bold">Le tue Automazioni</h3>

      {impegniReali.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-4">
          <p className="text-xs text-zinc-400">Impegni Totali (Uscite + PAC + Risparmi)</p>
          <p className="text-3xl font-extrabold">{formatCurrency(totaleMensile)} / mese</p>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="conto" width={100} stroke="#a1a1aa" fontSize={12} />
                <RechartsTooltip formatter={(v) => formatCurrency(v)} contentStyle={{ backgroundColor: '#18181b', borderColor: '#27272a', borderRadius: '10px' }} />
                <Bar dataKey="totale" fill="#3B82F6" radius={[0, 8, 8, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <form onSubmit={salvaAutomazione} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
        <p className="font-bold text-sm">Aggiungi Nuova Automazione</p>
        <div className="grid grid-cols-4 gap-1 bg-zinc-950 p-1 rounded-xl text-xs font-semibold">
          {['Bolletta', 'Giroconto', 'PAC ETF', 'Obiettivo'].map((l, idx) => (
            <button type="button" key={l} onClick={() => setTipo(idx)} className={`py-2 rounded-lg ${tipo === idx ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>{l}</button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required placeholder="Nome (es. Netflix, PAC VWCE)" value={nome} onChange={e => setNome(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
          <input required inputMode="decimal" placeholder="Importo (€)" value={importo} onChange={e => setImporto(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <select value={frequenza} onChange={e => setFrequenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm">
            {['Mensile', 'Trimestrale', 'Semestrale', 'Annuale'].map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          <input type="date" value={scadenza} onChange={e => setScadenza(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-zinc-400">Da Conto</label>
            <select value={contoId} onChange={e => setContoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
              {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>

          {tipo === 0 && (
            <div>
              <label className="text-xs text-zinc-400">Categoria</label>
              <select value={categoriaId} onChange={e => setCategoriaId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {categorie.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          {tipo === 1 && (
            <div>
              <label className="text-xs text-zinc-400">Verso Conto</label>
              <select value={contoDestId} onChange={e => setContoDestId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {conti.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
          )}
          {tipo === 2 && (
            <div>
              <label className="text-xs text-zinc-400">Compra ETF</label>
              <select value={etfId} onChange={e => setEtfId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {etfList.map(e => <option key={e.id} value={e.id}>{e.simbolo}</option>)}
              </select>
            </div>
          )}
          {tipo === 3 && (
            <div>
              <label className="text-xs text-zinc-400">Versa in Obiettivo</label>
              <select value={obiettivoId} onChange={e => setObiettivoId(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm mt-1">
                {obiettivi.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </div>
          )}
        </div>

        <button type="submit" className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl text-sm">
          + Salva Automazione
        </button>
      </form>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800">
        {spese.map(s => (
          <div key={s.id} className="p-4">
            {editingId === s.id ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input value={editNome} onChange={e => setEditNome(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                  <input inputMode="decimal" value={editImporto} onChange={e => setEditImporto(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                </div>
                <div className="flex gap-2 items-center">
                  <select value={editFrequenza} onChange={e => setEditFrequenza(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs flex-1">
                    {['Mensile', 'Trimestrale', 'Semestrale', 'Annuale'].map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <input type="date" value={editScadenza} onChange={e => setEditScadenza(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs flex-1" />
                  <button onClick={() => salvaModificaAuto(s.id)} className="p-2 rounded-lg bg-emerald-600 text-white"><Check className="w-4 h-4" /></button>
                  <button onClick={() => setEditingId(null)} className="p-2 rounded-lg bg-zinc-800 text-zinc-300"><X className="w-4 h-4" /></button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{s.nome}</p>
                  <p className="text-xs text-blue-400">
                    {s.conto_destinazione_id ? '🔄 Giroconto Automatico' : s.etf_collegato_id ? '📈 Investimento PAC' : s.obiettivo_collegato_id ? '🎯 Risparmio Obiettivo' : '💳 Spesa Fissa'}
                    {' • '}Prossima: {formatDateIT(s.data_prossima_scadenza)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-sm">{formatCurrency(s.importo)}</p>
                    <p className="text-[11px] text-zinc-400">{s.frequenza}</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingId(s.id);
                      setEditNome(s.nome);
                      setEditImporto(String(s.importo));
                      setEditFrequenza(s.frequenza);
                      setEditScadenza(new Date(s.data_prossima_scadenza).toISOString().split('T')[0]);
                    }}
                    className="text-zinc-500 hover:text-blue-400"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        if (!confirm(`Eliminare l'automazione "${s.nome}"?`)) return;
                        assertOk(await supabase.from('spese_ricorrenti').delete().eq('id', s.id));
                        onRefresh();
                      } catch (err) {
                        notify(err.message, 'error');
                      }
                    }}
                    className="text-zinc-500 hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
