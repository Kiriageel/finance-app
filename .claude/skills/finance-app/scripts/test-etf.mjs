// ETF: riepilogo e simulazione di vendita con tasse (src/utils/etf.js).
// Uso: node --import ./register.mjs test-etf.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { resaAnnua, riepilogoETF, simulaVendita, quotePerNetto, confrontaVenditaPerNetto } = await import(`${base}/etf.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;

console.log('Riepilogo');
const r = riepilogoETF({ simbolo: 'X', movimenti_etf: [
  { data: '2025-01-01', quantita_comprata: 10, importo_investito: 1000, prezzo_eseguito: 100 },
  { data: '2025-06-01', quantita_comprata: 10, importo_investito: 1200, prezzo_eseguito: 120 }
] }, { X: 150 });
verifica('PMC = capitale / quote', vicino(r.pmc, 110) && r.quote === 20 && r.valore === 3000, JSON.stringify(r));

console.log('Vendita in guadagno');
const pos = { quote: 20, pmc: 110, prezzo: 150 };
const v = simulaVendita(pos, 10);
verifica('lordo, costo, plusvalenza', v.lordo === 1500 && v.costo === 1100 && v.plusvalenza === 400, JSON.stringify(v));
verifica('tasse 26% sulla plusvalenza', v.tasse === 104 && v.netto === 1396, JSON.stringify(v));
verifica('quote oltre il posseduto limitate', simulaVendita(pos, 99).quote === 20);
verifica('quote non valide → zero', simulaVendita(pos, 'abc').lordo === 0);

console.log('Vendita in perdita');
const p = simulaVendita({ quote: 10, pmc: 120, prezzo: 100 }, 5);
verifica('minusvalenza senza tasse', p.plusvalenza === -100 && p.tasse === 0 && p.netto === 500, JSON.stringify(p));

console.log('Quote per un netto');
const q = quotePerNetto(pos, 1396);
verifica('netto richiesto → quote (inverso della simulazione)', vicino(q.quote, 10, 1e-3) && q.sufficiente, JSON.stringify(q));
verifica('il netto ottenuto non è sotto il richiesto', simulaVendita(pos, quotePerNetto(pos, 777).quote).netto >= 777);
const tante = quotePerNetto(pos, 1e6);
verifica('quote insufficienti → tutte, sufficiente=false', tante.quote === 20 && !tante.sufficiente);
verifica('in perdita: quote = netto / prezzo', vicino(quotePerNetto({ quote: 10, pmc: 120, prezzo: 100 }, 250).quote, 2.5, 1e-4));
verifica('prezzo zero → nessuna quota', quotePerNetto({ quote: 10, pmc: 1, prezzo: 0 }, 100).quote === 0);

console.log('Da quale ETF vendere');
const lista = confrontaVenditaPerNetto([
  { id: 'a', simbolo: 'GUADAGNO', quote: 100, pmc: 50, prezzo: 100 },
  { id: 'b', simbolo: 'PERDITA', quote: 100, pmc: 120, prezzo: 100 },
  { id: 'c', simbolo: 'PICCOLO', quote: 1, pmc: 100, prezzo: 100 },
  { id: 'd', simbolo: 'VUOTO', quote: 0, pmc: 0, prezzo: 100 }
], 1000);
verifica('prima l\'ETF in perdita (zero tasse)', lista[0].simbolo === 'PERDITA' && lista[0].tasse === 0, JSON.stringify(lista[0]));
verifica('poi quello in guadagno, con tasse', lista[1].simbolo === 'GUADAGNO' && lista[1].tasse > 0 && lista[1].netto >= 1000, JSON.stringify(lista[1]));
verifica('insufficiente in fondo, ETF vuoti esclusi', lista.length === 3 && lista[2].simbolo === 'PICCOLO' && !lista[2].sufficiente);

console.log('Resa annua');
const oggi = new Date('2027-01-01T00:00:00Z');
const lotto = (data, importo, prezzo) => ({ data, importo_investito: importo, prezzo_eseguito: prezzo, quantita_comprata: importo / prezzo });
const uno = { simbolo: 'X', movimenti_etf: [lotto('2026-01-01', 1000, 100)] };
verifica('un versamento, un anno, +10%', resaAnnua([uno], { X: 110 }, oggi).perc === 10, JSON.stringify(resaAnnua([uno], { X: 110 }, oggi)));
const due = { simbolo: 'X', movimenti_etf: [lotto('2025-01-01', 1000, 100), lotto('2026-01-01', 1100, 110)] };
verifica('due versamenti, stesso 10% l\'anno (il guadagno semplice direbbe 15%)', resaAnnua([due], { X: 121 }, oggi).perc === 10, JSON.stringify(resaAnnua([due], { X: 121 }, oggi)));
const venduto = { simbolo: 'X', movimenti_etf: [lotto('2025-01-01', 1000, 100), { data: '2026-01-01', quantita_comprata: -5, importo_investito: -500, prezzo_eseguito: 110 }] };
verifica('vendita contata al ricavo, non al costo', resaAnnua([venduto], { X: 121 }, oggi).perc === 10);
const chiuso = { simbolo: 'Z', movimenti_etf: [lotto('2025-01-01', 1000, 100), { data: '2026-01-01', quantita_comprata: -10, importo_investito: -1000, prezzo_eseguito: 110 }] };
verifica('ETF venduto del tutto: non serve il prezzo', resaAnnua([chiuso], {}, oggi).perc === 10);
verifica('in perdita', resaAnnua([uno], { X: 80 }, oggi).perc === -20);
verifica('meno di un anno, senza prezzo, vuoto', resaAnnua([{ simbolo: 'X', movimenti_etf: [lotto('2026-06-01', 1000, 100)] }], { X: 110 }, oggi).motivo === 'storia' && resaAnnua([uno], {}, oggi).motivo === 'prezzo' && resaAnnua([], {}, oggi).perc === null);

console.log(`${ok} superati, ${ko} falliti`);
if (ko) process.exit(1);
