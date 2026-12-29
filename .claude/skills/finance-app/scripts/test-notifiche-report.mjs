// Test della pianificazione notifiche (api/_pianifica.js) e del report mensile (src/utils/reportMensile.js).
// Uso: node --import ./register.mjs test-notifiche-report.mjs file:///C:/Progetti/finance-app
import assert from 'node:assert/strict';
const base = process.argv[2];
const { pianificaNotifiche, dataRoma } = await import(`${base}/api/_pianifica.js`);
const rep = await import(`${base}/src/utils/reportMensile.js`);

// --- notifiche: alle 18 di Roma del 5 dicembre si avvisa per il 6 (anche se in UTC è un altro giorno)
const adesso = new Date('2026-12-05T17:00:00Z');
const iscr = [
  { endpoint: 'tel', user_id: 'u1', scadenze: true, report_mensile: true },
  { endpoint: 'pc', user_id: 'u1', scadenze: false, report_mensile: true },
  { endpoint: 'altro', user_id: 'u2', scadenze: true, report_mensile: true }
];
const spese = [
  { user_id: 'u1', nome: 'Netflix', importo: -12.99, data_prossima_scadenza: '2026-12-05T23:30:00Z' }, // 6 dic a Roma
  { user_id: 'u1', nome: 'PAC VWCE', importo: -300, data_prossima_scadenza: '2026-12-06T08:00:00Z' },
  { user_id: 'u1', nome: 'Palestra', importo: -40, data_prossima_scadenza: '2026-12-07T08:00:00Z' },  // dopodomani
  { user_id: 'u2', nome: 'Mutuo', importo: -567.5, data_prossima_scadenza: '2026-12-04T22:30:00Z' }   // 4 dic a Roma: già passato
];
let invii = pianificaNotifiche({ spese, iscrizioni: iscr, adesso });
assert.equal(invii.length, 1, 'solo il telefono di u1 (il PC ha le scadenze spente, u2 non ha addebiti domani)');
assert.equal(invii[0].iscrizione.endpoint, 'tel');
assert.match(invii[0].messaggio.titolo, /2 addebiti/);
assert.match(invii[0].messaggio.corpo, /^PAC VWCE 300,00\s€ · Netflix 12,99\s€$/);
assert.equal(dataRoma('2026-12-05T23:30:00Z'), '2026-12-06');
// Scadenze da pagare a mano: 7 giorni prima (12 dicembre), solo quelle non pagate, solo a chi ha le scadenze attive
const rata = (data, importo, pagata = null) => ({ id: data, data, importo, pagata });
const pianiU1 = JSON.stringify([{ nome: 'Bollo auto', rate: [rata('2026-12-12', 180)] }, { nome: 'Condominio', rate: [rata('2026-12-12', 90, { data: '2026-12-01', importo: 90 }), rata('2026-12-13', 90)] }]);
let sette = pianificaNotifiche({ iscrizioni: iscr, adesso, piani: [{ user_id: 'u1', piani: pianiU1 }, { user_id: 'u2', piani: '{rotto' }, { user_id: 'u2', piani: null }] });
assert.equal(sette.length, 1);
assert.equal(sette[0].messaggio.titolo, 'Tra 7 giorni: Bollo auto');
assert.match(sette[0].messaggio.corpo, /^Scade il 12 dicembre, circa 180,00\s€\.$/);
sette = pianificaNotifiche({ iscrizioni: iscr, adesso, piani: [{ user_id: 'u1', piani: [{ nome: 'A', rate: [rata('2026-12-12', null)] }, { nome: 'B', rate: [rata('2026-12-12', 50)] }] }] });
assert.match(sette[0].messaggio.corpo, /^Il 12 dicembre: A · B 50,00\s€$/);
console.log('✓ notifiche scadenze: giorno di Roma, raggruppate per utente, preferenze rispettate');

invii = pianificaNotifiche({ spese: [], iscrizioni: iscr, adesso: new Date('2026-12-01T17:00:00Z') });
assert.equal(invii.length, 3);
assert.ok(invii.every(i => i.messaggio.url === '/?report=2026-11' && /novembre/.test(i.messaggio.titolo)));
assert.equal(pianificaNotifiche({ spese: [], iscrizioni: iscr, adesso: new Date('2026-01-01T17:00:00Z') })[0].messaggio.url, '/?report=2025-12');
console.log('✓ promemoria report il primo del mese (anche a gennaio → dicembre dell\'anno prima)');

// --- report mensile
const categorie = [{ id: 'spesa', nome: 'Spesa' }, { id: 'casa', nome: 'Casa' }, { id: 'stip', nome: 'Stipendio', is_entrata: true }];
const tx = [
  { id: 1, importo: 2000, data: '2026-11-27T09:00:00Z', categoria_id: 'stip' },
  { id: 2, importo: -300, data: '2026-11-03T09:00:00Z', categoria_id: 'spesa' },
  { id: 3, importo: -700, data: '2026-11-10T09:00:00Z', categoria_id: 'casa', nota: 'Affitto' },
  { id: 4, importo: -500, data: '2026-11-11T09:00:00Z', categoria_id: null },               // giroconto: escluso
  { id: 5, importo: -200, data: '2026-10-03T09:00:00Z', categoria_id: 'spesa' },
  { id: 6, importo: 2000, data: '2026-10-27T09:00:00Z', categoria_id: 'stip' },
  { id: 7, importo: -100, data: '2026-09-03T09:00:00Z', categoria_id: 'spesa' }
];
const r = rep.calcolaReportMensile({ transazioni: tx, categorie, budget: { spesa: 250, casa: 0 }, mese: '2026-11' });
assert.equal(r.entrate, 2000);
assert.equal(r.uscite, 1000);
assert.equal(r.risparmio, 1000);
assert.equal(r.tassoRisparmio, 50);
assert.deepEqual(r.mesePrima, { entrate: 2000, uscite: 200 });
assert.equal(r.mediaUscite3, 150);            // ottobre 200, settembre 100 (agosto vuoto non conta)
assert.equal(r.categorieTop[0].nome, 'Casa');
assert.equal(r.categorieTop[1].media3, 150);
assert.equal(r.speseMaggiori[0].importo, 700);
assert.deepEqual(r.budgetSuperati, [{ nome: 'Spesa', limite: 250, speso: 300 }]);
assert.equal(rep.spostaMese('2026-01', -1), '2025-12');
assert.equal(rep.meseDaRiportare(new Date(2026, 0, 3)), '2025-12');
assert.ok(rep.calcolaReportMensile({ transazioni: tx, categorie, mese: '2026-08' }).vuoto);
console.log('✓ report: totali senza giroconti, confronti, budget superati, cambio d\'anno');

assert.equal(rep.reportDaVedere(new Date(2026, 11, 3)), '2026-11');
rep.segnaReportVisto('2026-11'); // il "visto" vale solo per il mese da riportare di oggi
assert.equal(rep.reportDaVedere(new Date(2026, 11, 15)), null, 'dopo il 10 non si mostra');
console.log('✓ promemoria in app nei primi 10 giorni del mese');
