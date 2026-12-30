// Budget che si riporta al mese dopo (src/utils/budget.js) e suo uso in avvisi e report.
const base = process.argv[2];
const { allineaRiporto, avvisiBudget, conRiporto, leggiRiporto, limitiMese } = await import(`${base}/budget.js`);
const { calcolaReportMensile } = await import(`${base}/reportMensile.js`);
let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}
let n = 0;
const sp = (data, importo, categoria_id = 'r') => ({ id: `t${++n}`, data: `${data}T10:00:00Z`, importo: -importo, categoria_id });
const budget = { r: 150, s: 400 };
const riporto = conRiporto({}, 'r', true, 150, '2026-11');
const lim = (transazioni, mese, extra = {}) => limitiMese({ budget, riporto, transazioni, mese, ...extra });

console.log('Riporto');
let l = lim([sp('2026-11-10', 120), sp('2026-11-12', 999, 's')], '2026-12');
verifica('avanzano 30: il mese dopo 180', l.r.limite === 180 && l.r.riporto === 30 && l.r.base === 150, l);
verifica('categoria senza riporto invariata', l.s.limite === 400 && l.s.riporto === 0);
verifica('sforato di 30: 120', lim([sp('2026-11-10', 180)], '2026-12').r.limite === 120);
verifica('più mesi si sommano, anche a cavallo d\'anno', lim([sp('2026-11-10', 120), sp('2026-12-10', 170)], '2027-01').r.limite === 160);
verifica('mese di partenza e mesi prima: nessun riporto', lim([sp('2026-10-10', 900)], '2026-11').r.limite === 150 && lim([], '2026-10').r.limite === 150);
verifica('le spese del mese stesso, le entrate e i giroconti non contano', lim([sp('2026-11-10', 150), sp('2026-12-10', 90), sp('2026-11-10', -500), sp('2026-11-10', 70, null)], '2026-12').r.limite === 150);
verifica('tetto: al massimo un budget in più', lim([], '2027-06').r.limite === 300);
verifica('tetto: al massimo mezzo budget in meno', lim([sp('2026-11-10', 5000)], '2026-12').r.limite === 75);

console.log('Cambio di limite');
const cambiato = allineaRiporto(riporto, { ...budget, r: 200 }, '2027-01');
l = limitiMese({ budget: { r: 200 }, riporto: cambiato, transazioni: [sp('2026-11-10', 120), sp('2026-12-10', 150)], mese: '2027-01' });
verifica('i mesi chiusi restano col limite di allora', l.r.limite === 230 && l.r.riporto === 30, l);
verifica('riguardando un mese chiuso vale il limite di allora', limitiMese({ budget: { r: 200 }, riporto: cambiato, transazioni: [], mese: '2026-11' }).r.base === 150);
verifica('nessun cambio: stesso oggetto', allineaRiporto(riporto, budget, '2026-12') === riporto);
verifica('budget tolto: via anche il riporto', Object.keys(allineaRiporto(riporto, {}, '2026-12')).length === 0);

console.log('Attivazione');
verifica('già attivo: la partenza non cambia; tolto; senza limite', conRiporto(riporto, 'r', true, 150, '2027-02').r.dal === '2026-11' && !conRiporto(riporto, 'r', false).r && !conRiporto({}, 'r', true, 0, '2026-11').r);
verifica('dati rovinati ignorati', [null, '{x', '[]', '{"r":{"dal":"boh","limiti":{}}}', '{"r":null}'].every(x => Object.keys(leggiRiporto(x)).length === 0));

console.log('Avvisi e report');
const categorie = [{ id: 'r', nome: 'Ristoranti' }];
const storia = [sp('2026-11-10', 90), sp('2026-12-05', 100)];
const nuova = [sp('2026-12-20', 60)];
const avv = r => avvisiBudget({ transazioni: storia, aggiunte: nuova, categorie, budget, riporto: r });
verifica('con 60 riportati: 160 su 210 non avvisa; senza riporto sì', avv(riporto).length === 0 && avv({})[0]?.soglia === 100, [avv(riporto), avv({})]);
const rep = r => calcolaReportMensile({ transazioni: [...storia, ...nuova], categorie, budget, riporto: r, mese: '2026-12' }).budgetSuperati.length;
verifica('report: superato solo senza riporto', rep(riporto) === 0 && rep({}) === 1);
console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
