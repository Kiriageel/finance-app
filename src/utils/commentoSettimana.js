// Commento di Gemini a "La tua settimana": solo su richiesta; i numeri li calcola l'app, Gemini li commenta soltanto.
import { chiamaGeminiJSON } from './aiAdvisor';
import { normalizzaCommento } from './commentoReport';
import { limitiMese } from './budget';
import { giornoISO, isAddebitoAutomatico } from './cruscotto';

const CHIAVE = 'finance_app_commento_settimana'; // solo l'ultimo: { data, al, impronta, commento }
const SETTIMANE_MEDIA = 4;

export function improntaSettimana(s) {
  return JSON.stringify([s.dal, s.al, Math.round(s.speso)]);
}

/** Ultimo commento, finché parla di giorni ancora compresi nella settimana mostrata. */
export function leggiCommentoSettimana(s) {
  try {
    const voce = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
    return voce?.commento && voce.al >= s.dal && voce.al <= s.al ? voce : null;
  } catch {
    return null;
  }
}

/**
 * Quello che serve per giudicare una settimana: la media delle 4 prima (una sola è troppo ballerina), le spese
 * più alte e i budget del mese delle categorie toccate. Media null se lo storico non copre le 4 settimane.
 */
export function contestoSettimana({ settimana: s, transazioni = [], budget = {}, riporto = {}, oggi = new Date() }) {
  const inizio = new Date(oggi);
  inizio.setDate(inizio.getDate() - 6 - 7 * SETTIMANE_MEDIA);
  const daMedia = giornoISO(inizio), mese = s.al.slice(0, 7);
  const totali = {}, nelMese = {};
  let totale = 0, coperto = false;
  const maggiori = [];
  for (const t of transazioni) {
    const g = t.data?.slice(0, 10);
    if (!g || g > s.al) continue;
    if (g <= daMedia) coperto = true;
    const imp = Number(t.importo) || 0;
    if (imp >= 0 || !t.categoria_id) continue;
    if (g.startsWith(mese)) nelMese[t.categoria_id] = (nelMese[t.categoria_id] || 0) - imp;
    if (g >= s.dal) maggiori.push({ importo: -imp, categoriaId: t.categoria_id, nota: t.nota || '', automatico: isAddebitoAutomatico(t) });
    else if (g >= daMedia) { totale -= imp; totali[t.categoria_id] = (totali[t.categoria_id] || 0) - imp; }
  }
  const limiti = limitiMese({ budget, riporto, transazioni, mese });
  return {
    media: coperto ? totale / SETTIMANE_MEDIA : null,
    categorie: s.categorie.map(c => ({
      ...c,
      media: coperto ? (totali[c.id] || 0) / SETTIMANE_MEDIA : null,
      budget: limiti[c.id] ? { speso: nelMese[c.id] || 0, limite: limiti[c.id].limite } : null
    })),
    maggiori: maggiori.sort((a, b) => b.importo - a.importo).slice(0, 5)
  };
}

export function costruisciPromptSettimana({ settimana: s, contesto, inArrivo = [], nomi = {} }) {
  const eur = v => `${Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const giorno = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const nome = id => nomi[id] || 'Senza nome';
  const elenco = righe => righe.join('\n') || '- nessuna';
  const ultimo = new Date(Number(s.al.slice(0, 4)), Number(s.al.slice(5, 7)), 0).getDate();

  return `Sei un consulente di finanza personale italiano, concreto e sintetico. Scrivi il commento alle SPESE DEGLI ULTIMI 7 GIORNI (dal ${giorno(s.dal)} al ${giorno(s.al)}).

NUMERI (euro):
- Speso negli ultimi 7 giorni: ${eur(s.speso)}
- 7 giorni prima: ${s.prima > 0 ? eur(s.prima) : 'nessuna spesa registrata'}
- Media di 7 giorni nelle 4 settimane precedenti: ${contesto.media !== null ? eur(contesto.media) : 'non disponibile, non parlarne'}

PER CATEGORIA:
${elenco(contesto.categorie.slice(0, 10).map(c => `- ${nome(c.id)}: ${eur(c.totale)}${c.media !== null ? ` (media ${eur(c.media)})` : ''}${c.budget ? `; budget del mese: speso ${eur(c.budget.speso)} su ${eur(c.budget.limite)}` : ''}`))}

SPESE SINGOLE PIÙ ALTE:
${elenco(contesto.maggiori.map(m => `- ${eur(m.importo)} ${nome(m.categoriaId)}${m.automatico ? ' (addebito automatico, spesa fissa)' : m.nota ? ` (${m.nota.slice(0, 60)})` : ''}`))}

IN SCADENZA NEI PROSSIMI 7 GIORNI:
${elenco(inArrivo.slice(0, 10).map(x => `- ${String(x.nome).slice(0, 60)}: ${x.importo ? eur(x.importo) : 'importo da definire'}, ${x.labelDiff.toLowerCase()}`))}

Oggi è il giorno ${Number(s.al.slice(8))} di un mese di ${ultimo} giorni.

REGOLE: usa solo questi numeri, non inventarne altri; una settimana è un periodo breve: non trarne tendenze e confrontala soprattutto con la media, se c'è; mutuo, rate, bollette e addebiti automatici cadono in giorni fissi e non sono uno spreco; un PAC o un versamento in investimenti è risparmio; un budget si valuta rispetto a quanto manca a fine mese; se una settimana è normale dillo senza cercare problemi; cita importi e categorie precise; niente consigli di investimento su singoli titoli; tono incoraggiante ma onesto; frasi brevi.

Rispondi SOLO con questo JSON:
{
  "titolo": "Frase di 4-8 parole che riassume la settimana",
  "sintesi": "1-2 frasi su com'è andata",
  "bene": ["0-2 cose andate bene"],
  "attenzione": ["0-2 punti di attenzione"],
  "consigli": ["1-2 azioni concrete per i prossimi 7 giorni"]
}`;
}

/** Genera e salva il commento (solo l'ultimo, leggibile anche offline). */
export async function generaCommentoSettimana(dati) {
  const commento = normalizzaCommento(await chiamaGeminiJSON(costruisciPromptSettimana(dati), undefined, { temperature: 0.4 }));
  const voce = { data: new Date().toISOString(), al: dati.settimana.al, impronta: improntaSettimana(dati.settimana), commento };
  localStorage.setItem(CHIAVE, JSON.stringify(voce));
  return voce;
}
