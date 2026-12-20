// Bollette lette dalle email (tabella bollette, riempita da /api/bollette tramite lo script Google dell'utente).
// Le domiciliate vengono registrate in automatico alla scadenza (App → pagaBolletta, a prova di doppioni);
// le altre restano da pagare con un tocco.
// Lo stesso script legge anche i cedolini della busta paga (vedi bustaPaga.js e /api/stipendi).

import { leggiBustaPaga } from './bustaPaga.js';

export const CHIAVE_BOLLETTE = 'finance_app_bollette'; // { conto_id, categorie: { gas, luce, acqua, altro }, stipendio: { conto_id, categoria_id } } (sincronizzata)

export const NOMI_FORNITURA = { gas: 'Gas', luce: 'Luce', acqua: 'Acqua', altro: 'Altro' };

export function leggiConfigBollette() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_BOLLETTE) || '{}');
    return {
      conto_id: v?.conto_id || '',
      categorie: (v && typeof v.categorie === 'object' && v.categorie) || {},
      stipendio: (v && typeof v.stipendio === 'object' && v.stipendio) || {}
    };
  } catch {
    return { conto_id: '', categorie: {}, stipendio: {} };
  }
}

const oggiISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Bollette domiciliate arrivate a scadenza e non ancora registrate (l'app le addebita da sola). */
export function bolletteDaAddebitare(bollette = [], oggi = new Date()) {
  const o = oggiISO(oggi);
  return bollette
    .filter(b => b.domiciliata && !b.pagata_il && b.scadenza <= o)
    .sort((a, b) => a.scadenza.localeCompare(b.scadenza));
}

/** Movimento di una bolletta: uscita sul conto scelto, alla data di scadenza (mezzogiorno locale). */
export function movimentoBolletta(b, config, conti = []) {
  const contoId = config?.conto_id;
  if (!contoId || (conti.length && !conti.some(c => c.id === contoId))) return null;
  const [a, m, g] = b.scadenza.split('-').map(Number);
  const descr = [b.fornitore, NOMI_FORNITURA[b.fornitura] || '', b.numero ? `n. ${b.numero}` : ''].filter(Boolean).join(' ');
  return {
    importo: -Math.abs(Number(b.importo)),
    data: new Date(a, m - 1, g, 12).toISOString(),
    nota: `Bolletta ${descr}`,
    conto_id: contoId,
    categoria_id: config.categorie?.[b.fornitura] || config.categorie?.altro || null
  };
}

/** Bollette non pagate entro `giorni` (comprese quelle scadute): per gli avvisi della Dashboard. */
export function bolletteProssime(bollette = [], oggi = new Date(), giorni = 7) {
  const o = oggiISO(oggi);
  const limite = oggiISO(new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + giorni));
  const base = Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  return bollette
    .filter(b => !b.pagata_il && b.scadenza <= limite)
    .map(b => {
      const [a, m, g] = b.scadenza.split('-').map(Number);
      return { ...b, giorni: Math.round((Date.UTC(a, m - 1, g) - base) / 86400000), scaduta: b.scadenza < o };
    })
    .sort((x, y) => x.scadenza.localeCompare(y.scadenza));
}

/** Totale non pagato da oggi a fine mese (liquidità libera). */
export function totaleBolletteNelMese(bollette = [], oggi = new Date()) {
  const da = oggiISO(oggi);
  const a = oggiISO(new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0));
  return Math.round(bollette.filter(b => !b.pagata_il && b.scadenza >= da && b.scadenza <= a)
    .reduce((s, b) => s + Number(b.importo), 0) * 100) / 100;
}

/** Codice segreto dello script: 32 byte casuali in esadecimale. */
export function generaCodice() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

/** Impronta SHA-256 (esadecimale): l'unica cosa del codice che finisce nel database. */
export async function improntaCodice(codice) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codice));
  return Array.from(new Uint8Array(h), x => x.toString(16).padStart(2, '0')).join('');
}

/** Testo dello script Google Apps Script da incollare su script.google.com. */
export function scriptApps({ url, codice }) {
  return `// FinanceApp — bollette (Illumia) e busta paga dalle email. Incolla tutto in un nuovo progetto su script.google.com,
// salva, scegli la funzione "installa" e premi Esegui (la prima volta Google chiede il permesso di leggere Gmail).
// Per la busta paga attiva prima il servizio "Drive API": a sinistra Servizi (+) → Drive API → Aggiungi.
// Per i confronti con gli anni passati esegui UNA volta anche "importaStorico": legge le fatture più vecchie.
// Il codice qui sotto è personale: non condividerlo. Se lo perdi, rigeneralo dall'app.
const URL_APP = '${url}';
const CODICE = '${codice}';
const RICERCA = 'from:(illumia.it) subject:(fattura) newer_than:90d -label:FinanceApp';
const RICERCA_STORICO = 'from:(illumia.it) subject:(fattura) -label:FinanceApp';
// Cedolini: si cercano i PDF (filename:pdf è affidabile, i nomi con "_" no) e si riconoscono dal nome in codice.
// Etichette proprie: FinanceApp-busta (inviata) e FinanceApp-busta-scartata (da controllare: niente errori ripetuti).
const RICERCA_BUSTE = 'has:attachment filename:pdf newer_than:45d -label:FinanceApp-busta -label:FinanceApp-busta-scartata';
const NOME_CEDOLINO = /CED_ORD.*\\.pdf$/i;

// Invia all'app le email dei thread (a blocchi da 30) e li etichetta. Ritorna { registrate, scartate }.
function inviaThread(thread) {
  const etichetta = GmailApp.getUserLabelByName('FinanceApp') || GmailApp.createLabel('FinanceApp');
  const messaggi = [];
  thread.forEach(t => t.getMessages().forEach(m => messaggi.push({
    id: m.getId(), mittente: m.getFrom(), oggetto: m.getSubject(), data: m.getDate().toISOString(), testo: m.getPlainBody()
  })));
  const esito = { registrate: 0, scartate: [] };
  for (let i = 0; i < messaggi.length; i += 30) {
    const r = UrlFetchApp.fetch(URL_APP + '/api/bollette', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + CODICE },
      payload: JSON.stringify({ messaggi: messaggi.slice(i, i + 30) })
    });
    if (r.getResponseCode() !== 200) throw new Error('FinanceApp: ' + r.getContentText());
    const parziale = JSON.parse(r.getContentText());
    esito.registrate += parziale.registrate || 0;
    esito.scartate = esito.scartate.concat(parziale.scartate || []);
  }
  thread.forEach(t => t.addLabel(etichetta));
  return esito;
}

const elencoScartate = (s) => s.map(x => x.oggetto + ' (' + x.motivo + ')').join('; ');

function controllaBollette() {
  const thread = GmailApp.search(RICERCA, 0, 20);
  if (!thread.length) return;
  const esito = inviaThread(thread);
  // Un'email non riconosciuta fa fallire l'esecuzione: Google te lo segnala per email.
  if (esito.scartate.length) throw new Error('FinanceApp: email da controllare a mano → ' + elencoScartate(esito.scartate));
}

// Da eseguire a mano, una volta: importa tutte le fatture ancora in Gmail. Quelle già scadute entrano come
// "precedenti al collegamento" (solo per statistiche e confronti: nessun movimento). Se si ferma per il
// tempo massimo di Google, rieseguila: riparte da dove era rimasta.
function importaStorico() {
  const inizio = Date.now();
  let registrate = 0;
  let scartate = [];
  let finito = false;
  while (Date.now() - inizio < 4.5 * 60 * 1000) {
    const thread = GmailApp.search(RICERCA_STORICO, 0, 20);
    if (!thread.length) { finito = true; break; }
    const esito = inviaThread(thread);
    registrate += esito.registrate;
    scartate = scartate.concat(esito.scartate);
  }
  console.log('Bollette importate: ' + registrate + (finito ? ' — finito.' : ' — non ancora finito: esegui di nuovo importaStorico.'));
  if (scartate.length) console.log('Email non riconosciute (' + scartate.length + '): ' + elencoScartate(scartate));
}

// ---- Busta paga ----
// Il PDF viene letto QUI, nel tuo account Google: all'app arrivano solo mese, netto, data valuta e tredicesima.
// Lettore del cedolino (stessa funzione dell'app, verificata dai suoi test):
const leggiBustaPaga = (${leggiBustaPaga.toString()});
// --- fine lettore busta paga

// Testo del PDF: copia temporanea convertita in documento Google, letta e subito cancellata.
function testoPdf(blob) {
  if (typeof Drive === 'undefined') throw new Error('FinanceApp: attiva il servizio "Drive API" (Servizi + → Drive API → Aggiungi)');
  const file = Drive.Files.create({ name: 'FinanceApp - lettura temporanea', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'it' });
  try {
    return DocumentApp.openById(file.id).getBody().getText();
  } finally {
    try { Drive.Files.remove(file.id); } catch (e) { DriveApp.getFileById(file.id).setTrashed(true); }
  }
}

function etichettaGmail(nome) {
  return GmailApp.getUserLabelByName(nome) || GmailApp.createLabel(nome);
}

// Cedolini (PDF CED_ORD) nelle conversazioni trovate: [{ thread, nome, esito }]
function leggiCedolini(thread) {
  const out = [];
  thread.forEach(t => t.getMessages().forEach(m => m.getAttachments().forEach(a => {
    const nome = a.getName();
    if (!NOME_CEDOLINO.test(nome)) return;
    out.push({ thread: t, nome: nome, esito: leggiBustaPaga(testoPdf(a.copyBlob()), nome) });
  })));
  return out;
}

// Il server ignora le buste (e i versamenti al fondo) già ricevuti: reinviare non crea doppioni
function inviaBuste(buste) {
  for (let i = 0; i < buste.length; i += 12) {
    const r = UrlFetchApp.fetch(URL_APP + '/api/stipendi', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + CODICE },
      payload: JSON.stringify({ buste: buste.slice(i, i + 12) })
    });
    console.log('Risposta app: ' + r.getResponseCode() + ' ' + r.getContentText());
    if (r.getResponseCode() !== 200) throw new Error('FinanceApp: ' + r.getContentText());
  }
}

function controllaBustePaga() {
  const cedolini = leggiCedolini(GmailApp.search(RICERCA_BUSTE, 0, 100));
  console.log('Cedolini trovati: ' + cedolini.length);
  if (!cedolini.length) return;
  const buste = cedolini.filter(c => c.esito.ok).map(c => c.esito.busta);
  if (buste.length) inviaBuste(buste);
  const inviata = etichettaGmail('FinanceApp-busta');
  const scartata = etichettaGmail('FinanceApp-busta-scartata');
  const scartate = [];
  cedolini.forEach(c => {
    if (c.esito.ok) c.thread.addLabel(inviata);
    else { c.thread.addLabel(scartata); scartate.push(c.nome + ' (' + c.esito.motivo + ')'); }
  });
  // Un cedolino non riconosciuto fa fallire l'esecuzione (una volta sola): Google te lo segnala per email.
  if (scartate.length) throw new Error('FinanceApp: buste paga da controllare a mano → ' + scartate.join('; '));
}

// Rilegge i cedolini degli ultimi 13 mesi (anche quelli già inviati) e li reinvia: serve a recuperare i
// versamenti al fondo pensione dei mesi passati. Non crea doppioni e non propone stipendi già registrati.
function recuperaStoricoBuste() {
  const cedolini = leggiCedolini(GmailApp.search('has:attachment filename:pdf newer_than:400d', 0, 300));
  const buste = cedolini.filter(c => c.esito.ok).map(c => c.esito.busta);
  console.log('Cedolini letti: ' + buste.length + ' su ' + cedolini.length + ', con fondo pensione: ' + buste.filter(b => b.fondo).length);
  if (buste.length) inviaBuste(buste);
}

// Diagnosi: scegli "diagnosiBustaPaga" e premi Esegui. Non invia nulla e non tocca le etichette:
// scrive nel registro (sotto) quali cedolini trova e se riesce a leggerli.
function diagnosiBustaPaga() {
  const thread = GmailApp.search('has:attachment filename:pdf newer_than:120d', 0, 200);
  console.log('Email con PDF negli ultimi 120 giorni: ' + thread.length);
  let trovati = 0;
  thread.forEach(t => t.getMessages().forEach(m => m.getAttachments().forEach(a => {
    const nome = a.getName();
    if (!NOME_CEDOLINO.test(nome)) return;
    trovati++;
    const testo = testoPdf(a.copyBlob());
    const esito = leggiBustaPaga(testo, nome);
    const etichette = ['Periodo di paga', 'Data valuta', 'Netto a pagare', 'Totale Competenze', 'Totale Trattenute']
      .map(e => e + ': ' + (testo.toLowerCase().indexOf(e.toLowerCase()) >= 0 ? 'sì' : 'NO')).join(', ');
    console.log(nome + ' | etichette Gmail: ' + (t.getLabels().map(l => l.getName()).join(', ') || 'nessuna') +
      ' | testo ' + testo.length + ' caratteri (' + etichette + ') | ' +
      (esito.ok ? 'LETTO: ' + esito.busta.mese + ', netto ' + esito.busta.netto + ', valuta ' + esito.busta.data_valuta +
        (esito.busta.fondo ? ', fondo: TFR ' + esito.busta.fondo.tfr + ', contributi ' + esito.busta.fondo.contributi + ', deducibile ' + esito.busta.fondo.deducibile : ', fondo: non trovato')
        : 'SCARTATO: ' + esito.motivo));
  })));
  console.log('Cedolini CED_ORD trovati: ' + trovati + (trovati ? '' : ' (controlla che il PDF sia allegato e il nome contenga CED_ORD)'));
}

function installa() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('controllaBollette').timeBased().everyHours(6).create();
  ScriptApp.newTrigger('controllaBustePaga').timeBased().everyHours(6).create();
  controllaBollette();
  controllaBustePaga();
  recuperaStoricoBuste();
}
`;
}

// ---------------------------------------------------------------------------
// Analisi per statistiche e report: importi delle fatture per mese di EMISSIONE (fallback: scadenza).
// Il gas è stagionale: i confronti sono con lo stesso mese dell'anno prima e tra finestre di 12 mesi,
// mai con il mese precedente. Un confronto senza storico sufficiente vale null (non "0 €").
// ---------------------------------------------------------------------------
const spostaYM = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const meseFattura = (b) => String(b.data_emissione || b.scadenza || '').slice(0, 7);
const cent = (v) => Math.round(v * 100) / 100;

/**
 * @param bollette righe della tabella bollette
 * @param mese     'YYYY-MM': ultimo mese della finestra (es. il mese del report)
 * @returns null se non ci sono bollette, altrimenti
 *   { mese, primoMese, perFornitura: { gas: {...}, luce: {...} }, totale: { ultimi12, precedenti12, variazione12 } }
 *   ogni fornitura: { nelMese, stessoMeseAnnoPrima, ultimi12, precedenti12, variazione12, mediaMensile12,
 *                     ultimaFattura: { data, importo } | null, mesi: [{ mese, importo }] (12 mesi) }
 */
// Sotto questa variazione media annua la spesa è considerata stabile.
export const SOGLIA_STABILE = 5;

/**
 * Tendenza su tutti i periodi di 12 mesi disponibili (dal più vecchio al più recente): variazione media
 * annua composta tra il primo e l'ultimo periodo. null con meno di due periodi completi.
 */
export function tendenzaPeriodi(periodi = []) {
  if (periodi.length < 2) return null;
  const primo = periodi[0].totale;
  const ultimo = periodi[periodi.length - 1].totale;
  if (!(primo > 0) || !(ultimo > 0)) return null;
  const annua = Math.round((Math.pow(ultimo / primo, 1 / (periodi.length - 1)) - 1) * 1000) / 10;
  return {
    stato: annua > SOGLIA_STABILE ? 'aumento' : annua < -SOGLIA_STABILE ? 'diminuzione' : 'stabile',
    variazioneAnnua: annua,
    variazioneTotale: Math.round(((ultimo - primo) / primo) * 1000) / 10,
    anni: periodi.length - 1
  };
}

/** "dic 2025 – nov 2026" */
export function etichettaPeriodo({ inizio, fine }) {
  const breve = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)
    .toLocaleDateString('it-IT', { month: 'short', year: 'numeric' });
  return `${breve(inizio)} – ${breve(fine)}`;
}

export function analisiBollette(bollette = [], { mese } = {}) {
  const valide = bollette.filter(b => /^\d{4}-\d{2}$/.test(meseFattura(b)) && Number(b.importo) > 0);
  if (!valide.length || !/^\d{4}-\d{2}$/.test(mese || '')) return null;
  const primoMese = valide.map(meseFattura).sort()[0];
  const coperto = (ym) => primoMese <= ym; // c'erano già bollette registrate in quel mese?
  const finestra = Array.from({ length: 12 }, (_, i) => spostaYM(mese, i - 11));
  const inizioPrec = spostaYM(mese, -23);
  const fineprec = spostaYM(mese, -12);
  const variazione = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);

  const forniture = [...new Set(valide.map(b => b.fornitura || 'altro'))]
    .sort((a, b) => ['gas', 'luce', 'acqua', 'altro'].indexOf(a) - ['gas', 'luce', 'acqua', 'altro'].indexOf(b));
  const perFornitura = {};
  let tot12 = 0;
  let totPrec = 0;
  for (const f of forniture) {
    const sue = valide.filter(b => (b.fornitura || 'altro') === f);
    const somma = (pred) => cent(sue.filter(b => pred(meseFattura(b))).reduce((s, b) => s + Number(b.importo), 0));
    const ultimi12 = somma(ym => ym >= finestra[0] && ym <= mese);
    const precedenti12 = coperto(inizioPrec) ? somma(ym => ym >= inizioPrec && ym <= fineprec) : null;
    const annoPrima = spostaYM(mese, -12);
    // Andamento su tutto lo storico: periodi di 12 mesi consecutivi che finiscono a `mese`, un anno prima, due…
    // tenuti solo se interamente coperti dalle bollette di QUESTA fornitura (un periodo a metà sembrerebbe un calo).
    const primoSuo = sue.map(meseFattura).sort()[0];
    const periodi = [];
    for (let k = 0; k < 20; k++) {
      const fine = spostaYM(mese, -12 * k);
      const inizio = spostaYM(fine, -11);
      if (inizio < primoSuo) break;
      periodi.unshift({ inizio, fine, totale: somma(ym => ym >= inizio && ym <= fine) });
    }
    const ultima = [...sue].sort((a, b) => String(b.data_emissione || b.scadenza).localeCompare(String(a.data_emissione || a.scadenza)))[0];
    perFornitura[f] = {
      nelMese: somma(ym => ym === mese),
      stessoMeseAnnoPrima: coperto(annoPrima) ? somma(ym => ym === annoPrima) : null,
      ultimi12,
      precedenti12,
      variazione12: precedenti12 === null ? null : variazione(ultimi12, precedenti12),
      // media sui mesi effettivamente coperti dallo storico (non divide per 12 se ho 3 mesi di dati)
      mediaMensile12: cent(ultimi12 / Math.max(1, finestra.filter(coperto).length)),
      ultimaFattura: ultima ? { data: ultima.data_emissione || ultima.scadenza, importo: Number(ultima.importo) } : null,
      mesi: finestra.map(ym => ({ mese: ym, importo: somma(x => x === ym) })),
      periodi,
      tendenza: tendenzaPeriodi(periodi)
    };
    tot12 += ultimi12;
    if (precedenti12 !== null) totPrec += precedenti12;
  }
  const precOk = coperto(inizioPrec);
  return {
    mese,
    primoMese,
    perFornitura,
    totale: {
      ultimi12: cent(tot12),
      precedenti12: precOk ? cent(totPrec) : null,
      variazione12: precOk ? variazione(tot12, totPrec) : null
    }
  };
}

const nomeMeseBreve = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
};

const segno = (v) => `${v > 0 ? '+' : ''}${v}%`;
const NOMI_TENDENZA = { aumento: 'IN AUMENTO', diminuzione: 'IN DIMINUZIONE', stabile: 'STABILE' };

function testoTendenza(d, eur) {
  if (!d.tendenza) return 'andamento su più anni: servono almeno 24 mesi completi di bollette';
  const elenco = d.periodi.map((p, i) => {
    const prima = d.periodi[i - 1];
    const v = prima && prima.totale > 0 ? ` (${segno(Math.round(((p.totale - prima.totale) / prima.totale) * 1000) / 10)})` : '';
    return `${etichettaPeriodo(p)} ${eur(p.totale)}${v}`;
  }).join(', ');
  return `andamento per periodi di 12 mesi: ${elenco} → ${NOMI_TENDENZA[d.tendenza.stato]} (${segno(d.tendenza.variazioneAnnua)} l’anno in media su ${d.tendenza.anni} anni, soglia di stabilità ±${SOGLIA_STABILE}%)`;
}

/** Righe del prompt sulle bollette ('' se non ce ne sono). */
export function testoBollette(analisi, eur) {
  if (!analisi) return '';
  const righe = Object.entries(analisi.perFornitura).map(([f, d]) => {
    const parti = [
      `nel mese ${eur(d.nelMese)}`,
      d.stessoMeseAnnoPrima === null ? 'stesso mese dell’anno prima: storico non disponibile' : `stesso mese dell’anno prima ${eur(d.stessoMeseAnnoPrima)}`,
      `ultimi 12 mesi ${eur(d.ultimi12)} (media ${eur(d.mediaMensile12)} al mese)`,
      d.precedenti12 === null ? '12 mesi precedenti: storico non disponibile' : `12 mesi precedenti ${eur(d.precedenti12)} (${d.variazione12 > 0 ? '+' : ''}${d.variazione12}%)`,
      testoTendenza(d, eur)
    ];
    return `- ${NOMI_FORNITURA[f] || f}: ${parti.join('; ')}`;
  });
  return [...righe, `- Storico bollette disponibile da ${nomeMeseBreve(analisi.primoMese)}`].join('\n');
}
