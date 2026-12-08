// Automazioni ricorrenti: movimenti di una scadenza e anticipo (src/utils/automazioni.js).
// Uso: node --import ./register.mjs test-automazioni.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { movimentiScadenza, eseguitaNelMese, anticipabile } = await import(`${base}/automazioni.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

const data = '2026-12-10T10:00:00.000Z';
console.log('Giroconto');
const giro = { id: 'g', nome: 'Risparmio', importo: 300, conto_id: 'A', conto_destinazione_id: 'B', frequenza: 'Mensile' };
const mg = movimentiScadenza(giro, { dataISO: data });
verifica('due movimenti opposti senza categoria', mg.transazioni.length === 2 && mg.transazioni[0].importo === -300 && mg.transazioni[1].importo === 300
  && mg.transazioni.every(t => t.categoria_id === null && t.data === data), JSON.stringify(mg.transazioni));
verifica('conti di origine e destinazione', mg.transazioni[0].conto_id === 'A' && mg.transazioni[1].conto_id === 'B');
verifica('nota standard', mg.transazioni[0].nota === 'Giroconto auto: Risparmio');
verifica('nota anticipata', movimentiScadenza(giro, { dataISO: data, anticipata: true }).transazioni[0].nota === 'Giroconto auto (anticipato): Risparmio');
verifica('importo negativo in archivio → valore assoluto', movimentiScadenza({ ...giro, importo: -300 }, { dataISO: data }).transazioni[1].importo === 300);
verifica('importo zero → null', movimentiScadenza({ ...giro, importo: 0 }, { dataISO: data }) === null);

console.log('Addebito, obiettivo e PAC');
const ob = movimentiScadenza({ nome: 'Fondo', importo: 50, conto_id: 'A', obiettivo_collegato_id: 'o1' }, { dataISO: data, obiettivi: [{ id: 'o1', nome: 'Viaggio' }], anticipata: true });
verifica('versamento obiettivo: nota invariata anche se anticipato', ob.transazioni[0].nota === 'Versamento: Viaggio' && ob.obiettivoId === 'o1' && ob.obiettivoDelta === 50, JSON.stringify(ob));
const pac = movimentiScadenza({ nome: 'PAC', importo: 200, conto_id: 'A', categoria_id: 'c', etf_collegato_id: 'e' }, { dataISO: data, etf: { id: 'e' }, prezzoEtf: 100 });
verifica('PAC: addebito + lotto ETF', pac.transazioni[0].importo === -200 && pac.movimentiEtf[0].quantita_comprata === 2 && pac.movimentiEtf[0].data === data, JSON.stringify(pac));
verifica('addebito semplice', movimentiScadenza({ nome: 'Netflix', importo: 13, conto_id: 'A', categoria_id: 'c' }, { dataISO: data }).transazioni[0].nota === 'Addebito automatico: Netflix');

console.log('Stato nel mese');
const oggi = new Date(2026, 11, 10); // 10 dicembre
verifica('scadenza il 28 dicembre: da fare', !eseguitaNelMese({ data_prossima_scadenza: new Date(2026, 11, 28).toISOString() }, oggi));
verifica('scadenza il 28 gennaio: già eseguita questo mese', eseguitaNelMese({ data_prossima_scadenza: new Date(2027, 0, 28).toISOString() }, oggi));
verifica('31 dicembre a fine giornata: ancora da fare', !eseguitaNelMese({ data_prossima_scadenza: new Date(2026, 11, 31, 22).toISOString() }, oggi));
verifica('futura → anticipabile', anticipabile({ importo: 10, data_prossima_scadenza: new Date(2026, 11, 28).toISOString() }, oggi));
verifica('passata → no (la esegue già l\'app)', !anticipabile({ importo: 10, data_prossima_scadenza: new Date(2026, 11, 1).toISOString() }, oggi));
verifica('senza importo → no', !anticipabile({ importo: 0, data_prossima_scadenza: new Date(2026, 11, 28).toISOString() }, oggi));

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
