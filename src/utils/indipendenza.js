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
 * Entrate e spese ORDINARIE degli ultimi 12 mesi completi (dalle transazioni "solo la tua quota").
 * - Escluse: giroconti e versamenti senza categoria.
 * - Risparmio, non spesa: categorie di investimento (nome, o usate da un'automazione collegata a un ETF:
 *   `categorieRisparmio`).
 * - Netto per categoria: in una categoria di spesa le entrate (rimborsi, vendite) riducono la spesa
 *   (compro un'auto e vendo la vecchia: conta la differenza).
 * - Straordinarie: un singolo movimento di una categoria di spesa grande almeno quanto un mese tipico
 *   di spese (mediana, minimo 1.000 €) è una tantum, tranne nelle categorie con un'automazione (`categorieFisse`): non dice quanto spendi di solito, quindi resta fuori
 *   da spese e risparmio (il suo effetto è già nel patrimonio di oggi). Lo stesso per le entrate oltre la
 *   soglia da categorie occasionali o anomale rispetto al loro importo tipico (vedi `entrataStraordinaria`). Con `includiStraordinarie` si conta.
 * - Scelte dell'utente (preferenza sincronizzata `_straordinari`, per id del movimento): `esclusi` restano
 *   sempre fuori, `inclusi` contano sempre come normali.
 * @returns {{ entrate, spese, mutuo, risparmio, mesi, perCategoria: [{ nome, totale, tipo }],
 *   straordinarie: [{ id, data, nome, importo, nota, stato: 'da-decidere'|'esclusa'|'inclusa' }], totaleStraordinarie, soglia }}
 */
export function flussoAnnuo(transazioni = [], categorie = [], oggi = new Date(), categorieRisparmio = new Set(), { includiStraordinarie = false, categorieFisse = new Set(), scelte = { esclusi: [], inclusi: [] } } = {}) {
  const esclusi = new Set(scelte?.esclusi || []);
  const inclusi = new Set(scelte?.inclusi || []);
  const fine = new Date(oggi.getFullYear(), oggi.getMonth(), 1); // inizio del mese corrente (escluso)
  const inizio = new Date(fine.getFullYear() - 1, fine.getMonth(), 1);
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const da = ym(inizio);
  const a = ym(fine);
  const nomeCat = new Map(categorie.map(c => [c.id, String(c.nome || '')]));

  const nellaFinestra = transazioni.filter(tx => tx.categoria_id && tx.data && tx.data.slice(0, 7) >= da && tx.data.slice(0, 7) < a);
  const nome = (tx) => nomeCat.get(tx.categoria_id) || 'Senza nome';
  const isRisparmio = (tx) => categorieRisparmio.has(tx.categoria_id) || RE_INVESTIMENTO.test(nome(tx));

  // Tipo di ogni categoria: di spesa se le uscite superano le entrate
  const flussiCat = new Map();
  for (const tx of nellaFinestra) {
    if (isRisparmio(tx)) continue;
    const v = flussiCat.get(tx.categoria_id) || { uscite: 0, entrate: 0 };
    const imp = Number(tx.importo) || 0;
    if (imp < 0) v.uscite -= imp; else v.entrate += imp;
    flussiCat.set(tx.categoria_id, v);
  }
  const diSpesa = (id) => { const v = flussiCat.get(id); return v && v.uscite >= v.entrate; };

  // Mese tipico di spesa (mediana) → soglia delle straordinarie
  const perMese = new Map();
  for (const tx of nellaFinestra) {
    const imp = Number(tx.importo) || 0;
    if (imp < 0 && !isRisparmio(tx) && diSpesa(tx.categoria_id)) perMese.set(tx.data.slice(0, 7), (perMese.get(tx.data.slice(0, 7)) || 0) - imp);
  }
  const mensili = [...perMese.values()].sort((x, y) => x - y);
  const mediana = mensili.length ? (mensili.length % 2 ? mensili[(mensili.length - 1) / 2] : (mensili[mensili.length / 2 - 1] + mensili[mensili.length / 2]) / 2) : 0;
  const soglia = Math.max(1000, mediana);

  // Entrate: per ogni categoria di entrata, numero di movimenti e importo tipico (mediana).
  // Un'entrata è straordinaria se supera la soglia E viene da una categoria occasionale (meno di 6
  // movimenti in 12 mesi, es. "vendita auto") o è più del doppio del suo importo tipico: stipendio e
  // tredicesima restano ordinari.
  const importiEntrata = new Map();
  for (const tx of nellaFinestra) {
    const imp = Number(tx.importo) || 0;
    if (imp > 0 && !isRisparmio(tx) && !diSpesa(tx.categoria_id)) importiEntrata.set(tx.categoria_id, [...(importiEntrata.get(tx.categoria_id) || []), imp]);
  }
  const medianaDi = (v) => { const o = [...v].sort((x, y) => x - y); return o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2; };
  const entrataStraordinaria = (tx, imp) => {
    if (imp < soglia) return false;
    const v = importiEntrata.get(tx.categoria_id) || [];
    return v.length < 6 || imp > 2 * medianaDi(v);
  };

  let entrate = 0;
  let spese = 0;
  let mutuo = 0;
  const mesi = new Set();
  const perCat = new Map();
  const straordinarie = [];
  for (const tx of nellaFinestra) {
    const imp = Number(tx.importo) || 0;
    const n = nome(tx);
    if (isRisparmio(tx)) {
      const k = `risparmio|${n}`;
      perCat.set(k, { nome: n, tipo: 'risparmio', totale: (perCat.get(k)?.totale || 0) - imp });
      continue;
    }
    mesi.add(tx.data.slice(0, 7));
    const spesa = diSpesa(tx.categoria_id);
    // Le spese con un'automazione (assicurazioni, bollo, mutuo…) sono ricorrenti anche se grandi
    const rilevata = spesa
      ? Math.abs(imp) >= soglia && !categorieFisse.has(tx.categoria_id) && !RE_MUTUO.test(n)
      : imp > 0 && entrataStraordinaria(tx, imp);
    // La scelta dell'utente vince sul rilevamento: "Escludi" (sempre fuori) o "È normale" (sempre dentro)
    const sceltaEsclusa = tx.id != null && esclusi.has(tx.id);
    const sceltaInclusa = tx.id != null && inclusi.has(tx.id);
    if (rilevata || sceltaEsclusa) {
      straordinarie.push({ id: tx.id ?? null, data: tx.data, nome: n, importo: imp, nota: String(tx.nota || '').slice(0, 80), stato: sceltaEsclusa ? 'esclusa' : sceltaInclusa ? 'inclusa' : 'da-decidere' });
      if (!includiStraordinarie && !sceltaInclusa) continue;
    }
    if (spesa) {
      spese -= imp; // le entrate della categoria (rimborsi, vendite) riducono la spesa
      if (RE_MUTUO.test(n)) mutuo -= imp;
    } else {
      entrate += imp;
    }
    const k = `${spesa ? 'spesa' : 'entrata'}|${n}`;
    perCat.set(k, { nome: n, tipo: spesa ? 'spesa' : 'entrata', totale: (perCat.get(k)?.totale || 0) + (spesa ? -imp : imp) });
  }
  const perCategoria = [...perCat.values()].map(c => ({ ...c, totale: arrot(c.totale) })).filter(c => c.totale > 0).sort((x, y) => y.totale - x.totale);
  straordinarie.sort((x, y) => Math.abs(y.importo) - Math.abs(x.importo));
  return {
    entrate: arrot(entrate), spese: arrot(Math.max(0, spese)), mutuo: arrot(Math.max(0, mutuo)), risparmio: arrot(entrate - Math.max(0, spese)), mesi: mesi.size,
    perCategoria, straordinarie, totaleStraordinarie: arrot(straordinarie.filter(x => x.stato !== 'inclusa').reduce((t, x) => t - x.importo, 0)), soglia: arrot(soglia)
  };
}

/**
 * Parte annua delle spese dovuta al mutuo: dalle categorie col nome "mutuo" se ci sono, altrimenti dalla
 * rata della configurazione (la tua parte se c'è la divisione), mai oltre le spese.
 */
export function mutuoAnnuo(flusso, config = {}, rataPersonale = null) {
  if (flusso.mutuo > 0) return flusso.mutuo;
  const rata = rataPersonale || parseFloat(String(config.rataAttuale ?? '').replace(',', '.'));
  return rata > 0 ? Math.min(flusso.spese, arrot(rata * 12)) : 0;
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

// ============================================================
// Valutazione con Gemini (prompt e controllo della risposta: puri)
// ============================================================

/** Impronta dei dati: se cambia, la valutazione salvata è da aggiornare. */
export function improntaIndipendenza(d) {
  return JSON.stringify([Math.round(d.patrimonio / 500), Math.round(d.spese / 500), Math.round(d.risparmio / 500), d.annoBase, d.rendimento, d.prelievo]);
}

/**
 * @param {object} d { eta, patrimonio, entrate, spese, risparmio, mutuo, fineMutuo, perCategoria, annoBase,
 *   rendimento, prelievo, obiettivo, fondo: { valore, renditaMensileLorda } | null, scenari: [{testo, anno}] }
 */
export function costruisciPromptIndipendenza(d) {
  const e = (v) => `${Math.round(Number(v) || 0).toLocaleString('it-IT')} €`;
  const cat = (d.perCategoria || []).filter(c => c.tipo === 'spesa').slice(0, 12).map(c => `- ${c.nome}: ${e(c.totale)} l'anno`).join('\n');
  const risp = (d.perCategoria || []).filter(c => c.tipo === 'risparmio').map(c => `- ${c.nome}: ${e(c.totale)} l'anno`).join('\n') || '- nessuna';
  const straord = (d.straordinarie || []).slice(0, 8).map(x => `- ${x.nome}: ${e(x.importo)} il ${x.data}`).join('\n') || '- nessuna';
  const scen = (d.scenari || []).map(s => `- ${s.testo}: ${s.anno ? 'nel ' + s.anno : 'oltre 60 anni'}`).join('\n');
  return `Sei un pianificatore finanziario italiano, concreto e onesto. Valuta il percorso verso l'indipendenza finanziaria di una persona.
Rispondi in italiano, con frasi brevi e semplici, senza gergo (se usi un termine tecnico spiegalo in 5 parole). Non è consulenza: niente prodotti o titoli specifici.

DATI (ultimi 12 mesi completi, importi in euro di oggi)
- Età: ${d.eta ?? 'non nota'}
- Patrimonio utilizzabile (liquidità + ETF): ${e(d.patrimonio)}
- Entrate: ${e(d.entrate)} l'anno; spese: ${e(d.spese)} l'anno; risparmio: ${e(d.risparmio)} l'anno (${e(d.risparmio / 12)} al mese)
- Mutuo: ${d.mutuo > 0 ? `${e(d.mutuo)} l'anno, finisce nel ${d.fineMutuo ?? 'anno non noto'}` : 'nessuno o non rilevato'}
- Fondo pensione (non prelevabile fino alla pensione, escluso dal patrimonio): ${d.fondo ? `${e(d.fondo.valore)} oggi${d.fondo.renditaMensileLorda ? `, proiezione ufficiale del fondo ${e(d.fondo.renditaMensileLorda)} lordi al mese di rendita` : ''}` : 'non noto'}
Spese principali:
${cat || '- non disponibili'}
Contati come risparmio (investimenti):
${risp}
Spese/entrate straordinarie ESCLUSE dal calcolo (una tantum, già riflesse nel patrimonio; non sono spese ricorrenti, non suggerire di tagliarle):
${straord}

PROIEZIONE DELL'APP (rendimento ${d.rendimento}% oltre l'inflazione, prelievo ${d.prelievo}% l'anno, obiettivo = spese / prelievo = ${e(d.obiettivo)})
- Al ritmo attuale: ${d.annoBase ? 'nel ' + d.annoBase : 'oltre 60 anni'}
${scen}

COSA VOGLIO
1. Un giudizio realistico: la data ha senso? Considera che la pensione pubblica e il fondo pensione dopo i 67 anni riducono molto il capitale necessario, quindi l'obiettivo vero è spesso "arrivare alla pensione" o "lavorare meno prima", non smettere del tutto.
2. Un traguardo intermedio più utile e vicino (es. fondo di emergenza di N mesi, "indipendenza parziale" che copre le spese fisse, lavorare part-time da una certa età, capitale oltre il quale si potrebbe smettere di aggiungere e lasciarlo crescere fino alla pensione), con cifra e anno stimati.
3. Le leve concrete, in ordine di efficacia, guardando le spese principali: massimo 4, ciascuna con l'effetto stimato in euro al mese (numero o null).
4. Eventuali dati che sembrano ancora strani nelle spese ordinarie (es. una categoria di risparmio contata come spesa). Le leve devono riguardare solo spese ricorrenti.

Rispondi SOLO con questo JSON:
{"giudizio": "2-3 frasi", "traguardo": {"titolo": "breve", "descrizione": "1-2 frasi con cifra e anno"}, "leve": [{"titolo": "breve", "dettaglio": "1 frase", "euroMese": numero o null}], "dubbi": ["frase"]}`;
}

/**
 * Controlla e ripulisce la risposta di Gemini: null se non è utilizzabile.
 * Tollerante sulla forma (Gemini a volte avvolge il JSON in un array o in una chiave, cambia i nomi
 * dei campi o usa stringhe al posto di oggetti), rigida sul contenuto: serve almeno il giudizio.
 */
export function validaValutazioneIndipendenza(risposta) {
  const testo = (v, max) => {
    if (Array.isArray(v)) v = v.filter(x => typeof x === 'string').join(' ');
    else if (v && typeof v === 'object') v = v.testo ?? v.descrizione ?? v.dettaglio ?? v.titolo;
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
  };
  const chiaviMinuscole = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const primo = (o, nomi) => { for (const n of nomi) if (o[n] !== undefined && o[n] !== null) return o[n]; return undefined; };

  let r = risposta;
  if (Array.isArray(r)) r = r.find(x => x && typeof x === 'object');
  if (!r || typeof r !== 'object') return null;
  r = chiaviMinuscole(r);
  const NOMI_GIUDIZIO = ['giudizio', 'giudizio_realistico', 'giudiziorealistico', 'valutazione', 'sintesi', 'commento', 'analisi'];
  // Un solo livello di involucro: { "valutazione": { giudizio, … } }
  if (primo(r, NOMI_GIUDIZIO) === undefined || typeof primo(r, NOMI_GIUDIZIO) === 'object') {
    const interno = Object.values(r).find(v => v && typeof v === 'object' && !Array.isArray(v) && primo(chiaviMinuscole(v), NOMI_GIUDIZIO) !== undefined);
    if (interno) r = chiaviMinuscole(interno);
  }
  const giudizio = testo(primo(r, NOMI_GIUDIZIO), 600);
  if (!giudizio) return null;

  let t = primo(r, ['traguardo', 'traguardo_intermedio', 'traguardointermedio', 'obiettivo_intermedio']);
  let traguardo = null;
  if (typeof t === 'string' && t.trim()) traguardo = { titolo: 'Traguardo', descrizione: t.trim().slice(0, 400) };
  else if (t && typeof t === 'object') {
    t = chiaviMinuscole(t);
    const descrizione = testo(primo(t, ['descrizione', 'dettaglio', 'testo']), 400);
    if (descrizione) traguardo = { titolo: testo(primo(t, ['titolo', 'nome']), 80) || 'Traguardo', descrizione };
  }

  const leveGrezze = primo(r, ['leve', 'azioni', 'suggerimenti']);
  const leve = (Array.isArray(leveGrezze) ? leveGrezze : [])
    .map(l => (typeof l === 'string' ? { titolo: l } : l && typeof l === 'object' ? chiaviMinuscole(l) : null))
    .filter(l => l && testo(primo(l, ['titolo', 'nome', 'leva']), 120))
    .slice(0, 4)
    .map(l => {
      const n = Number(String(primo(l, ['euromese', 'euro_mese', 'effetto', 'impatto']) ?? '').replace(',', '.'));
      return { titolo: testo(primo(l, ['titolo', 'nome', 'leva']), 120), dettaglio: testo(primo(l, ['dettaglio', 'descrizione']), 300) || '', euroMese: Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n) : null };
    });
  const dubbiGrezzi = primo(r, ['dubbi', 'dati_sospetti', 'datisospetti', 'avvertenze']);
  const dubbi = (Array.isArray(dubbiGrezzi) ? dubbiGrezzi : typeof dubbiGrezzi === 'string' ? [dubbiGrezzi] : [])
    .map(x => testo(x, 300)).filter(Boolean).slice(0, 3);
  return { giudizio, traguardo, leve, dubbi };
}

// Scelte sui movimenti straordinari (preferenza sincronizzata): { esclusi: [id], inclusi: [id] }
export const CHIAVE_STRAORDINARI = 'finance_app_straordinari';
export function normalizzaScelte(v) {
  const lista = (x) => (Array.isArray(x) ? [...new Set(x.filter(i => typeof i === 'string' || typeof i === 'number'))] : []);
  return { esclusi: lista(v?.esclusi), inclusi: lista(v?.inclusi) };
}
/** Nuova scelta per un movimento: 'esclusa' | 'inclusa' | null (torna automatico). */
export function cambiaScelta(scelte, id, stato) {
  const s = normalizzaScelte(scelte);
  const esclusi = s.esclusi.filter(x => x !== id);
  const inclusi = s.inclusi.filter(x => x !== id);
  if (stato === 'esclusa') esclusi.push(id);
  if (stato === 'inclusa') inclusi.push(id);
  return { esclusi, inclusi };
}
