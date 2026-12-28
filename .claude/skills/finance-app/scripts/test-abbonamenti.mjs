// Controllo abbonamenti (src/utils/abbonamenti.js).
const base = process.argv[2];
const { chiaveFornitore, speseFisse, abbonamentiNascosti, leggiIgnorati, CHIAVE_ABBONAMENTI_IGNORATI } = await import(`${base}/abbonamenti.js`);

let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}
const oggi = new Date(2026, 10, 20);
const tx = (m, g, importo, nota, extra = {}) => ({ data: new Date(2026, m - 1, g, 12).toISOString(), importo: -importo, nota, categoria_id: 'C', ...extra });

console.log('Fornitore');
verifica('toglie cifre, tag, valuta e mesi', chiaveFornitore('[9.99 USD] iCloud+ novembre 2026 #casa') === 'icloud', chiaveFornitore('[9.99 USD] iCloud+ novembre 2026 #casa'));

console.log('Spese fisse');
const ricorrenti = [
  { id: 1, nome: 'Netflix', importo: 13.99, frequenza: 'Mensile', categoria_id: 'C' },
  { id: 2, nome: 'Assicurazione', importo: 480, frequenza: 'Annuale', categoria_id: 'C' },
  { id: 3, nome: 'PAC', importo: 300, frequenza: 'Mensile', etf_collegato_id: 'E' },
  { id: 4, nome: 'Risparmio', importo: 200, frequenza: 'Mensile', conto_destinazione_id: 'B' }
];
const fisse = speseFisse({ ricorrenti, oggi, transazioni: [
  tx(3, 5, 12.99, 'Addebito automatico: Netflix'), tx(4, 5, 12.99, 'Addebito automatico (anticipato): Netflix'), tx(10, 5, 13.99, 'Addebito automatico: Netflix #tv')
] });
verifica('dalla più cara, senza PAC e giroconti', fisse.map(f => f.nome).join() === 'Assicurazione,Netflix', fisse);
verifica('costo annuo', fisse[0].annuo === 480 && fisse[1].annuo === 167.88, fisse);
verifica('rincaro rilevato', fisse[1].rincaro?.da === 12.99 && fisse[1].rincaro.perc === 7.7 && fisse[0].rincaro === null, fisse[1]);

console.log('Addebiti ripetuti fuori dalle automazioni');
const mesi = (importo, nota, da = 7, a = 11, g = 12) => Array.from({ length: a - da + 1 }, (_, i) => tx(da + i, g, Array.isArray(importo) ? importo[i] : importo, nota));
const cerca = (transazioni, extra = {}) => abbonamentiNascosti({ transazioni, ricorrenti, oggi, ...extra });
const icloud = cerca(mesi([2.99, 2.99, 2.99, 3.49, 3.49], 'iCloud'));
verifica('mensile trovato con rincaro', icloud.length === 1 && icloud[0].importo === 3.49 && icloud[0].annuo === 41.88 && icloud[0].rincaro?.da === 2.99, icloud);
verifica('rincaro forte (2,99 → 3,99): resta visibile', cerca(mesi([2.99, 2.99, 2.99, 2.99, 3.99], 'iCloud'))[0]?.rincaro?.perc === 33.4, cerca(mesi([2.99, 2.99, 2.99, 2.99, 3.99], 'iCloud')));
verifica('già tra le automazioni', cerca(mesi(13.99, 'Netflix abbonamento')).length === 0);
verifica('solo due mesi: non basta', cerca(mesi(5, 'Prova', 10)).length === 0);
verifica('disdetto da più di 40 giorni', cerca(mesi(5, 'Rivista', 5, 9)).length === 0);
verifica('spesa frequente al supermercato', cerca([...mesi(40, 'Mercato'), ...mesi(45, 'Mercato', 7, 11, 2), ...mesi(38, 'Mercato', 7, 10, 25)]).length === 0);
verifica('importi troppo diversi', cerca(mesi([20, 60, 35, 90, 22], 'Benzina')).length === 0);
verifica('automatici, bollette, giroconti e note vuote esclusi', cerca([...mesi(9, 'Addebito automatico: Vecchio'), ...mesi(50, 'Bolletta Luce'), ...mesi(9, ''), ...mesi(9, 'Giro').map(t => ({ ...t, categoria_id: null }))]).length === 0);
verifica('ignorato dall\'utente', cerca(mesi(9, 'Parrucchiere'), { ignorati: ['parrucchiere'] }).length === 0);
localStorage.setItem(CHIAVE_ABBONAMENTI_IGNORATI, '{rotto');
verifica('preferenza corrotta → vuota', leggiIgnorati().length === 0);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
