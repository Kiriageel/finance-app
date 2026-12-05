// Registro errori (src/utils/registroErrori.js): filtri, duplicati, coda locale, invio, tabella mancante.
// Uso: node --import ./register.mjs test-registro-errori.mjs file:///C:/Progetti/finance-app/src/utils
import assert from 'node:assert/strict';
import { supabase } from './mock-supabase.mjs';
const base = process.argv[2];
const reg = await import(`${base}/registroErrori.js`);

// Supabase finto: sessione attiva, tabella errori_app che raccoglie gli inserimenti
const inviati = [];
let tabellaPresente = false;
supabase.auth = { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) };
const fromOriginale = supabase.from;
supabase.from = nome => (nome !== 'errori_app' ? fromOriginale(nome) : {
  insert: async righe => {
    if (!tabellaPresente) return { error: { code: 'PGRST205', message: "Could not find the table 'public.errori_app' in the schema cache" } };
    inviati.push(...righe);
    return { error: null };
  }
});

const coda = () => JSON.parse(localStorage.getItem('finance_app_errori_in_coda') || '[]');

// 1. Rumore di rete ignorato, errore vero accodato, duplicato scartato
assert.equal(reg.registraErrore(new TypeError('Failed to fetch')), false);
assert.equal(reg.registraErrore(new TypeError('Load failed')), false);
assert.equal(reg.registraErrore(new Error('x is undefined'), { origine: 'schermata', dettagli: 'in DashboardTab' }), true);
assert.equal(reg.registraErrore(new Error('x is undefined'), { origine: 'console' }), false, 'stesso messaggio: una volta sola');
assert.equal(coda().length, 1);
assert.equal(coda()[0].origine, 'schermata');
assert.match(coda()[0].dettagli, /in DashboardTab/);
console.log('✓ filtri e duplicati');

// 2. Errori di Supabase (oggetti con message/code) e testi lunghi troncati
reg.registraErrore({ message: 'permission denied for table conti', code: '42501' });
reg.registraErrore('z'.repeat(5000));
assert.equal(coda().length, 3);
assert.match(coda()[1].dettagli, /42501/);
assert.equal(coda()[2].messaggio.length, 1000);
console.log('✓ errori Supabase e troncamento');

// 3. Invio riuscito: la coda si svuota
tabellaPresente = true;
assert.equal(await reg.inviaErroriInCoda(), 3);
assert.equal(inviati.length, 3);
assert.equal(coda().length, 0);
console.log('✓ invio a Supabase');

// 4. Tabella mancante (migrazione non eseguita): la coda resta sul dispositivo
tabellaPresente = false;
reg.registraErrore(new Error('dopo'));
assert.equal(await reg.inviaErroriInCoda(), 0);
assert.equal(coda().length, 1);
console.log('✓ migrazione non eseguita: coda conservata');

// 5. Coda limitata: mai più di 20 voci in locale
for (let i = 0; i < 30; i++) reg.registraErrore(new Error(`errore ${i}`));
assert.ok(coda().length <= 20, `coda ${coda().length}`);
console.log('✓ coda limitata');

// 6. Tetto per sessione: oltre 25 errori diversi non se ne registrano altri
assert.equal(reg.registraErrore(new Error('ancora uno')), false);
console.log('✓ tetto per sessione');

// 7. Testo da copiare leggibile
const testo = reg.erroriComeTesto([{ creato_il: '2026-12-05T10:00:00Z', origine: 'schermata', dispositivo: 'iPhone (app)', versione: 'abc1234', messaggio: 'boom', pagina: '/', dettagli: 'stack' }]);
assert.match(testo, /iPhone \(app\).*abc1234[\s\S]*boom[\s\S]*stack/);
console.log('✓ testo da copiare');

console.log('\nRegistro errori: tutti i controlli superati');
process.exit(0); // il timer d'invio programmato non deve tenere vivo il processo
