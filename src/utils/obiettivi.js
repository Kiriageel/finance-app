// Obiettivi con una data: quanto mettere da parte al mese e quando si arriva al ritmo attuale. Puro e testato:
// test-obiettivi-auto.mjs. Le date sono una preferenza sincronizzata { [id obiettivo]: 'AAAA-MM-GG' }: nessuna
// migrazione SQL (la tabella obiettivi non ha una colonna per la scadenza).
import { importoMensile } from './date.js';

export const CHIAVE_DATE_OBIETTIVI = 'finance_app_obiettivi_date';
const GIORNO = 86400000;
const MESE = 30.44;
const utc = iso => Date.parse(`${iso}T00:00:00Z`);
const locale = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

export function leggiDateObiettivi(testo = localStorage.getItem(CHIAVE_DATE_OBIETTIVI)) {
  try {
    const d = JSON.parse(testo || '{}');
    if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
    return Object.fromEntries(Object.entries(d).filter(([, v]) => /^20\d{2}-\d{2}-\d{2}$/.test(v)));
  } catch {
    return {};
  }
}

/** Nuova mappa con la data dell'obiettivo impostata, o tolta se vuota. */
export function conData(date, id, data) {
  const { [id]: _tolta, ...altre } = date;
  return data ? { ...altre, [id]: data } : altre;
}

/**
 * Quanto si mette da parte al mese: le automazioni collegate, oppure la media dei versamenti degli ultimi
 * 90 giorni se è più alta (i versamenti automatici hanno la stessa nota: sommarli li conterebbe due volte).
 */
export function ritmoObiettivo({ obiettivo, transazioni = [], ricorrenti = [], oggi = new Date() }) {
  const automatico = ricorrenti.filter(s => s.obiettivo_collegato_id === obiettivo.id)
    .reduce((s, r) => s + Math.abs(importoMensile(r)), 0);
  const nota = `Versamento: ${obiettivo.nome}`;
  const fine = locale(oggi);
  let versati = 0;
  for (const t of transazioni) {
    if (t.categoria_id || t.nota !== nota || !(Number(t.importo) < 0) || !t.data) continue;
    const giorni = (fine - utc(String(t.data).slice(0, 10))) / GIORNO;
    if (giorni >= 0 && giorni < 90) versati -= Number(t.importo);
  }
  // Un obiettivo appena creato si divide per i mesi di vita, non per tre
  const vita = obiettivo.created_at ? (oggi.getTime() - Date.parse(obiettivo.created_at)) / GIORNO / MESE : 3;
  return Math.max(automatico, versati / Math.min(3, Math.max(1, vita || 3)));
}

/**
 * @returns { stato, mancano, alMese, ritmo, arrivo, inTempo }
 *  stato: 'raggiunto' | 'passata' (data trascorsa) | 'data' | 'libero' (senza data)
 *  alMese: euro interi al mese per arrivare in tempo; arrivo: Date al ritmo attuale (null se fermo o oltre 30 anni)
 */
export function pianoObiettivo({ obiettivo, data, transazioni, ricorrenti, oggi = new Date() }) {
  const mancano = Math.max(0, (Number(obiettivo.importo_target) || 0) - (Number(obiettivo.importo_attuale) || 0));
  if (mancano <= 0) return { stato: 'raggiunto', mancano: 0 };
  const ritmo = ritmoObiettivo({ obiettivo, transazioni, ricorrenti, oggi });
  const mesiArrivo = ritmo > 0 ? Math.ceil(mancano / ritmo) : Infinity;
  const arrivo = mesiArrivo <= 360 ? new Date(oggi.getFullYear(), oggi.getMonth() + mesiArrivo, 1) : null;
  if (!data) return { stato: 'libero', mancano, ritmo, arrivo };
  const giorni = (utc(data) - locale(oggi)) / GIORNO;
  if (giorni < 0) return { stato: 'passata', mancano, ritmo, arrivo };
  const alMese = Math.ceil(mancano / Math.max(1, Math.round(giorni / MESE)));
  return { stato: 'data', mancano, alMese, ritmo, arrivo, inTempo: ritmo >= alMese * 0.98 };
}

/** Le righe da mostrare sulla scheda, dalla più importante. `euro` formatta gli importi interi. */
export function testiObiettivo(p, data, euro) {
  const mese = d => d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
  const pronto = p.arrivo ? `Al ritmo attuale: pronto per ${mese(p.arrivo)}` : null;
  if (p.stato === 'raggiunto') return ['Obiettivo raggiunto'];
  if (p.stato === 'libero') return pronto ? [pronto] : [];
  if (p.stato === 'passata') return [`La data è passata e mancano ${euro(p.mancano)}`, pronto].filter(Boolean);
  const servono = `Per ${mese(new Date(`${data}T12:00:00`))} servono ${euro(p.alMese)} al mese`;
  if (!(p.ritmo > 0)) return [servono];
  return [servono, p.inTempo ? `Ne metti ${euro(p.ritmo)}: sei in linea` : `Ne metti ${euro(p.ritmo)}: ne mancano ${euro(Math.max(1, p.alMese - Math.round(p.ritmo)))}`];
}
