// Estratto conto annuale del fondo pensione ("Prospetto delle prestazioni pensionistiche – fase di accumulo",
// schema COVIP): lettura del testo e uso nell'app. Logica pura, testata in test-estratto-fondo.mjs.
// Il PDF viene letto nel browser (utils/pdfTesto.js, caricato solo all'import): qui arriva solo il testo,
// e nelle impostazioni si salvano solo i numeri (mai codice fiscale, indirizzo o designati).
//
// Regola: niente si indovina. Il riepilogo deve tornare (versato − richiesto + risultato = posizione),
// la divisione tuoi/azienda/TFR deve sommare al versato, quote × valore quota deve dare la posizione.
// Un dato che non torna viene lasciato fuori; senza riepilogo l'estratto è scartato.

const IMPORTO = '-?\\d{1,3}(?:\\.\\d{3})*,\\d{2}';
const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const arrot = (n) => Math.round(Number(n) * 100) / 100;
const isoDa = (gma) => {
  const [g, m, a] = gma.split('/');
  return `${a}-${m}-${g}`;
};
const vicino = (a, b, t = 0.02) => Math.abs(a - b) <= t;

const NOMI_COMPARTO = { 'SICUREZ.': 'SICUREZZA' };
const nomeComparto = (s) => NOMI_COMPARTO[s] || s;

/**
 * @param {string} testo  testo del PDF (righe ricostruite)
 * @returns {{ ok: true, estratto } | { ok: false, motivo }}
 */
export function leggiEstrattoConto(testo) {
  const t = String(testo || '').replace(/\u00a0/g, ' ');
  if (!/Prospetto delle prestazioni pensionistiche/i.test(t)) return { ok: false, motivo: 'Non sembra un estratto conto annuale del fondo pensione' };

  const mAnno = /Fase di Accumulo\s+(\d{4})/i.exec(t) || /\(Anno\s+(\d{4})\)/i.exec(t);
  if (!mAnno) return { ok: false, motivo: 'Anno dell\'estratto non trovato' };
  const anno = Number(mAnno[1]);
  const data = `${anno}-12-31`;

  // Riepilogo "Hai versato − Hai già richiesto + Risultato netto = Posizione individuale"
  const re4 = new RegExp(`€\\s*(${IMPORTO})\\s+€\\s*(${IMPORTO})\\s+€\\s*(${IMPORTO})\\s+€\\s*(${IMPORTO})`);
  const r = re4.exec(t);
  if (!r) return { ok: false, motivo: 'Riepilogo della posizione non trovato' };
  const [versato, richiesto, risultato, posizione] = r.slice(1, 5).map(num);
  if (!vicino(versato - richiesto + risultato, posizione) || !(posizione > 0)) {
    return { ok: false, motivo: 'Il riepilogo non torna (versato − richiesto + risultato ≠ posizione)' };
  }

  const estratto = { anno, data, posizione, versato, richiesto, risultato };

  // Date (facoltative)
  const adesione = /Data di adesione alla previdenza[\s\S]{0,60}?(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  if (adesione) estratto.adesione = isoDa(adesione[1]);
  const pensione = /pensionamento di[\s\S]{0,40}?(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  if (pensione) estratto.pensionamento = isoDa(pensione[1]);
  const nascita = /data di nascita:[^\n]*?(\d{2}\/\d{2}\/\d{4})/i.exec(t);
  if (nascita) estratto.nascita = isoDa(nascita[1]);

  // Divisione del versato dall'iscrizione (prima colonna): deve sommare al versato
  const voce = (etichetta) => {
    const m = new RegExp(`${etichetta}\\s+(${IMPORTO})(?:\\s+(${IMPORTO}))?`, 'i').exec(t);
    return m ? { totale: num(m[1]), anno: m[2] !== undefined ? num(m[2]) : null } : null;
  };
  const lav = voce('contributi lavoratore');
  const dat = voce('contributi datore di lavoro');
  const tfr = voce('•\\s*TFR');
  const altre = ['contributi aggiuntivi del datore di lavoro', 'premi di risultato', 'reintegri di anticipazioni', 'trasferimenti da altra forma pensionistica\\*?']
    .map(voce);
  if (lav && dat && tfr && altre.every(Boolean)) {
    const aggiuntivi = altre[0].totale;
    const extra = altre[1].totale + altre[2].totale + altre[3].totale;
    if (vicino(lav.totale + dat.totale + tfr.totale + aggiuntivi + extra, versato, 0.05) && extra < 0.005) {
      estratto.divisione = { aderente: lav.totale, azienda: arrot(dat.totale + aggiuntivi), tfr: tfr.totale };
    }
  }
  // Risultato della gestione nell'anno (seconda colonna)
  const risAnno = new RegExp(`Risultato netto della gestione\\s+(${IMPORTO})\\s+(${IMPORTO})`, 'i').exec(t);
  if (risAnno && vicino(num(risAnno[1]), risultato)) estratto.risultatoAnno = num(risAnno[2]);

  // Comparti a fine anno: righe "NOME  %  quote  valore quota  posizione" con quote × valore = posizione;
  // si prende l'insieme di righe che somma alla posizione (la tabella affianca l'anno prima).
  const righe = [];
  const reComp = new RegExp(`^\\s*([A-Z][A-Z.]{2,})\\s+(\\d{1,3},\\d{2})%\\s+(\\d{1,3}(?:\\.\\d{3})*,\\d{3})\\s+(\\d{1,4},\\d{3})\\s+(${IMPORTO})`, 'gm');
  let c;
  while ((c = reComp.exec(t))) {
    const q = num(c[3]);
    const vq = num(c[4]);
    const pos = num(c[5]);
    if (c[1] !== 'TOTALE' && vicino(q * vq, pos, Math.max(0.05, pos * 0.0005))) {
      righe.push({ comparto: nomeComparto(c[1]), quote: q, valoreQuota: vq, posizione: pos });
    }
  }
  let comparti = null;
  for (let mask = 1; mask < (1 << Math.min(righe.length, 6)); mask++) {
    const scelte = righe.filter((_, i) => mask & (1 << i));
    if (vicino(scelte.reduce((s, x) => s + x.posizione, 0), posizione, 0.05) && (!comparti || scelte.length < comparti.length)) comparti = scelte;
  }
  if (comparti) {
    estratto.comparti = comparti.map(x => ({ comparto: x.comparto, quote: x.quote, valoreQuota: x.valoreQuota, posizione: x.posizione }));
    if (comparti.length === 1) {
      estratto.profilo = comparti[0].comparto;
      estratto.quote = comparti[0].quote;
      estratto.valoreQuota = comparti[0].valoreQuota;
    }
  }

  // Proiezione COVIP (in termini reali, al lordo delle tasse)
  const finale = new RegExp(`€\\s*(${IMPORTO})\\s+\\(posizione finale\\)`).exec(t);
  const rendita = new RegExp(`/\\s*€\\s*(${IMPORTO})\\s+annui`).exec(t);
  if (finale && rendita && num(finale[1]) > 0 && num(rendita[1]) > 0) {
    estratto.covip = { posizioneFinale: num(finale[1]), renditaAnnua: num(rendita[1]) };
  }

  // Rendimenti netti del comparto: anno, 3, 5, 10, 20 anni
  const inizioRend = t.search(/Rendimenti netti medi annui/i);
  if (inizioRend >= 0) {
    const pezzo = t.slice(inizioRend, inizioRend + 1500);
    const rendimenti = {};
    const reR = /^\s*([A-Z][A-Z.]{2,})\s+(?:No|Si|Sì)\s+((?:-?\d{1,2},\d{2}%\s*){5})/gm;
    let m;
    while ((m = reR.exec(pezzo))) {
      const v = m[2].match(/-?\d{1,2},\d{2}/g).map(num);
      rendimenti[nomeComparto(m[1])] = { anno: v[0], a3: v[1], a5: v[2], a10: v[3], a20: v[4] };
    }
    if (Object.keys(rendimenti).length) estratto.rendimentiComparti = rendimenti;
  }

  // Valore quota mese per mese (operazioni dell'anno): "TIPO gg/mm/aa COMPARTO ... gg/mm valore n.quote"
  const quoteMensili = {};
  const reOp = /^\s*(?:CT|SI|SO|CA)\s+\d{2}\/(\d{2})\/(\d{2})\s+([A-Z][A-Z.]{2,})\s+.*?\s(\d{2})\/(\d{2})\s+(\d{1,4},\d{3})\s+-?\d{1,4}(?:\.\d{3})*,\d{3}\s*$/gm;
  let o;
  while ((o = reOp.exec(t))) {
    const comparto = nomeComparto(o[3]);
    const meseOp = Number(o[1]);
    let annoVal = 2000 + Number(o[2]);
    if (Number(o[5]) < meseOp) annoVal += 1; // valuta a gennaio per un'operazione di dicembre
    const iso = `${annoVal}-${o[5]}-${o[4]}`;
    const vq = num(o[6]);
    if (!(vq > 0)) continue;
    (quoteMensili[comparto] ||= {})[iso] = vq;
  }
  if (Object.keys(quoteMensili).length) {
    estratto.quoteMensili = Object.fromEntries(Object.entries(quoteMensili).map(([k, v]) => [k, Object.entries(v).sort((a, b) => a[0].localeCompare(b[0]))]));
  }

  return { ok: true, estratto };
}

/**
 * Applica un estratto alla configurazione del fondo: lo salva fra gli estratti (per anno), aggiunge la
 * fotografia di fine anno (se la divisione tuoi/azienda/TFR è nota), corregge la data di adesione e,
 * se mancano, data di nascita ed età della pensione.
 */
export function applicaEstratto(config, e) {
  const nuovo = { ...config, estratti: { ...(config.estratti || {}) } };
  const salvato = {
    anno: e.anno, data: e.data, posizione: e.posizione, versato: e.versato, risultato: e.risultato,
    risultatoAnno: e.risultatoAnno ?? null, profilo: e.profilo || null, quote: e.quote ?? null, valoreQuota: e.valoreQuota ?? null,
    comparti: e.comparti || null, covip: e.covip || null, rendimentiComparti: e.rendimentiComparti || null, quoteMensili: e.quoteMensili || null
  };
  nuovo.estratti[e.anno] = salvato;

  if (e.divisione) {
    const foto = { data: e.data, controvalore: e.posizione, quote: e.quote ?? null, ...e.divisione, fonte: `estratto ${e.anno}` };
    const altre = (config.fotografie || []).filter(f => f.data !== e.data);
    nuovo.fotografie = [...altre, foto].sort((a, b) => a.data.localeCompare(b.data));
  }
  if (e.adesione) nuovo.iscrizione = e.adesione;
  if (e.nascita && !config.nascita) nuovo.nascita = e.nascita;
  const nascita = nuovo.nascita;
  if (e.pensionamento && nascita) {
    const eta = Number(e.pensionamento.slice(0, 4)) - Number(nascita.slice(0, 4));
    if (eta >= 57 && eta <= 75) nuovo.eta_pensione = eta;
  }
  if (e.profilo && !config.profilo) nuovo.profilo = e.profilo.charAt(0) + e.profilo.slice(1).toLowerCase();
  return nuovo;
}

/** Estratto più recente (o null). */
export function ultimoEstratto(config) {
  const anni = Object.keys(config?.estratti || {}).map(Number).sort((a, b) => b - a);
  return anni.length ? config.estratti[anni[0]] : null;
}

/** Rendimenti ufficiali del comparto attuale dall'ultimo estratto: { comparto, anno, a3, a5, a10, a20 } o null. */
export function rendimentiComparto(config) {
  const e = ultimoEstratto(config);
  if (!e?.rendimentiComparti) return null;
  const comparto = e.profilo || Object.keys(e.rendimentiComparti)[0];
  const r = e.rendimentiComparti[comparto];
  return r ? { comparto, annoRiferimento: e.anno, ...r } : null;
}

/** Coefficiente annuo di conversione in rendita (rendita annua / posizione finale della proiezione COVIP). */
export function coefficienteRendita(config) {
  const e = ultimoEstratto(config);
  if (!e?.covip) return null;
  const k = e.covip.renditaAnnua / e.covip.posizioneFinale;
  return k > 0.02 && k < 0.1 ? Math.round(k * 100000) / 100000 : null;
}

/**
 * Andamento anno per anno: per ogni estratto posizione e risultato dell'anno, più l'anno in corso
 * (dall'ultima fotografia successiva all'ultimo estratto: variazione del valore quota se stesso comparto).
 */
export function storicoAnni(config) {
  const estratti = Object.values(config?.estratti || {}).sort((a, b) => a.anno - b.anno);
  const righe = estratti.map(e => ({
    anno: e.anno,
    posizione: e.posizione,
    risultatoAnno: e.risultatoAnno,
    rendimentoComparto: e.profilo && e.rendimentiComparti?.[e.profilo] ? e.rendimentiComparti[e.profilo].anno : null,
    profilo: e.profilo
  }));
  const ultimo = estratti[estratti.length - 1];
  const foto = (config?.fotografie || []).filter(f => !ultimo || f.data > ultimo.data).slice(-1)[0];
  let inCorso = null;
  if (ultimo && foto && ultimo.valoreQuota && Number(foto.quote) > 0) {
    const vq = Number(foto.controvalore) / Number(foto.quote);
    inCorso = { al: foto.data, variazioneQuota: Math.round((vq / ultimo.valoreQuota - 1) * 1000) / 10, valoreQuota: Math.round(vq * 1000) / 1000, da: ultimo.valoreQuota };
  }
  return { righe, inCorso };
}

/** Serie del valore quota del comparto attuale: [[iso, valore], ...] da tutti gli estratti + ultima fotografia. */
export function serieValoreQuota(config) {
  const e = ultimoEstratto(config);
  const comparto = e?.profilo;
  if (!comparto) return [];
  const punti = {};
  for (const x of Object.values(config.estratti || {})) {
    for (const [iso, v] of x.quoteMensili?.[comparto] || []) punti[iso] = v;
  }
  for (const f of config.fotografie || []) {
    if (f.data > e.data && Number(f.quote) > 0) punti[f.data] = Math.round(Number(f.controvalore) / Number(f.quote) * 1000) / 1000;
  }
  return Object.entries(punti).sort((a, b) => a[0].localeCompare(b[0]));
}
