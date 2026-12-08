// Test SQL della migrazione bollette (20261210_bollette_email.sql) su Postgres in memoria (PGlite).
// Uso (vedi SKILL.md sezione 6): node test-sql-bollette.mjs <schema.sql> <20261205_operazioni_atomiche.sql> <20261210_bollette_email.sql>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [schema, atomiche, mig] = process.argv.slice(2);
const db = new PGlite();
const pulisci = s => s.replace(/notify pgrst[^;]*;/g, '').replace(/create extension[^;]*;/gi, '');
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, service_role; grant execute on function auth.uid() to authenticated, service_role;
insert into auth.users values ('${U1}'),('${U2}');`);
await db.exec(pulisci(readFileSync(schema, 'utf8')));
await db.exec(pulisci(readFileSync(atomiche, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente

const come = async (ruolo, uid, sql, p) => {
  await db.exec(`set role ${ruolo}; select set_config('test.uid', '${uid || ''}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const utente = (uid, sql, p) => come('authenticated', uid, sql, p);
const paga = (uid, id, tx) => utente(uid, 'select public.paga_bolletta($1, $2::jsonb) as ok', [id, JSON.stringify(tx)]);

// Conto di U1 e codice dello script
const [{ id: conto }] = await utente(U1, `insert into public.conti (nome, saldo_iniziale) values ('Banca', 100) returning id`);
await utente(U1, `insert into public.token_bollette (token_hash) values ('impronta-u1')`);
assert.equal((await utente(U2, `select count(*)::int as n from public.token_bollette`))[0].n, 0, 'U2 non vede il codice di U1');
console.log('✓ codice dello script per utente, invisibile agli altri');

// La funzione server (service_role) trova l'utente dal codice e salva la bolletta; ripetere non duplica
const [{ user_id }] = await come('service_role', null, `select user_id from public.token_bollette where token_hash = 'impronta-u1'`);
assert.equal(user_id, U1);
const inserisci = () => come('service_role', null, `insert into public.bollette (id, user_id, fornitore, fornitura, numero, importo, scadenza, domiciliata)
  values ('illumia-1', $1, 'Illumia', 'gas', '1', 26.42, '2026-11-30', true) on conflict (user_id, id) do nothing returning id`, [U1]);
assert.equal((await inserisci()).length, 1);
assert.equal((await inserisci()).length, 0, 'seconda volta ignorata');
await assert.rejects(come('service_role', null, `update public.bollette set importo = 1`), 'il server non può modificare bollette esistenti');
console.log('✓ inserimento dal server, idempotente, senza permesso di modifica');

// U2 non vede e non può pagare la bolletta di U1
assert.equal((await utente(U2, `select count(*)::int as n from public.bollette`))[0].n, 0);
assert.equal((await paga(U2, 'illumia-1', []))[0].ok, false);
console.log('✓ bollette isolate per utente');

// Pagamento: un solo movimento e saldo aggiornato, anche se due dispositivi ci provano
const tx = [{ id: '00000000-0000-4000-8000-000000000001', importo: -26.42, data: '2026-11-30T11:00:00Z', nota: 'Bolletta Illumia Gas n. 1', conto_id: conto }];
const tx2 = [{ ...tx[0], id: '00000000-0000-4000-8000-000000000002' }];
assert.equal((await paga(U1, 'illumia-1', tx))[0].ok, true);
assert.equal((await paga(U1, 'illumia-1', tx2))[0].ok, false, 'secondo dispositivo: niente');
assert.equal((await utente(U1, `select count(*)::int as n from public.transazioni`))[0].n, 1);
assert.equal(Number((await utente(U1, `select saldo_iniziale from public.conti`))[0].saldo_iniziale).toFixed(2), '73.58');
assert.ok((await utente(U1, `select pagata_il from public.bollette`))[0].pagata_il);
console.log('✓ pagamento atomico, mai due volte');

// Errore nella registrazione (conto inesistente): la bolletta resta da pagare
await come('service_role', null, `insert into public.bollette (id, user_id, fornitore, importo, scadenza) values ('illumia-2', $1, 'Illumia', 40, '2026-12-20')`, [U1]);
await assert.rejects(paga(U1, 'illumia-2', [{ ...tx[0], id: '00000000-0000-4000-8000-000000000003', conto_id: '00000000-0000-4000-8000-0000000000ff' }]));
assert.equal((await utente(U1, `select pagata_il from public.bollette where id = 'illumia-2'`))[0].pagata_il, null);
console.log('✓ errore a metà: bolletta ancora da pagare, nessun movimento');

// anon non può fare nulla
await assert.rejects(come('anon', null, `select public.paga_bolletta('illumia-2', '[]'::jsonb)`));
await assert.rejects(come('anon', null, `select * from public.bollette`));
console.log('✓ anon escluso');
console.log('Bollette SQL: tutti i controlli superati');
