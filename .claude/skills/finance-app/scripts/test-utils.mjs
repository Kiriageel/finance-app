// Test dei moduli utils (operazioni, valute, impostazioni) con Supabase simulato.
// Uso: node --import ./register.mjs test-utils.mjs file:///C:/Progetti/finance-app/src/utils
import assert from 'node:assert/strict';
const base = process.argv[2];
const { db, log, ctl } = await import('./mock-supabase.mjs');
const op = await import(`${base}/operazioni.js`); // base = file:///<repo>/src/utils
db.conti.set('A', { id: 'A', saldo_iniziale: 1000 });

// 1. online con RPC
let r = await op.registraOAccoda({ transazioni: [{ importo: -10, conto_id: 'A' }] });
assert.equal(r.inCoda, false); assert.equal(db.conti.get('A').saldo_iniziale, 990);
assert.deepEqual(r.patch.deltaConti, { A: -10 }); assert.ok(r.patch.transazioniAggiunte[0].id);
console.log('✓ online RPC: saldo e patch');

// 2. offline → coda, poi svuota con gli STESSI id
navigator.onLine = false;
r = await op.registraOAccoda({ transazioni: [{ importo: -20, conto_id: 'A', nota: 'bar' }] });
assert.equal(r.inCoda, true); assert.equal(r.patch.transazioniAggiunte[0]._inAttesa, true);
const idOffline = r.patch.transazioniAggiunte[0].id;
assert.equal(op.leggiCoda().length, 1); assert.equal(db.conti.get('A').saldo_iniziale, 990);
navigator.onLine = true;
let s = await op.svuotaCoda();
assert.deepEqual([s.inviate, s.rimaste, s.scartate.length], [1, 0, 0]);
assert.ok(db.transazioni.has(idOffline)); assert.equal(db.conti.get('A').saldo_iniziale, 970);
console.log('✓ coda offline: accodata, inviata con lo stesso id');

// 3. errore di rete durante la chiamata → in coda; svuotamento ripetuto non duplica
ctl.failNext = 'net';
r = await op.registraOAccoda({ transazioni: [{ importo: -5, conto_id: 'A' }] });
assert.equal(r.inCoda, true);
const coda = op.leggiCoda();
await op.registraMovimenti(coda[0]);               // simula: la richiesta era arrivata comunque
s = await op.svuotaCoda();
assert.equal(db.conti.get('A').saldo_iniziale, 965, 'nessun doppio addebito');
console.log('✓ errore di rete: accodata, re-invio idempotente (saldo 965)');

// 4. errore del server in coda → scartata, coda vuota
navigator.onLine = false;
await op.registraOAccoda({ transazioni: [{ importo: -1, conto_id: 'A' }] });
navigator.onLine = true; ctl.failNext = 'conto inesistente';
s = await op.svuotaCoda();
assert.deepEqual([s.inviate, s.scartate.length, s.rimaste], [0, 1, 0]);
console.log('✓ operazione rifiutata dal server: scartata e segnalata');

// 5. RPC mancante → modalità compatibile, idempotente
ctl.rpcMode = 'missing';
const prep = op.preparaOperazione({ transazioni: [{ importo: 100, conto_id: 'A' }] });
let p1 = await op.registraMovimenti(prep);
let p2 = await op.registraMovimenti(prep);
assert.equal(db.conti.get('A').saldo_iniziale, 1065);
assert.deepEqual(p1.deltaConti, { A: 100 }); assert.deepEqual(p2.deltaConti, {});
assert.equal(op.rpcAttive(), false);
console.log('✓ senza migrazione: fallback client-side idempotente (saldo 1065)');

// 6. valute
const v = await import(`${base}/valute.js`);
assert.equal(v.convertiInEUR(108, 'USD'), 100);
assert.equal(Math.round(v.convertiInEUR(8500, 'GBp')), 100);
assert.equal(v.convertiInEUR(10, 'EUR'), 10);
assert.equal(v.convertiInEUR(10, 'XYZ'), null);
console.log('✓ conversione valute (USD, pence GBp, sconosciuta → null)');

// 7. impostazioni
const imp = await import(`${base}/impostazioni.js`);
localStorage.setItem('finance_app_monthly_salary', '2000');            // valore "storico" (t=0)
db.impostazioni = { dati: { finance_app_monthly_salary: { v: '2500', t: 1000 } } };
assert.equal(await imp.sincronizzaImpostazioni(), true);
assert.equal(localStorage.getItem('finance_app_monthly_salary'), '2500');
console.log('✓ primo sync: il cloud vince sul valore locale non datato');
imp.salvaImpostazione('finance_app_monthly_salary', '2500');           // invariato → nessun timestamp
assert.equal(JSON.parse(localStorage.getItem('finance_app_impostazioni_meta')).finance_app_monthly_salary, 1000);
imp.salvaImpostazione('finance_app_monthly_salary', '2600');
assert.ok(JSON.parse(localStorage.getItem('finance_app_impostazioni_meta')).finance_app_monthly_salary > 1000);
assert.equal(await imp.sincronizzaImpostazioni(), false);
assert.equal(db.impostazioni.dati.finance_app_monthly_salary.v, '2600');
console.log('✓ modifica locale più recente: inviata al cloud');
db.impostazioni.dati.finance_app_monthly_salary = { v: '2700', t: Date.now() + 5000 };
assert.equal(await imp.sincronizzaImpostazioni(), true);
assert.equal(localStorage.getItem('finance_app_monthly_salary'), '2700');
console.log('✓ modifica da altro dispositivo più recente: applicata');
process.exit(0);
