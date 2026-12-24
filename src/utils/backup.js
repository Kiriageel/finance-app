// Backup completo dei dati (JSON). Unica fonte per download, condivisione (Google Drive) e promemoria mensile.
import { salvaImpostazione, CHIAVI_SINCRONIZZATE } from './impostazioni';
import { parseAppleOrISODate } from './date';
import { supabase } from '../supabaseClient';

export const VERSIONE_BACKUP = 2;
const CHIAVE_ULTIMO = 'finance_app_ultimo_backup'; // sincronizzata: un backup fatto dal PC vale anche per l'iPhone

// Preferenze sincronizzate che NON vanno nel file di backup: la chiave Gemini (il file finisce su Drive
// o viene condiviso) e la data dell'ultimo backup (riguarda il backup stesso, non i dati).
export const PREFERENZE_ESCLUSE = ['finance_app_gemini_api_key', 'finance_app_ultimo_backup'];
const preferenzaAmmessa = k => CHIAVI_SINCRONIZZATE.includes(k) && !PREFERENZE_ESCLUSE.includes(k);

/** Preferenze da mettere nel backup: { chiave: testo } (budget, mutuo, cointestati, scadenze irregolari…). */
export function preferenzeDaSalvare(leggi = k => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k))) {
  const out = {};
  for (const k of CHIAVI_SINCRONIZZATE) {
    if (!preferenzaAmmessa(k)) continue;
    const v = leggi(k);
    if (v !== null && v !== undefined) out[k] = String(v);
  }
  return out;
}

/** Preferenze di un backup che si possono ripristinare: solo chiavi note, valori testuali. */
export function preferenzeDaRipristinare(impostazioni) {
  if (!impostazioni || typeof impostazioni !== 'object' || Array.isArray(impostazioni)) return {};
  return Object.fromEntries(Object.entries(impostazioni).filter(([k, v]) => preferenzaAmmessa(k) && typeof v === 'string'));
}

export function costruisciBackup({ conti = [], categorie = [], transazioni = [], categorieInv = [], invFisici = [], invFinanziari = [], obiettivi = [], speseRicorrenti = [], impostazioni = preferenzeDaSalvare() }) {
  const mappaContiId = Object.fromEntries(conti.map(c => [c.id, c.nome]));
  const mappaCatId = Object.fromEntries(categorie.map(c => [c.id, c.nome]));
  const mappaEtfId = Object.fromEntries(invFinanziari.map(e => [e.id, e.simbolo]));
  const mappaObId = Object.fromEntries(obiettivi.map(o => [o.id, o.nome]));

  // Versione 2: oltre ai nomi salva gli identificativi, così il ripristino ricollega movimenti e
  // automazioni anche con nomi doppi (es. "Altro" sia entrata sia uscita). I nomi restano per
  // compatibilità con i backup vecchi e con l'app SwiftUI.
  return {
    versione: VERSIONE_BACKUP,
    dataEsportazione: new Date().toISOString(),
    categorie: categorie.map(c => ({ id: c.id, nome: c.nome, isEntrata: c.is_entrata, icona: c.icona, coloreHex: c.colore_hex })),
    conti: conti.map(c => ({ id: c.id, nome: c.nome, saldoIniziale: c.saldo_iniziale })),
    transazioni: transazioni.map(t => ({
      importo: t.importo,
      data: t.data,
      nota: t.nota || '',
      tags: t.tags || [],
      contoId: t.conto_id || null,
      contoNome: mappaContiId[t.conto_id] || null,
      categoriaId: t.categoria_id || null,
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
      id: e.id,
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
      id: o.id,
      nome: o.nome,
      importoTarget: o.importo_target,
      importoAttuale: o.importo_attuale
    })),
    speseRicorrenti: speseRicorrenti.map(s => ({
      nome: s.nome,
      importo: s.importo,
      frequenza: s.frequenza,
      dataProssimaScadenza: s.data_prossima_scadenza,
      contoId: s.conto_id || null,
      contoNome: mappaContiId[s.conto_id] || null,
      categoriaId: s.categoria_id || null,
      categoriaNome: mappaCatId[s.categoria_id] || null,
      contoDestinazioneId: s.conto_destinazione_id || null,
      contoDestinazioneNome: mappaContiId[s.conto_destinazione_id] || null,
      etfId: s.etf_collegato_id || null,
      etfSimbolo: mappaEtfId[s.etf_collegato_id] || null,
      obiettivoId: s.obiettivo_collegato_id || null,
      obiettivoNome: mappaObId[s.obiettivo_collegato_id] || null
    })),
    // Preferenze sincronizzate (budget, mutuo, cointestati, scadenze irregolari, fondo pensione…)
    impostazioni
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

/** Scarica un oggetto come file JSON. */
export function scaricaFileJSON(oggetto, nomeFile) {
  const blob = new Blob([JSON.stringify(oggetto, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Scarica il backup come file (fallback universale). */
export function scaricaBackup(dati, nomeFile = nomeFileBackup()) {
  scaricaFileJSON(costruisciBackup(dati), nomeFile);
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

// ---------- Ripristino ----------
// 1. preparaRipristino (pura): dal file di backup alle righe delle tabelle, con identificativi
//    nuovi o mantenuti e tutti i collegamenti risolti (per id, poi per nome e segno).
// 2. ripristinaBackup: una sola chiamata alla funzione SQL `ripristina_backup`, che sostituisce i
//    dati in un'unica transazione (o tutto o niente). Senza la migrazione: ripiego dal client a blocchi.

const TABELLE_RIPRISTINO = [
  'conti', 'categorie', 'transazioni', 'categorie_investimento', 'investimenti_fisici',
  'storico_valori_fisici', 'investimenti_finanziari', 'movimenti_etf', 'obiettivi', 'spese_ricorrenti'
];
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idCasuale = () => crypto.randomUUID();
/** Mantiene gli id validi del backup (ripristino sullo stesso account: budget e collegamenti restano). */
export const mantieniId = v => (typeof v === 'string' && RE_UUID.test(v) ? v.toLowerCase() : idCasuale());
/** Id sempre nuovi (ripristino su un altro account, dove quegli id esistono già). */
export const idNuovi = () => idCasuale();

const chiaveNome = v => String(v ?? '').trim().toLowerCase();
const numero = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

function creaIndice() {
  const perId = new Map();
  const perNome = new Map();
  return {
    aggiungi(vecchioId, nome, riga) {
      if (vecchioId != null) perId.set(String(vecchioId), riga);
      const k = chiaveNome(nome);
      if (!perNome.has(k)) perNome.set(k, []);
      perNome.get(k).push(riga);
    },
    /** Prima per id; se manca (backup vecchio) per nome, preferendo chi soddisfa `preferisci`. */
    trova(id, nome, preferisci) {
      if (id != null && perId.has(String(id))) return perId.get(String(id));
      if (nome == null || nome === '') return null;
      const candidati = perNome.get(chiaveNome(nome)) || [];
      return (preferisci && candidati.find(preferisci)) || candidati[0] || null;
    }
  };
}

/**
 * Trasforma un backup (versione 2, versione 1 o app SwiftUI) nelle righe da inserire.
 * Ritorna { righe: { <tabella>: [...] }, avvisi: [testo], versione }. Lancia un errore se il file non è un backup.
 */
export function preparaRipristino(backup, { nuovoId = mantieniId } = {}) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) throw new Error('Struttura JSON non riconosciuta');
  const sezioni = ['conti', 'categorie', 'transazioni', 'investimentiFisici', 'investimentiFinanziari', 'obiettivi', 'speseRicorrenti', 'categorieInvestimento'];
  if (!sezioni.some(k => Array.isArray(backup[k]))) throw new Error('Il file non sembra un backup di FinanceApp');
  const lista = k => (Array.isArray(backup[k]) ? backup[k].filter(x => x && typeof x === 'object') : []);
  const avvisi = [];
  const righe = Object.fromEntries(TABELLE_RIPRISTINO.map(t => [t, []]));

  const conti = creaIndice();
  for (const c of lista('conti')) {
    const r = { id: nuovoId(c.id), nome: String(c.nome || 'Conto'), saldo_iniziale: numero(c.saldoIniziale) };
    righe.conti.push(r);
    conti.aggiungi(c.id, r.nome, r);
  }

  const categorie = creaIndice();
  for (const c of lista('categorie')) {
    const r = {
      id: nuovoId(c.id),
      nome: String(c.nome || 'Categoria'),
      is_entrata: !!c.isEntrata,
      icona: c.icona || 'tag',
      colore_hex: c.coloreHex || '#3B82F6'
    };
    righe.categorie.push(r);
    categorie.aggiungi(c.id, r.nome, r);
  }

  let contiPersi = 0;
  let categoriePerse = 0;
  for (const t of lista('transazioni')) {
    const importo = numero(t.importo);
    const conto = conti.trova(t.contoId, t.contoNome);
    // A parità di nome, la categoria del segno giusto: un'entrata non finisce in una categoria di spesa
    const categoria = categorie.trova(t.categoriaId, t.categoriaNome, c => c.is_entrata === importo > 0);
    if (!conto && (t.contoId || t.contoNome)) contiPersi++;
    if (!categoria && (t.categoriaId || t.categoriaNome)) categoriePerse++;
    righe.transazioni.push({
      id: idCasuale(),
      importo,
      data: parseAppleOrISODate(t.data),
      nota: t.nota == null ? '' : String(t.nota),
      tags: Array.isArray(t.tags) ? t.tags.map(String) : [],
      conto_id: conto?.id ?? null,
      categoria_id: categoria?.id ?? null
    });
  }
  if (contiPersi) avvisi.push(`${contiPersi} movimenti con un conto non presente nel backup: restano senza conto`);
  if (categoriePerse) avvisi.push(`${categoriePerse} movimenti con una categoria non presente nel backup: restano senza categoria`);

  // Collezione: le categorie della collezione sono anche quelle usate dagli oggetti
  const nomiCatInv = new Set(lista('categorieInvestimento').map(c => c.nome).filter(Boolean));
  for (const f of lista('investimentiFisici')) {
    if (f.categoria) nomiCatInv.add(f.categoria);
    const dataAcquisto = parseAppleOrISODate(f.dataAcquisto);
    const r = {
      id: nuovoId(f.id),
      nome: String(f.nome || 'Oggetto'),
      categoria: f.categoria || 'Collezionismo',
      prezzo_acquisto: numero(f.prezzoAcquisto),
      data_acquisto: dataAcquisto,
      valore_stimato: numero(f.valoreStimato),
      is_venduto: !!f.isVenduto
    };
    righe.investimenti_fisici.push(r);
    // Solo i backup dell'app SwiftUI non hanno lo storico: si parte dal valore stimato
    const storico = Array.isArray(f.storicoValori)
      ? f.storicoValori
      : [{ data: f.dataAcquisto, valore: f.valoreStimato }];
    for (const v of storico) {
      if (!v || typeof v !== 'object') continue;
      righe.storico_valori_fisici.push({ id: idCasuale(), investimento_id: r.id, data: parseAppleOrISODate(v.data), valore: numero(v.valore) });
    }
  }
  for (const nome of nomiCatInv) righe.categorie_investimento.push({ id: idCasuale(), nome: String(nome) });

  const etf = creaIndice();
  for (const e of lista('investimentiFinanziari')) {
    if (!e.simbolo) continue;
    const r = { id: nuovoId(e.id), simbolo: String(e.simbolo), nome: String(e.nome || e.simbolo) };
    righe.investimenti_finanziari.push(r);
    etf.aggiungi(e.id, r.simbolo, r);
    for (const m of Array.isArray(e.movimenti) ? e.movimenti : []) {
      if (!m || typeof m !== 'object') continue;
      righe.movimenti_etf.push({
        id: idCasuale(),
        etf_id: r.id,
        data: parseAppleOrISODate(m.data),
        importo_investito: numero(m.importoInvestito),
        prezzo_eseguito: numero(m.prezzoEseguito),
        quantita_comprata: numero(m.quantitaComprata)
      });
    }
  }

  const obiettivi = creaIndice();
  for (const o of lista('obiettivi')) {
    const r = { id: nuovoId(o.id), nome: String(o.nome || 'Obiettivo'), importo_target: numero(o.importoTarget), importo_attuale: numero(o.importoAttuale) };
    righe.obiettivi.push(r);
    obiettivi.aggiungi(o.id, r.nome, r);
  }

  let automazioniPerse = 0;
  for (const s of lista('speseRicorrenti')) {
    const conto = conti.trova(s.contoId, s.contoNome);
    // Un'automazione senza conto non saprebbe da dove addebitare: si salta (e si avvisa)
    if (!conto) { automazioniPerse++; continue; }
    const importo = numero(s.importo);
    righe.spese_ricorrenti.push({
      id: idCasuale(),
      nome: String(s.nome || 'Automazione'),
      importo,
      frequenza: s.frequenza || 'Mensile',
      data_prossima_scadenza: parseAppleOrISODate(s.dataProssimaScadenza),
      conto_id: conto.id,
      categoria_id: categorie.trova(s.categoriaId, s.categoriaNome, c => !c.is_entrata)?.id ?? null,
      conto_destinazione_id: conti.trova(s.contoDestinazioneId, s.contoDestinazioneNome)?.id ?? null,
      etf_collegato_id: etf.trova(s.etfId, s.etfSimbolo)?.id ?? null,
      obiettivo_collegato_id: obiettivi.trova(s.obiettivoId, s.obiettivoNome)?.id ?? null
    });
  }
  if (automazioniPerse) avvisi.push(`${automazioniPerse} automazioni senza un conto valido: non ripristinate`);

  return { righe, avvisi, versione: numero(backup.versione, 1) };
}

/** Numeri per confrontare un backup con i dati attuali, prima e dopo il ripristino. */
export function riepilogoRighe(righe) {
  const n = t => righe[t]?.length || 0;
  return {
    conti: n('conti'),
    saldoTotale: Math.round((righe.conti || []).reduce((t, c) => t + numero(c.saldo_iniziale), 0) * 100) / 100,
    categorie: n('categorie'),
    transazioni: n('transazioni'),
    etf: n('investimenti_finanziari'),
    lotti: n('movimenti_etf'),
    oggetti: n('investimenti_fisici'),
    obiettivi: n('obiettivi'),
    automazioni: n('spese_ricorrenti')
  };
}

/** Riepilogo di un file di backup (senza toccare il database). */
export function riepilogoBackup(backup) {
  return riepilogoRighe(preparaRipristino(backup, { nuovoId: idNuovi }).righe);
}

export function testoRiepilogo(r) {
  const eur = v => `${v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  return [
    `${r.conti} conti (saldo totale ${eur(r.saldoTotale)})`,
    `${r.transazioni} movimenti`,
    `${r.categorie} categorie`,
    `${r.etf} ETF con ${r.lotti} lotti`,
    `${r.oggetti} oggetti da collezione`,
    `${r.obiettivi} obiettivi`,
    `${r.automazioni} automazioni`
  ].join(', ');
}

function funzioneMancante(error) {
  return error?.code === 'PGRST202' || error?.code === '42883' || /could not find the function/i.test(error?.message || '');
}

function controlla({ error }) {
  if (error) throw error;
}

const BLOCCO = 500;

/** Ripiego senza migrazione: stesso risultato, ma non in un'unica transazione. */
async function ripristinaDalClient(righe) {
  const vuoto = '00000000-0000-0000-0000-000000000000';
  // Ordine: prima chi punta ad altre tabelle
  for (const t of ['spese_ricorrenti', 'transazioni', 'movimenti_etf', 'storico_valori_fisici', 'investimenti_finanziari',
    'investimenti_fisici', 'categorie_investimento', 'obiettivi', 'conti', 'categorie']) {
    controlla(await supabase.from(t).delete().neq('id', vuoto));
  }
  for (const t of ['conti', 'categorie', 'obiettivi', 'categorie_investimento', 'investimenti_fisici', 'storico_valori_fisici',
    'investimenti_finanziari', 'movimenti_etf', 'transazioni', 'spese_ricorrenti']) {
    for (let i = 0; i < righe[t].length; i += BLOCCO) {
      controlla(await supabase.from(t).insert(righe[t].slice(i, i + BLOCCO)));
    }
  }
}

async function invia(righe) {
  const { error } = await supabase.rpc('ripristina_backup', { p_dati: righe });
  if (!error) return true;
  if (!funzioneMancante(error)) throw error;
  try {
    await ripristinaDalClient(righe);
  } catch (err) {
    err.parziale = err.code !== '23505'; // fuori transazione: i dati potrebbero essere a metà
    throw err;
  }
  return false;
}

/**
 * Sostituisce tutti i dati dell'utente con quelli del backup.
 * Prova a mantenere gli id (stesso account); se esistono già altrove (altro account) li rigenera.
 * Ritorna { riepilogo, avvisi, atomico, categorie } (categorie = quelle ripristinate, per rimappare il budget).
 */
export async function ripristinaBackup(backup) {
  let preparato = preparaRipristino(backup, { nuovoId: mantieniId });
  let atomico;
  try {
    atomico = await invia(preparato.righe);
  } catch (err) {
    if (err?.code !== '23505') throw err; // 23505 = id già usati da un altro account
    preparato = preparaRipristino(backup, { nuovoId: idNuovi });
    atomico = await invia(preparato.righe);
  }
  return { riepilogo: riepilogoRighe(preparato.righe), avvisi: preparato.avvisi, atomico, categorie: preparato.righe.categorie };
}

/**
 * Budget per categoria ({ categoriaId: limite }) dopo un ripristino: gli id rimasti uguali restano,
 * gli altri si ricollegano alla categoria con lo stesso nome e segno.
 */
export function rimappaBudget(budget, categoriePrima = [], categorieDopo = []) {
  const idDopo = new Set(categorieDopo.map(c => c.id));
  const perNome = new Map();
  for (const c of categorieDopo) {
    const k = `${chiaveNome(c.nome)}|${!!c.is_entrata}`;
    if (!perNome.has(k)) perNome.set(k, c.id);
  }
  const prima = new Map(categoriePrima.map(c => [c.id, c]));
  const nuovo = {};
  for (const [id, limite] of Object.entries(budget || {})) {
    if (idDopo.has(id)) { nuovo[id] = limite; continue; }
    const c = prima.get(id);
    const nuovoId = c && perNome.get(`${chiaveNome(c.nome)}|${!!c.is_entrata}`);
    if (nuovoId && nuovo[nuovoId] === undefined) nuovo[nuovoId] = limite;
  }
  return nuovo;
}
