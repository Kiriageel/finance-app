// Quanto costa davvero l'auto al mese (Analisi → Riepilogo): spese registrate + perdita di valore.
// Puro e testato: test-acquisto-auto.mjs. L'acquisto si riconosce dai movimenti e non conta come spesa di
// gestione: il suo costo è la svalutazione.
import { giornoISO } from './cruscotto.js';

export const CHIAVE_AUTO = 'finance_app_auto'; // solo ciò che l'utente ha scritto (modello, anno, data, prezzo, kmAcquisto, kmAttuali, valore, categorie) + stima di Gemini
export const SVALUTAZIONE_ANNUA = 0.15; // stima usata finché non si indica il valore di oggi

export const ANNI_PROIEZIONE = [1, 3, 5];

const RE_CATEGORIA = /\bauto\b|macchina|veicol|carburant|benzin/i;
const RE_ACQUISTO = /\b(acquisto|anticipo|caparra|acconto|saldo)\b.*\b(auto|macchina)\b/i;
const RE_ANNUALI = /assicuraz|\brca\b|polizza|\bbollo\b/i;
const RE_CARBURANTE = /benzin|carburant|gasolio|diesel|\bgpl\b|metano|riforniment|colonnina|ricarica auto/i;
const RE_MANUTENZIONE = /tagliando|gomm[ae]|pneumatic|officina|revisione|meccanic|riparaz|carrozz/i;
// Spese di un'auto riconoscibili dalla nota anche in una categoria generica (es. Trasporti)
const RE_NOTA = /\b(benzina|carburante|gasolio|diesel|rifornimento|ricarica auto|rca|bollo auto|assicurazione auto|tagliando|gomme|pneumatici|officina|revisione auto|autolavaggio)\b/i;

const MESE = 30.44;
const giornoTx = t => String(t.data || '').slice(0, 10);
const giorniTra = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const arrotonda = v => Math.round(v * 100) / 100;

export function leggiConfigAuto(testo) {
  try {
    const c = JSON.parse(testo || '{}');
    return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  } catch {
    return {};
  }
}

export function categorieAuto(categorie = []) {
  return categorie.filter(c => !c.is_entrata && RE_CATEGORIA.test(c.nome || '')).map(c => c.id);
}

/** Chilometri: all'acquisto, di oggi e percorsi. `km` (percorsi, scritti a mano) è il formato della prima versione. */
export function kmAuto(config = {}) {
  const acquisto = Number(config.kmAcquisto) >= 0 && config.kmAcquisto !== undefined ? Number(config.kmAcquisto) : null;
  const vecchi = Number(config.km) || 0;
  const attuali = Number(config.kmAttuali) || (acquisto !== null && vecchi ? acquisto + vecchi : 0);
  return { acquisto, attuali, percorsi: acquisto !== null && attuali > acquisto ? attuali - acquisto : acquisto === null ? vecchi : 0 };
}

/** Valore stimato dopo `mesi` dalla stima, lungo la proiezione; oltre l'ultimo punto scende della quota annua. */
export function valoreStimato(stima, mesi) {
  let da = { mesi: 0, valore: stima.valore };
  for (const p of stima.proiezione) {
    const a = { mesi: p.anni * 12, valore: p.valore };
    if (mesi <= a.mesi) return da.valore + (a.valore - da.valore) * (Math.max(0, mesi - da.mesi) / (a.mesi - da.mesi));
    da = a;
  }
  return da.valore * (1 - SVALUTAZIONE_ANNUA) ** ((mesi - da.mesi) / 12);
}

/** Movimenti d'acquisto dell'auto più recente (anticipo e saldo a meno di 4 mesi l'uno dall'altro). */
export function acquistoAuto(transazioni = [], categorie = []) {
  const ids = new Set(categorieAuto(categorie));
  const trovati = transazioni.filter(t => t.categoria_id && t.data && Number(t.importo) < 0 && (
    RE_ACQUISTO.test(t.nota || '')
    || (ids.has(t.categoria_id) && -Number(t.importo) >= 2000 && !RE_ANNUALI.test(t.nota || '') && !RE_MANUTENZIONE.test(t.nota || ''))
  )).sort((a, b) => giornoTx(b).localeCompare(giornoTx(a)));
  if (!trovati.length) return null;
  const data = giornoTx(trovati[0]);
  const insieme = trovati.filter(t => giorniTra(giornoTx(t), data) <= 120);
  return { data, prezzo: arrotonda(insieme.reduce((s, t) => s - Number(t.importo), 0)), ids: insieme.map(t => t.id) };
}

/** null se non si conosce la data d'acquisto (né dai movimenti né dalla configurazione). */
export function calcolaCostoAuto({ transazioni = [], categorie = [], config = {}, oggi = new Date() }) {
  const acquisto = acquistoAuto(transazioni, categorie);
  const data = config.data || acquisto?.data;
  const fine = giornoISO(oggi);
  if (!data || data > fine) return null;
  const prezzo = Number(config.prezzo) > 0 ? Number(config.prezzo) : acquisto?.prezzo || 0;
  const mesi = Math.max(1, giorniTra(data, fine) / MESE);
  const periodo = Math.min(12, mesi); // le spese si guardano sull'ultimo anno
  const inizio = giorniTra(data, fine) > 365 ? giornoISO(new Date(oggi.getFullYear() - 1, oggi.getMonth(), oggi.getDate())) : data;
  const scelte = new Set(Array.isArray(config.categorie) ? config.categorie : categorieAuto(categorie));
  const nomi = new Map(categorie.map(c => [c.id, c.nome || '']));
  const esclusi = new Set(acquisto?.ids || []);

  const somme = { carburante: 0, annuali: 0, manutenzione: 0, altro: 0 };
  const mesiAnnuali = new Set();
  for (const t of transazioni) {
    const imp = Number(t.importo) || 0;
    const g = giornoTx(t);
    if (imp >= 0 || !t.categoria_id || g > fine || esclusi.has(t.id)) continue;
    const testo = `${t.nota || ''} ${nomi.get(t.categoria_id) || ''}`;
    if (!scelte.has(t.categoria_id) && !RE_NOTA.test(t.nota || '')) continue;
    const annuale = RE_ANNUALI.test(testo);
    // L'assicurazione si paga spesso qualche giorno prima di ritirare l'auto
    if (g < inizio && !(annuale && inizio === data && giorniTra(g, data) <= 30)) continue;
    const voce = annuale ? 'annuali' : RE_MANUTENZIONE.test(testo) ? 'manutenzione' : RE_CARBURANTE.test(testo) ? 'carburante' : 'altro';
    somme[voce] -= imp;
    if (annuale) mesiAnnuali.add(g.slice(0, 7));
  }
  // Una rata sola copre l'anno: dividerla per i pochi mesi di possesso gonfierebbe il costo
  const divisoreAnnuali = mesiAnnuali.size >= 3 ? periodo : 12;
  const valoreNoto = config.valore !== undefined && config.valore !== null && config.valore !== '' && Number(config.valore) >= 0;
  const stima = !valoreNoto && config.stima?.valore > 0 && Array.isArray(config.stima.proiezione) ? config.stima : null;
  let valore, perditaMese;
  if (stima) {
    // Appena comprata un'auto perde di colpo il margine del rivenditore: diviso per pochi mesi gonfierebbe il
    // costo, quindi la perdita è la media dall'acquisto fino a un anno da oggi
    const trascorsi = Math.max(0, (oggi.getTime() - Date.parse(stima.data)) / (86400000 * MESE)) || 0;
    valore = valoreStimato(stima, trascorsi);
    perditaMese = Math.max(0, prezzo - valoreStimato(stima, trascorsi + 12)) / (mesi + 12);
  } else {
    valore = valoreNoto ? Number(config.valore) : prezzo * (1 - SVALUTAZIONE_ANNUA) ** (mesi / 12);
    perditaMese = Math.max(0, prezzo - valore) / mesi;
  }

  const voci = [
    { chiave: 'svalutazione', nome: valoreNoto ? 'Perdita di valore' : 'Perdita di valore (stima)', mese: perditaMese },
    { chiave: 'carburante', nome: 'Carburante', mese: somme.carburante / periodo },
    { chiave: 'annuali', nome: 'Assicurazione e bollo', mese: somme.annuali / divisoreAnnuali },
    { chiave: 'manutenzione', nome: 'Manutenzione', mese: somme.manutenzione / periodo },
    { chiave: 'altro', nome: 'Altro', mese: somme.altro / periodo }
  ].filter(v => v.mese >= 0.5).map(v => ({ ...v, mese: arrotonda(v.mese) })).sort((a, b) => b.mese - a.mese);
  const totaleMese = arrotonda(voci.reduce((s, v) => s + v.mese, 0));
  const km = kmAuto(config).percorsi;
  return {
    data, prezzo, valore: arrotonda(valore), valoreNoto, mesi, voci, totaleMese,
    alKm: km > 0 ? arrotonda((totaleMese * mesi) / km) : null,
    senzaAssicurazione: somme.annuali === 0,
    senzaCarburante: somme.carburante === 0,
    daStima: Boolean(stima),
    pocoStorico: mesi < 6,
    categorie: [...scelte]
  };
}
