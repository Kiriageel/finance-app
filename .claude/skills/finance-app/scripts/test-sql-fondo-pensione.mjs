// Test SQL della migrazione fondo pensione (20261220_fondo_pensione.sql) su Postgres in memoria (PGlite).
// Uso (vedi SKILL.md sezione 6): node test-sql-fondo-pensione.mjs <schema.sql> <20261220_fondo_pensione.sql>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [schema, mig] = process.argv.slice(2);
const db = new PGlite();
const pulisci = s => s.replace(/notify pgrst[^;]*;/g, '').replace(/create extension[^;]*;/gi, '');
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, service_role; grant execute on function auth.uid() to authenticated, service_role;
insert into auth.users values ('${U1}'),('${U2}');`);
await db.exec(pulisci(readFileSync(schema, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente

const come = async (ruolo, uid, sql, p) => {
  await db.exec(`set role ${ruolo}; select set_config('test.uid', '${uid || ''}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const inserisci = (uid, mese, tfr) => come('service_role', null, `insert into public.fondo_versamenti (user_id, mese, tfr, contributi, deducibile)
  values ($1, $2, $3, 150, 150) on conflict (user_id, mese) do nothing returning mese`, [uid, mese, tfr]);

assert.equal((await inserisci(U1, '2026-12', 400)).length, 1);
assert.equal((await inserisci(U1, '2026-12', 1)).length, 0, 'seconda volta ignorata');
assert.equal(Number((await come('authenticated', U1, `select tfr from public.fondo_versamenti`))[0].tfr), 400, 'non sovrascritto');
await assert.rejects(come('service_role', null, `update public.fondo_versamenti set tfr = 1`), 'il server non può modificare');
await assert.rejects(inserisci(U1, '2026-13', 10), 'mese non valido');
await assert.rejects(come('service_role', null, `insert into public.fondo_versamenti (user_id, mese, tfr, contributi) values ($1, '2026-11', -1, 0)`, [U1]), 'importo negativo');
console.log('✓ inserimento dal server, idempotente, senza modifica, valori controllati');

await inserisci(U2, '2026-12', 999);
assert.equal((await come('authenticated', U1, `select count(*)::int as n from public.fondo_versamenti`))[0].n, 1);
assert.equal((await come('authenticated', U2, `select count(*)::int as n from public.fondo_versamenti`))[0].n, 1);
await come('authenticated', U2, `delete from public.fondo_versamenti where user_id = '${U1}'`);
assert.equal((await come('authenticated', U1, `select count(*)::int as n from public.fondo_versamenti`))[0].n, 1, 'U2 non cancella i dati di U1');
await assert.rejects(come('authenticated', U1, `insert into public.fondo_versamenti (mese, tfr, contributi) values ('2026-10', 1, 1)`), 'il client non inserisce');
await come('authenticated', U1, `delete from public.fondo_versamenti where mese = '2026-12'`);
assert.equal((await come('authenticated', U1, `select count(*)::int as n from public.fondo_versamenti`))[0].n, 0, 'cancella i propri');
console.log('✓ isolamento fra utenti; il client legge e cancella solo i suoi');

await assert.rejects(come('anon', null, `select * from public.fondo_versamenti`));
console.log('✓ anon escluso');
console.log('Fondo pensione SQL: tutti i controlli superati');
