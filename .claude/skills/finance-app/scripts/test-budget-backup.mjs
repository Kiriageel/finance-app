// Test di avvisi budget (src/utils/budget.js), serie del risparmio (reportMensile.js) e promemoria backup (backup.js).
// Uso: node --import ./register.mjs test-budget-backup.mjs file:///C:/Progetti/finance-app/src/utils
import assert from 'node:assert/strict';
const base = process.argv[2];
const { avvisiBudget } = await import(`${base}/budget.js`);
const { serieRisparmio } = await import(`${base}/reportMensile.js`);
const { backupDelMeseDaFare, ultimoBackup } = await import(`${base}/backup.js`);

const categorie = [{ id: 'spesa', nome: 'Spesa' }, { id: 'svago', nome: 'Svago' }];
const budget = { spesa: 400, svago: 100 };
const tx = [
  { id: 'a', importo: -300, data: '2026-12-02T10:00:00Z', categoria_id: 'spesa' },
  { id: 'b', importo: -90, data: '2026-11-20T10:00:00Z', categoria_id: 'svago' }  // mese scorso: non conta
];
let av = avvisiBudget({ transazioni: tx, aggiunte: [{ id: 'n1', importo: -30, data: '2026-12-05T10:00:00Z', categoria_id: 'spesa' }], categorie, budget });
assert.deepEqual(av.map(a => [a.nome, a.soglia, a.percentuale]), [['Spesa', 80, 83]]);
av = avvisiBudget({ transazioni: tx, aggiunte: [{ id: 'n2', importo: -150, data: '2026-12-05T10:00:00Z', categoria_id: 'spesa' }], categorie, budget });
assert.deepEqual(av.map(a => a.soglia), [100], 'da 75% a 113%: solo l\'avviso più grave');
assert.equal(avvisiBudget({ transazioni: tx, aggiunte: [tx[0]], categorie, budget }).length, 0, 'movimento già presente: niente doppio avviso');
assert.equal(avvisiBudget({ transazioni: tx, aggiunte: [{ id: 'n3', importo: -20, data: '2026-12-05T10:00:00Z', categoria_id: 'svago' }], categorie, budget }).length, 0, 'svago: 20% a dicembre');
assert.equal(avvisiBudget({ transazioni: tx, aggiunte: [{ id: 'n4', importo: 500, data: '2026-12-05T10:00:00Z', categoria_id: 'spesa' }], categorie, budget }).length, 0, 'le entrate non contano');
const tx2 = [...tx, { id: 'c', importo: -330, data: '2026-12-03T10:00:00Z', categoria_id: 'spesa' }]; // già oltre 100%
assert.equal(avvisiBudget({ transazioni: tx2, aggiunte: [{ id: 'n5', importo: -5, data: '2026-12-05T10:00:00Z', categoria_id: 'spesa' }], categorie, budget }).length, 0, 'soglia già superata: nessun nuovo avviso');
console.log('✓ avvisi budget: 80% e 100% solo quando la soglia viene attraversata');

const serie = serieRisparmio({
  transazioni: [
    { importo: 2000, data: '2026-10-27T09:00:00Z', categoria_id: 's' },
    { importo: -2500, data: '2026-10-28T09:00:00Z', categoria_id: 'x' },
    { importo: 2000, data: '2026-11-27T09:00:00Z', categoria_id: 's' },
    { importo: -1500, data: '2026-11-28T09:00:00Z', categoria_id: 'x' },
    { importo: -999, data: '2026-11-28T09:00:00Z', categoria_id: null }  // giroconto
  ],
  fino: '2026-11'
});
assert.deepEqual(serie.map(m => [m.mese, m.risparmio, m.tasso]), [['2026-10', -500, -25], ['2026-11', 500, 25]]);
console.log('✓ serie risparmio: mesi vuoti iniziali tolti, giroconti esclusi, tasso corretto');

localStorage.removeItem('finance_app_ultimo_backup');
assert.equal(backupDelMeseDaFare(new Date(2026, 11, 5)), true);
localStorage.setItem('finance_app_ultimo_backup', new Date(2026, 11, 1, 9).toISOString());
assert.equal(backupDelMeseDaFare(new Date(2026, 11, 20)), false);
assert.equal(backupDelMeseDaFare(new Date(2027, 0, 2)), true);
assert.equal(ultimoBackup().getDate(), 1);
console.log('✓ promemoria backup: una volta per mese di calendario');
