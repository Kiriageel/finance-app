// Caricamento diretto su Google Drive (usato soprattutto da PC, dove non esiste il "Condividi → Drive").
//
// Configurazione: variabile Vercel VITE_GOOGLE_CLIENT_ID (ID client OAuth "Applicazione web" di Google Cloud,
// con l'indirizzo dell'app tra le "Origini JavaScript autorizzate" e la Google Drive API abilitata).
// Permesso richiesto: drive.file → l'app vede SOLO i file e le cartelle che ha creato lei, nient'altro del tuo Drive.
// Il token resta in memoria (scade dopo ~1 ora): nessun dato di Google viene salvato sul dispositivo o sul server.

// try: fuori da Vite (banchi di prova in Node) import.meta.env non esiste
const CLIENT_ID = (() => { try { return import.meta.env.VITE_GOOGLE_CLIENT_ID || ''; } catch { return ''; } })();
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const NOME_CARTELLA = 'FinanceApp Backup';

let scriptGIS = null;
let tokenClient = null;
let token = null; // { valore, scade }

export function driveConfigurato() {
  return Boolean(CLIENT_ID);
}

function caricaGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!scriptGIS) {
    scriptGIS = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { scriptGIS = null; reject(new Error('Impossibile caricare il servizio di accesso Google (sei online?)')); };
      document.head.appendChild(s);
    });
  }
  return scriptGIS;
}

/** Precarica la libreria Google (da chiamare in anticipo: la richiesta del token deve partire dal tocco). */
export function preparaDrive() {
  if (driveConfigurato()) caricaGIS().catch(() => {});
}

function chiediToken() {
  if (token && token.scade > Date.now() + 60_000) return Promise.resolve(token.valore);
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('Servizio Google non ancora pronto: riprova tra un istante.'));
      return;
    }
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error) return reject(new Error(r.error === 'access_denied' ? 'Accesso a Google Drive non concesso.' : `Google: ${r.error_description || r.error}`));
        token = { valore: r.access_token, scade: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
        resolve(token.valore);
      },
      error_callback: (e) => reject(new Error(e?.type === 'popup_closed' ? 'annullato' : 'Finestra di accesso Google bloccata o chiusa.'))
    });
    // Primo utilizzo: consenso esplicito; poi Google risponde senza chiedere di nuovo
    tokenClient.requestAccessToken({ prompt: token ? '' : 'consent' });
  });
}

async function api(url, opzioni = {}, accessToken) {
  const r = await fetch(url, { ...opzioni, headers: { ...(opzioni.headers || {}), Authorization: `Bearer ${accessToken}` } });
  if (!r.ok) {
    if (r.status === 401) token = null;
    const corpo = await r.json().catch(() => ({}));
    throw new Error(`Google Drive: ${corpo.error?.message || `errore ${r.status}`}`);
  }
  return r.json();
}

async function idCartella(accessToken) {
  const q = encodeURIComponent(`name='${NOME_CARTELLA}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const { files = [] } = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`, {}, accessToken);
  if (files[0]) return files[0].id;
  const nuova = await api('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: NOME_CARTELLA, mimeType: 'application/vnd.google-apps.folder' })
  }, accessToken);
  return nuova.id;
}

/**
 * Carica il file nella cartella "FinanceApp Backup" del Drive dell'utente.
 * Va chiamata dal tocco/click (apre la finestra di Google al primo utilizzo).
 * @returns {Promise<{ link: string, cartella: string }>}
 */
export async function caricaSuDrive(nomeFile, contenuto) {
  if (!driveConfigurato()) throw new Error('Google Drive non configurato (manca VITE_GOOGLE_CLIENT_ID).');
  await caricaGIS();
  const accessToken = await chiediToken();
  const cartella = await idCartella(accessToken);
  const confine = 'finance' + Math.random().toString(36).slice(2);
  const corpo =
    `--${confine}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: nomeFile, parents: [cartella], mimeType: 'application/json' }) +
    `\r\n--${confine}\r\nContent-Type: application/json\r\n\r\n` +
    contenuto +
    `\r\n--${confine}--`;
  const file = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${confine}` },
    body: corpo
  }, accessToken);
  return { link: file.webViewLink, cartella: NOME_CARTELLA };
}
