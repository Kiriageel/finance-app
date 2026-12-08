// Bollette lette dalle email (tabella bollette, riempita da /api/bollette tramite lo script Google dell'utente).
// Le domiciliate vengono registrate in automatico alla scadenza (App → pagaBolletta, a prova di doppioni);
// le altre restano da pagare con un tocco.

export const CHIAVE_BOLLETTE = 'finance_app_bollette'; // { conto_id, categorie: { gas, luce, acqua, altro } } (sincronizzata)

export const NOMI_FORNITURA = { gas: 'Gas', luce: 'Luce', acqua: 'Acqua', altro: 'Altro' };

export function leggiConfigBollette() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_BOLLETTE) || '{}');
    return { conto_id: v?.conto_id || '', categorie: (v && typeof v.categorie === 'object' && v.categorie) || {} };
  } catch {
    return { conto_id: '', categorie: {} };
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
  return `// FinanceApp — bollette dalle email (Illumia). Incolla tutto in un nuovo progetto su script.google.com,
// salva, scegli la funzione "installa" e premi Esegui (la prima volta Google chiede il permesso di leggere Gmail).
// Facoltativo: "importaStorico" (una volta) legge anche le fatture più vecchie ancora in Gmail.
// Il codice qui sotto è personale: non condividerlo. Se lo perdi, rigeneralo dall'app.
const URL_APP = '${url}';
const CODICE = '${codice}';
const RICERCA = 'from:(illumia.it) subject:(fattura) newer_than:90d -label:FinanceApp';
const RICERCA_STORICO = 'from:(illumia.it) subject:(fattura) -label:FinanceApp';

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

function installa() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('controllaBollette').timeBased().everyHours(6).create();
  controllaBollette();
}
`;
}

// ---------------------------------------------------------------------------
// Analisi per statistiche e report: importi delle fatture per mese di PAGAMENTO (scadenza), lo stesso
// criterio delle transazioni registrate a mano, così lo storico dai movimenti e le email sono confrontabili.
// Il gas è stagionale: i confronti sono con lo stesso mese dell'anno prima e tra finestre di 12 mesi,
// mai con il mese precedente. Un confronto senza storico sufficiente vale null (non "0 €").
// ---------------------------------------------------------------------------
const spostaYM = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const meseFattura = (b) => String(b.scadenza || b.data_emissione || '').slice(0, 7);

// Riconoscimento delle bollette tra le transazioni (nota + nome categoria): serve un riferimento a bolletta/
// utenza/fornitore E il tipo di fornitura; "luce e gas" insieme → 'altro' (non si può dividere).
const RE_CONTESTO = /bollett|utenz|illumia|fornitur|fattur/;
const RE_GAS = /\bgas\b|metano/;
const RE_LUCE = /\bluce\b|elettric|energia/;

/** Bollette luce/gas registrate come transazioni (uscite con categoria) → righe nel formato della tabella bollette. */
export function bolletteDaMovimenti(transazioni = [], categorie = []) {
  const nomi = new Map(categorie.map(c => [c.id, c.nome || '']));
  const risultato = [];
  for (const t of transazioni) {
    const importo = -Number(t.importo);
    if (!t.categoria_id || !(importo > 0) || !t.data) continue;
    const testo = `${t.nota || ''} ${nomi.get(t.categoria_id) || ''}`.toLowerCase();
    if (!RE_CONTESTO.test(testo)) continue;
    const gas = RE_GAS.test(testo);
    const luce = RE_LUCE.test(testo);
    if (!gas && !luce) continue;
    risultato.push({
      id: `mov-${t.id}`,
      fornitura: gas && luce ? 'altro' : gas ? 'gas' : 'luce',
      scadenza: String(t.data).slice(0, 10),
      importo: cent(importo),
      daMovimenti: true
    });
  }
  return risultato;
}

/**
 * Storico completo per le analisi: le bollette delle email e, per ogni fornitura, le transazioni dei mesi
 * PRECEDENTI alla prima bolletta email di quella fornitura (dopo, le email sono la fonte: niente doppioni,
 * comprese le transazioni create dall'app pagando una bolletta).
 */
export function storicoBollette(bollette = [], transazioni = [], categorie = []) {
  const primaEmail = {};
  for (const b of bollette) {
    const f = b.fornitura || 'altro';
    const ym = meseFattura(b);
    if (ym && (!primaEmail[f] || ym < primaEmail[f])) primaEmail[f] = ym;
  }
  const dalleTransazioni = bolletteDaMovimenti(transazioni, categorie)
    .filter(m => !primaEmail[m.fornitura] || meseFattura(m) < primaEmail[m.fornitura]);
  return [...bollette, ...dalleTransazioni];
}
const cent = (v) => Math.round(v * 100) / 100;

/**
 * @param bollette righe della tabella bollette
 * @param mese     'YYYY-MM': ultimo mese della finestra (es. il mese del report)
 * @returns null se non ci sono bollette, altrimenti
 *   { mese, primoMese, perFornitura: { gas: {...}, luce: {...} }, totale: { ultimi12, precedenti12, variazione12 } }
 *   ogni fornitura: { nelMese, stessoMeseAnnoPrima, ultimi12, precedenti12, variazione12, mediaMensile12,
 *                     ultimaFattura: { data, importo } | null, mesi: [{ mese, importo }] (12 mesi) }
 */
export function analisiBollette(bollette = [], { mese } = {}) {
  const valide = bollette.filter(b => /^\d{4}-\d{2}$/.test(meseFattura(b)) && Number(b.importo) > 0);
  if (!valide.length || !/^\d{4}-\d{2}$/.test(mese || '')) return null;
  const primoMese = valide.map(meseFattura).sort()[0];
  const daMovimenti = valide.filter(b => b.daMovimenti).length;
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
      mesi: finestra.map(ym => ({ mese: ym, importo: somma(x => x === ym) }))
    };
    tot12 += ultimi12;
    if (precedenti12 !== null) totPrec += precedenti12;
  }
  const precOk = coperto(inizioPrec);
  return {
    mese,
    primoMese,
    daMovimenti,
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

/** Righe del prompt sulle bollette ('' se non ce ne sono). */
export function testoBollette(analisi, eur) {
  if (!analisi) return '';
  const righe = Object.entries(analisi.perFornitura).map(([f, d]) => {
    const parti = [
      `nel mese ${eur(d.nelMese)}`,
      d.stessoMeseAnnoPrima === null ? 'stesso mese dell’anno prima: storico non disponibile' : `stesso mese dell’anno prima ${eur(d.stessoMeseAnnoPrima)}`,
      `ultimi 12 mesi ${eur(d.ultimi12)} (media ${eur(d.mediaMensile12)} al mese)`,
      d.precedenti12 === null ? '12 mesi precedenti: storico non disponibile' : `12 mesi precedenti ${eur(d.precedenti12)} (${d.variazione12 > 0 ? '+' : ''}${d.variazione12}%)`
    ];
    return `- ${NOMI_FORNITURA[f] || f}: ${parti.join('; ')}`;
  });
  return [...righe, `- Storico bollette disponibile da ${nomeMeseBreve(analisi.primoMese)}`].join('\n');
}
