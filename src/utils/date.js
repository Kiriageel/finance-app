// Helper date condivisi per automazioni, proiezioni e calendario scadenze.

const MESI_PER_FREQUENZA = {
  Mensile: 1,
  Trimestrale: 3,
  Semestrale: 6,
  Annuale: 12
};

/**
 * Restituisce una NUOVA data avanzata di un periodo in base alla frequenza.
 * A differenza di Date#setMonth non "sfora" nel mese successivo:
 * 31 gennaio + 1 mese = 28/29 febbraio (e non 3 marzo, che salterebbe febbraio).
 * Ritorna null per frequenze sconosciute.
 */
export function avanzaScadenza(data, frequenza) {
  const mesi = MESI_PER_FREQUENZA[frequenza];
  if (!mesi) return null;
  const d = new Date(data);
  const giorno = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + mesi);
  const ultimoGiorno = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(giorno, ultimoGiorno));
  return d;
}

/** Converte un importo ricorrente nel suo equivalente mensile. */
export function importoMensile(spesa) {
  const v = Number(spesa?.importo || 0);
  const mesi = MESI_PER_FREQUENZA[spesa?.frequenza] || 1;
  return v / mesi;
}

/** Chiave "YYYY-MM" del mese corrente (ora locale). */
export function meseCorrenteYM(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Data dei backup (ISO, oppure secondi dal 2001 dell'app SwiftUI) → ISO; non valida = adesso. */
export function parseAppleOrISODate(val) {
  if (!val && val !== 0) return new Date().toISOString();
  if (typeof val === 'number') {
    // Swift JSONEncoder usa timeIntervalSinceReferenceDate (1 Gen 2001 = 978307200 sec Unix)
    if (val < 2000000000) {
      return new Date((val + 978307200) * 1000).toISOString();
    }
    return new Date(val).toISOString();
  }
  const parsed = new Date(val);
  return isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

/**
 * Rate mensili già scadute a `oggi` per un mutuo stipulato il `dataStipula`: la prima scade un
 * mese dopo la stipula, poi ogni mese nello stesso giorno (31 → ultimo giorno dei mesi corti).
 * Conta il giorno, non solo il mese: il 6 dicembre la rata del 28 dicembre non è ancora pagata.
 */
export function rateScaduteDalla(dataStipula, oggi = new Date()) {
  const inizio = new Date(dataStipula);
  if (isNaN(inizio)) return 0;
  let mesi = (oggi.getFullYear() - inizio.getFullYear()) * 12 + (oggi.getMonth() - inizio.getMonth());
  const ultimoGiorno = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
  if (oggi.getDate() < Math.min(inizio.getDate(), ultimoGiorno)) mesi--;
  return Math.max(0, mesi);
}
