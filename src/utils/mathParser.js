// Parser matematico leggero e sicuro per calcoli inline (senza eval)
export function evaluateSimpleMath(expr = '') {
  if (!expr) return null;
  // Sostituisci virgola con punto
  const cleaned = expr.trim().replace(/,/g, '.');

  // Se contiene solo un numero valido
  if (!/[+\-*\/]/.test(cleaned)) {
    const n = parseFloat(cleaned);
    return isNaN(n) ? null : n;
  }

  // Tokenizzazione sicura per numeri e operatori +, -, *, /
  const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*\/]/g);
  if (!tokens || tokens.length < 3) return null;

  try {
    // Prima passata: moltiplicazioni e divisioni
    const pass1 = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === '*' || tok === '/') {
        const prev = pass1.pop();
        const next = parseFloat(tokens[++i]);
        if (isNaN(prev) || isNaN(next)) return null;
        if (tok === '/' && next === 0) return null;
        pass1.push(tok === '*' ? prev * next : prev / next);
      } else if (!isNaN(parseFloat(tok))) {
        pass1.push(parseFloat(tok));
      } else {
        pass1.push(tok);
      }
    }

    // Seconda passata: addizioni e sottrazioni
    let result = pass1[0];
    for (let i = 1; i < pass1.length; i += 2) {
      const op = pass1[i];
      const next = pass1[i + 1];
      if (isNaN(next)) return null;
      if (op === '+') result += next;
      else if (op === '-') result -= next;
    }

    return isNaN(result) ? null : Math.round(result * 100) / 100;
  } catch {
    return null;
  }
}

// Tassi di cambio fissi/offline con supporto standard
export const TASSI_VALUTE = {
  EUR: { simbolo: '€', tasso: 1.0, nome: 'Euro' },
  USD: { simbolo: '$', tasso: 1.08, nome: 'Dollaro USA' },
  GBP: { simbolo: '£', tasso: 0.85, nome: 'Sterlina UK' },
  CHF: { simbolo: 'Fr', tasso: 0.94, nome: 'Franco Svizzero' },
  JPY: { simbolo: '¥', tasso: 165.0, nome: 'Yen Giapponese' }
};
