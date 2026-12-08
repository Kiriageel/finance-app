// Report mensile: numeri calcolati in locale (sempre disponibili, anche offline e senza chiave Gemini)
// più un commento facoltativo di Gemini, generato solo su richiesta dell'utente e salvato per mese.
//
// Convenzioni come nel resto dell'app: le transazioni senza categoria (giroconti, versamenti obiettivo)
// non sono né entrate né uscite; i mesi si confrontano sul prefisso 'YYYY-MM' di t.data.

import { chiamaGeminiJSON } from './aiAdvisor';
import { analisiBollette, testoBollette } from './bollette';

const CHIAVE_REPORT = 'finance_app_report_mensili'; // { 'YYYY-MM': { data, impronta, commento } }
const CHIAVE_VISTO = 'finance_app_report_visto';     // ultimo mese di cui l'utente ha aperto il report

export function spostaMese(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Mese concluso più recente (il report del mese in corso sarebbe parziale). */
export function meseDaRiportare(oggi = new Date()) {
  return spostaMese(`${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`, -1);
}

export function nomeMese(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
}

function totaliMese(transazioni, ym) {
  let entrate = 0;
  let uscite = 0;
  const perCategoria = {};
  const movimenti = [];
  for (const t of transazioni) {
    if (!t.categoria_id || !t.data?.startsWith(ym)) continue;
    const imp = Number(t.importo) || 0;
    if (imp > 0) entrate += imp;
    else if (imp < 0) {
      uscite -= imp;
      perCategoria[t.categoria_id] = (perCategoria[t.categoria_id] || 0) - imp;
      movimenti.push(t);
    }
  }
  return { entrate, uscite, perCategoria, movimenti };
}

const arrotonda = v => Math.round(v * 100) / 100;

/**
 * Numeri del mese `ym`: entrate, uscite, risparmio, confronto con il mese prima e con la media dei
 * 3 mesi precedenti, categorie principali, spese più alte e budget superati.
 */
export function calcolaReportMensile({ transazioni = [], categorie = [], budget = {}, mese, bollette = [] }) {
  const nomiCat = new Map(categorie.map(c => [c.id, c.nome]));
  const corrente = totaliMese(transazioni, mese);
  const precedente = totaliMese(transazioni, spostaMese(mese, -1));
  const ultimi3 = [1, 2, 3].map(i => totaliMese(transazioni, spostaMese(mese, -i)));
  const mesiConDati = ultimi3.filter(m => m.entrate > 0 || m.uscite > 0);
  const mediaUscite3 = mesiConDati.length ? mesiConDati.reduce((t, m) => t + m.uscite, 0) / mesiConDati.length : null;

  const categorieTop = Object.entries(corrente.perCategoria)
    .map(([id, totale]) => {
      const prima = precedente.perCategoria[id] || 0;
      const medie = mesiConDati.length ? mesiConDati.reduce((t, m) => t + (m.perCategoria[id] || 0), 0) / mesiConDati.length : null;
      return {
        id,
        nome: nomiCat.get(id) || 'Senza nome',
        totale: arrotonda(totale),
        quota: corrente.uscite > 0 ? (totale / corrente.uscite) * 100 : 0,
        mesePrima: arrotonda(prima),
        media3: medie === null ? null : arrotonda(medie)
      };
    })
    .sort((a, b) => b.totale - a.totale);

  const speseMaggiori = [...corrente.movimenti]
    .sort((a, b) => Number(a.importo) - Number(b.importo))
    .slice(0, 5)
    .map(t => ({
      id: t.id,
      importo: arrotonda(-Number(t.importo)),
      data: t.data,
      categoria: nomiCat.get(t.categoria_id) || '',
      nota: t.nota || ''
    }));

  const budgetSuperati = Object.entries(budget || {})
    .filter(([id, limite]) => Number(limite) > 0 && (corrente.perCategoria[id] || 0) > Number(limite))
    .map(([id, limite]) => ({
      nome: nomiCat.get(id) || 'Categoria',
      limite: Number(limite),
      speso: arrotonda(corrente.perCategoria[id])
    }));

  const risparmio = corrente.entrate - corrente.uscite;
  return {
    mese,
    entrate: arrotonda(corrente.entrate),
    uscite: arrotonda(corrente.uscite),
    risparmio: arrotonda(risparmio),
    tassoRisparmio: corrente.entrate > 0 ? Math.round((risparmio / corrente.entrate) * 1000) / 10 : null,
    numeroMovimenti: corrente.movimenti.length,
    mesePrima: { entrate: arrotonda(precedente.entrate), uscite: arrotonda(precedente.uscite) },
    mediaUscite3: mediaUscite3 === null ? null : arrotonda(mediaUscite3),
    categorieTop,
    speseMaggiori,
    budgetSuperati,
    // Bollette lette dalle email (importi interi delle fatture, per mese di emissione)
    bollette: analisiBollette(bollette, { mese }),
    vuoto: corrente.entrate === 0 && corrente.uscite === 0
  };
}

/** Impronta dei numeri: se cambiano (es. movimento aggiunto dopo), il commento AI è da rigenerare. */
export function improntaReport(r) {
  return JSON.stringify([r.mese, Math.round(r.entrate), Math.round(r.uscite), r.numeroMovimenti, Math.round(r.bollette?.totale.ultimi12 || 0)]);
}

function leggiArchivio() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_REPORT) || '{}') || {};
  } catch {
    return {};
  }
}

export function leggiCommentoSalvato(mese) {
  return leggiArchivio()[mese] || null;
}

// ---------- promemoria in app (indipendente dalle notifiche push) ----------
export function reportDaVedere(oggi = new Date()) {
  const mese = meseDaRiportare(oggi);
  // Nei primi 10 giorni del mese, finché l'utente non l'ha aperto
  if (oggi.getDate() > 10) return null;
  return localStorage.getItem(CHIAVE_VISTO) === mese ? null : mese;
}

export function segnaReportVisto(mese) {
  if (mese === meseDaRiportare()) localStorage.setItem(CHIAVE_VISTO, mese);
}

/** Commento di Gemini sul report (solo su richiesta). Salvato per mese, ultimi 12. */
export async function generaCommentoReport(report) {
  const eur = v => `${Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const righeCat = report.categorieTop.slice(0, 8).map(c =>
    `- ${c.nome}: ${eur(c.totale)} (${c.quota.toFixed(0)}% delle uscite; mese prima ${eur(c.mesePrima)}${c.media3 !== null ? `; media 3 mesi ${eur(c.media3)}` : ''})`
  ).join('\n');
  const righeSpese = report.speseMaggiori.map(s => `- ${eur(s.importo)} ${s.categoria}${s.nota ? ` (${s.nota.slice(0, 60)})` : ''}`).join('\n');
  const righeBudget = report.budgetSuperati.map(b => `- ${b.nome}: speso ${eur(b.speso)} su ${eur(b.limite)}`).join('\n') || '- nessuno';
  const righeBollette = testoBollette(report.bollette, eur);
  const regolaBollette = righeBollette
    ? ' per le bollette tieni conto della stagionalità (il gas costa di più in inverno): confronta con lo stesso mese dell’anno prima e tra periodi di 12 mesi, mai con il mese precedente; per luce e gas di’ esplicitamente se la spesa è in aumento, in diminuzione o stabile usando l’andamento per periodi di 12 mesi (tutto lo storico disponibile), e cita le cifre; se un confronto non è disponibile dillo senza inventarlo;'
    : '';
  const sezioneBollette = righeBollette
    ? `\nBOLLETTE LUCE E GAS (fatture per mese di emissione; importi interi della casa):\n${righeBollette}\n`
    : '';

  const prompt = `Sei un consulente di finanza personale italiano, concreto e sintetico. Scrivi il commento al REPORT MENSILE di ${nomeMese(report.mese)}.

NUMERI DEL MESE (euro):
- Entrate ${eur(report.entrate)}, uscite ${eur(report.uscite)}, risparmio ${eur(report.risparmio)}${report.tassoRisparmio !== null ? ` (${report.tassoRisparmio}% delle entrate)` : ''}
- Mese precedente: entrate ${eur(report.mesePrima.entrate)}, uscite ${eur(report.mesePrima.uscite)}
- Media uscite dei 3 mesi precedenti: ${report.mediaUscite3 !== null ? eur(report.mediaUscite3) : 'non disponibile'}
- Movimenti di spesa: ${report.numeroMovimenti}

USCITE PER CATEGORIA:
${righeCat || '- nessuna'}

SPESE PIÙ ALTE:
${righeSpese || '- nessuna'}

BUDGET SUPERATI:
${righeBudget}
${sezioneBollette}
REGOLE: usa solo questi numeri, non inventarne altri;${regolaBollette} cita importi e categorie precise; niente consigli di investimento su singoli titoli; tono incoraggiante ma onesto; frasi brevi.

Rispondi SOLO con questo JSON:
{
  "titolo": "Frase di 4-8 parole che riassume il mese",
  "sintesi": "2-3 frasi sull'andamento del mese rispetto ai precedenti",
  "bene": ["1-3 cose andate bene"],
  "attenzione": ["1-3 punti di attenzione"],
  "consigli": ["2-3 azioni concrete per il mese prossimo"]
}`;

  const r = await chiamaGeminiJSON(prompt, undefined, { temperature: 0.4 });
  const lista = v => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 4) : []);
  const commento = {
    titolo: String(r.titolo || '').slice(0, 120),
    sintesi: String(r.sintesi || ''),
    bene: lista(r.bene),
    attenzione: lista(r.attenzione),
    consigli: lista(r.consigli)
  };
  const archivio = leggiArchivio();
  archivio[report.mese] = { data: new Date().toISOString(), impronta: improntaReport(report), commento };
  const mesi = Object.keys(archivio).sort().slice(-12);
  localStorage.setItem(CHIAVE_REPORT, JSON.stringify(Object.fromEntries(mesi.map(m => [m, archivio[m]]))));
  return archivio[report.mese];
}

/**
 * Andamento degli ultimi `mesi` mesi fino a `fino` compreso: entrate, uscite, risparmio e tasso.
 * I mesi iniziali senza alcun movimento vengono tolti (storico più corto di 12 mesi).
 */
export function serieRisparmio({ transazioni = [], fino, mesi = 12 }) {
  const elenco = Array.from({ length: mesi }, (_, i) => spostaMese(fino, i - mesi + 1));
  const indice = new Map(elenco.map((m, i) => [m, i]));
  const serie = elenco.map(mese => ({ mese, entrate: 0, uscite: 0 }));
  for (const t of transazioni) {
    if (!t.categoria_id || !t.data) continue;
    const i = indice.get(t.data.slice(0, 7));
    if (i === undefined) continue;
    const imp = Number(t.importo) || 0;
    if (imp > 0) serie[i].entrate += imp;
    else serie[i].uscite -= imp;
  }
  const primo = serie.findIndex(m => m.entrate > 0 || m.uscite > 0);
  return (primo < 0 ? [] : serie.slice(primo)).map(m => ({
    mese: m.mese,
    entrate: arrotonda(m.entrate),
    uscite: arrotonda(m.uscite),
    risparmio: arrotonda(m.entrate - m.uscite),
    tasso: m.entrate > 0 ? Math.round(((m.entrate - m.uscite) / m.entrate) * 1000) / 10 : null
  }));
}
