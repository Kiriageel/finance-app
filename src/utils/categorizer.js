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
