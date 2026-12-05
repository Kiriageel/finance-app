// Registro degli errori: gli errori imprevisti (schermate che si rompono, eccezioni non gestite,
// errori scritti in console) vengono salvati nella tabella `errori_app` di Supabase, così si leggono
// da Impostazioni → Diagnostica. Se si è offline, non loggati o la migrazione non è ancora stata
// eseguita restano in una piccola coda locale e partono al primo momento utile.
//
// Regole: mai bloccare o rallentare l'app, mai generare errori a sua volta, niente rumore
// (errori di rete, duplicati, oltre un tetto per sessione).
import { supabase } from '../supabaseClient';

const CHIAVE_CODA = 'finance_app_errori_in_coda';
const MAX_CODA = 20;
const MAX_PER_SESSIONE = 25;

// Errori senza informazioni utili o dovuti alla rete (su iPhone capitano quando l'app va in background)
const RUMORE = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /Failed to fetch/i,
  /Load failed/i,
  /NetworkError/i,
  /network request failed/i,
  /AbortError/i,
  /The user aborted a request/i,
  /Importing a module script failed/i, // chunk vecchio dopo un deploy: gestito da conRicaricaSeObsoleto
  /Failed to fetch dynamically imported module/i
];

const giaVisti = new Set();
let inviati = 0;
let tabellaMancante = false;
let timerInvio = null;
let dentro = false; // evita cicli: un errore durante la registrazione non viene registrato

function versioneApp() {
  // eslint-disable-next-line no-undef
  return typeof __VERSIONE_APP__ !== 'undefined' ? __VERSIONE_APP__ : 'sviluppo';
}

function descriviDispositivo() {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';
  const tipo = /iPad|Macintosh.*Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /iPhone/.test(ua) ? 'iPhone'
      : /Android/.test(ua) ? 'Android'
        : /Windows/.test(ua) ? 'Windows'
          : /Mac/.test(ua) ? 'Mac'
            : 'Altro';
  const installata = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
  return `${tipo}${installata ? ' (app)' : ' (browser)'}`;
}

function testoDa(valore) {
  if (valore instanceof Error) return { messaggio: `${valore.name && valore.name !== 'Error' ? `${valore.name}: ` : ''}${valore.message}`, stack: valore.stack || '' };
  if (valore && typeof valore === 'object') {
    if (valore.message) return { messaggio: String(valore.message), stack: [valore.code, valore.details, valore.hint].filter(Boolean).join(' · ') };
    try { return { messaggio: JSON.stringify(valore).slice(0, 500), stack: '' }; } catch { return { messaggio: String(valore), stack: '' }; }
  }
  return { messaggio: String(valore), stack: '' };
}

function leggiCoda() {
  try { return JSON.parse(localStorage.getItem(CHIAVE_CODA) || '[]') || []; } catch { return []; }
}

function scriviCoda(coda) {
  try {
    if (coda.length) localStorage.setItem(CHIAVE_CODA, JSON.stringify(coda.slice(-MAX_CODA)));
    else localStorage.removeItem(CHIAVE_CODA);
  } catch { /* spazio pieno: pazienza */ }
}

function eTabellaMancante(err) {
  return ['42P01', 'PGRST205', 'PGRST204'].includes(err?.code) || (/errori_app/.test(err?.message || '') && /does not exist|schema cache/i.test(err?.message || ''));
}

/** Registra un errore. `origine`: schermata | globale | promessa | console. Ritorna true se accodato. */
export function registraErrore(errore, { origine = 'globale', dettagli = '' } = {}) {
  if (dentro) return false;
  dentro = true;
  try {
    const { messaggio, stack } = testoDa(errore);
    if (!messaggio || RUMORE.some(re => re.test(messaggio))) return false;
    const impronta = messaggio; // stesso errore da più strade (es. console + schermata): una volta sola
    if (giaVisti.has(impronta) || inviati >= MAX_PER_SESSIONE) return false;
    giaVisti.add(impronta);
    inviati++;

    const voce = {
      creato_il: new Date().toISOString(),
      origine,
      messaggio: messaggio.slice(0, 1000),
      dettagli: [stack, dettagli].filter(Boolean).join('\n\n').slice(0, 6000) || null,
      pagina: typeof location !== 'undefined' ? `${location.pathname}${location.search}`.slice(0, 200) : null,
      versione: versioneApp(),
      dispositivo: descriviDispositivo()
    };
    scriviCoda([...leggiCoda(), voce]);
    programmaInvio();
    return true;
  } catch {
    return false;
  } finally {
    dentro = false;
  }
}

function programmaInvio(ritardo = 2000) {
  if (timerInvio) return;
  timerInvio = setTimeout(() => {
    timerInvio = null;
    inviaErroriInCoda();
  }, ritardo);
}

/** Invia la coda locale a Supabase. Silenziosa: in caso di problemi la coda resta per dopo. */
export async function inviaErroriInCoda() {
  const coda = leggiCoda();
  if (!coda.length || tabellaMancante) return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data?.session) return 0;
    const { error } = await supabase.from('errori_app').insert(coda);
    if (error) {
      if (eTabellaMancante(error)) tabellaMancante = true;
      return 0;
    }
    // Togli solo quelli inviati: nel frattempo potrebbero esserne arrivati altri
    const inviatiOra = new Set(coda.map(v => v.creato_il + v.messaggio));
    scriviCoda(leggiCoda().filter(v => !inviatiOra.has(v.creato_il + v.messaggio)));
    return coda.length;
  } catch {
    return 0;
  }
}

/** Da chiamare una volta all'avvio: ascolta gli errori non gestiti e gli errori scritti in console. */
export function avviaRegistroErrori() {
  if (typeof window === 'undefined' || window.__registroErroriAttivo) return;
  window.__registroErroriAttivo = true;

  window.addEventListener('error', e => {
    // Risorse non caricate (immagini, script) arrivano senza `error`: sono quasi sempre rete
    if (!e.error && !e.message) return;
    registraErrore(e.error || e.message, {
      origine: 'globale',
      dettagli: e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : ''
    });
  });
  window.addEventListener('unhandledrejection', e => registraErrore(e.reason ?? 'Promessa rifiutata senza motivo', { origine: 'promessa' }));

  // Gli errori già gestiti dall'app ma scritti con console.error (es. salvataggi non riusciti)
  const originale = console.error.bind(console);
  console.error = (...argomenti) => {
    originale(...argomenti);
    if (dentro) return;
    const errore = argomenti.find(a => a instanceof Error) || argomenti.find(a => a && typeof a === 'object' && a.message);
    const testo = argomenti.filter(a => typeof a === 'string').join(' ');
    // Gli avvisi di React in sviluppo non interessano
    if (!errore && (!testo || /^Warning:/.test(testo))) return;
    // Dopo un attimo: se lo stesso errore arriva anche dalla schermata rotta, vince quella (ha più dettagli)
    setTimeout(() => registraErrore(errore || testo, { origine: 'console', dettagli: errore && testo ? testo : '' }), 0);
  };

  window.addEventListener('online', () => programmaInvio(1000));
  programmaInvio(5000); // eventuali errori rimasti in coda dall'ultima volta
}

// ---------- lettura per la scheda Diagnostica ----------
export function erroriInCoda() {
  return leggiCoda().length;
}

/** Ultimi errori salvati (tutti i dispositivi). Ritorna { errori, tabellaMancante }. */
export async function leggiErrori(limite = 30) {
  const { data, error } = await supabase
    .from('errori_app')
    .select('id, creato_il, origine, messaggio, dettagli, pagina, versione, dispositivo')
    .order('creato_il', { ascending: false })
    .limit(limite);
  if (error) {
    if (eTabellaMancante(error)) return { errori: [], tabellaMancante: true };
    throw error;
  }
  return { errori: data || [], tabellaMancante: false };
}

export async function svuotaErrori() {
  // Supabase rifiuta i DELETE senza condizione: questa le include tutte (RLS limita ai propri)
  const { error } = await supabase.from('errori_app').delete().gte('creato_il', '1970-01-01');
  if (error) throw error;
  scriviCoda([]);
}

/** Testo semplice da copiare e incollare (es. a chi deve correggere il problema). */
export function erroriComeTesto(errori) {
  return errori.map(e => [
    `${new Date(e.creato_il).toLocaleString('it-IT')} · ${e.origine} · ${e.dispositivo || '?'} · versione ${e.versione || '?'}`,
    e.messaggio,
    e.pagina ? `Pagina: ${e.pagina}` : '',
    e.dettagli || ''
  ].filter(Boolean).join('\n')).join('\n\n---\n\n');
}
