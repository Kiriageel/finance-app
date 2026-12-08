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
// Il codice qui sotto è personale: non condividerlo. Se lo perdi, rigeneralo dall'app.
const URL_APP = '${url}';
const CODICE = '${codice}';
const RICERCA = 'from:(illumia.it) subject:(fattura) newer_than:90d -label:FinanceApp';

function controllaBollette() {
  const etichetta = GmailApp.getUserLabelByName('FinanceApp') || GmailApp.createLabel('FinanceApp');
  const thread = GmailApp.search(RICERCA, 0, 20);
  if (!thread.length) return;
  const messaggi = [];
  thread.forEach(t => t.getMessages().forEach(m => messaggi.push({
    id: m.getId(), mittente: m.getFrom(), oggetto: m.getSubject(), data: m.getDate().toISOString(), testo: m.getPlainBody()
  })));
  const r = UrlFetchApp.fetch(URL_APP + '/api/bollette', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + CODICE },
    payload: JSON.stringify({ messaggi: messaggi.slice(0, 30) })
  });
  if (r.getResponseCode() !== 200) throw new Error('FinanceApp: ' + r.getContentText());
  thread.forEach(t => t.addLabel(etichetta));
  const esito = JSON.parse(r.getContentText());
  // Un'email non riconosciuta fa fallire l'esecuzione: Google te lo segnala per email.
  if (esito.scartate && esito.scartate.length) {
    throw new Error('FinanceApp: email da controllare a mano → ' + esito.scartate.map(s => s.oggetto + ' (' + s.motivo + ')').join('; '));
  }
}

function installa() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('controllaBollette').timeBased().everyHours(6).create();
  controllaBollette();
}
`;
}
