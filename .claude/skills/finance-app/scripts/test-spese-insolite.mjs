// Spese insolite (src/utils/speseInsolite.js): doppi addebiti e importi fuori dal solito.
const base = process.argv[2];
const { conVista, leggiViste, speseInsolite } = await import(`${base}/speseInsolite.js`);
let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}
const oggi = new Date(2026, 11, 30);
let n = 0;
const tx = (data, importo, nota = 'Osteria', extra = {}) => ({ id: `t${++n}`, data: `${data}T10:00:00Z`, importo: -importo, nota, categoria_id: 'R', conto_id: 'c', ...extra });
const cerca = (transazioni, viste = []) => speseInsolite({ transazioni, viste, oggi });

console.log('Doppi addebiti');
const a = tx('2026-12-28', 64.3), b = tx('2026-12-29', 64.3);
let r = cerca([b, a]);
verifica('stesso importo il giorno dopo: segnala il secondo', r.length === 1 && r[0].tipo === 'doppio' && r[0].tx === b && r[0].altra === a, r);
verifica('confermato: non torna più', cerca([a, b], [b.id]).length === 0);
verifica('conto, importo, categoria o voce diversi: niente', cerca([a, tx('2026-12-28', 64.3, 'Osteria', { conto_id: 'x' }), tx('2026-12-28', 64.31), tx('2026-12-28', 64.3, 'Osteria', { categoria_id: 'S' }), tx('2026-12-28', 64.3, 'Pizzeria')]).length === 0);
verifica('due giorni di distanza o vecchi: niente', cerca([a, tx('2026-12-30', 64.3)]).length === 0 && cerca([tx('2026-11-28', 64.3), tx('2026-11-28', 64.3)]).length === 0);
verifica('importi piccoli, entrate e giroconti: niente', cerca([tx('2026-12-28', 2.5), tx('2026-12-28', 2.5)]).length === 0 && cerca([tx('2026-12-28', -64), tx('2026-12-28', -64)]).length === 0 && cerca([tx('2026-12-28', 64, 'Giroconto', { categoria_id: null }), tx('2026-12-28', 64, 'Giroconto', { categoria_id: null })]).length === 0);
const treno = [tx('2026-10-05', 22, 'Treno'), tx('2026-10-05', 22, 'Treno'), tx('2026-12-28', 22, 'Treno'), tx('2026-12-28', 22, 'Treno')];
verifica('andata e ritorno abituale: niente', cerca(treno).length === 0);
r = cerca([tx('2026-12-28', 13.99, 'Netflix'), tx('2026-12-28', 13.99, 'Addebito automatico: Netflix')]);
verifica('automazione e movimento scritto a mano: doppio', r.length === 1 && r[0].tipo === 'doppio', r);

console.log('Importi fuori dal solito');
const storia = [40, 45, 50, 42].map((v, i) => tx(`2026-0${i + 6}-10`, v, 'Benzina'));
r = cerca([...storia, tx('2026-12-27', 138, 'Benzina')]);
verifica('il triplo del solito', r.length === 1 && r[0].tipo === 'alto' && r[0].solito === 43.5, r);
verifica('un po\' sopra o storia corta: niente', cerca([...storia, tx('2026-12-27', 70, 'Benzina')]).length === 0 && cerca([...storia.slice(0, 3), tx('2026-12-27', 138, 'Benzina')]).length === 0);
verifica('già successo di spendere tanto: niente', cerca([...storia, tx('2026-10-20', 130, 'Benzina'), tx('2026-12-27', 138, 'Benzina')]).length === 0);
verifica('voci piccole: il doppio di poco non conta', cerca([1, 2, 3, 4].map(i => tx(`2026-0${i + 5}-10`, 8, 'Bar')).concat(tx('2026-12-27', 20, 'Bar'))).length === 0);
const senzaNota = Array.from({ length: 8 }, (_, i) => tx(`2026-11-${10 + i}`, 20 + i, ''));
verifica('nota vuota: confronto con la categoria, più severo', cerca([...senzaNota, tx('2026-12-27', 90, '')]).length === 1 && cerca([...senzaNota, tx('2026-12-27', 55, '')]).length === 0);
verifica('date future ignorate', cerca([...storia, tx('2027-01-05', 138, 'Benzina')]).length === 0);

console.log('Confermate');
verifica('elenco limitato, senza doppioni, dati rovinati', conVista(Array.from({ length: 60 }, (_, i) => `x${i}`), 'y').length === 60 && conVista(['a', 'b'], 'a').join() === 'b,a' && leggiViste('{rotto').length === 0 && leggiViste('{}').length === 0);
console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
