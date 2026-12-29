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

/** Rate non pagate di un giorno. I dati arrivano dal dispositivo: se sono rovinati si ignorano. */
function rateDel(valore, ymd) {
  let piani = valore;
  if (typeof valore === 'string') {
    try { piani = JSON.parse(valore); } catch { return []; }
  }
  if (!Array.isArray(piani)) return [];
  return piani.flatMap(p => (Array.isArray(p?.rate) ? p.rate : [])
    .filter(r => r && !r.pagata && r.data === ymd)
    .map(r => ({ nome: String(p.nome || 'Scadenza').slice(0, 60), importo: Number(r.importo) > 0 ? Number(r.importo) : null })));
}

/**
 * @param spese       righe di spese_ricorrenti { user_id, nome, importo, data_prossima_scadenza }
 * @param iscrizioni  righe di push_iscrizioni { endpoint, user_id, scadenze, report_mensile, ... }
 * @param piani       [{ user_id, piani }] scadenze irregolari di ogni utente (JSON della preferenza, o già lette)
 * @param adesso      istante dell'esecuzione
 * @returns [{ iscrizione, messaggio: { titolo, corpo, url, tag } }]
 */
export function pianificaNotifiche({ spese = [], iscrizioni = [], piani = [], adesso = new Date() }) {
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

  // Scadenze da pagare a mano (auto, condominio…): avviso sette giorni prima, il tempo di organizzarsi
  const traSette = aggiungiGiorni(oggi, 7);
  for (const { user_id: userId, piani: valore } of piani) {
    const lista = rateDel(valore, traSette);
    if (!lista.length) continue;
    const giorno = new Date(`${traSette}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const testo = r => `${r.nome}${r.importo ? ` ${eur(r.importo)}` : ''}`;
    const messaggio = {
      titolo: lista.length === 1 ? `Tra 7 giorni: ${lista[0].nome}` : `Tra 7 giorni ${lista.length} scadenze`,
      corpo: lista.length === 1
        ? `Scade il ${giorno}${lista[0].importo ? `, circa ${eur(lista[0].importo)}` : ''}.`
        : `Il ${giorno}: ${lista.slice(0, 4).map(testo).join(' · ')}${lista.length > 4 ? ` e altre ${lista.length - 4}` : ''}`,
      url: '/?tab=conti',
      tag: `irregolari-${traSette}`
    };
    for (const isc of iscrizioni) {
      if (isc.user_id === userId && isc.scadenze) invii.push({ iscrizione: isc, messaggio });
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
