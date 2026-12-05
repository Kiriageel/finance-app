// Logica pura delle notifiche (senza rete): quali messaggi mandare oggi e a chi.
// I file che iniziano con "_" in /api non diventano funzioni Vercel.

const FUSO = 'Europe/Rome';

/** Data 'YYYY-MM-DD' nel fuso italiano. */
export function dataRoma(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
}

export function aggiungiGiorni(ymd, n) {
  const [y, m, g] = ymd.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, g + n));
  return d.toISOString().slice(0, 10);
}

const eur = v => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Math.abs(Number(v) || 0));

function meseScorso(ymd) {
  const [y, m] = ymd.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function nomeMese(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('it-IT', { month: 'long', timeZone: 'UTC' });
}

/**
 * @param spese       righe di spese_ricorrenti { user_id, nome, importo, data_prossima_scadenza }
 * @param iscrizioni  righe di push_iscrizioni { endpoint, user_id, scadenze, report_mensile, ... }
 * @param adesso      istante dell'esecuzione
 * @returns [{ iscrizione, messaggio: { titolo, corpo, url, tag } }]
 */
export function pianificaNotifiche({ spese = [], iscrizioni = [], adesso = new Date() }) {
  const oggi = dataRoma(adesso);
  const domani = aggiungiGiorni(oggi, 1);
  const invii = [];

  // Scadenze di domani, raggruppate per utente (una sola notifica anche con più addebiti)
  const perUtente = new Map();
  for (const s of spese) {
    if (!s.data_prossima_scadenza || dataRoma(s.data_prossima_scadenza) !== domani) continue;
    if (!perUtente.has(s.user_id)) perUtente.set(s.user_id, []);
    perUtente.get(s.user_id).push(s);
  }

  for (const [userId, lista] of perUtente) {
    lista.sort((a, b) => Math.abs(b.importo) - Math.abs(a.importo));
    const totale = lista.reduce((t, s) => t + Math.abs(Number(s.importo) || 0), 0);
    const messaggio = lista.length === 1
      ? { titolo: `Domani: ${lista[0].nome}`, corpo: `Addebito automatico di ${eur(lista[0].importo)}.` }
      : {
          titolo: `Domani ${lista.length} addebiti automatici · ${eur(totale)}`,
          corpo: lista.slice(0, 4).map(s => `${s.nome} ${eur(s.importo)}`).join(' · ') + (lista.length > 4 ? ` e altri ${lista.length - 4}` : '')
        };
    for (const isc of iscrizioni) {
      if (isc.user_id === userId && isc.scadenze) {
        invii.push({ iscrizione: isc, messaggio: { ...messaggio, url: '/?tab=conti', tag: `scadenze-${domani}` } });
      }
    }
  }

  // Il primo del mese: promemoria del report del mese appena concluso
  if (oggi.endsWith('-01')) {
    const mese = meseScorso(oggi);
    for (const isc of iscrizioni) {
      if (!isc.report_mensile) continue;
      invii.push({
        iscrizione: isc,
        messaggio: {
          titolo: `Il report di ${nomeMese(mese)} è pronto`,
          corpo: 'Tocca per vedere entrate, uscite e risparmio del mese. Ricordati anche il backup mensile.',
          url: `/?report=${mese}`,
          tag: `report-${mese}`
        }
      });
    }
  }
  return invii;
}
