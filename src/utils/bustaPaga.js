// Busta paga dalle email: lettura del cedolino (testo del PDF) e movimento dello stipendio.
// leggiBustaPaga gira DENTRO lo script Google Apps Script dell'utente (copiata con toString() in scriptApps):
// deve restare autosufficiente (niente import, niente costanti esterne). All'app arrivano solo
// mese, netto, data valuta, tredicesima e i tre importi del fondo pensione (TFR destinato, contributi,
// quota deducibile): codice fiscale, IBAN e il resto del cedolino restano in Gmail.

/**
 * Legge un cedolino (testo estratto dal PDF). Scarta invece di indovinare:
 * il netto deve essere uguale a Totale Competenze − Totale Trattenute.
 * @param {string} testo     testo del PDF (l'ordine delle righe può variare con la conversione)
 * @param {string} nomeFile  es. "2026_12_D_CED_ORD_COGNOME_NOME.pdf" (anno e mese, se presenti, devono coincidere)
 * @returns {{ ok: true, busta: { mese, netto, data_valuta, tredicesima } } | { ok: false, motivo: string }}
 */
export function leggiBustaPaga(testo, nomeFile) {
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const t = String(testo || '').replace(/\u00a0/g, ' ');
  if (t.length < 200) return { ok: false, motivo: 'testo del cedolino vuoto o illeggibile' };

  const numero = (s) => Number(s.replace(/\./g, '').replace(',', '.'));
  const RE_IMPORTO = /(?:^|[^\d,.])(\d{1,3}(?:\.\d{3})*,\d{2})(?![\d,])/g;
  // Primi importi che seguono un'etichetta (entro 400 caratteri): la conversione del PDF può mettere
  // le etichette di una riga prima dei loro valori, quindi si tengono più candidati.
  const candidati = (etichetta) => {
    const out = [];
    const re = new RegExp(etichetta, 'gi');
    let m;
    while ((m = re.exec(t)) && out.length < 12) {
      const pezzo = t.slice(m.index + m[0].length, m.index + m[0].length + 400);
      RE_IMPORTO.lastIndex = 0;
      let x;
      let n = 0;
      while ((x = RE_IMPORTO.exec(pezzo)) && n < 4) { out.push({ v: numero(x[1]), pos: n }); n++; }
    }
    return out;
  };

  const netti = candidati('Netto a pagare');
  const competenze = candidati('Totale Competenze');
  const trattenute = candidati('Totale Trattenute');
  if (!netti.length) return { ok: false, motivo: 'manca "Netto a pagare"' };
  if (!competenze.length || !trattenute.length) return { ok: false, motivo: 'mancano i totali di competenze e trattenute' };

  // Controllo incrociato: si sceglie la terna coerente con i valori più vicini alle etichette
  let scelta = null;
  for (const n of netti) {
    for (const c of competenze) {
      for (const r of trattenute) {
        if (n.v > 0 && Math.abs(c.v - r.v - n.v) <= 0.02) {
          const peso = n.pos + c.pos + r.pos;
          if (!scelta || peso < scelta.peso) scelta = { netto: n.v, peso };
        }
      }
    }
  }
  if (!scelta) return { ok: false, motivo: 'il netto non corrisponde a competenze − trattenute' };
  if (scelta.netto < 100 || scelta.netto > 50000) return { ok: false, motivo: 'netto fuori dai limiti plausibili' };

  const per = new RegExp('Periodo di paga[\\s\\S]{0,120}?(' + MESI.join('|') + ')\\s+(\\d{4})', 'i').exec(t);
  if (!per) return { ok: false, motivo: 'manca il periodo di paga' };
  const anno = Number(per[2]);
  const meseNum = MESI.indexOf(per[1].toLowerCase()) + 1;
  const mese = anno + '-' + String(meseNum).padStart(2, '0');

  // Nome del file "AAAA_M_…" o "AAAA_MM_…" (settembre arriva come 2026_9_…)
  const f = /(?:^|\D)(20\d{2})_(\d{1,2})_/.exec(String(nomeFile || ''));
  if (f && (f[1] + '-' + f[2].padStart(2, '0')) !== mese) return { ok: false, motivo: 'il mese del nome del file non coincide con il periodo di paga' };

  // Data valuta: SOLO la prima data dopo l'etichetta (le successive potrebbero essere altre date, come quella
  // di stampa), accettata solo se vicina al mese di paga
  const inizio = Date.UTC(anno, meseNum - 1, 1) - 10 * 86400000;
  const fine = Date.UTC(anno, meseNum, 0) + 31 * 86400000;
  const dv = /Data valuta[\s\S]{0,200}?(\d{2})\/(\d{2})\/(\d{4})/i.exec(t);
  if (!dv) return { ok: false, motivo: 'manca la data valuta' };
  const msValuta = Date.UTC(Number(dv[3]), Number(dv[2]) - 1, Number(dv[1]));
  if (Number(dv[2]) < 1 || Number(dv[2]) > 12 || msValuta < inizio || msValuta > fine) {
    return { ok: false, motivo: 'data valuta lontana dal periodo di paga' };
  }
  const dataValuta = dv[3] + '-' + dv[2] + '-' + dv[1];

  const busta = { mese, netto: Math.round(scelta.netto * 100) / 100, data_valuta: dataValuta, tredicesima: /tredicesima/i.test(t) };

  // Fondo pensione (facoltativo: se le righe mancano o non tornano la busta resta valida, senza "fondo").
  // Primo importo entro 120 caratteri dall'etichetta.
  const primo = (etichetta) => {
    const m = new RegExp(etichetta, 'i').exec(t);
    if (!m) return null;
    const x = /(\d{1,3}(?:\.\d{3})*,\d{2})(?![\d,])/.exec(t.slice(m.index + m[0].length, m.index + m[0].length + 120));
    return x ? numero(x[1]) : null;
  };
  const tfr = primo('TFR dest\\.?\\s*F\\.?P\\.?C\\.?');
  const contributi = primo('Totale ctr\\.?\\s*F\\.?P\\.?C\\.?');
  const deducibile = primo('Tot\\.?\\s*ded\\.?\\s*mese\\s*F\\.?P\\.?C\\.?');
  if (tfr !== null && contributi !== null && tfr < busta.netto && contributi < busta.netto &&
      (deducibile === null || deducibile <= contributi + 0.01)) {
    busta.fondo = { tfr, contributi, deducibile };
  }

  return { ok: true, busta };
}

// ---------------------------------------------------------------------------
// Lato app: configurazione, movimento, controllo dei doppioni
// ---------------------------------------------------------------------------
const MESI_NOMI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** "dicembre 2026" */
export function nomeMeseBusta(mese) {
  const [a, m] = String(mese).split('-').map(Number);
  return `${MESI_NOMI[m - 1] || ''} ${a}`.trim();
}

/**
 * Conto e categoria dello stipendio: quelli scelti nella configurazione delle email,
 * altrimenti il conto chiamato "Conto Personale" e la categoria di entrata "Stipendio".
 */
export function configStipendio(config = {}, conti = [], categorie = []) {
  const s = config?.stipendio || {};
  const conto = conti.find(c => c.id === s.conto_id) || conti.find(c => /conto\s*personale/i.test(c.nome || ''));
  const entrate = categorie.filter(c => c.is_entrata);
  const categoria = entrate.find(c => c.id === s.categoria_id) || entrate.find(c => /stipend/i.test(c.nome || ''));
  return { conto_id: conto?.id || '', categoria_id: categoria?.id || '' };
}

/** Movimento dello stipendio: entrata sul conto scelto alla data valuta (mezzogiorno locale). */
export function movimentoStipendio(busta, cfg) {
  if (!cfg?.conto_id) return null;
  const [a, m, g] = String(busta.data_valuta).split('-').map(Number);
  return {
    importo: Math.abs(Number(busta.netto)),
    data: new Date(a, m - 1, g, 12).toISOString(),
    nota: `Stipendio ${nomeMeseBusta(busta.mese)}${busta.tredicesima ? ' (con tredicesima)' : ''} · busta paga`,
    conto_id: cfg.conto_id,
    categoria_id: cfg.categoria_id || null
  };
}

/**
 * Un'entrata già presente che sembra lo stesso stipendio (inserito a mano):
 * stessa categoria (o nota con "stipendio"), importo entro l'1%, data entro 10 giorni dalla valuta.
 */
export function stipendioGiaPresente(busta, transazioni = [], cfg = {}) {
  const [a, m, g] = String(busta.data_valuta).split('-').map(Number);
  const valuta = Date.UTC(a, m - 1, g);
  const netto = Number(busta.netto);
  return transazioni.find(t => {
    const imp = Number(t.importo);
    if (!(imp > 0) || Math.abs(imp - netto) > netto * 0.01) return false;
    const giorno = new Date(t.data);
    const ms = Date.UTC(giorno.getFullYear(), giorno.getMonth(), giorno.getDate());
    if (Math.abs(ms - valuta) > 10 * 86400000) return false;
    return (cfg.categoria_id && t.categoria_id === cfg.categoria_id) || /stipend/i.test(t.nota || '');
  }) || null;
}
