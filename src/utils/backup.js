// Backup completo dei dati (JSON). Unica fonte per download, condivisione (Google Drive) e promemoria mensile.
import { salvaImpostazione } from './impostazioni';

const CHIAVE_ULTIMO = 'finance_app_ultimo_backup'; // sincronizzata: un backup fatto dal PC vale anche per l'iPhone

export function costruisciBackup({ conti = [], categorie = [], transazioni = [], categorieInv = [], invFisici = [], invFinanziari = [], obiettivi = [], speseRicorrenti = [] }) {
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

export function nomeFileBackup(d = new Date()) {
  return `FinanceBackup_${d.toISOString().slice(0, 10)}.json`;
}

export function ultimoBackup() {
  const v = localStorage.getItem(CHIAVE_ULTIMO);
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

function segnaBackupFatto() {
  salvaImpostazione(CHIAVE_ULTIMO, new Date().toISOString());
}

/** True se nel mese in corso non è ancora stato fatto un backup. */
export function backupDelMeseDaFare(oggi = new Date()) {
  const u = ultimoBackup();
  return !u || u.getFullYear() !== oggi.getFullYear() || u.getMonth() !== oggi.getMonth();
}

/** Scarica il backup come file (fallback universale). */
export function scaricaBackup(dati, nomeFile = nomeFileBackup()) {
  const blob = new Blob([JSON.stringify(costruisciBackup(dati), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  segnaBackupFatto();
  return 'scaricato';
}

/**
 * Salva il backup dove sceglie l'utente: foglio di condivisione su mobile (→ Google Drive / File),
 * selettore di cartella sul PC (→ cartella Google Drive sincronizzata), altrimenti download.
 * Va chiamata dentro un tocco/click (requisito del browser per la condivisione).
 * @returns 'condiviso' | 'salvato' | 'scaricato' | 'annullato'
 */
export async function salvaBackup(dati) {
  const jsonStr = JSON.stringify(costruisciBackup(dati), null, 2);
  const fileName = nomeFileBackup();

  if (typeof navigator !== 'undefined' && navigator.canShare) {
    try {
      const file = new File([jsonStr], fileName, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'Backup FinanceApp', text: 'Backup dati personali FinanceApp', files: [file] });
        segnaBackupFatto();
        return 'condiviso';
      }
    } catch (err) {
      if (err.name === 'AbortError') return 'annullato';
    }
  }

  if (typeof window !== 'undefined' && window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: 'Backup JSON', accept: { 'application/json': ['.json'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(jsonStr);
      await writable.close();
      segnaBackupFatto();
      return 'salvato';
    } catch (err) {
      if (err.name === 'AbortError') return 'annullato';
    }
  }

  return scaricaBackup(dati);
}
