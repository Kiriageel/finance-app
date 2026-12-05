// Motore di categorizzazione semantica ad alte prestazioni per import bancari e Revolut

// Le parole chiave devono comparire come parola intera (o inizio parola):
// senza confini "bar" catturava "barbiere", "tim" → "timberland", "ip" → "shipping", "eni" → "venice".
function parole(...termini) {
  return new RegExp(`(?:^|[^a-z0-9])(?:${termini.join('|')})(?![a-z])`, 'i');
}

const REGOLE_CATEGORIE = [
  {
    targetNames: ['spesa', 'alimentari', 'supermercato', 'cibo'],
    pattern: parole('esselunga', 'conad', 'coop', 'ipercoop', 'carrefour', 'lidl', 'pam', 'penny', 'aldi', 'despar', 'tigros', 'eurospin', 'crai', 'iper', 'ristorante', 'pizzeria', 'mcdonald\'?s?', 'burger king', 'kfc', 'poke', 'trattoria', 'bar', 'pasticceria', 'caff[eè]')
  },
  {
    targetNames: ['trasporti', 'carburante', 'auto', 'veicoli', 'viaggi'],
    pattern: parole('eni', 'enilive', 'q8', 'ip', 'tamoil', 'esso', 'distributore', 'autostrade', 'telepass', 'tangenziale', 'trenitalia', 'italo', 'atm', 'atac', 'ryanair', 'easyjet', 'uber', 'taxi', 'parcheggio', 'garage')
  },
  {
    targetNames: ['shopping', 'acquisti', 'abbigliamento', 'casa'],
    pattern: parole('amazon', 'amzn', 'zalando', 'shein', 'zara', 'h&m', 'ikea', 'leroy merlin', 'brico', 'mediaworld', 'unieuro', 'apple store', 'decathlon')
  },
  {
    targetNames: ['abbonamenti', 'servizi', 'svago', 'intrattenimento'],
    pattern: parole('netflix', 'spotify', 'disney', 'prime video', 'youtube', 'dazn', 'playstation', 'xbox', 'nintendo', 'steam', 'audible', 'chatgpt', 'openai')
  },
  {
    targetNames: ['utenze', 'bollette', 'telefonia'],
    pattern: parole('iliad', 'vodafone', 'tim', 'wind', 'windtre', 'fastweb', 'enel', 'eni plenitude', 'plenitude', 'a2a', 'acea', 'iren', 'hera', 'servizio elettrico', 'luce', 'gas', 'acquedotto')
  },
  {
    targetNames: ['salute', 'farmacia', 'medico', 'benessere'],
    pattern: parole('farmacia', 'parafarmacia', 'dottore', 'ospedale', 'asl', 'dentista', 'ottico', 'sanitari[ao]', 'policlinico')
  },
  {
    targetNames: ['stipendio', 'entrate', 'lavoro', 'reddito'],
    pattern: parole('stipendio', 'emolumenti', 'retribuzione', 'bonifico da', 'accredito bonifico', 'fattura')
  }
];

export function autoCategorizeTransaction(description = '', categorie = []) {
  if (!description || !categorie || categorie.length === 0) return null;
  const desc = description.toLowerCase();

  for (const regola of REGOLE_CATEGORIE) {
    if (regola.pattern.test(desc)) {
      // Trova la categoria corrispondente esistente nel DB dell'utente
      const catMatch = categorie.find(c => {
        const nome = c.nome.toLowerCase();
        return regola.targetNames.some(t => nome.includes(t) || t.includes(nome));
      });
      if (catMatch) return catMatch;
    }
  }

  // Fallback: match diretto sul nome della categoria
  for (const c of categorie) {
    const nome = c.nome.toLowerCase();
    if (nome.length > 3 && desc.includes(nome)) {
      return c;
    }
  }

  return null;
}

// ---------- Suggeritore che impara dallo storico ----------
// Le note delle transazioni passate insegnano quale categoria usi per quale esercente:
// "Esselunga" → la categoria che hai scelto le ultime volte per Esselunga. Se lo storico non sa
// nulla, si ricade sulle regole fisse sopra. Tutto in locale, nessun dato esce dal dispositivo.

// Parole delle descrizioni bancarie che non dicono nulla sulla categoria
const PAROLE_VUOTE = new Set([
  'pagamento', 'pagam', 'pos', 'carta', 'card', 'debit', 'debito', 'credito', 'bonifico', 'sepa', 'sdd',
  'addebito', 'accredito', 'diretto', 'presso', 'operazione', 'op', 'del', 'della', 'delle', 'dei', 'per',
  'con', 'nel', 'alla', 'allo', 'agli', 'the', 'and', 'eur', 'euro', 'usd', 'gbp', 'srl', 'spa', 'snc',
  'italia', 'italy', 'via', 'data', 'ora', 'n', 'nr', 'num', 'rif', 'ref', 'contactless', 'apple', 'pay',
  'google', 'paypal', 'www', 'com', 'it', 'acquisto', 'mastercard', 'visa', 'maestro', 'bancomat'
]);

export function normalizzaDescrizione(testo = '') {
  return String(testo)
    .toLowerCase()
    .replace(/^\[[^\]]*\]\s*/, '')                // "[12.00 USD] …" (valuta estera)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim();
}

function paroleChiave(testo) {
  return normalizzaDescrizione(testo)
    .split(' ')
    .filter(p => p.length >= 3 && !PAROLE_VUOTE.has(p) && !/\d/.test(p));
}

const GIORNO = 86400000;
const MEZZA_VITA = 180 * GIORNO; // una scelta di sei mesi fa pesa la metà di una di oggi

/**
 * Prepara il suggeritore dalle transazioni categorizzate (una volta, poi ogni chiamata è veloce).
 * Ritorna `suggerisci(testo, { entrata })` → `{ categoria, origine: 'storico' | 'regole', confidenza }` o null.
 * `entrata` (true/false) limita alle categorie di quel segno; omesso = qualsiasi categoria.
 */
export function creaSuggeritore(transazioni = [], categorie = [], adesso = Date.now()) {
  const perId = new Map(categorie.map(c => [c.id, c]));
  const frasi = new Map();  // descrizione normalizzata → Map(categoria → peso)
  const parole = new Map(); // parola → Map(categoria → peso)

  const aggiungi = (indice, chiave, catId, peso) => {
    let m = indice.get(chiave);
    if (!m) indice.set(chiave, (m = new Map()));
    m.set(catId, (m.get(catId) || 0) + peso);
  };

  for (const t of transazioni) {
    if (!t.categoria_id || !t.nota || !perId.has(t.categoria_id)) continue;
    const eta = Math.max(0, adesso - (Date.parse(t.data) || adesso));
    const peso = Math.pow(0.5, eta / MEZZA_VITA);
    const frase = normalizzaDescrizione(t.nota);
    if (frase) aggiungi(frasi, frase, t.categoria_id, peso);
    for (const p of new Set(paroleChiave(t.nota))) aggiungi(parole, p, t.categoria_id, peso);
  }

  const elencoParole = [...parole.keys()];

  return function suggerisci(testo, { entrata } = {}) {
    if (!testo || !String(testo).trim()) return null;
    const ammessa = id => {
      const c = perId.get(id);
      return c && (entrata === undefined || !!c.is_entrata === !!entrata);
    };
    const punteggi = new Map();
    const somma = (distribuzione, fattore) => {
      let totale = 0;
      for (const [id, p] of distribuzione) if (ammessa(id)) totale += p;
      if (!totale) return;
      for (const [id, p] of distribuzione) {
        if (ammessa(id)) punteggi.set(id, (punteggi.get(id) || 0) + (p / totale) * fattore);
      }
    };

    // 1. Stessa descrizione già vista: è il segnale più forte
    const frase = frasi.get(normalizzaDescrizione(testo));
    if (frase) somma(frase, 3);

    // 2. Parole in comune; l'ultima può essere ancora a metà ("essel" → "esselunga")
    const chiavi = paroleChiave(testo);
    chiavi.forEach((p, i) => {
      if (parole.has(p)) {
        const d = parole.get(p);
        let peso = 0;
        for (const v of d.values()) peso += v;
        somma(d, Math.log2(1 + peso));
      } else if (i === chiavi.length - 1 && p.length >= 3) {
        const unione = new Map();
        for (const parola of elencoParole) {
          if (!parola.startsWith(p)) continue;
          for (const [id, v] of parole.get(parola)) unione.set(id, (unione.get(id) || 0) + v);
        }
        if (unione.size) somma(unione, 0.8);
      }
    });

    if (punteggi.size) {
      let migliore = null;
      let totale = 0;
      for (const [id, s] of punteggi) {
        totale += s;
        if (!migliore || s > migliore.s) migliore = { id, s };
      }
      const confidenza = migliore.s / totale;
      // Serve un segnale netto: con parole ambigue (es. il nome di una città) meglio non suggerire
      if (confidenza >= 0.55 && migliore.s >= 0.5) {
        return { categoria: perId.get(migliore.id), origine: 'storico', confidenza: Math.round(confidenza * 100) / 100 };
      }
    }

    const candidate = entrata === undefined ? categorie : categorie.filter(c => !!c.is_entrata === !!entrata);
    const daRegole = autoCategorizeTransaction(String(testo), candidate);
    return daRegole ? { categoria: daRegole, origine: 'regole', confidenza: 0.5 } : null;
  };
}
