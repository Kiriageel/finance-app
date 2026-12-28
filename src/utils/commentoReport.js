// Commento di Gemini ai report: parti comuni al mensile e all'annuale, più il prompt del riepilogo annuale.
// Sempre su richiesta dell'utente; i numeri li calcola l'app, Gemini li commenta soltanto.
import { chiamaGeminiJSON } from './aiAdvisor';

const CHIAVE_ANNUALI = 'finance_app_report_annuali'; // { 'AAAA': { data, impronta, commento } }

/** Risposta di Gemini → commento con struttura certa. Una risposta senza contenuto è un errore, non un riquadro vuoto. */
export function normalizzaCommento(r) {
  const lista = v => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 4) : []);
  const commento = {
    titolo: String(r?.titolo || '').slice(0, 120),
    sintesi: String(r?.sintesi || ''),
    bene: lista(r?.bene),
    attenzione: lista(r?.attenzione),
    consigli: lista(r?.consigli)
  };
  if (!commento.sintesi && !commento.bene.length && !commento.attenzione.length && !commento.consigli.length) {
    throw new Error('Gemini ha risposto senza un commento: riprova.');
  }
  return commento;
}

/**
 * Quando il commento è da rifare. Anno concluso: se cambiano i totali. Anno in corso: al cambio di mese,
 * altrimenti ogni nuovo movimento lo farebbe risultare superato.
 */
export function improntaAnnuale(r) {
  return JSON.stringify(r.inCorso ? [r.anno, r.fine.slice(0, 7)] : [r.anno, Math.round(r.entrate), Math.round(r.uscite)]);
}

function leggiArchivio() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_ANNUALI) || '{}') || {};
  } catch {
    return {};
  }
}

export function leggiCommentoAnnuale(anno) {
  return leggiArchivio()[anno] || null;
}

export function costruisciPromptAnnuale(r) {
  const eur = v => `${Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const mese = ym => new Date(`${ym}-15T12:00:00`).toLocaleDateString('it-IT', { month: 'long' });
  const elenco = righe => righe.join('\n') || '- nessuna';
  const periodo = r.inCorso ? `dal 1° gennaio al ${r.fine.slice(8)}/${r.fine.slice(5, 7)}/${r.anno} (anno ancora in corso)` : `anno ${r.anno} intero`;
  const confronto = r.annoPrima
    ? `- ${r.inCorso ? `Stesso periodo del ${r.anno - 1}` : `Anno ${r.anno - 1}`}: entrate ${eur(r.annoPrima.entrate)}, uscite ${eur(r.annoPrima.uscite)}, risparmio ${eur(r.annoPrima.risparmio)}, interessi ${eur(r.annoPrima.interessi)}`
    : `- Confronto con il ${r.anno - 1}: non disponibile, non parlarne`;

  return `Sei un consulente di finanza personale italiano, concreto e sintetico. Scrivi il commento al RIEPILOGO DELL'ANNO ${r.anno}.

PERIODO: ${periodo}${r.parzialeDa ? `; i dati registrati partono da ${mese(r.parzialeDa)}, i mesi precedenti mancano` : ''}

NUMERI (euro):
- Entrate ${eur(r.entrate)}, uscite ${eur(r.uscite)}, risparmio ${eur(r.risparmio)}${r.tassoRisparmio !== null ? ` (${r.tassoRisparmio}% delle entrate)` : ''}
- Interessi ricevuti dai conti (già compresi nelle entrate): ${eur(r.interessi)}
${confronto}
- Patrimonio: ${r.patrimonio ? `da ${eur(r.patrimonio.inizio)} a ${eur(r.patrimonio.fine)}, variazione ${eur(r.patrimonio.variazione)}${r.patrimonio.stimato ? ' (valori in parte ricostruiti: trattali come indicativi)' : ''}` : 'non disponibile'}

MESE PER MESE:
${elenco(r.mesi.filter(m => m.entrate || m.uscite).map((m, i, tutti) => `- ${mese(m.mese)}: entrate ${eur(m.entrate)}, uscite ${eur(m.uscite)}, risparmio ${eur(m.risparmio)}${r.inCorso && i === tutti.length - 1 && m.mese === r.fine.slice(0, 7) ? ' (mese non concluso)' : ''}`))}

USCITE PER CATEGORIA:
${elenco(r.categorieTop.slice(0, 10).map(c => `- ${c.nome}: ${eur(c.totale)} (${c.quota.toFixed(0)}% delle uscite${c.annoPrima !== null ? `; anno prima ${eur(c.annoPrima)}` : ''})`))}

SPESE SINGOLE PIÙ ALTE (senza addebiti automatici):
${elenco(r.speseMaggiori.map(s => `- ${eur(s.importo)} ${s.categoria}${s.nota ? ` (${s.nota.slice(0, 60)})` : ''}`))}

REGOLE: usa solo questi numeri, non inventarne altri; se un dato non è disponibile non stimarlo; guarda l'anno nel suo insieme (tendenze, mesi fuori dal comune, categorie che pesano), non il singolo mese; un PAC o un versamento in investimenti è risparmio, non uno spreco; mutuo e rate non si riducono con la buona volontà; cita importi e categorie precise; niente consigli di investimento su singoli titoli; tono incoraggiante ma onesto; frasi brevi.

Rispondi SOLO con questo JSON:
{
  "titolo": "Frase di 4-8 parole che riassume l'anno",
  "sintesi": "3-4 frasi sull'andamento dell'anno",
  "bene": ["1-3 cose andate bene"],
  "attenzione": ["1-3 punti di attenzione"],
  "consigli": ["2-3 obiettivi concreti e misurabili per ${r.inCorso ? 'i prossimi 12 mesi' : `il ${r.anno + 1}`}"]
}`;
}

/** Commento sul riepilogo dell'anno, salvato per anno (ultimi 5) e leggibile anche offline. */
export async function generaCommentoAnnuale(report) {
  const commento = normalizzaCommento(await chiamaGeminiJSON(costruisciPromptAnnuale(report), undefined, { temperature: 0.4 }));
  const voce = { data: new Date().toISOString(), impronta: improntaAnnuale(report), commento };
  const archivio = { ...leggiArchivio(), [report.anno]: voce };
  const anni = Object.keys(archivio).sort().slice(-5);
  localStorage.setItem(CHIAVE_ANNUALI, JSON.stringify(Object.fromEntries(anni.map(a => [a, archivio[a]]))));
  return voce;
}
