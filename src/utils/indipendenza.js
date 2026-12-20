// Indipendenza finanziaria: "a questo ritmo, quando il patrimonio basterebbe a coprire le spese?".
// Logica pura (testata in test-indipendenza.mjs). Tutto in "euro di oggi": rendimento REALE (già al netto
// dell'inflazione), spese e risparmio costanti in potere d'acquisto.
//
// Regola del prelievo: con un patrimonio investito si può prelevare circa il 4% l'anno (regola del 25×).
// Obiettivo = spese annue / tasso di prelievo. Quando finisce il mutuo le spese scendono della rata
// (e il risparmio sale della stessa cifra): l'obiettivo si abbassa.

export const PRELIEVO_PREDEFINITO = 4; // % annua
export const RENDIMENTO_REALE_PREDEFINITO = 3; // % annua oltre l'inflazione
const ANNI_MAX = 60;

const arrot = (n) => Math.round(n);
const RE_INVESTIMENTO = /invest|etf|\bpac\b|risparm|fondo pensione/i;
const RE_MUTUO = /mutuo/i;

/**
 * Entrate e spese degli ultimi 12 mesi completi (dalle transazioni "solo la tua quota").
 * Escluse: giroconti e versamenti senza categoria, le categorie di investimento (sono risparmio, non spese).
 * @returns {{ entrate, spese, mutuo, risparmio, mesi }} importi annui; mesi = mesi con movimenti
 */
export function flussoAnnuo(transazioni = [], categorie = [], oggi = new Date()) {
  const fine = new Date(oggi.getFullYear(), oggi.getMonth(), 1); // inizio del mese corrente (escluso)
  const inizio = new Date(fine.getFullYear() - 1, fine.getMonth(), 1);
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const da = ym(inizio);
  const a = ym(fine);
  const nomeCat = new Map(categorie.map(c => [c.id, String(c.nome || '')]));
  let entrate = 0;
  let spese = 0;
  let mutuo = 0;
  const mesi = new Set();
  for (const tx of transazioni) {
    if (!tx.categoria_id || !tx.data) continue;
    const m = tx.data.slice(0, 7);
    if (m < da || m >= a) continue;
    const imp = Number(tx.importo) || 0;
    const nome = nomeCat.get(tx.categoria_id) || '';
    if (RE_INVESTIMENTO.test(nome)) continue;
    mesi.add(m);
    if (imp > 0) entrate += imp;
    else {
      spese += -imp;
      if (RE_MUTUO.test(nome)) mutuo += -imp;
    }
  }
  return { entrate: arrot(entrate), spese: arrot(spese), mutuo: arrot(mutuo), risparmio: arrot(entrate - spese), mesi: mesi.size };
}

/** Anno in cui finisce il mutuo (stipula + durata), o null. */
export function annoFineMutuo(config = {}) {
  const d = new Date(config.dataStipula);
  const durata = parseFloat(String(config.durataAnni ?? '').replace(',', '.'));
  if (isNaN(d) || !(durata > 0)) return null;
  return d.getFullYear() + Math.round(durata);
}

/**
 * Simulazione anno per anno.
 * @param {object} p
 * @param {number} p.patrimonio      patrimonio di partenza che puoi usare (liquidità + investimenti)
 * @param {number} p.spese           spese annue attuali (mutuo compreso)
 * @param {number} p.risparmio       risparmio annuo attuale (entrate − spese)
 * @param {number} [p.mutuo]         parte delle spese annue dovuta al mutuo
 * @param {number|null} [p.fineMutuo] anno di fine del mutuo
 * @param {number} [p.rendimento]    rendimento reale % annuo
 * @param {number} [p.prelievo]      tasso di prelievo % annuo
 * @param {number} [p.extraMensile]  risparmio in più al mese (scenario)
 * @param {number} [p.taglioSpese]   % di spese in meno (scenario: abbassa l'obiettivo e alza il risparmio)
 * @param {number} p.annoInizio
 * @returns {{ anno|null, anni|null, obiettivoOggi, avanzamento, serie: [{anno, patrimonio, obiettivo}] }}
 */
export function simulaIndipendenza(p) {
  const r = (p.rendimento ?? RENDIMENTO_REALE_PREDEFINITO) / 100;
  const prelievo = (p.prelievo ?? PRELIEVO_PREDEFINITO) / 100;
  const taglio = Math.min(90, Math.max(0, p.taglioSpese || 0)) / 100;
  const mutuo = Math.max(0, p.mutuo || 0);
  const speseNonMutuo = Math.max(0, p.spese - mutuo);
  const risparmioTaglio = speseNonMutuo * taglio;
  const extra = (p.extraMensile || 0) * 12;

  const speseAnno = (anno) => speseNonMutuo * (1 - taglio) + (p.fineMutuo && anno >= p.fineMutuo ? 0 : mutuo);
  const risparmioAnno = (anno) => p.risparmio + risparmioTaglio + extra + (p.fineMutuo && anno >= p.fineMutuo ? mutuo : 0);
  const obiettivo = (anno) => speseAnno(anno) / prelievo;

  let patrimonio = Math.max(0, p.patrimonio || 0);
  const serie = [{ anno: p.annoInizio, patrimonio: arrot(patrimonio), obiettivo: arrot(obiettivo(p.annoInizio)) }];
  let raggiunto = patrimonio >= obiettivo(p.annoInizio) && obiettivo(p.annoInizio) > 0 ? p.annoInizio : null;
  for (let k = 1; k <= ANNI_MAX && raggiunto === null; k++) {
    const anno = p.annoInizio + k;
    patrimonio = patrimonio * (1 + r) + risparmioAnno(anno);
    serie.push({ anno, patrimonio: arrot(Math.max(0, patrimonio)), obiettivo: arrot(obiettivo(anno)) });
    if (patrimonio >= obiettivo(anno)) raggiunto = anno;
    if (patrimonio < 0 && risparmioAnno(anno) <= 0) break;
  }
  const obiettivoOggi = obiettivo(p.annoInizio);
  return {
    anno: raggiunto,
    anni: raggiunto === null ? null : raggiunto - p.annoInizio,
    obiettivoOggi: arrot(obiettivoOggi),
    obiettivoDopoMutuo: p.fineMutuo && mutuo > 0 ? arrot(obiettivo(p.fineMutuo)) : null,
    avanzamento: obiettivoOggi > 0 ? Math.min(100, Math.round((p.patrimonio || 0) / obiettivoOggi * 1000) / 10) : 0,
    serie
  };
}

/** Effetto degli scenari "e se…?" rispetto alla base: anni guadagnati (positivo = prima). */
export function scenari(base, ipotesi) {
  const b = simulaIndipendenza(base);
  return ipotesi.map(h => {
    const s = simulaIndipendenza({ ...base, ...h.modifica });
    const anniGuadagnati = b.anno !== null && s.anno !== null ? b.anno - s.anno : null;
    return { ...h, anno: s.anno, anniGuadagnati };
  });
}
