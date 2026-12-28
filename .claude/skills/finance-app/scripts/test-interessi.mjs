// Interessi sui conti remunerati (src/utils/interessi.js).
// Uso: node --import ./register.mjs test-interessi.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const {
  leggiTassiCSV, mesiDaAccreditare, calcolaInteressi, idAccredito, accreditaInteressi, contiConInteressiDovuti, stimaInteressiMese
} = await import(`${base}/interessi.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const iso = (a, m, g, h = 12) => new Date(a, m - 1, g, h).toISOString();
const vicino = (a, b) => Math.abs(a - b) < 0.0051;

console.log('Tassi BCE');
const csv = 'KEY,FREQ,TIME_PERIOD,OBS_VALUE\r\nX,B,2026-12-23,2.75\r\nX,B,2026-09-16,2.5\r\nX,B,rotta,9\r\nX,B,2026-06-17,\r\n';
const tassi = leggiTassiCSV(csv);
verifica('ordinati, righe rotte scartate', tassi.length === 2 && tassi[0].dal === '2026-09-16' && tassi[1].tasso === 2.75, JSON.stringify(tassi));
verifica('formato sconosciuto → vuoto', leggiTassiCSV('<html>').length === 0 && leggiTassiCSV('').length === 0);

console.log('Mesi dovuti');
const voce = { attivo: true, tipo: 'bce', ritenuta: false, categoria_id: 'int', dalMese: '2026-11' };
verifica('mese in corso escluso', mesiDaAccreditare({ ...voce, dalMese: '2026-12' }, new Date(2026, 11, 31)).length === 0);
verifica('dal primo gennaio dicembre è dovuto', mesiDaAccreditare({ ...voce, dalMese: '2026-12' }, new Date(2027, 0, 1)).join() === '2026-12');
verifica('recupero a cavallo d\'anno', mesiDaAccreditare(voce, new Date(2027, 1, 3)).join() === '2026-11,2026-12,2027-01');
verifica('riparte dopo l\'ultimo accreditato', mesiDaAccreditare({ ...voce, ultimoMese: '2026-12' }, new Date(2027, 1, 3)).join() === '2027-01');
verifica('riattivato dopo una pausa: niente arretrati', mesiDaAccreditare({ ...voce, dalMese: '2027-01', ultimoMese: '2026-11' }, new Date(2027, 1, 3)).join() === '2027-01');
verifica('spento → nessuno', mesiDaAccreditare({ ...voce, attivo: false }, new Date(2027, 1, 3)).length === 0);

console.log('Calcolo');
const calc = extra => calcolaInteressi({ voce, contoId: 'A', saldoAttuale: 36000, transazioni: [], ym: '2026-11', tassi, ...extra });
verifica('saldo fermo: 36.000 al 2,5% per 30/360', vicino(calc().lordo, 75), JSON.stringify(calc()));
const dic = calc({ ym: '2026-12' });
verifica('tasso cambiato il 23 dicembre', vicino(dic.lordo, 36000 * (22 * 2.5 + 9 * 2.75) / 36000), JSON.stringify(dic));
const netto = calc({ voce: { ...voce, ritenuta: true } });
verifica('ritenuta 26%', netto.ritenuta === 19.5 && netto.netto === 55.5, JSON.stringify(netto));
const conMov = calc({ transazioni: [
  { conto_id: 'A', importo: 18000, data: iso(2026, 11, 16) },
  { conto_id: 'B', importo: 9999, data: iso(2026, 11, 16) },
  { conto_id: 'A', importo: 100, data: iso(2026, 11, 1) }
] });
verifica('versamento a metà mese: giacenza media', conMov.giacenzaMedia === 27000 && vicino(conMov.lordo, 56.25), JSON.stringify(conMov));
const dopo = calc({ transazioni: [{ conto_id: 'A', importo: 36000, data: iso(2026, 12, 5) }] });
verifica('movimenti dei mesi dopo non contano', dopo.lordo === 0, JSON.stringify(dopo));
verifica('movimento alle 23:30 vale nel suo giorno locale', calc({ transazioni: [{ conto_id: 'A', importo: 36000, data: iso(2026, 11, 30, 23) }] }).giacenzaMedia === 1200);
verifica('saldo negativo: nessun interesse', calc({ saldoAttuale: -500 }).lordo === 0);
verifica('tasso mancante → null', calc({ ym: '2026-08' }) === null && calc({ tassi: [] }) === null);
verifica('tasso fisso senza BCE', vicino(calc({ voce: { ...voce, tipo: 'fisso', tasso: 3 }, tassi: [] }).lordo, 90));
verifica('stima fino a oggi', calc({ finoA: '2026-11-10' }).giorni === 10 && vicino(calc({ finoA: '2026-11-10' }).lordo, 25));

console.log('Stima del mese in corso');
const stima = extra => stimaInteressiMese({ voce, contoId: 'A', saldoAttuale: 36000, tassi, oggi: new Date(2026, 10, 10, 9), ...extra });
const auto = extra => ({ importo: 18000, conto_id: 'X', conto_destinazione_id: null, data_prossima_scadenza: iso(2026, 11, 16), ...extra });
verifica('saldo fermo: tutto il mese', stima().giorni === 30 && vicino(stima().lordo, 75), JSON.stringify(stima()));
verifica('giroconto in arrivo il 16', vicino(stima({ ricorrenti: [auto({ conto_destinazione_id: 'A' })] }).lordo, 93.75));
verifica('addebito previsto il 16', vicino(stima({ ricorrenti: [auto({ conto_id: 'A' })] }).lordo, 56.25));
verifica('scadenza del mese dopo, altro conto o senza data: ignorate', vicino(stima({ ricorrenti: [
  auto({ conto_id: 'A', data_prossima_scadenza: iso(2026, 12, 1) }), auto({}), auto({ conto_id: 'A', data_prossima_scadenza: null })
] }).lordo, 75));
verifica('scaduta non ancora registrata: conta da oggi', stima({ ricorrenti: [auto({ conto_id: 'A', data_prossima_scadenza: iso(2026, 11, 5) })] }).giacenzaMedia === 23400);
verifica('movimento reale e previsto insieme', stima({
  transazioni: [{ conto_id: 'A', importo: 18000, data: iso(2026, 11, 7) }], ricorrenti: [auto({ conto_id: 'A' })]
}).giacenzaMedia === 23400);
verifica('primo del mese: addebito di oggi', stima({ oggi: new Date(2026, 10, 1, 9), ricorrenti: [auto({ conto_id: 'A', data_prossima_scadenza: iso(2026, 11, 1) })] }).giacenzaMedia === 18000);
verifica('ritenuta e tasso mancante', stima({ voce: { ...voce, ritenuta: true } }).netto === 55.5 && stima({ tassi: [] }) === null);

console.log('Accredito');
const id = await idAccredito('A', '2026-11');
verifica('id fisso e valido', id === await idAccredito('A', '2026-11') && id !== await idAccredito('A', '2026-12')
  && /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), id);

async function prova({ giaPresenti = [], ...extra } = {}) {
  const scritte = [];
  const fatti = [];
  const esito = await accreditaInteressi({
    config: { A: voce }, conti: [{ id: 'A', nome: 'Remunerato', saldo_iniziale: 36000 }], categorie: [{ id: 'int', is_entrata: true }],
    transazioni: [], tassi, oggi: new Date(2027, 0, 2),
    registra: async tx => {
      if (giaPresenti.includes(tx.id)) return { deltaConti: {} };
      scritte.push(tx);
      return { deltaConti: { A: tx.importo } };
    },
    segnaFatto: (c, ym) => fatti.push(`${c}:${ym}`),
    ...extra
  });
  return { esito, scritte, fatti };
}
const p = await prova();
verifica('due mesi, in ordine', p.scritte.length === 2 && p.fatti.join() === 'A:2026-11,A:2026-12' && p.esito.accreditati === 2, JSON.stringify(p));
verifica('data: primo del mese dopo', p.scritte[0].data === iso(2026, 12, 1) && p.scritte[1].data === iso(2027, 1, 1));
verifica('interessi di novembre compresi nel saldo di dicembre', vicino(p.scritte[1].importo, 36075 * (22 * 2.5 + 9 * 2.75) / 36000), p.scritte[1].importo);
verifica('nota e categoria', p.scritte[0].nota === 'Interessi novembre 2026 (2,50% lordi)' && p.scritte[0].categoria_id === 'int', p.scritte[0].nota);
const doppio = await prova({ giaPresenti: [id] });
verifica('già accreditato da un altro dispositivo: niente doppioni, rilegge i dati', doppio.scritte.length === 0 && doppio.esito.daRicaricare && doppio.fatti.join() === 'A:2026-11');
const senzaCat = await prova({ categorie: [] });
verifica('categoria mancante: non scrive e avvisa', senzaCat.scritte.length === 0 && senzaCat.fatti.length === 0 && Boolean(senzaCat.esito.problema));
const senzaTassi = await prova({ tassi: [] });
verifica('tasso mancante: il mese resta da fare', senzaTassi.scritte.length === 0 && senzaTassi.fatti.length === 0);
verifica('conto cointestato escluso', contiConInteressiDovuti({ config: { A: voce }, conti: [{ id: 'A' }], cointestati: { A: { quota: 50 } }, oggi: new Date(2027, 0, 2) }).length === 0);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
