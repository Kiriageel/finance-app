// Test SQL della migrazione 20261231_riepilogo_settimanale.sql su Postgres in memoria (PGlite).
// Uso (vedi SKILL.md sezione 6): node test-sql-riepilogo-settimanale.mjs <schema.sql> <20261206_notifiche_push.sql> <20261231_riepilogo_settimanale.sql>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [schema, push, mig] = process.argv.slice(2);
const db = new PGlite();
const pulisci = s => s.replace(/notify pgrst[^;]*;/g, '').replace(/create extension[^;]*;/gi, '');
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, service_role; grant execute on function auth.uid() to authenticated, service_role;
insert into auth.users values ('${U1}'),('${U2}');`);
await db.exec(pulisci(readFileSync(schema, 'utf8')));
await db.exec(pulisci(readFileSync(push, 'utf8')));
const come = async (ruolo, uid, sql, p) => {
  await db.exec(`set role ${ruolo}; select set_config('test.uid', '${uid || ''}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const leggi = 'select data, importo, categoria_id, conto_id from public.transazioni where user_id = $1 and importo < 0';
await come('authenticated', U1, `insert into public.transazioni (importo, nota) values (-10, 'privata')`);
await come('authenticated', U1, `insert into public.push_iscrizioni (endpoint, p256dh, auth) values ('e', 'p', 'a')`);
await assert.rejects(come('service_role', null, leggi, [U1]), 'prima della migrazione il server non legge');
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente
assert.equal((await come('service_role', null, leggi, [U1])).length, 1);
assert.equal((await come('service_role', null, 'select * from public.push_iscrizioni'))[0].riepilogo_settimanale, true, 'attivo anche sui dispositivi già iscritti');
await come('service_role', null, 'select id, nome from public.categorie where user_id = $1', [U1]);
await assert.rejects(come('service_role', null, 'select nota from public.transazioni'), 'le note restano fuori');
await assert.rejects(come('service_role', null, 'update public.transazioni set importo = 0'), 'solo lettura');
assert.equal((await come('authenticated', U2, 'select id from public.transazioni')).length, 0, 'utenti isolati');
await assert.rejects(come('anon', null, leggi, [U1]));
console.log('✓ il server legge solo le colonne dei totali, non scrive; utenti isolati, anon escluso');
