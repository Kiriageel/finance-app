// Fondo pensione: quando si può prelevare e quanto resta netto (logica pura, testata in test-prelievi-fondo.mjs).
//
// Regole (D.Lgs. 252/2005, artt. 11 e 14, con le novità della Legge di Bilancio 2026), verificate il REGOLE.verificate_il.
// Sono stime: le regole possono cambiare e il fondo può avere condizioni proprie (vedi la sua nota informativa).
// - Base imponibile: TFR + contributi dedotti. I rendimenti sono già tassati ogni anno dal fondo (il valore
//   della quota è netto) e i contributi non dedotti non si tassano di nuovo.
// - Aliquota "agevolata": 15%, meno 0,3 punti per ogni anno di partecipazione oltre il 15°, minimo 9%.
// - Anticipi per prima casa e "ulteriori esigenze" e riscatto per dimissioni: 23%.

export const REGOLE = {
  verificate_il: '2026-12-20',
  aliquotaBase: 15,
  riduzioneAnnua: 0.3,
  aliquotaMinima: 9,
  anniPrimaRiduzione: 15,
  aliquotaOrdinaria: 23, // anticipi casa/ulteriori esigenze, riscatto volontario
  anniPerAnticipi: 8,
  percAnticipoCasa: 75,
  percAnticipoAltro: 30,
  percAnticipoSanitario: 75,
  percCapitalePensione: 50, // le fonti 2026 non concordano (50% o 60%): si usa il valore prudente
  anniMinimiPensione: 5,
  anniRitaPrima: 5,
  etaPensionePredefinita: 67
};

const arrot = (n) => Math.round(Number(n) * 100) / 100;
const valida = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso || '');
const daISO = (iso) => {
  const [a, m, g] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, g));
};
const aISO = (d) => d.toISOString().slice(0, 10);
const aggiungiAnni = (iso, anni) => {
  const [a, m, g] = iso.split('-').map(Number);
  // 29 febbraio → 28 febbraio negli anni non bisestili
  const d = new Date(Date.UTC(a + anni, m - 1, 1));
  const ultimo = new Date(Date.UTC(a + anni, m, 0)).getUTCDate();
  d.setUTCDate(Math.min(g, ultimo));
  return aISO(d);
};

/** Anni interi compiuti fra due date ISO (0 se la seconda precede la prima). */
export function anniCompiuti(dal, al) {
  if (!valida(dal) || !valida(al) || al < dal) return 0;
  const [a1, m1, g1] = dal.split('-').map(Number);
  const [a2, m2, g2] = al.split('-').map(Number);
  return a2 - a1 - (m2 < m1 || (m2 === m1 && g2 < g1) ? 1 : 0);
}

/** Aliquota sulle prestazioni agevolate dopo `anni` di partecipazione. */
export function aliquotaPrestazione(anni) {
  const oltre = Math.max(0, Math.floor(anni) - REGOLE.anniPrimaRiduzione);
  return Math.max(REGOLE.aliquotaMinima, Math.round((REGOLE.aliquotaBase - oltre * REGOLE.riduzioneAnnua) * 10) / 10);
}

/** Date chiave della posizione. null se mancano nascita o iscrizione. */
export function tappeFondo({ nascita, iscrizione, etaPensione = REGOLE.etaPensionePredefinita }) {
  if (!valida(nascita) || !valida(iscrizione)) return null;
  const pensione = aggiungiAnni(nascita, etaPensione);
  const anniAllaPensione = anniCompiuti(iscrizione, pensione);
  return {
    anticipi: aggiungiAnni(iscrizione, REGOLE.anniPerAnticipi),
    inizioRiduzione: aggiungiAnni(iscrizione, REGOLE.anniPrimaRiduzione + 1),
    aliquotaMinima: aggiungiAnni(iscrizione, REGOLE.anniPrimaRiduzione + Math.ceil((REGOLE.aliquotaBase - REGOLE.aliquotaMinima) / REGOLE.riduzioneAnnua)),
    rita: aggiungiAnni(pensione, -REGOLE.anniRitaPrima),
    pensione,
    anniAllaPensione,
    aliquotaAllaPensione: aliquotaPrestazione(anniAllaPensione),
    requisitoPensione: anniAllaPensione >= REGOLE.anniMinimiPensione
  };
}

/**
 * Montante e parte tassabile a una data futura: ogni anno rendimento netto r e versamento annuo
 * (il versamento entra tutto nell'imponibile: TFR e contributi dedotti). Frazioni d'anno proporzionali.
 */
export function proiezione({ montante, imponibile, versamentoAnnuo = 0, rendimento = 0, anni }) {
  let m = Math.max(0, Number(montante) || 0);
  let imp = Math.max(0, Number(imponibile) || 0);
  const r = (Number(rendimento) || 0) / 100;
  const v = Math.max(0, Number(versamentoAnnuo) || 0);
  let resto = Math.max(0, Number(anni) || 0);
  while (resto > 0) {
    const frazione = Math.min(1, resto);
    // versamenti distribuiti nell'anno: rendono in media metà periodo
    m = m * Math.pow(1 + r, frazione) + v * frazione * (1 + r * frazione / 2);
    imp += v * frazione;
    resto -= frazione;
  }
  return { montante: arrot(m), imponibile: arrot(Math.min(imp, m)) };
}

/** Lordo, tasse e netto di un prelievo pari a `perc`% del montante. */
export function prelievo({ montante, imponibile }, perc, aliquota) {
  const lordo = arrot(montante * perc / 100);
  const quotaTassabile = montante > 0 ? Math.min(1, imponibile / montante) : 0;
  const tasse = arrot(lordo * quotaTassabile * aliquota / 100);
  return { lordo, tasse, netto: arrot(lordo - tasse), aliquota };
}

const frazioneAnni = (dal, al) => Math.max(0, (daISO(al) - daISO(dal)) / (365.25 * 86400000));

/**
 * Scenari di prelievo, oggi e alle date in cui diventano possibili, con la proiezione del montante.
 * @param posizione  { montante, imponibile } di oggi (dalla stima del fondo)
 * @param dati       { nascita, iscrizione, etaPensione, rendimento, versamentoAnnuo, oggi }
 */
export function scenariPrelievo(posizione, dati) {
  const oggi = dati.oggi;
  const tappe = tappeFondo(dati);
  if (!tappe || !valida(oggi) || !(posizione?.montante > 0)) return null;
  const a = (data) => (data < oggi ? oggi : data);
  const alla = (data) => proiezione({ ...posizione, versamentoAnnuo: dati.versamentoAnnuo, rendimento: dati.rendimento, anni: frazioneAnni(oggi, data) });
  const anniOggi = anniCompiuti(dati.iscrizione, oggi);
  const dataAnticipi = a(tappe.anticipi);
  const posAnticipi = alla(dataAnticipi);
  const posPensione = alla(tappe.pensione);

  const scenari = [
    {
      id: 'riscatto',
      titolo: 'Riscatto per dimissioni o cambio lavoro',
      data: oggi,
      nota: 'Tutta la posizione. Se cambi lavoro puoi anche trasferirla al nuovo fondo senza tasse, mantenendo l\'anzianità.',
      ...prelievo(posizione, 100, REGOLE.aliquotaOrdinaria)
    },
    {
      id: 'sanitario',
      titolo: 'Anticipo per spese sanitarie gravi',
      data: oggi,
      nota: `Sempre possibile, fino al ${REGOLE.percAnticipoSanitario}% (per terapie e interventi straordinari).`,
      ...prelievo(posizione, REGOLE.percAnticipoSanitario, aliquotaPrestazione(anniOggi))
    },
    {
      id: 'altro',
      titolo: 'Anticipo per ulteriori esigenze',
      data: dataAnticipi,
      nota: `Senza motivazione, fino al ${REGOLE.percAnticipoAltro}%, dopo ${REGOLE.anniPerAnticipi} anni di iscrizione.`,
      ...prelievo(posAnticipi, REGOLE.percAnticipoAltro, REGOLE.aliquotaOrdinaria),
      montante: posAnticipi.montante
    },
    {
      id: 'casa',
      titolo: 'Anticipo per la prima casa',
      data: dataAnticipi,
      nota: `Acquisto o ristrutturazione (tua o dei figli), fino al ${REGOLE.percAnticipoCasa}%, dopo ${REGOLE.anniPerAnticipi} anni.`,
      ...prelievo(posAnticipi, REGOLE.percAnticipoCasa, REGOLE.aliquotaOrdinaria),
      montante: posAnticipi.montante
    },
    {
      id: 'pensione',
      titolo: 'Alla pensione: capitale',
      data: tappe.pensione,
      nota: `Fino al ${REGOLE.percCapitalePensione}% in capitale; il resto in rendita, tassata con la stessa aliquota (100% in capitale se la rendita sarebbe molto bassa).`,
      ...prelievo(posPensione, REGOLE.percCapitalePensione, tappe.aliquotaAllaPensione),
      montante: posPensione.montante,
      nettoTotale: prelievo(posPensione, 100, tappe.aliquotaAllaPensione).netto
    }
  ];

  // Quanto resta netto di 10.000 € tassabili, anno per anno (dove l'aliquota cambia)
  const aliquote = [];
  const fine = anniCompiuti(dati.iscrizione, tappe.pensione);
  let precedente = null;
  for (let anni = anniOggi; anni <= fine; anni++) {
    const al = aliquotaPrestazione(anni);
    if (al !== precedente || anni === fine) {
      aliquote.push({ anni, data: aggiungiAnni(dati.iscrizione, anni), aliquota: al, nettoSu10000: arrot(10000 * (1 - al / 100)) });
      precedente = al;
    }
  }

  return { tappe, anniOggi, aliquotaOggi: aliquotaPrestazione(anniOggi), scenari, aliquote, posPensione };
}

/** Versamento annuo stimato: somma degli ultimi 12 mesi di cedolini (TFR + contributi), null se meno di 6 mesi. */
export function versamentoAnnuoDaCedolini(versamenti = []) {
  const ultimi = [...versamenti].filter(v => /^\d{4}-\d{2}$/.test(v.mese || '')).sort((a, b) => b.mese.localeCompare(a.mese)).slice(0, 12);
  if (ultimi.length < 6) return null;
  const somma = ultimi.reduce((t, v) => t + (Number(v.tfr) || 0) + (Number(v.contributi) || 0), 0);
  return arrot(somma * 12 / ultimi.length);
}

// ---------------------------------------------------------------------------
// Proiezione leggibile: "finora", "se continui così", "alla pensione"
// ---------------------------------------------------------------------------
export const INFLAZIONE_IPOTIZZATA = 2; // % annua, solo per mostrare gli importi futuri "in euro di oggi"
export const DURATA_RENDITA_ANNI = 20; // rendita stimata: capitale diviso in 20 anni, senza rivalutazione

/**
 * Rendimento medio annuo realizzato finora (stima semplice): rendimento / capitale medio investito / anni.
 * Il capitale medio è metà del versato (versamenti distribuiti nel periodo). null se meno di un anno.
 */
export function rendimentoStorico({ iscrizione, dataFotografia, versato, rendimento }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iscrizione || '') || !/^\d{4}-\d{2}-\d{2}$/.test(dataFotografia || '')) return null;
  const anni = frazioneAnni(iscrizione, dataFotografia);
  if (anni < 1 || !(versato > 0)) return null;
  const r = Number(rendimento) / (Number(versato) / 2) / anni * 100;
  return Math.round(Math.max(-10, Math.min(15, r)) * 10) / 10;
}

/** Importo futuro in euro di oggi. */
export function inEuroDiOggi(importo, anni, inflazione = INFLAZIONE_IPOTIZZATA) {
  return arrot(Number(importo) / Math.pow(1 + inflazione / 100, Math.max(0, anni)));
}

/**
 * Rendita mensile da un capitale, tassata con l'aliquota data. Con il coefficiente di conversione del fondo
 * (rendita annua / capitale, dalla proiezione COVIP dell'estratto conto) è una rendita vitalizia;
 * senza, il capitale viene diviso in durataAnni, senza rivalutazione.
 */
export function renditaMensile(capitale, aliquota, quotaTassabile = 1, durataAnni = DURATA_RENDITA_ANNI, coefficiente = null) {
  const lorda = coefficiente ? Number(capitale) * coefficiente / 12 : Number(capitale) / durataAnni / 12;
  const netta = lorda - lorda * Math.min(1, Math.max(0, quotaTassabile)) * aliquota / 100;
  return { lorda: arrot(lorda), netta: arrot(netta), durataAnni: coefficiente ? null : durataAnni, vitalizia: Boolean(coefficiente) };
}

/**
 * Tabella "se continui così": a 5, 10, 20 anni da oggi (se prima della pensione) e alla pensione.
 * Per gli anni intermedi il netto è quello di un riscatto totale (23%); alla pensione: capitale e rendita.
 */
export function proiezioneLeggibile(posizione, dati, orizzonti = [5, 10, 20]) {
  const tappe = tappeFondo(dati);
  if (!tappe || !/^\d{4}-\d{2}-\d{2}$/.test(dati.oggi || '') || !(posizione?.montante > 0)) return null;
  const anniPensione = frazioneAnni(dati.oggi, tappe.pensione);
  const calcola = (anni) => proiezione({ ...posizione, versamentoAnnuo: dati.versamentoAnnuo, rendimento: dati.rendimento, anni });
  const righe = orizzonti.filter(a => a < anniPensione - 0.5).map(anni => {
    const p = calcola(anni);
    const netto = prelievo(p, 100, REGOLE.aliquotaOrdinaria).netto;
    return {
      anni,
      data: aggiungiAnni(dati.oggi, anni),
      versato: p.imponibile,
      valore: p.montante,
      rendimento: arrot(p.montante - p.imponibile),
      nettoRiscatto: netto,
      valoreOggi: inEuroDiOggi(p.montante, anni)
    };
  });
  const p = calcola(anniPensione);
  const aliquota = tappe.aliquotaAllaPensione;
  const quotaTassabile = p.montante > 0 ? Math.min(1, p.imponibile / p.montante) : 0;
  const capitale = prelievo(p, REGOLE.percCapitalePensione, aliquota);
  const k = dati.coefficienteRendita || null;
  const rendita = renditaMensile(p.montante * (100 - REGOLE.percCapitalePensione) / 100, aliquota, quotaTassabile, DURATA_RENDITA_ANNI, k);
  const renditaTutto = renditaMensile(p.montante, aliquota, quotaTassabile, DURATA_RENDITA_ANNI, k);
  return {
    righe,
    pensione: {
      data: tappe.pensione,
      anni: arrot(anniPensione),
      versato: p.imponibile,
      valore: p.montante,
      rendimento: arrot(p.montante - p.imponibile),
      aliquota,
      capitaleNetto: capitale.netto,
      capitaleLordo: capitale.lordo,
      renditaMensileNetta: rendita.netta,
      renditaSoloMensileNetta: renditaTutto.netta,
      durataRendita: rendita.durataAnni,
      renditaVitalizia: rendita.vitalizia,
      valoreOggi: inEuroDiOggi(p.montante, anniPensione),
      capitaleNettoOggi: inEuroDiOggi(capitale.netto, anniPensione),
      renditaMensileOggi: inEuroDiOggi(rendita.netta, anniPensione)
    }
  };
}
