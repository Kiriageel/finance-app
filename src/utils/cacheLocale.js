// Copia locale (IndexedDB) dell'ultimo stato caricato da Supabase.
// Serve a: 1) mostrare subito i dati all'apertura (poi si aggiorna in background);
//          2) consultare l'app senza rete.
// IndexedDB e non localStorage: con migliaia di transazioni si superano facilmente i 5 MB.
// Tutto è "best effort": se IndexedDB non è disponibile l'app funziona come prima.

const DB_NAME = 'finance_app';
const STORE = 'snapshot';
const VERSIONE_FORMATO = 1;

function apriDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB non disponibile'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function conStore(modo, fn) {
  const db = await apriDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, modo);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Salva lo stato dell'utente. */
export async function salvaSnapshot(userId, dati) {
  if (!userId) return;
  try {
    await conStore('readwrite', s => s.put({ v: VERSIONE_FORMATO, salvatoIl: Date.now(), dati }, userId));
  } catch (err) {
    console.warn('[cache] salvataggio non riuscito', err);
  }
}

/** Legge lo stato salvato per l'utente (null se assente o di un formato vecchio). */
export async function leggiSnapshot(userId) {
  if (!userId) return null;
  try {
    const rec = await conStore('readonly', s => s.get(userId));
    return rec && rec.v === VERSIONE_FORMATO ? rec : null;
  } catch {
    return null;
  }
}

/** Cancella tutte le copie locali (logout). */
export async function cancellaSnapshot() {
  try {
    await conStore('readwrite', s => s.clear());
  } catch {
    /* niente da fare */
  }
}
