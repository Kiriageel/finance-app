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

/** Rate non pagate tra due giorni compresi. I dati arrivano dal dispositivo: se sono rovinati si ignorano. */
function rateTra(valore, da, a) {
  let piani = valore;
  if (typeof valore === 'string') {
    try { piani = JSON.parse(valore); } catch { return []; }
  }
  if (!Array.isArray(piani)) return [];
  return piani.flatMap(p => (Array.isArray(p?.rate) ? p.rate : [])
    .filter(r => r && !r.pagata && r.data >= da && r.data <= a)
    .map(r => ({ nome: String(p.nome || 'Scadenza').slice(0, 60), importo: Number(r.importo) > 0 ? Number(r.importo) : null, giorno: r.data })));
}

export function eDomenica(adesso) {
  return new Date(`${dataRoma(adesso)}T12:00:00Z`).getUTCDay() === 0;
}

/** Quota (0-1) di un conto che appartiene all'utente: stessa regola di utils/cointestato.js. */
function quotaDi(cointestati, contoId) {
  const q = Number(cointestati?.[contoId]?.quota);
  return q > 0 && q < 100 ? q / 100 : 1;
}

/**
 * Riepilogo della settimana di UN utente: spese degli ultimi 7 giorni, oggi compreso, contro i 7 prima
 * (stesso conto di spesaSettimanale: è il numero che si legge in Home) e cosa scade nei prossimi 7.
 * @param movimenti   { data, importo, categoria_id, conto_id }
 * @param cointestati preferenza dei conti cointestati (JSON o già letta)
 * @returns { titolo, corpo, url, tag } | null se non c'è niente da dire
 */
export function riepilogoSettimana({ movimenti = [], categorie = [], cointestati = null, spese = [], piani = null, bollette = [], adesso = new Date() }) {
  const oggi = dataRoma(adesso);
  const da7 = aggiungiGiorni(oggi, -6), da14 = aggiungiGiorni(oggi, -13);
  let quote = cointestati;
  if (typeof cointestati === 'string') {
    try { quote = JSON.parse(cointestati); } catch { quote = null; }
  }
  let speso = 0, prima = 0;
  const perCategoria = new Map();
  for (const t of movimenti) {
    const imp = Number(t.importo) || 0;
    if (!t.data || !t.categoria_id || imp >= 0) continue;
    const g = dataRoma(t.data);
    if (g < da14 || g > oggi) continue;
    const mio = Math.round(-imp * quotaDi(quote, t.conto_id) * 100) / 100;
    if (g < da7) { prima += mio; continue; }
    speso += mio;
    perCategoria.set(t.categoria_id, (perCategoria.get(t.categoria_id) || 0) + mio);
  }

  const domani = aggiungiGiorni(oggi, 1), traSette = aggiungiGiorni(oggi, 7);
  const nelPeriodo = g => g >= domani && g <= traSette;
  const inArrivo = [
    ...spese.filter(s => s.data_prossima_scadenza)
      .map(s => ({ nome: s.nome, importo: Number(s.importo) || null, giorno: dataRoma(s.data_prossima_scadenza) })),
    ...bollette.filter(b => !b.pagata_il && !b.storica)
      .map(b => ({ nome: b.fornitore, importo: Number(b.importo) || null, giorno: String(b.scadenza).slice(0, 10) })),
    ...rateTra(piani, domani, traSette)
  ].filter(s => nelPeriodo(s.giorno)).sort((a, b) => a.giorno.localeCompare(b.giorno));
  if (speso === 0 && !inArrivo.length) return null;

  const righe = [];
  if (speso > 0 && prima > 0) {
    const diff = Math.round((speso - prima) * 100) / 100;
    righe.push(diff === 0 ? 'Come i 7 giorni prima.' : `${eur(diff)} in ${diff > 0 ? 'più' : 'meno'} dei 7 giorni prima.`);
  }
  const nomi = new Map(categorie.map(c => [c.id, c.nome]));
  const prime = [...perCategoria].sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (prime.length) righe.push(prime.map(([id, v]) => `${nomi.get(id) || 'Altro'} ${eur(v)}`).join(' · '));
  if (inArrivo.length) {
    const elenco = inArrivo.slice(0, 3).map(s => `${s.nome}${s.importo ? ` ${eur(s.importo)}` : ''}`).join(' · ');
    righe.push(`In arrivo: ${elenco}${inArrivo.length > 3 ? ` e ${inArrivo.length - 3 === 1 ? 'un\'altra' : `altre ${inArrivo.length - 3}`}` : ''}`);
  }
  return {
    titolo: speso > 0 ? `Questa settimana hai speso ${eur(speso)}` : 'Nessuna spesa questa settimana',
    corpo: righe.join('\n'),
    url: '/?tab=dashboard',
    tag: `settimana-${oggi}`
  };
}

/**
 * @param spese       righe di spese_ricorrenti { user_id, nome, importo, data_prossima_scadenza }
 * @param iscrizioni  righe di push_iscrizioni { endpoint, user_id, scadenze, report_mensile, ... }
 * @param piani       [{ user_id, piani }] scadenze irregolari di ogni utente (JSON della preferenza, o già lette)
 * @param settimane   [{ user_id, movimenti, categorie, cointestati, bollette }] solo la domenica (vedi riepilogoSettimana)
 * @param adesso      istante dell'esecuzione
 * @returns [{ iscrizione, messaggio: { titolo, corpo, url, tag } }]
 */
export function pianificaNotifiche({ spese = [], iscrizioni = [], piani = [], settimane = [], adesso = new Date() }) {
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
    const lista = rateTra(valore, traSette, traSette);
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

  // La domenica: com'è andata la settimana e cosa arriva
  if (eDomenica(adesso)) {
    for (const s of settimane) {
      const destinatari = iscrizioni.filter(isc => isc.user_id === s.user_id && isc.riepilogo_settimanale);
      const messaggio = destinatari.length ? riepilogoSettimana({
        ...s,
        spese: spese.filter(x => x.user_id === s.user_id),
        piani: piani.find(x => x.user_id === s.user_id)?.piani,
        adesso
      }) : null;
      if (messaggio) for (const iscrizione of destinatari) invii.push({ iscrizione, messaggio });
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
