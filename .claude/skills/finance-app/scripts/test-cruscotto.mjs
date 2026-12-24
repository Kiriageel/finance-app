// Calcoli della Home (src/utils/cruscotto.js): spendibile, cuscinetto, settimana, mese, righello, andamento, fotografie.
// Uso: node --import ./register.mjs test-cruscotto.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const c = await import(`${base}/cruscotto.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b) => Math.abs(a - b) < 0.005;
const tx = (data, importo, extra = {}) => ({ data, importo, categoria_id: 'cat', nota: '', ...extra });

// Oggi: 15 dicembre 2026 (31 giorni → 17 giorni rimanenti, oggi compreso)
const oggi = new Date(2026, 11, 15, 10, 0, 0);

// ── speseFisseRimanenti
const ric = [
  { importo: 100, data_prossima_scadenza: '2026-12-15' }, // oggi: conta
  { importo: 50, data_prossima_scadenza: '2026-12-31' },  // ultimo giorno: conta
  { importo: 70, data_prossima_scadenza: '2026-12-14' },  // ieri: no
  { importo: 30, data_prossima_scadenza: '2027-01-01' },  // mese prossimo: no
  { importo: -20, data_prossima_scadenza: '2026-12-20' }, // entrata: no
  { importo: 40, data_prossima_scadenza: null }
];
verifica('spese fisse: oggi e fine mese comprese, ieri e gennaio no', c.speseFisseRimanenti(ric, oggi) === 150, c.speseFisseRimanenti(ric, oggi));
verifica('spese fisse: data con ora ISO', c.speseFisseRimanenti([{ importo: 10, data_prossima_scadenza: '2026-12-20T00:00:00+00:00' }], oggi) === 10);

// ── isEntrataStraordinaria
verifica('entrata grande = straordinaria', c.isEntrataStraordinaria(tx('2026-12-01', 3500), 0));
verifica('stipendio alto alza la soglia', !c.isEntrataStraordinaria(tx('2026-12-01', 4000), 3000));
verifica('nota "TFR" = straordinaria', c.isEntrataStraordinaria(tx('2026-12-01', 800, { nota: 'Anticipo TFR' }), 2000));
verifica('stipendio normale = ordinaria', !c.isEntrataStraordinaria(tx('2026-12-01', 2100, { nota: 'Stipendio' }), 2100));

// ── stimaSpendibile
const ricorrenti = [
  { importo: 600, frequenza: 'Mensile' },                    // mutuo
  { importo: 1200, frequenza: 'Annuale' },                   // 100 al mese
  { importo: 300, frequenza: 'Mensile', conto_destinazione_id: 'x' } // giroconto: escluso
];
const storico = [
  tx('2026-10-27', 2000, { nota: 'Stipendio' }),
  tx('2026-11-27', 2200, { nota: 'Stipendio' }),
  tx('2026-11-10', 20000, { nota: 'Vendita auto' }) // straordinaria: fuori dalla media
];
const prima = c.stimaSpendibile({ transazioni: [...storico, tx('2026-12-03', -150), tx('2026-12-10', -1800)], ricorrenti, stipendioBase: 0, oggi });
verifica('costi fissi normalizzati, giroconto escluso', vicino(prima.costiFissiMese, 700), prima.costiFissiMese);
verifica('stipendio non arrivato: media dei mesi passati senza straordinarie', vicino(prima.entrateMesePreviste, 2100), prima.entrateMesePreviste);
verifica('spesa eccezionale separata', prima.speseOrdinarieCorrenti === 150 && prima.speseExtraUnaTantum === 1800);
verifica('residuo = previste − fisse − ordinarie', vicino(prima.budgetResiduoMese, 1250), prima.budgetResiduoMese);
verifica('giorni rimanenti con oggi', prima.giorniRimanenti === 17);
verifica('quota giornaliera', vicino(prima.budgetGiornaliero, 1250 / 17), prima.budgetGiornaliero);

const dopo = c.stimaSpendibile({ transazioni: [...storico, tx('2026-12-12', 2300, { nota: 'Stipendio' }), tx('2026-12-13', -100)], ricorrenti, stipendioBase: 2100, oggi });
verifica('stipendio arrivato: entrate reali del mese', vicino(dopo.entrateMesePreviste, 2300), dopo.entrateMesePreviste);
verifica('surplus', dopo.isSurplus && vicino(dopo.budgetResiduoMese, 1500));

const parziale = c.stimaSpendibile({ transazioni: [tx('2026-12-02', 300, { nota: 'Rimborso' })], ricorrenti: [], stipendioBase: 2000, oggi });
verifica('piccola entrata non conta come stipendio arrivato: si usa lo stipendio impostato', vicino(parziale.entrateMesePreviste, 2000), parziale.entrateMesePreviste);

const vuoto = c.stimaSpendibile({ transazioni: [tx('2026-12-02', -40)], ricorrenti: [], liquiditaLibera: 500, oggi });
verifica('senza entrate né stipendio: si parte dalla liquidità libera', vicino(vuoto.budgetResiduoMese, 460), vuoto.budgetResiduoMese);
verifica('deficit: quota giornaliera a zero',
  c.stimaSpendibile({ transazioni: [tx('2026-12-02', -1400)], ricorrenti: [{ importo: 900 }], stipendioBase: 2000, oggi }).budgetGiornaliero === 0);
verifica('senza categoria (giroconto) ignorato',
  c.stimaSpendibile({ transazioni: [tx('2026-12-02', -1000, { categoria_id: null })], ricorrenti: [], stipendioBase: 2000, oggi }).speseOrdinarieCorrenti === 0);
verifica('ultimo giorno del mese: 1 giorno rimanente',
  c.stimaSpendibile({ transazioni: [], ricorrenti: [], stipendioBase: 1000, oggi: new Date(2026, 11, 31) }).giorniRimanenti === 1);

const conAutomatici = c.stimaSpendibile({ transazioni: [tx('2026-12-05', -600, { nota: 'Addebito automatico: Mutuo' }), tx('2026-12-06', -100, { nota: 'Addebito automatico (anticipato): Annuale' }), tx('2026-12-07', -50)], ricorrenti, stipendioBase: 2000, oggi });
verifica('addebiti automatici non contati due volte', conAutomatici.speseOrdinarieCorrenti === 50 && vicino(conAutomatici.budgetResiduoMese, 2000 - 700 - 50), JSON.stringify(conAutomatici));
verifica('nota manuale simile resta una spesa', c.isAddebitoAutomatico({ nota: 'Addebito automatico: X' }) && !c.isAddebitoAutomatico({ nota: 'Pagato addebito automatico' }));

// ── mesiCuscinetto
verifica('cuscinetto: liquidità / (fisse + ordinarie)', c.mesiCuscinetto(9000, { costiFissiMese: 2000, speseOrdinarieCorrenti: 1000 }) === 3);
verifica('cuscinetto: costo minimo 500', c.mesiCuscinetto(1000, { costiFissiMese: 0, speseOrdinarieCorrenti: 0 }) === 2);
verifica('cuscinetto: un decimale', c.mesiCuscinetto(1000, { costiFissiMese: 600, speseOrdinarieCorrenti: 0 }) === 1.7);

// ── spesaSettimanale (9-15 dicembre contro 2-8)
const sett = c.spesaSettimanale([
  tx('2026-12-15', -10), tx('2026-12-09', -20), tx('2026-12-08', -40), tx('2026-12-02', -40),
  tx('2026-12-01', -999), tx('2026-12-16', -999), tx('2026-12-10', 500), tx('2026-12-11', -999, { categoria_id: null })
], oggi);
verifica('ultimi 7 giorni con oggi', sett.spesa7gg === 30, sett.spesa7gg);
verifica('7 precedenti', sett.spesa14gg === 80, sett.spesa14gg);
verifica('variazione percentuale', vicino(sett.deltaPerc, -62.5), sett.deltaPerc);
verifica('nessuna spesa prima: variazione null', c.spesaSettimanale([tx('2026-12-14', -5)], oggi).deltaPerc === null);

// ── riepilogoMese
const rm = c.riepilogoMese([
  tx('2026-12-01', 2000), tx('2026-12-05', -500), tx('2026-11-10', 1800), tx('2026-11-15', -300),
  tx('2026-11-16', -999), tx('2026-12-07', -999, { categoria_id: null })
], oggi);
verifica('entrate e uscite del mese', rm.entrate === 2000 && rm.uscite === 500);
verifica('risparmio e tasso', rm.risparmio === 1500 && rm.savingRate === 75);
verifica('mese scorso fino allo stesso giorno', rm.entratePrec === 1800 && rm.uscitePrec === 300, `${rm.entratePrec} ${rm.uscitePrec}`);
verifica('etichetta confronto', rm.etichettaConfronto === '15 nov', rm.etichettaConfronto);
const marzo = c.riepilogoMese([tx('2026-02-28', -10)], new Date(2026, 2, 31));
verifica('31 marzo confrontato col 28 febbraio', marzo.uscitePrec === 10 && marzo.etichettaConfronto === '28 feb', marzo.etichettaConfronto);
const gennaio = c.riepilogoMese([tx('2026-12-10', -25)], new Date(2027, 0, 10));
verifica('gennaio confrontato con dicembre dell\'anno prima', gennaio.uscitePrec === 25);
verifica('senza entrate: tasso null', c.riepilogoMese([], oggi).savingRate === null);

// ── spesaPerGiorno
const giorni = c.spesaPerGiorno([tx('2026-12-01', -5), tx('2026-12-01T20:00:00', -5), tx('2026-12-31', -7), tx('2026-11-30', -9), tx('2026-12-02', 100)], oggi);
verifica('31 giorni a dicembre', giorni.length === 31);
verifica('spese sommate per giorno', giorni[0] === 10 && giorni[30] === 7 && giorni[1] === 0);
verifica('febbraio 2028: 29 giorni', c.spesaPerGiorno([], new Date(2028, 1, 10)).length === 29);

// ── andamentoPatrimonio
const flussi = [tx('2026-12-05', -200), tx('2026-11-05', 300), tx('2026-10-05', -100)];
const a = c.andamentoPatrimonio({ transazioni: flussi, valoreAttuale: 10000, oggi, mesi: 3 });
verifica('ricostruzione a ritroso', JSON.stringify(a.valori) === JSON.stringify([10000, 9900, 10200, 10000]), JSON.stringify(a.valori));
verifica('etichette di fine mese', JSON.stringify(a.etichette) === JSON.stringify(['fine set', 'fine ott', 'fine nov', 'oggi']), JSON.stringify(a.etichette));
verifica('delta del mese', a.deltaMese === -200);
verifica('senza fotografie: solo oggi è reale', JSON.stringify(a.reali) === JSON.stringify([false, false, false, true]));
const f = c.andamentoPatrimonio({ transazioni: flussi, valoreAttuale: 10000, fotografie: { '2026-11': 10500, '2026-09': 8000 }, oggi, mesi: 3 });
verifica('fotografia usata e ricostruzione ripartita da lì', JSON.stringify(f.valori) === JSON.stringify([8000, 10200, 10500, 10000]), JSON.stringify(f.valori));
verifica('fotografie marcate come reali', JSON.stringify(f.reali) === JSON.stringify([true, false, true, true]));
verifica('12 punti con mesi = 11', c.andamentoPatrimonio({ valoreAttuale: 1, oggi }).valori.length === 12);

// ── fotografie
verifica('leggiFotografie: testo non valido', JSON.stringify(c.leggiFotografie('{rotto')) === '{}');
verifica('leggiFotografie: scarta chiavi e valori sbagliati',
  JSON.stringify(c.leggiFotografie('{"2026-11":100,"x":5,"2026-10":"abc","2026-09":null,"2026-08":"12.5"}')) === '{"2026-11":100,"2026-08":"12.5"}');
verifica('leggiFotografie: array o null', JSON.stringify(c.leggiFotografie('[1]')) === '{}' && JSON.stringify(c.leggiFotografie(null)) === '{}');

const tre = new Date(2026, 11, 3);
const scattata = c.aggiornaFotografie({ fotografie: { '2026-10': 9000 }, valoreAttuale: 10000, transazioni: [tx('2026-12-02', -150), tx('2026-12-01', 2000), tx('2026-11-30', -999)], oggi: tre });
verifica('fotografia del mese scorso senza i movimenti di questi giorni', scattata && scattata['2026-11'] === 8150, JSON.stringify(scattata));
verifica('fotografie precedenti tenute', scattata && scattata['2026-10'] === 9000);
verifica('già scattata: niente da salvare', c.aggiornaFotografie({ fotografie: { '2026-11': 1 }, valoreAttuale: 5, oggi: tre }) === null);
verifica('dopo i primi giorni: niente', c.aggiornaFotografie({ fotografie: {}, valoreAttuale: 5, oggi }) === null);
verifica('valore non valido: niente', c.aggiornaFotografie({ fotografie: {}, valoreAttuale: NaN, oggi: tre }) === null);
verifica('a gennaio fotografa dicembre', Object.keys(c.aggiornaFotografie({ valoreAttuale: 1, oggi: new Date(2027, 0, 2) })).includes('2026-12'));
const molte = Object.fromEntries(Array.from({ length: 36 }, (_, i) => [`${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, i]));
const potate = c.aggiornaFotografie({ fotografie: molte, valoreAttuale: 1, oggi: tre });
verifica('al massimo 36 mesi, si tolgono i più vecchi', Object.keys(potate).length === 36 && !('2023-01' in potate) && '2026-11' in potate);

console.log(`\nCruscotto: ${ok} ok, ${ko} falliti`);
if (ko) process.exit(1);
