// Fondo pensione: posizione stimata, composizione, deducibilità dell'anno. Logica pura (testata in test-fondo-pensione.mjs).
//
// Da dove arrivano i numeri:
// - "fotografia": i valori ufficiali copiati dall'area riservata del fondo (data, controvalore, quote, TFR,
//   contributi aderente e azienda). Il rendimento è controvalore − versato.
// - versamenti mensili: letti dal cedolino (tabella fondo_versamenti: TFR destinato, totale contributi,
//   quota deducibile). La divisione dei contributi fra aderente e azienda è STIMATA dalle aliquote.
// La stima di oggi = ultima fotografia + versamenti dei mesi successivi (senza rendimento sui nuovi versamenti).
// Il fondo NON entra nel patrimonio netto: non è prelevabile fino alla pensione.

export const CHIAVE_FONDO = 'finance_app_fondo_pensione';
// { nome, profilo, aliquote: { aderente, azienda }, aliquota_irpef, fotografie: [...], dedotti: { importo, data },
//   nascita, iscrizione, eta_pensione, rendimento_atteso, estratti: { [anno]: dati dell'estratto conto annuale } }
// (sincronizzata: i dati personali restano solo qui, mai nel codice)

const arrot = (n) => Math.round(Number(n) * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const ALIQUOTE_PREDEFINITE = { aderente: 2, azienda: 3 };
// IRPEF 2026 per redditi fra 28.000 e 50.000 € (33%) più una stima delle addizionali: modificabile dall'utente
export const ALIQUOTA_IRPEF_PREDEFINITA = 35;

export function leggiConfigFondo() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_FONDO) || 'null');
    return normalizzaConfig(v);
  } catch {
    return normalizzaConfig(null);
  }
}

export function normalizzaConfig(v) {
  const c = v && typeof v === 'object' ? v : {};
  return {
    nome: c.nome || 'Fondo pensione',
    profilo: c.profilo || '',
    aliquote: {
      aderente: Number.isFinite(Number(c.aliquote?.aderente)) ? Number(c.aliquote.aderente) : ALIQUOTE_PREDEFINITE.aderente,
      azienda: Number.isFinite(Number(c.aliquote?.azienda)) ? Number(c.aliquote.azienda) : ALIQUOTE_PREDEFINITE.azienda
    },
    aliquota_irpef: Number.isFinite(Number(c.aliquota_irpef)) && c.aliquota_irpef !== null && c.aliquota_irpef !== '' ? Number(c.aliquota_irpef) : ALIQUOTA_IRPEF_PREDEFINITA,
    fotografie: Array.isArray(c.fotografie)
      ? c.fotografie.filter(f => f && /^\d{4}-\d{2}-\d{2}$/.test(f.data || '')).sort((a, b) => a.data.localeCompare(b.data))
      : [],
    dedotti: c.dedotti && /^\d{4}-\d{2}-\d{2}$/.test(c.dedotti.data || '') ? { importo: num(c.dedotti.importo), data: c.dedotti.data } : null,
    nascita: /^\d{4}-\d{2}-\d{2}$/.test(c.nascita || '') ? c.nascita : '',
    iscrizione: /^\d{4}-\d{2}-\d{2}$/.test(c.iscrizione || '') ? c.iscrizione : '',
    eta_pensione: Number(c.eta_pensione) >= 57 && Number(c.eta_pensione) <= 75 ? Number(c.eta_pensione) : 67,
    // Rendimento annuo netto per le proiezioni scelto dall'utente; null = quello realizzato finora
    rendimento_atteso: Number.isFinite(Number(c.rendimento_atteso)) && c.rendimento_atteso !== null && c.rendimento_atteso !== '' ? Number(c.rendimento_atteso) : null,
    // Dati degli estratti conto annuali importati (utils/estrattoFondo.js)
    estratti: c.estratti && typeof c.estratti === 'object' && !Array.isArray(c.estratti)
      ? Object.fromEntries(Object.entries(c.estratti).filter(([, e]) => e && Number(e.anno) > 2000 && Number(e.posizione) > 0))
      : {}
  };
}

/** Limite annuo di deducibilità dei contributi (Legge di Bilancio 2026: 5.300 € dal 2026). */
export function limiteDeducibile(anno) {
  return Number(anno) >= 2026 ? 5300 : 5164.57;
}

/** Contributi totali divisi fra aderente e azienda in proporzione alle aliquote (stima). */
export function divisioneContributi(contributi, aliquote = ALIQUOTE_PREDEFINITE) {
  const a = Math.max(0, num(aliquote.aderente));
  const z = Math.max(0, num(aliquote.azienda));
  const tot = num(contributi);
  if (a + z <= 0) return { aderente: tot, azienda: 0 };
  const aderente = arrot(tot * a / (a + z));
  return { aderente, azienda: arrot(tot - aderente) };
}

export function ultimaFotografia(config) {
  const f = config?.fotografie || [];
  return f.length ? f[f.length - 1] : null;
}

const versatoDi = (f) => num(f.tfr) + num(f.aderente) + num(f.azienda);

/**
 * Posizione: ultima fotografia + versamenti dei cedolini dei mesi SUCCESSIVI al mese della fotografia.
 * @param config     configurazione normalizzata
 * @param versamenti righe { mese: 'YYYY-MM', tfr, contributi, deducibile }
 * @returns null se manca la fotografia
 */
export function statoFondo(config, versamenti = []) {
  const foto = ultimaFotografia(config);
  if (!foto) return null;
  const meseFoto = foto.data.slice(0, 7);
  const dopo = versamenti
    .filter(v => /^\d{4}-\d{2}$/.test(v.mese || '') && v.mese > meseFoto)
    .sort((a, b) => a.mese.localeCompare(b.mese))
    .map(v => ({ mese: v.mese, tfr: num(v.tfr), contributi: num(v.contributi), ...divisioneContributi(v.contributi, config.aliquote) }));
  const somma = (k) => arrot(dopo.reduce((t, v) => t + v[k], 0));
  const nuovi = { tfr: somma('tfr'), aderente: somma('aderente'), azienda: somma('azienda') };
  nuovi.totale = arrot(nuovi.tfr + nuovi.aderente + nuovi.azienda);

  const versatoUfficiale = arrot(versatoDi(foto));
  const rendimento = arrot(num(foto.controvalore) - versatoUfficiale);
  const stima = {
    tfr: arrot(num(foto.tfr) + nuovi.tfr),
    aderente: arrot(num(foto.aderente) + nuovi.aderente),
    azienda: arrot(num(foto.azienda) + nuovi.azienda),
    rendimento
  };
  stima.versato = arrot(stima.tfr + stima.aderente + stima.azienda);
  stima.valore = arrot(stima.versato + rendimento);

  // Andamento fra le ultime due fotografie: rendimento maturato nel periodo (al netto dei versamenti)
  const fotografie = config.fotografie || [];
  let periodo = null;
  if (fotografie.length >= 2) {
    const prec = fotografie[fotografie.length - 2];
    const renPrec = num(prec.controvalore) - versatoDi(prec);
    periodo = {
      dal: prec.data,
      al: foto.data,
      rendimento: arrot(rendimento - renPrec),
      versato: arrot(versatoUfficiale - versatoDi(prec))
    };
  }

  return {
    fotografia: foto,
    valoreQuota: num(foto.quote) > 0 ? Math.round(num(foto.controvalore) / num(foto.quote) * 10000) / 10000 : null,
    versatoUfficiale,
    rendimento,
    rendimentoPerc: versatoUfficiale > 0 ? Math.round(rendimento / versatoUfficiale * 1000) / 10 : null,
    nuovi,
    mesiNuovi: dopo,
    stima,
    periodo
  };
}

/**
 * Contributi dedotti nell'anno: il valore copiato dal sito (se dello stesso anno) più la quota deducibile
 * dei cedolini dei mesi successivi a quando è stato copiato; altrimenti solo i cedolini dell'anno.
 */
export function deducibilitaAnno(config, versamenti = [], anno = new Date().getFullYear()) {
  const a = String(anno);
  const ded = (v) => (v.deducibile === null || v.deducibile === undefined || v.deducibile === '' ? num(v.contributi) : num(v.deducibile));
  const delAnno = versamenti.filter(v => String(v.mese || '').slice(0, 4) === a);
  let base = 0;
  let dalMese = `${a}-00`;
  let daSito = false;
  if (config?.dedotti && config.dedotti.data.slice(0, 4) === a) {
    base = num(config.dedotti.importo);
    dalMese = config.dedotti.data.slice(0, 7);
    daSito = true;
  }
  const daCedolini = arrot(delAnno.filter(v => v.mese > dalMese).reduce((t, v) => t + ded(v), 0));
  const dedotti = arrot(base + daCedolini);
  const limite = limiteDeducibile(anno);
  const aliquota = num(config?.aliquota_irpef ?? ALIQUOTA_IRPEF_PREDEFINITA);
  return {
    anno: Number(anno),
    limite,
    dedotti,
    daSito,
    daCedolini,
    residuo: arrot(Math.max(0, limite - dedotti)),
    perc: Math.min(100, Math.round(dedotti / limite * 1000) / 10),
    oltreLimite: arrot(Math.max(0, dedotti - limite)),
    risparmioStimato: arrot(Math.min(dedotti, limite) * aliquota / 100),
    aliquota
  };
}

/** Per ogni 100 € versati dall'aderente: quanto aggiunge l'azienda e quanto si risparmia di IRPEF (stima). */
export function effettoContributo(config, base = 100) {
  const a = num(config?.aliquote?.aderente);
  const z = num(config?.aliquote?.azienda);
  if (a <= 0) return null;
  const azienda = arrot(base * z / a);
  const risparmio = arrot(base * num(config?.aliquota_irpef ?? ALIQUOTA_IRPEF_PREDEFINITA) / 100);
  return { tuo: base, azienda, risparmio, costoNetto: arrot(base - risparmio), totaleNelFondo: arrot(base + azienda) };
}

/**
 * Controlla una fotografia inserita a mano. Ritorna { ok, fotografia } o { ok: false, motivo }.
 */
export function validaFotografia(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f?.data || '')) return { ok: false, motivo: 'Data della posizione non valida' };
  const campi = ['controvalore', 'tfr', 'aderente', 'azienda'];
  const out = { data: f.data };
  for (const c of campi) {
    const v = Number(f[c]);
    if (!Number.isFinite(v) || v < 0) return { ok: false, motivo: `Valore non valido: ${c}` };
    out[c] = arrot(v);
  }
  if (!(out.controvalore > 0)) return { ok: false, motivo: 'Inserisci il controvalore della posizione' };
  const q = Number(f.quote);
  out.quote = Number.isFinite(q) && q > 0 ? Math.round(q * 1000) / 1000 : null;
  const versato = out.tfr + out.aderente + out.azienda;
  // Un rendimento oltre +200% o sotto −60% del versato è quasi certamente un errore di battitura
  if (versato > 0 && (out.controvalore > versato * 3 || out.controvalore < versato * 0.4)) {
    return { ok: false, motivo: 'Controvalore e versamenti non sembrano coerenti: ricontrolla le cifre' };
  }
  return { ok: true, fotografia: out };
}

/** Aggiunge (o sostituisce, se stessa data) una fotografia. */
export function aggiungiFotografia(config, fotografia) {
  const altre = (config.fotografie || []).filter(f => f.data !== fotografia.data);
  return { ...config, fotografie: [...altre, fotografia].sort((a, b) => a.data.localeCompare(b.data)) };
}
