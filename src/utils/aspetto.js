// Aspetto di categorie e conti: icona e colore coerenti in tutta l'app.
//
// Categorie: l'icona si deduce dal nome (le categorie create dall'app hanno nomi SF Symbols dell'app iOS
// o "tag"), il colore usa colore_hex solo se personalizzato; i colori predefiniti (rosso/verde/blu)
// vengono sostituiti da una tinta stabile derivata dal nome, così ogni categoria è riconoscibile.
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

// Tinte leggibili su sfondo scuro (Tailwind 400)
export const PALETTE = [
  '#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#fb923c',
  '#a3e635', '#e879f9', '#2dd4bf', '#facc15', '#818cf8', '#fb7185', '#4ade80', '#38bdf8'
];

const COLORI_PREDEFINITI = new Set(['#3b82f6', '#ff3b30', '#34c759', '']);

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

/** Colore esadecimale di una categoria. */
export function coloreCategoria(cat) {
  if (!cat) return '#60a5fa';
  const hex = String(cat.colore_hex || '').toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(hex) && !COLORI_PREDEFINITI.has(hex)) return hex;
  return PALETTE[hash(cat.nome || cat.id || '') % PALETTE.length];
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
