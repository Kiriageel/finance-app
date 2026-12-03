// Motore di categorizzazione semantica ad alte prestazioni per import bancari e Revolut

const REGOLE_CATEGORIE = [
  {
    targetNames: ['spesa', 'alimentari', 'supermercato', 'cibo'],
    pattern: /esselunga|conad|coop|carrefour|lidl|pam|penny|aldi|despar|tigros|eurospin|crai|iper|ristorante|pizzeria|mcdonald|burger king|kfc|poke|trattoria|bar|pasticceria|caff[eè]/i
  },
  {
    targetNames: ['trasporti', 'carburante', 'auto', 'veicoli', 'viaggi'],
    pattern: /eni|q8|ip|tamoil|esso|distributore|autostrade|telepass|tangenziale|trenitalia|italo|atm|atac|ryanair|easyjet|uber|taxi|parcheggio|garage/i
  },
  {
    targetNames: ['shopping', 'acquisti', 'abbigliamento', 'casa'],
    pattern: /amazon|amzn|zalando|shein|zara|h&m|ikea|leroy merlin|brico|mediaworld|unieuro|apple store|decathlon|asin/i
  },
  {
    targetNames: ['abbonamenti', 'servizi', 'svago', 'intrattenimento'],
    pattern: /netflix|spotify|disney|prime video|youtube|dazn|playstation|xbox|nintendo|steam|audible|chatgpt|openai/i
  },
  {
    targetNames: ['utenze', 'bollette', 'telefonia'],
    pattern: /iliad|vodafone|tim|wind|fastweb|enel|eni plenitude|a2a|acea|iren|hera|servizio elettrico|luce|gas|acquedotto/i
  },
  {
    targetNames: ['salute', 'farmacia', 'medico', 'benessere'],
    pattern: /farmacia|parafarmacia|dottore|ospedale|asl|dentista|ottico|sanitari[ao]|policlinico/i
  },
  {
    targetNames: ['stipendio', 'entrate', 'lavoro', 'reddito'],
    pattern: /stipendio|emolumenti|retribuzione|bonifico da|accredito bonifico|fattura/i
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
