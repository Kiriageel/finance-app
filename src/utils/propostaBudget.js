// "Proponi budget": proposta dei budget mensili per categoria a partire dallo storico.
// 1) propostaDaStorico: calcolo locale (mediana degli ultimi mesi completi, mai sotto le spese fisse)
// 2) costruisciPromptBudget + validaPropostaAI: ritocco facoltativo con Gemini, sempre controllato
// Tutto puro (niente rete né localStorage), testato in test-proposta-budget.mjs.
// Le transazioni passate devono essere quelle "di analisi" (conto cointestato già alla quota dell'utente).

import { importoMensile } from './date.js';

const MESI_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const tondo2 = v => Math.round((Number(v) || 0) * 100) / 100;
// Importo in testo italiano (virgola decimale) per le motivazioni
const euro = v => `${tondo2(v).toLocaleString('it-IT', { maximumFractionDigits: 2 })} €`;
// I budget si ragionano in cifre tonde: multipli di 5 €, per eccesso
export const arrotonda5 = v => Math.max(0, Math.ceil((Number(v) || 0) / 5) * 5);

function ym(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Ultimi `n` mesi COMPLETI prima di `oggi`, dal più vecchio: ['2026-06', …, '2026-11']. */
export function mesiCompleti(oggi = new Date(), n = 6) {
  const out = [];
  for (let i = n; i >= 1; i--) out.push(ym(new Date(oggi.getFullYear(), oggi.getMonth() - i, 1)));
  return out;
}

function mediana(valori) {
  if (!valori.length) return 0;
  const s = [...valori].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Spesa per categoria di uscita negli ultimi mesi completi + mese in corso + stesso mese dell'anno prima.
 * Le transazioni senza categoria (giroconti, versamenti obiettivo) sono escluse, come nelle statistiche.
 */
export function storicoCategorie({ transazioni = [], categorie = [], speseRicorrenti = [], oggi = new Date(), mesi = 6 }) {
  const elenco = mesiCompleti(oggi, mesi);
  const meseCorrente = ym(oggi);
  // I budget valgono per tutti i mesi: dopo metà mese si pianifica già il prossimo (stagionalità compresa)
  const target = new Date(oggi.getFullYear(), oggi.getMonth() + (oggi.getDate() > 15 ? 1 : 0), 1);
  const meseTarget = ym(target);
  const stessoMeseAnnoPrima = ym(new Date(target.getFullYear() - 1, target.getMonth(), 1));
  const indice = new Map(elenco.map((m, i) => [m, i]));
  const uscite = categorie.filter(c => !c.is_entrata);
  const entrateIds = new Set(categorie.filter(c => c.is_entrata).map(c => c.id));

  const perCat = new Map(uscite.map(c => [c.id, { mesi: elenco.map(() => 0), corrente: 0, annoPrima: 0 }]));
  const entrateMesi = elenco.map(() => 0);
  let primaData = null;

  for (const t of transazioni) {
    if (!t?.categoria_id || !t.data) continue;
    const imp = Number(t.importo) || 0;
    const m = t.data.slice(0, 7);
    if (!primaData || t.data < primaData) primaData = t.data;
    if (entrateIds.has(t.categoria_id) && imp > 0 && indice.has(m)) {
      entrateMesi[indice.get(m)] += imp;
      continue;
    }
    const r = perCat.get(t.categoria_id);
    if (!r) continue;
    const spesa = -imp; // uscite negative; un rimborso (positivo) riduce la spesa
    if (indice.has(m)) r.mesi[indice.get(m)] += spesa;
    else if (m === meseCorrente) r.corrente += spesa;
    else if (m === stessoMeseAnnoPrima) r.annoPrima += spesa;
  }

  // Mesi di storico davvero disponibili (un utente nuovo non ha 6 mesi: niente zeri finti)
  const primoMese = primaData ? primaData.slice(0, 7) : meseCorrente;
  const mesiValidi = elenco.filter(m => m >= primoMese);
  const daUsare = i => elenco[i] >= primoMese;

  const fissePerCat = new Map();
  for (const s of speseRicorrenti) {
    if (!s?.categoria_id || s.conto_destinazione_id) continue; // i giroconti/PAC non sono spese di categoria
    const v = importoMensile(s);
    if (v > 0) fissePerCat.set(s.categoria_id, (fissePerCat.get(s.categoria_id) || 0) + v);
  }

  const righe = uscite.map(c => {
    const r = perCat.get(c.id);
    const valori = r.mesi.map(v => Math.max(0, v)).filter((_, i) => daUsare(i));
    return {
      id: c.id,
      nome: c.nome,
      mesi: valori.map(tondo2),
      mediana: tondo2(mediana(valori)),
      media: tondo2(valori.length ? valori.reduce((s, v) => s + v, 0) / valori.length : 0),
      max: tondo2(valori.length ? Math.max(...valori) : 0),
      mesiConSpesa: valori.filter(v => v > 0).length,
      meseInCorso: tondo2(Math.max(0, r.corrente)),
      stessoMeseAnnoPrima: tondo2(Math.max(0, r.annoPrima)),
      fisseMensili: tondo2(fissePerCat.get(c.id) || 0)
    };
  });

  const entrateValide = entrateMesi.filter((_, i) => daUsare(i));
  return {
    mesi: mesiValidi,
    meseTarget,
    righe,
    entrateMediane: tondo2(mediana(entrateValide)),
    entrateMesi: entrateValide.map(tondo2)
  };
}

/**
 * Proposta locale: per ogni categoria con spesa ricorrente, la mediana dei mesi completi
 * (mai sotto le spese fisse note), arrotondata a 5 €. Le categorie quasi mai usate restano fuori.
 */
export function propostaDaStorico(storico) {
  const minimoMesi = Math.max(1, Math.ceil(storico.mesi.length / 3));
  return storico.righe
    .filter(r => r.fisseMensili > 0 || r.mesiConSpesa >= minimoMesi)
    .map(r => {
      const base = Math.max(r.mediana, r.fisseMensili);
      return {
        id: r.id,
        nome: r.nome,
        proposto: arrotonda5(base),
        motivo: r.fisseMensili > 0 && r.fisseMensili >= r.mediana
          ? `Copre le spese fisse della categoria (${euro(r.fisseMensili)}/mese).`
          : `Spesa tipica degli ultimi ${storico.mesi.length} mesi (mediana ${euro(r.mediana)}).`
      };
    })
    .filter(r => r.proposto > 0);
}

/**
 * Prompt per Gemini. Struttura: ruolo → dati (JSON) → vincoli rigidi → metodo → formato di risposta.
 * I numeri arrivano già calcolati: a Gemini si chiede di ragionare, non di fare somme sullo storico grezzo.
 */
export function costruisciPromptBudget({ storico, base, budgetAttuale = {}, obiettivi = [], risparmioPerc = 20 }) {
  const [anno, mese] = storico.meseTarget.split('-').map(Number);
  const nomeMese = `${MESI_IT[mese - 1]} ${anno}`;
  const totaleFisse = storico.righe.reduce((s, r) => s + r.fisseMensili, 0);
  const tetto = tettoSpesa({ storico, risparmioPerc });
  const basePerId = new Map(base.map(b => [b.id, b.proposto]));

  const dati = {
    mese_da_pianificare: nomeMese,
    mesi_di_storico: storico.mesi,
    entrate: {
      mediana_mensile: storico.entrateMediane,
      per_mese: storico.entrateMesi
    },
    obiettivo_risparmio_percentuale: risparmioPerc,
    tetto_massimo_totale_budget: tetto,
    spese_fisse_mensili_totali: tondo2(totaleFisse),
    categorie: storico.righe
      .filter(r => r.mesiConSpesa > 0 || r.fisseMensili > 0 || Number(budgetAttuale[r.id]) > 0)
      .map(r => ({
        id: r.id,
        nome: r.nome,
        spesa_per_mese: r.mesi,
        mediana: r.mediana,
        massimo: r.max,
        mesi_con_spesa: r.mesiConSpesa,
        spese_fisse_mensili: r.fisseMensili,
        stesso_mese_anno_prima: r.stessoMeseAnnoPrima,
        speso_finora_mese_in_corso: r.meseInCorso,
        budget_attuale: Number(budgetAttuale[r.id]) > 0 ? Number(budgetAttuale[r.id]) : null,
        proposta_dallo_storico: basePerId.get(r.id) ?? null
      })),
    obiettivi: obiettivi
      .filter(o => Number(o.importo_target) > Number(o.importo_attuale))
      .map(o => ({ nome: o.nome, mancano: tondo2(Number(o.importo_target) - Number(o.importo_attuale)) }))
  };

  return `Sei un consulente di finanza personale per una famiglia italiana. Devi proporre i BUDGET MENSILI DI SPESA per categoria a partire da ${nomeMese} (restano validi anche nei mesi successivi finché l'utente non li cambia), partendo dai dati reali qui sotto (importi in euro, già calcolati dall'app: non ricalcolarli).

DATI
${JSON.stringify(dati, null, 2)}

VINCOLI (obbligatori)
1. Usa SOLO gli "id" delle categorie presenti nei dati. Non inventare categorie.
2. Ogni importo è un numero in euro >= spese_fisse_mensili della categoria, arrotondato a multipli di 5.
3. La somma di tutti i budget NON deve superare tetto_massimo_totale_budget (entrate meno l'obiettivo di risparmio).
4. Non proporre tagli irrealistici: mai sotto il 70% della mediana per categorie usate quasi tutti i mesi, salvo che il budget attuale sia già più basso.
5. Una categoria con spesa occasionale (mesi_con_spesa bassi) e niente spese fisse può essere esclusa (importo 0) oppure avere un budget prudente.

METODO
- Parti da "proposta_dallo_storico" (mediana degli ultimi mesi, mai sotto le spese fisse).
- Stagionalità: se "stesso_mese_anno_prima" è molto diverso dalla mediana (es. regali a dicembre, vacanze in estate, riscaldamento in inverno), adegua quella categoria e dillo nel motivo.
- Se una categoria supera spesso il budget_attuale o ha un "massimo" molto alto, valuta se il budget va alzato (era irrealistico) o tenuto (spesa da contenere): scegli e spiega.
- Se la somma supera il tetto, riduci prima le categorie discrezionali (ristoranti, svago, shopping, abbonamenti non essenziali), mai le spese fisse né le essenziali (casa, bollette, salute, spesa alimentare oltre il vincolo 4).
- Se ci sono obiettivi di risparmio, indica quanto spazio libera la proposta rispetto alla spesa tipica.
- Motivi brevi, concreti, con numeri; niente frasi generiche.

FORMATO
Rispondi in italiano, ESCLUSIVAMENTE con un oggetto JSON valido:
{
  "sintesi": "Massimo 2 frasi: totale proposto, cosa cambia rispetto alla spesa tipica.",
  "budget": [ { "id": "id categoria", "importo": 0, "motivo": "frase breve con numeri" } ],
  "consigli": [ "massimo 3 consigli pratici legati ai dati" ]
}`;
}

/** Massimo totale dei budget: entrate tipiche meno l'obiettivo di risparmio (null se non ci sono entrate). */
export function tettoSpesa({ storico, risparmioPerc = 20 }) {
  const e = Number(storico.entrateMediane) || 0;
  if (e <= 0) return null;
  return Math.floor((e * (1 - risparmioPerc / 100)) / 5) * 5;
}

/**
 * Controlla la risposta di Gemini prima di mostrarla:
 * solo id noti, importi numerici, mai sotto le fisse né oltre un limite plausibile,
 * categorie mancanti riprese dalla proposta locale, totale riportato sotto il tetto.
 * @returns {{ righe: [{id,nome,proposto,motivo,fonte}], sintesi, consigli, ridotta }}
 */
export function validaPropostaAI(risposta, { storico, base, risparmioPerc = 20 }) {
  const righeStorico = new Map(storico.righe.map(r => [r.id, r]));
  const basePerId = new Map(base.map(b => [b.id, b]));
  const visti = new Set();
  let righe = [];

  for (const v of Array.isArray(risposta?.budget) ? risposta.budget : []) {
    const r = righeStorico.get(v?.id);
    if (!r || visti.has(r.id)) continue;
    visti.add(r.id);
    const n = Number(v.importo);
    if (!Number.isFinite(n)) continue;
    // Limite di plausibilità: niente valori allucinati (oltre il doppio del massimo storico + margine)
    const massimo = Math.max(r.max * 2, r.mediana + 300, r.fisseMensili * 1.5, 50);
    const importo = arrotonda5(Math.min(Math.max(n, r.fisseMensili), massimo));
    if (importo <= 0) continue;
    righe.push({ id: r.id, nome: r.nome, proposto: importo, motivo: String(v.motivo || '').slice(0, 220), fonte: 'ai' });
  }
  // Categorie che la proposta locale includeva e Gemini ha ignorato (senza escluderle esplicitamente)
  for (const b of base) {
    if (!visti.has(b.id)) righe.push({ ...b, fonte: 'storico' });
  }

  // Totale oltre il tetto: si riduce in proporzione la parte NON fissa
  let ridotta = false;
  const tetto = tettoSpesa({ storico, risparmioPerc });
  const totale = righe.reduce((s, r) => s + r.proposto, 0);
  if (tetto !== null && totale > tetto) {
    const fisse = righe.map(r => righeStorico.get(r.id)?.fisseMensili || 0);
    const variabile = righe.reduce((s, r, i) => s + (r.proposto - fisse[i]), 0);
    const spazio = Math.max(0, tetto - fisse.reduce((s, f) => s + f, 0));
    if (variabile > 0) {
      const k = Math.min(1, spazio / variabile);
      righe = righe.map((r, i) => ({ ...r, proposto: Math.max(arrotonda5(fisse[i]), Math.floor((fisse[i] + (r.proposto - fisse[i]) * k) / 5) * 5) }));
      ridotta = true;
    }
  }

  righe.sort((a, b) => b.proposto - a.proposto);
  return {
    righe,
    sintesi: String(risposta?.sintesi || '').slice(0, 400),
    consigli: (Array.isArray(risposta?.consigli) ? risposta.consigli : []).map(String).slice(0, 3),
    ridotta,
    usataBase: righe.every(r => r.fonte === 'storico') && basePerId.size > 0
  };
}
