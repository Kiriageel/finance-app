// Aspetto di categorie e conti: icona e colore coerenti in tutta l'app.
//
// Categorie: l'icona si deduce dal nome; il colore dalla famiglia dell'icona, così il colore dice già il
// tema anche nel grafico a torta: entrate sempre in verde, casa e bollette in rosso, cibo in arancio,
// trasporti in blu, svago in viola, salute in rosa, persona/shopping in giallo, finanza in azzurro.
// Dentro la famiglia la tonalità varia (stabile per nome), per distinguere categorie dello stesso tema.
// Conti: colore scelto dall'utente (impostazione sincronizzata finance_app_colori_conti) o, in mancanza,
// assegnato in base all'ordine di creazione.

import {
  ShoppingCart, Utensils, Car, Fuel, Home, Zap, HeartPulse, Pill, Tv, Plane, Briefcase, Gamepad2, Shirt,
  Gift, PawPrint, GraduationCap, Landmark, Bus, Smartphone, Dumbbell, Coffee, Wifi, Baby, Wrench, Receipt,
  PiggyBank, TrendingUp, Banknote, Music, BookOpen, Scissors, Tag, Repeat, Train, Droplets, Flame,
  ShieldCheck, Film, Sparkles, Wallet, Percent, Stethoscope, ShoppingBag, Pizza, Bike, Beer
} from 'lucide-react';

// Ordine = priorità: la prima regola che corrisponde vince. Parole intere o prefissi (es. "ristor").
const REGOLE_ICONE = [
  [/stipend|salar|busta paga/, Briefcase],
  [/rimbors|cashback/, Repeat],
  [/interess|dividend|cedol/, Percent],
  [/investim|\betf\b|\bpac\b|borsa|trading/, TrendingUp],
  [/risparm|accantonam/, PiggyBank],
  [/regal|dono/, Gift],
  [/entrat|bonus|premi|vendit|incass/, Banknote],
  [/spesa|supermerc|alimentar|esselunga|conad|coop|lidl/, ShoppingCart],
  [/ristor|pranz|cena|sushi|delivery|glovo|deliveroo|just ?eat/, Utensils],
  [/pizz/, Pizza],
  [/\bbar\b|caff|colazion/, Coffee],
  [/aperitiv|birr|pub|cocktail/, Beer],
  [/benzin|carbur|diesel|gasolio|ricaric.*auto/, Fuel],
  [/auto|macchin|assicuraz.*auto|bollo|parchegg|pedagg|telepass|meccanic/, Car],
  [/treno|trenital|italo/, Train],
  [/bus|metro|trasport|atm|taxi|uber/, Bus],
  [/bici|monopattin/, Bike],
  [/viagg|vacanz|hotel|volo|aere|airbnb|booking/, Plane],
  [/mutuo|affitt|casa|condomin|arred|ikea/, Home],
  [/luce|elettric|energia|bollett/, Zap],
  [/\bgas\b|riscaldam/, Flame],
  [/acqua/, Droplets],
  [/internet|fibra|wifi/, Wifi],
  [/telefon|cellular|smartphone|mobile/, Smartphone],
  [/abbonam|netflix|spotify|disney|prime|streaming|tv/, Tv],
  [/cinema|film|teatr/, Film],
  [/music|concert/, Music],
  [/medic|visit|dentist|ospedal|analisi/, Stethoscope],
  [/farmac|medicin/, Pill],
  [/salute|benesser/, HeartPulse],
  [/palestr|sport|fitness|piscin/, Dumbbell],
  [/abbigliam|vestit|scarpe|moda/, Shirt],
  [/shopping|acquist|amazon/, ShoppingBag],
  [/parrucch|barbier|estetist|bellezz|cosmet/, Scissors],
  [/animal|veterin|cane|gatto|pet/, PawPrint],
  [/bambin|figli|asilo|scuola/, Baby],
  [/istruz|corso|universit|formaz/, GraduationCap],
  [/libr|edicol|giornal/, BookOpen],
  [/svago|giochi|hobby|videogio|gaming/, Gamepad2],
  [/tasse|impost|f24|tribut|commission|banca/, Landmark],
  [/assicuraz/, ShieldCheck],
  [/manutenz|riparaz|bricol/, Wrench],
  [/bollo|multa|sanzion/, Receipt],
  [/pulizi|igien|detersiv/, Sparkles],
  [/contant|prelev/, Wallet]
];

// Famiglie di colore (tinte Tailwind 300-600, leggibili su sfondo scuro)
const FAMIGLIE = {
  entrate: ['#34d399', '#4ade80', '#a3e635', '#2dd4bf', '#10b981', '#86efac', '#22c55e', '#6ee7b7'],
  casa: ['#f87171', '#ef4444', '#fb7185', '#f43f5e', '#fca5a5', '#e11d48'],
  cibo: ['#fb923c', '#f97316', '#fbbf24', '#f59e0b', '#fdba74', '#ea580c'],
  trasporti: ['#60a5fa', '#3b82f6', '#38bdf8', '#0ea5e9', '#93c5fd', '#818cf8'],
  svago: ['#a78bfa', '#8b5cf6', '#c084fc', '#a855f7', '#c4b5fd', '#7c3aed'],
  salute: ['#f472b6', '#ec4899', '#f9a8d4', '#db2777'],
  persona: ['#facc15', '#eab308', '#fde047', '#ca8a04'],
  finanza: ['#22d3ee', '#06b6d4', '#67e8f9', '#0891b2'],
  altro: ['#94a3b8', '#a1a1aa', '#cbd5e1', '#a8a29e']
};

const FAMIGLIA_ICONA = new Map([
  [Briefcase, 'finanza'], [Repeat, 'finanza'], [Percent, 'finanza'], [TrendingUp, 'finanza'], [PiggyBank, 'finanza'],
  [Banknote, 'finanza'], [Landmark, 'finanza'], [ShieldCheck, 'finanza'], [Receipt, 'finanza'], [Wallet, 'finanza'],
  [ShoppingCart, 'cibo'], [Utensils, 'cibo'], [Pizza, 'cibo'], [Coffee, 'cibo'], [Beer, 'cibo'],
  [Fuel, 'trasporti'], [Car, 'trasporti'], [Train, 'trasporti'], [Bus, 'trasporti'], [Bike, 'trasporti'], [Plane, 'trasporti'],
  [Home, 'casa'], [Zap, 'casa'], [Flame, 'casa'], [Droplets, 'casa'], [Wifi, 'casa'], [Smartphone, 'casa'], [Wrench, 'casa'], [Sparkles, 'casa'],
  [Tv, 'svago'], [Film, 'svago'], [Music, 'svago'], [Gamepad2, 'svago'], [BookOpen, 'svago'], [GraduationCap, 'svago'],
  [Stethoscope, 'salute'], [Pill, 'salute'], [HeartPulse, 'salute'], [Dumbbell, 'salute'],
  [Shirt, 'persona'], [ShoppingBag, 'persona'], [Scissors, 'persona'], [PawPrint, 'persona'], [Baby, 'persona'], [Gift, 'persona']
]);

/** Famiglia di colore di una categoria (entrate sempre verdi). */
export function famigliaCategoria(cat) {
  if (!cat) return 'altro';
  if (cat.is_entrata) return 'entrate';
  return FAMIGLIA_ICONA.get(iconaCategoria(cat)) || 'altro';
}

// Tinte leggibili su sfondo scuro (Tailwind 400): colori dei conti
export const PALETTE = [
  '#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#fb923c',
  '#a3e635', '#e879f9', '#2dd4bf', '#facc15', '#818cf8', '#fb7185', '#4ade80', '#38bdf8'
];


function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const cacheIcone = new Map();

/** Componente icona lucide per una categoria (null = giroconto/obiettivo, gestiti dal chiamante). */
export function iconaCategoria(cat) {
  if (!cat) return Tag;
  const nome = (cat.nome || '').toLowerCase();
  if (cacheIcone.has(nome)) return cacheIcone.get(nome);
  const regola = REGOLE_ICONE.find(([re]) => re.test(nome));
  const icona = regola ? regola[1] : (cat.is_entrata ? Banknote : Tag);
  cacheIcone.set(nome, icona);
  return icona;
}

// Tonalità assegnate in ordine alfabetico dentro ogni famiglia: due categorie dello stesso tema non hanno
// lo stesso colore (finché la famiglia ha tonalità a sufficienza). Le imposta App quando cambiano le categorie.
const tonalitaAssegnate = new Map();

export function assegnaColoriCategorie(categorie = []) {
  tonalitaAssegnate.clear();
  const perFamiglia = new Map();
  for (const c of [...categorie].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'it'))) {
    const f = famigliaCategoria(c);
    if (!perFamiglia.has(f)) perFamiglia.set(f, []);
    perFamiglia.get(f).push(c);
  }
  for (const [f, lista] of perFamiglia) {
    lista.forEach((c, i) => tonalitaAssegnate.set(c.id, FAMIGLIE[f][i % FAMIGLIE[f].length]));
  }
}

/** Colore esadecimale di una categoria: famiglia del tema, tonalità distinta per categoria. */
export function coloreCategoria(cat) {
  if (!cat) return '#60a5fa';
  if (cat.id && tonalitaAssegnate.has(cat.id)) return tonalitaAssegnate.get(cat.id);
  const famiglia = FAMIGLIE[famigliaCategoria(cat)];
  return famiglia[hash((cat.nome || cat.id || '').trim().toLowerCase()) % famiglia.length];
}

// ---------------- Conti ----------------
export const CHIAVE_COLORI_CONTI = 'finance_app_colori_conti';

export function leggiColoriConti() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_COLORI_CONTI) || '{}') || {};
  } catch {
    return {};
  }
}

/** Mappa { contoId: colore } per tutti i conti (scelta utente o colore per ordine di creazione). */
export function mappaColoriConti(conti = [], scelti = leggiColoriConti()) {
  const mappa = {};
  conti.forEach((c, i) => {
    mappa[c.id] = scelti[c.id] || PALETTE[i % PALETTE.length];
  });
  return mappa;
}

/** Sfondo traslucido da un colore esadecimale (per badge e icone). */
export function sfondoTenue(hex, alpha = 0.15) {
  const n = parseInt(String(hex).slice(1), 16);
  if (Number.isNaN(n)) return `rgba(96,165,250,${alpha})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Stesso colore più scuro (fattore 0–1 sui canali RGB): per la variazione di tono delle carte dei conti. */
export function scurisci(hex, fattore = 0.85) {
  const n = parseInt(String(hex).slice(1), 16);
  if (!/^#[0-9a-f]{6}$/i.test(String(hex)) || Number.isNaN(n)) return hex;
  const f = Math.max(0, Math.min(1, fattore));
  const canale = v => Math.round(v * f).toString(16).padStart(2, '0');
  return `#${canale((n >> 16) & 255)}${canale((n >> 8) & 255)}${canale(n & 255)}`;
}

// Colori delle card degli obiettivi (a rotazione, uguali in Dashboard e Portafoglio)
export const COLORI_OBIETTIVI = ['#F5D565', '#F59BB1', '#6AA2FF', '#4FC7AC', '#ABA9FF', '#FFB06B'];
