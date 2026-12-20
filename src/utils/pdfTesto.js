// Testo di un PDF, letto nel browser con pdf.js (nessun invio a server).
// Caricato SOLO con import() dinamico quando l'utente importa un estratto conto: pdf.js (~400 KB + worker)
// non entra mai nell'avvio dell'app.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import urlWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/**
 * Righe di testo del PDF, ricostruite come in una stampa "a colonne": gli elementi con la stessa altezza
 * diventano una riga, da sinistra a destra, separati da due spazi se distanti.
 * @param {ArrayBuffer|Uint8Array} dati
 * @returns {Promise<string>}
 */
export async function testoDaPdf(dati, { worker = true } = {}) {
  if (worker) pdfjs.GlobalWorkerOptions.workerSrc = urlWorker;
  const doc = await pdfjs.getDocument({ data: dati instanceof Uint8Array ? dati : new Uint8Array(dati), isEvalSupported: false }).promise;
  try {
    return await righeDaDocumento(doc);
  } finally {
    doc.destroy();
  }
}

export async function righeDaDocumento(doc) {
  const pagine = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const { items } = await pagina.getTextContent();
    pagine.push(righeDaElementi(items));
    pagina.cleanup();
  }
  return pagine.join('\n');
}

/** Raggruppa gli elementi di testo per riga (tolleranza 2 punti) e li ordina da sinistra a destra. */
export function righeDaElementi(items) {
  const righe = [];
  for (const it of items) {
    const s = String(it.str || '');
    if (!s.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    let riga = righe.find(r => Math.abs(r.y - y) <= 2);
    if (!riga) { riga = { y, pezzi: [] }; righe.push(riga); }
    riga.pezzi.push({ x, s, fine: x + (it.width || 0) });
  }
  righe.sort((a, b) => b.y - a.y);
  return righe.map(r => {
    r.pezzi.sort((a, b) => a.x - b.x);
    let testo = '';
    let fine = null;
    for (const p of r.pezzi) {
      if (fine !== null) testo += p.x - fine > 3 ? '  ' : (testo.endsWith(' ') || p.s.startsWith(' ') ? '' : ' ');
      testo += p.s;
      fine = p.fine;
    }
    return testo.trim();
  }).join('\n');
}
