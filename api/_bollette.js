// Riconoscimento delle email delle bollette (logica pura, testata in test-bollette.mjs).
// Oggi: Illumia ("Fattura GAS Nr. … del gg/mm/aaaa", "Totale da pagare: EURO 26,42", "Scadenza: 30/11/2026").
// Un nuovo fornitore = un nuovo oggetto in FORNITORI. Se il testo non torna (formato cambiato) la bolletta
// viene SCARTATA con un motivo: mai registrare una cifra indovinata.

const FORNITORI = [
  {
    id: 'illumia',
    nome: 'Illumia',
    riconosci: ({ mittente = '', oggetto = '', testo = '' }) =>
      /illumia\.it/i.test(mittente) || (/illumia/i.test(testo) && /fattura/i.test(oggetto)),
    estrai(testo, oggetto) {
      const numero = (testo.match(/Fattura\s+(?:n\.?|nr\.?|numero)\s*([A-Z0-9/-]{4,})/i) || oggetto.match(/Nr\.?\s*([A-Z0-9/-]{4,})/i) || [])[1] || null;
      const emissione = (testo.match(/Fattura\s+(?:n\.?|nr\.?)\s*[A-Z0-9/-]+\s+del\s+(\d{1,2}\/\d{1,2}\/\d{4})/i)
        || oggetto.match(/del\s+(\d{1,2}\/\d{1,2}\/\d{4})/i) || [])[1] || null;
      const fornituraTesto = (testo.match(/Fornitura:\s*([^\n\r]+?)(?:\s{2,}|\s*Totale|\s*$|\n|\r)/i) || [])[1] || '';
      const importo = (testo.match(/Totale\s+da\s+pagare:\s*(?:EURO|EUR|€)?\s*(-?[\d.]+,\d{2}|-?\d+(?:\.\d{2})?)/i) || [])[1] || null;
      const scadenza = (testo.match(/Scadenza:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i) || [])[1] || null;
      return {
        numero,
        emissione,
        fornitura: tipoFornitura(`${fornituraTesto} ${oggetto}`),
        importo,
        scadenza,
        domiciliata: /domiciliazione\s+bancaria|addebito\s+(?:diretto|SDD|in\s+conto)|\bRID\b/i.test(testo)
      };
    }
  }
];

/** 'gas' | 'luce' | 'acqua' | 'altro' dal testo della fornitura o dall'oggetto. */
export function tipoFornitura(testo = '') {
  if (/\bgas\b/i.test(testo)) return 'gas';
  if (/luce|energia\s+elettrica|elettric/i.test(testo)) return 'luce';
  if (/acqua|idric/i.test(testo)) return 'acqua';
  return 'altro';
}

/** "1.234,56" → 1234.56 ; "26,42" → 26.42 ; "26.42" → 26.42 */
export function importoItaliano(s) {
  if (s == null) return null;
  const t = String(s).trim();
  const n = /,\d{2}$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** "30/11/2026" → "2026-11-30" (null se la data non esiste) */
export function dataItaliana(s) {
  const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [g, me, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, me - 1, g));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== me - 1 || d.getUTCDate() !== g) return null;
  return `${a}-${String(me).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
}

/** Testo leggibile anche se arriva l'HTML: via i tag, entità comuni, spazi compattati (a capo conservati). */
export function testoPulito(testo = '') {
  return String(testo)
    .replace(/<(br|\/p|\/div|\/tr|\/li)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&euro;/gi, '€').replace(/&amp;/gi, '&')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Riconosce una email di bolletta.
 * @param {{ id?: string, mittente?: string, oggetto?: string, testo?: string }} email
 * @returns {{ ok: true, bolletta: object } | { ok: false, motivo: string }}
 */
export function leggiBolletta(email = {}) {
  const testo = testoPulito(email.testo || '');
  const oggetto = String(email.oggetto || '');
  const fornitore = FORNITORI.find(f => f.riconosci({ ...email, testo }));
  if (!fornitore) return { ok: false, motivo: 'fornitore non riconosciuto' };
  if (/nota\s+di\s+credito/i.test(oggetto) || /nota\s+di\s+credito\s+n|importo\s+a\s+(?:tuo\s+)?credito|totale\s+a\s+credito/i.test(testo)) {
    return { ok: false, motivo: 'nota di credito: da registrare a mano' };
  }

  const e = fornitore.estrai(testo, oggetto);
  const importo = importoItaliano(e.importo);
  const scadenza = dataItaliana(e.scadenza);
  if (!(importo > 0)) return { ok: false, motivo: 'importo non trovato (formato email cambiato?)' };
  if (importo > 5000) return { ok: false, motivo: `importo sospetto (${importo} €): da controllare a mano` };
  if (!scadenza) return { ok: false, motivo: 'scadenza non trovata (formato email cambiato?)' };

  const chiave = e.numero || email.id;
  if (!chiave) return { ok: false, motivo: 'numero fattura mancante' };
  return {
    ok: true,
    bolletta: {
      id: `${fornitore.id}-${chiave}`,
      fornitore: fornitore.nome,
      fornitura: e.fornitura,
      numero: e.numero,
      data_emissione: dataItaliana(e.emissione),
      importo,
      scadenza,
      domiciliata: e.domiciliata
    }
  };
}
