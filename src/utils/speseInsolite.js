// Spese insolite degli ultimi giorni (riga in Home, solo quando serve): possibili doppi addebiti e importi
// molto più alti del solito per la stessa voce. Puro e testato: test-spese-insolite.mjs.
// Criteri stretti: meglio un avviso in meno che uno sbagliato ogni settimana.
import { giornoISO } from './cruscotto.js';
import { chiaveFornitore } from './abbonamenti.js';

export const CHIAVE_INSOLITE_VISTE = 'finance_app_insolite_viste'; // [id dei movimenti segnati come giusti]
const MAX_VISTE = 60;

export const SOGLIE_INSOLITE = {
  giorni: 14,            // si guardano solo i movimenti recenti
  minimoDoppio: 10,      // sotto, due importi uguali sono normali (caffè, biglietti)
  storicoVoce: 4,        // movimenti precedenti necessari per dire "di solito"
  storicoCategoria: 8,   // lo stesso, quando la nota è vuota e si confronta con la categoria
};

const giornoTx = t => String(t.data).substring(0, 10);
const numeroGiorno = iso => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const arrotonda = v => Math.round(v * 100) / 100;
const chiave = t => chiaveFornitore(String(t.nota || '').replace(/^Addebito automatico(?: \(anticipato\))?: /, ''));

function mediana(valori) {
  const v = [...valori].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function leggiViste(testo = localStorage.getItem(CHIAVE_INSOLITE_VISTE)) {
  try {
    const v = JSON.parse(testo || '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function conVista(viste, id) {
  return [...viste.filter(x => x !== String(id)), String(id)].slice(-MAX_VISTE);
}

/**
 * @returns [{ tx, tipo: 'doppio', altra } | { tx, tipo: 'alto', solito }] dal più recente
 */
export function speseInsolite({ transazioni = [], viste = [], oggi = new Date() }) {
  const oggiISO = giornoISO(oggi);
  const dal = giornoISO(new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - SOGLIE_INSOLITE.giorni));
  const storicoDal = giornoISO(new Date(oggi.getFullYear(), oggi.getMonth() - 13, oggi.getDate()));
  const giaViste = new Set(viste);

  // Gruppi per voce (stessa nota e categoria; nota vuota = solo categoria), dal più vecchio
  const gruppi = new Map();
  for (const t of transazioni) {
    if (!t.categoria_id || !t.data || !(Number(t.importo) < 0)) continue;
    const g = giornoTx(t);
    if (g < storicoDal || g > oggiISO) continue;
    const voce = chiave(t);
    const k = `${t.categoria_id}|${voce}`;
    if (!gruppi.has(k)) gruppi.set(k, { voce, righe: [] });
    gruppi.get(k).righe.push({ t, g, importo: arrotonda(-Number(t.importo)) });
  }

  const trovate = [];
  for (const { voce, righe } of gruppi.values()) {
    righe.sort((a, b) => a.g.localeCompare(b.g));
    if (righe[righe.length - 1].g < dal) continue;

    // Coppie dello stesso importo, stesso conto, a non più di un giorno di distanza
    const coppie = [];
    for (let i = 1; i < righe.length; i++) {
      for (let j = i - 1; j >= 0 && numeroGiorno(righe[i].g) - numeroGiorno(righe[j].g) <= 1; j--) {
        if (righe[i].importo === righe[j].importo && righe[i].t.conto_id === righe[j].t.conto_id) {
          coppie.push({ dopo: righe[i], prima: righe[j] });
          break;
        }
      }
    }

    righe.forEach((r, i) => {
      if (r.g < dal || giaViste.has(String(r.t.id))) return;
      const coppia = coppie.find(c => c.dopo === r);
      if (coppia && r.importo >= SOGLIE_INSOLITE.minimoDoppio) {
        // Già successo in passato con lo stesso importo (es. treno andata e ritorno): è un'abitudine
        const abituale = coppie.some(c => c.dopo.g < dal && c.dopo.importo === r.importo);
        if (!abituale) {
          trovate.push({ tx: r.t, tipo: 'doppio', altra: coppia.prima.t });
          return;
        }
      }
      const prima = righe.slice(0, i).map(x => x.importo);
      if (prima.length < (voce ? SOGLIE_INSOLITE.storicoVoce : SOGLIE_INSOLITE.storicoCategoria)) return;
      const solito = mediana(prima);
      const massimo = Math.max(...prima);
      const alto = voce
        ? r.importo >= solito * 2 && r.importo >= massimo * 1.25 && r.importo - solito >= 30
        : r.importo >= solito * 2.5 && r.importo >= massimo * 1.5 && r.importo - solito >= 50;
      if (alto) trovate.push({ tx: r.t, tipo: 'alto', solito: arrotonda(solito) });
    });
  }
  return trovate.sort((a, b) => giornoTx(b.tx).localeCompare(giornoTx(a.tx)));
}
