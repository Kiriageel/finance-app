// "Me lo posso permettere?" (Conti → Saldi): cosa succede al saldo previsto con una spesa in più.
// Puro e testato: test-acquisto-auto.mjs. Usa la serie giornaliera di prevediSaldo, non scrive nulla.

export const MAX_ATTESA = 180; // giorni: oltre, la previsione non è più credibile
const DOPO = 60; // giorni osservati dopo la spesa (due mesi: almeno uno stipendio e un giro di addebiti)
export const GIORNI_SERIE = MAX_ATTESA + DOPO;

/** Importo in euro scritto a mano: "1.200", "1.200,50" e "1200.5" sono tutti validi. NaN se non è un numero. */
export function leggiEuro(testo) {
  const s = String(testo ?? '').replace(/[\s€]/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return NaN;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
}

function minimoDopo(serie, da) {
  let giorno = da;
  for (let g = da; g <= Math.min(da + DOPO, serie.length - 1); g++) if (serie[g] < serie[giorno]) giorno = g;
  return { giorno, valore: serie[giorno] };
}

/**
 * @param serie      saldo previsto giorno per giorno (serie[0] = oggi), lungo GIORNI_SERIE
 * @param tra        giorni da oggi alla spesa
 * @param cuscinetto soldi da non toccare
 * @returns esito 'si' | 'stretto' (sotto il cuscinetto) | 'no' (saldo negativo), saldo minimo nei due mesi dopo,
 *          giaSotto (sotto il cuscinetto anche senza la spesa), quando = primo giorno in cui il cuscinetto regge (o null)
 */
export function valutaAcquisto({ serie, importo, tra = 0, cuscinetto = 0 }) {
  if (!serie?.length || !(importo > 0)) return null;
  const da = Math.min(Math.max(0, Math.round(tra)), MAX_ATTESA, serie.length - 1);
  const senza = minimoDopo(serie, da);
  const minimo = Math.round((senza.valore - importo) * 100) / 100;
  const esito = minimo < 0 ? 'no' : minimo < cuscinetto ? 'stretto' : 'si';
  let quando = null;
  if (esito !== 'si') {
    for (let g = da + 1; g <= MAX_ATTESA && g + DOPO < serie.length; g++) {
      if (minimoDopo(serie, g).valore - importo >= cuscinetto) { quando = g; break; }
    }
  }
  return { esito, minimo, giornoMinimo: senza.giorno, senzaSpesa: senza.valore, giaSotto: senza.valore < cuscinetto, quando };
}
