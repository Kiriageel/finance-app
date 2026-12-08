// Automazioni ricorrenti (spese_ricorrenti): movimenti di una scadenza e stato nel mese.
// Usato sia dall'esecuzione automatica in App sia dall'anticipo manuale dallo scadenzario,
// così un giroconto anticipato è identico a quello che sarebbe partito alla scadenza.

/**
 * Movimenti da registrare per una scadenza.
 * @param spesa       riga di spese_ricorrenti
 * @param dataISO     data dei movimenti (la scadenza, o oggi se anticipata)
 * @param obiettivi   elenco obiettivi (per i versamenti)
 * @param etf         ETF collegato già risolto (o null)
 * @param prezzoEtf   prezzo in EUR per il PAC (obbligatorio se c'è l'ETF)
 * @param anticipata  aggiunge "(anticipato)" alla nota
 * @returns {{ transazioni, obiettivoId, obiettivoDelta, movimentiEtf } | null} null se l'importo non è valido
 */
export function movimentiScadenza(spesa, { dataISO, obiettivi = [], etf = null, prezzoEtf = null, anticipata = false } = {}) {
  const importo = Math.abs(Number(spesa?.importo));
  if (!(importo > 0)) return null;
  const segno = anticipata ? ' (anticipato)' : '';

  if (spesa.conto_destinazione_id && spesa.conto_id) {
    const nota = `Giroconto auto${segno}: ${spesa.nome}`;
    return {
      transazioni: [
        { importo: -importo, data: dataISO, nota, conto_id: spesa.conto_id, categoria_id: null },
        { importo, data: dataISO, nota, conto_id: spesa.conto_destinazione_id, categoria_id: null }
      ],
      obiettivoId: null,
      obiettivoDelta: 0,
      movimentiEtf: []
    };
  }

  const ob = spesa.obiettivo_collegato_id ? obiettivi.find(o => o.id === spesa.obiettivo_collegato_id) : null;
  // Nota "Versamento: <obiettivo>" così l'eliminazione dalla Dashboard ripristina anche l'obiettivo
  const nota = ob && !spesa.categoria_id ? `Versamento: ${ob.nome}` : `Addebito automatico${segno}: ${spesa.nome}`;
  return {
    transazioni: [{ importo: -importo, data: dataISO, nota, conto_id: spesa.conto_id, categoria_id: spesa.categoria_id }],
    obiettivoId: ob ? ob.id : null,
    obiettivoDelta: ob ? importo : 0,
    movimentiEtf: etf && prezzoEtf > 0
      ? [{ etf_id: etf.id, data: dataISO, importo_investito: importo, prezzo_eseguito: prezzoEtf, quantita_comprata: importo / prezzoEtf }]
      : []
  };
}

/**
 * Un'automazione mensile è già stata eseguita (o anticipata) nel mese di `oggi`
 * quando la sua prossima scadenza cade dopo la fine del mese.
 */
export function eseguitaNelMese(spesa, oggi = new Date()) {
  if (!spesa?.data_prossima_scadenza) return false;
  const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0, 23, 59, 59, 999);
  return new Date(spesa.data_prossima_scadenza) > fineMese;
}

/** Si può anticipare solo una scadenza futura (quelle passate le esegue già l'app all'avvio). */
export function anticipabile(spesa, oggi = new Date()) {
  if (!spesa?.data_prossima_scadenza || !(Math.abs(Number(spesa.importo)) > 0)) return false;
  return new Date(spesa.data_prossima_scadenza) > oggi;
}
