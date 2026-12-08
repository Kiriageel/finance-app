// Scadenze irregolari: piani con date e importi a mano (src/utils/scadenzeIrregolari.js).
// Uso: node --import ./register.mjs test-scadenze-irregolari.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const m = await import(`${base}/scadenzeIrregolari.js`);
const { normalizzaPiani, salvaPianoIn, eliminaPianoDa, segnaPagata, annullaPagamento, duplicaPerAnnoSuccessivo, aggiornaRata,
  rateDaPagare, rateNelMese, totaleDaPagareNelMese, dataLocaleISO } = m;

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

console.log('Lettura sicura');
verifica('JSON rotto → []', normalizzaPiani('{rotto').length === 0);
verifica('non array → []', normalizzaPiani('{"a":1}').length === 0);
const sporchi = normalizzaPiani([
  { nome: '  Condominio 2027 ', rate: [
    { id: 'r2', data: '2027-06-30', importo: '320.456' },
    { id: 'r1', data: '2027-02-28', importo: 300 },
    { id: 'x', data: '30/06/2027', importo: 10 },
    { id: 'r3', data: '2027-10-31', importo: -5, pagata: { data: 'boh', importo: 1 } }
  ] },
  { nome: '' }, null
]);
verifica('piani senza nome scartati, id assegnato', sporchi.length === 1 && sporchi[0].id && sporchi[0].nome === 'Condominio 2027');
verifica('rate ordinate, date non valide scartate', sporchi[0].rate.map(r => r.id).join() === 'r1,r2,r3', sporchi[0].rate.map(r => r.id).join());
verifica('importi arrotondati, negativi → da definire', sporchi[0].rate[1].importo === 320.46 && sporchi[0].rate[2].importo === null);
verifica('pagamento non valido → non pagata', sporchi[0].rate[2].pagata === null);

console.log('Modifiche');
let piani = salvaPianoIn([], { id: 'p', nome: 'Luce', conto_id: 'A', categoria_id: 'c', rate: [
  { id: 'a', data: '2026-12-05', importo: null },
  { id: 'b', data: '2026-12-20', importo: 90 },
  { id: 'c', data: '2027-02-20', importo: 80 }
] });
verifica('nuovo piano aggiunto', piani.length === 1 && piani[0].rate.length === 3);
piani = salvaPianoIn(piani, { ...piani[0], nome: 'Bolletta luce' });
verifica('stesso id → sostituito, non duplicato', piani.length === 1 && piani[0].nome === 'Bolletta luce');
const pagato = segnaPagata(piani, 'p', 'a', { data: '2026-12-06', importo: '84.3' });
verifica('segna pagata con importo vero', pagato[0].rate[0].pagata.importo === 84.3 && piani[0].rate[0].pagata === null, 'immutabile');
verifica('annulla pagamento', annullaPagamento(pagato, 'p', 'a')[0].rate[0].pagata === null);
verifica('elimina piano', eliminaPianoDa(piani, 'p').length === 0);

console.log('Modifica di una rata');
const mod = aggiornaRata(piani, 'p', 'b', { importo: '112.5', data: '2026-11-30' });
verifica('importo e data aggiornati, rate riordinate', mod[0].rate[0].id === 'b' && mod[0].rate[0].importo === 112.5 && mod[0].rate[0].data === '2026-11-30', JSON.stringify(mod[0].rate[0]));
verifica('importo vuoto → da definire', aggiornaRata(piani, 'p', 'b', { importo: null })[0].rate[1].importo === null);
verifica('data non valida ignorata', aggiornaRata(piani, 'p', 'b', { data: '' })[0].rate[1].data === '2026-12-20');
verifica('rata pagata intoccabile', aggiornaRata(pagato, 'p', 'a', { importo: 1 })[0].rate[0].importo === null && pagato[0].rate[0].pagata.importo === 84.3);
console.log('Da pagare');
const oggi = new Date(2026, 11, 10); // 10 dicembre 2026
const lista = rateDaPagare(piani, oggi, 60);
verifica('scadute e prossime, non oltre 60 giorni', lista.map(x => x.rata.id).join() === 'a,b', lista.map(x => x.rata.id).join());
verifica('giorni negativi se in ritardo', lista[0].giorni === -5 && lista[0].scaduta && lista[1].giorni === 10 && !lista[1].scaduta, JSON.stringify(lista.map(x => x.giorni)));
verifica('le pagate spariscono', rateDaPagare(pagato, oggi, 60).map(x => x.rata.id).join() === 'b');
verifica('7 giorni: solo la scaduta', rateDaPagare(piani, oggi, 7).length === 1);

console.log('Calendario e liquidità');
const mese = rateNelMese(piani, 2026, 11);
verifica('rate di dicembre per giorno', mese[5]?.length === 1 && mese[20]?.length === 1 && !mese[28]);
verifica('da pagare nel mese: solo importi noti da oggi', totaleDaPagareNelMese(piani, oggi) === 90);
verifica('data locale, non UTC', dataLocaleISO(new Date(2026, 0, 1, 0, 30)) === '2026-01-01');

console.log('Anno dopo');
const copia = duplicaPerAnnoSuccessivo({ id: 'q', nome: 'Condominio 2027', conto_id: 'A', categoria_id: 'c', rate: [
  { id: 'r', data: '2028-02-29', importo: 300, pagata: { data: '2028-02-29', importo: 300 } },
  { id: 's', data: '2027-06-30', importo: null, pagata: null }
] });
verifica('anno nel nome +1', copia.nome === 'Condominio 2028', copia.nome);
verifica('date +1 anno, 29/2 → 28/2', copia.rate[0].data === '2029-02-28' && copia.rate[1].data === '2028-06-30', copia.rate.map(r => r.data).join());
verifica('importi come stima, nulla pagato, id nuovi', copia.rate[0].importo === 300 && copia.rate.every(r => !r.pagata) && copia.id !== 'q' && copia.rate[0].id !== 'r');
verifica('senza anno nel nome', duplicaPerAnnoSuccessivo({ nome: 'Acqua', rate: [] }).nome === 'Acqua (anno dopo)');

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
