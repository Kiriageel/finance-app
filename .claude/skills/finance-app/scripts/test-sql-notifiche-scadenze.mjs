// Test SQL della migrazione 20261230_notifiche_scadenze.sql su Postgres in memoria (PGlite).
// Uso (vedi SKILL.md sezione 6): node test-sql-notifiche-scadenze.mjs <schema.sql> <20261205_operazioni_atomiche.sql> <20261230_notifiche_scadenze.sql>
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
const come = async (ruolo, uid, sql, p) => {
  await db.exec(`set role ${ruolo}; select set_config('test.uid', '${uid || ''}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const leggi = `select user_id, dati->'finance_app_scadenze_irregolari'->>'v' as piani from public.impostazioni_utente order by user_id`;
for (const u of [U1, U2]) await come('authenticated', u, `insert into public.impostazioni_utente (user_id, dati) values ($1, $2)`, [u, JSON.stringify({ finance_app_scadenze_irregolari: { v: `[{"nome":"${u[0]}"}]`, t: 1 } })]);
await assert.rejects(come('service_role', null, leggi), 'prima della migrazione il server non legge');
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente
const righe = await come('service_role', null, leggi);
assert.deepEqual(righe.map(r => JSON.parse(r.piani)[0].nome), ['1', '2']);
await assert.rejects(come('service_role', null, `update public.impostazioni_utente set dati = '{}'`), 'solo lettura');
assert.equal((await come('authenticated', U1, leggi)).length, 1, 'ogni utente vede solo le sue');
await assert.rejects(come('anon', null, leggi));
console.log('✓ il server legge i piani, non scrive; utenti isolati, anon escluso');
