// Test SQL della migrazione busta paga (20261220_buste_paga_email.sql) su Postgres in memoria (PGlite).
// Uso (vedi SKILL.md sezione 6): node test-sql-buste-paga.mjs <schema.sql> <20261205_operazioni_atomiche.sql> <20261210_bollette_email.sql> <20261220_buste_paga_email.sql>
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [schema, atomiche, bollette, mig] = process.argv.slice(2);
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
await db.exec(pulisci(readFileSync(bollette, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente

const come = async (ruolo, uid, sql, p) => {
  await db.exec(`set role ${ruolo}; select set_config('test.uid', '${uid || ''}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const utente = (uid, sql, p) => come('authenticated', uid, sql, p);
const registra = (uid, mese, tx) => utente(uid, 'select public.registra_busta_paga($1, $2::jsonb) as ok', [mese, JSON.stringify(tx)]);

const [{ id: conto }] = await utente(U1, `insert into public.conti (nome, saldo_iniziale) values ('Conto Personale', 100) returning id`);

// Il server salva la busta; inviarla di nuovo non duplica e non sovrascrive
const inserisci = (netto) => come('service_role', null, `insert into public.buste_paga (user_id, mese, netto, data_valuta, tredicesima)
  values ($1, '2026-12', $2, '2026-12-20', true) on conflict (user_id, mese) do nothing returning mese`, [U1, netto]);
assert.equal((await inserisci(4000)).length, 1);
assert.equal((await inserisci(1)).length, 0, 'seconda volta ignorata');
assert.equal(Number((await utente(U1, `select netto from public.buste_paga`))[0].netto), 4000, 'non sovrascritta');
await assert.rejects(come('service_role', null, `update public.buste_paga set netto = 1`), 'il server non può modificare');
await assert.rejects(come('service_role', null, `insert into public.buste_paga (user_id, mese, netto, data_valuta) values ($1, '2026-13', 10, '2026-12-01')`, [U1]), 'mese non valido');
console.log('✓ inserimento dal server, idempotente, senza permesso di modifica, mese controllato');

// Isolamento tra utenti
assert.equal((await utente(U2, `select count(*)::int as n from public.buste_paga`))[0].n, 0);
assert.equal((await registra(U2, '2026-12', []))[0].ok, false);
console.log('✓ buste isolate per utente');

// Registrazione: una sola entrata e saldo aggiornato, anche se due dispositivi ci provano
const tx = [{ id: '00000000-0000-4000-8000-000000000001', importo: 4000, data: '2026-12-20T11:00:00Z', nota: 'Stipendio dicembre 2026 · busta paga', conto_id: conto }];
assert.equal((await registra(U1, '2026-12', tx))[0].ok, true);
assert.equal((await registra(U1, '2026-12', [{ ...tx[0], id: '00000000-0000-4000-8000-000000000002' }]))[0].ok, false, 'secondo dispositivo: niente');
assert.equal((await utente(U1, `select count(*)::int as n from public.transazioni`))[0].n, 1);
assert.equal(Number((await utente(U1, `select saldo_iniziale from public.conti`))[0].saldo_iniziale), 4100);
console.log('✓ registrazione atomica, mai due volte');

// "Già inserito a mano": ignorata → nessuna registrazione possibile
await come('service_role', null, `insert into public.buste_paga (user_id, mese, netto, data_valuta) values ($1, '2027-01', 2100, '2027-01-27')`, [U1]);
await utente(U1, `update public.buste_paga set ignorata = true where mese = '2027-01'`);
assert.equal((await registra(U1, '2027-01', [{ ...tx[0], id: '00000000-0000-4000-8000-000000000004' }]))[0].ok, false);
console.log('✓ busta ignorata: nessun movimento');

// Errore a metà (conto inesistente): la busta resta da registrare
await come('service_role', null, `insert into public.buste_paga (user_id, mese, netto, data_valuta) values ($1, '2027-02', 2100, '2027-02-27')`, [U1]);
await assert.rejects(registra(U1, '2027-02', [{ ...tx[0], id: '00000000-0000-4000-8000-000000000003', conto_id: '00000000-0000-4000-8000-0000000000ff' }]));
assert.equal((await utente(U1, `select registrata_il from public.buste_paga where mese = '2027-02'`))[0].registrata_il, null);
console.log('✓ errore a metà: busta ancora da registrare, nessun movimento');

await assert.rejects(come('anon', null, `select public.registra_busta_paga('2027-02', '[]'::jsonb)`));
await assert.rejects(come('anon', null, `select * from public.buste_paga`));
console.log('✓ anon escluso');
console.log('Buste paga SQL: tutti i controlli superati');
