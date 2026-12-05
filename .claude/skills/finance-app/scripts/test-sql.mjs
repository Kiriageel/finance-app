// Test delle funzioni SQL su Postgres in memoria (PGlite).
// Uso: node test-sql.mjs <repo>/supabase_schema.sql <repo>/supabase/migrations/<file>.sql
// Richiede: npm i @electric-sql/pglite@0.2 in una cartella temporanea (vedi SKILL.md).
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const [schemaPath, migPath] = process.argv.slice(2);
const db = new PGlite();
const U = '11111111-1111-1111-1111-111111111111';
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${U}');
  create function auth.uid() returns uuid language sql as $$ select '${U}'::uuid $$;
`);
const strip = s => s.replace(/notify pgrst[^;]*;/g, "").replace(/create extension[^;]*;/gi, "");
await db.exec(strip(fs.readFileSync(schemaPath, 'utf8')));
await db.exec(strip(fs.readFileSync(migPath, 'utf8')));
await db.exec(strip(fs.readFileSync(migPath, 'utf8'))); // idempotenza
const q = async (s, p) => (await db.query(s, p)).rows;
const [a] = await q(`insert into conti(nome,saldo_iniziale) values('A',1000) returning id`);
const [b] = await q(`insert into conti(nome,saldo_iniziale) values('B',500) returning id`);
const [ob] = await q(`insert into obiettivi(nome,importo_target) values('Viaggio',1000) returning id`);
const [etf] = await q(`insert into investimenti_finanziari(simbolo,nome) values('VWCE.MI','VW') returning id`);
const saldi = async () => (await q(`select nome, saldo_iniziale from conti order by nome`)).map(r => `${r.nome}=${r.saldo_iniziale}`).join(' ');

// giroconto 200 A->B
let r = await q(`select registra_movimenti($1::jsonb) as r`, [JSON.stringify([
  { importo: -200, conto_id: a.id, nota: 'g' }, { importo: 200, conto_id: b.id, nota: 'g' }])]);
console.log('giroconto ->', await saldi(), '| inserite', r[0].r.length);
const ids = r[0].r.map(x => x.id);

// versamento obiettivo + lotto ETF
await q(`select registra_movimenti($1::jsonb, true, $2, 50, $3::jsonb)`, [JSON.stringify([{ importo: -50, conto_id: a.id }]), ob.id,
  JSON.stringify([{ etf_id: etf.id, importo_investito: 50, prezzo_eseguito: 100, quantita_comprata: 0.5 }])]);
console.log('obiettivo+etf ->', await saldi(), '| ob', (await q(`select importo_attuale from obiettivi`))[0].importo_attuale, '| lotti', (await q(`select count(*)::int n from movimenti_etf`))[0].n);

// import senza aggiornare saldi
await q(`select registra_movimenti($1::jsonb, false)`, [JSON.stringify([{ importo: -10, conto_id: a.id }])]);
console.log('import no-saldo ->', await saldi());

// elimina giroconto
r = await q(`select elimina_movimenti($1::uuid[]) as n`, [ids]);
console.log('elimina giroconto ->', await saldi(), '| eliminate', r[0].n);

// modifica: sposta tx -10 da A a B come -30
const [t] = await q(`select id from transazioni where importo=-10`);
await q(`select modifica_transazione($1, -30, now(), 'mod', $2, null)`, [t.id, b.id]);
console.log('modifica ->', await saldi());

// processa_scadenza con CAS
const [s] = await q(`insert into spese_ricorrenti(nome,importo,data_prossima_scadenza,conto_id) values('Netflix',13,'2026-11-05T00:00:00Z',$1) returning id, data_prossima_scadenza`, [a.id]);
const args = [s.id, '2026-11-05T00:00:00Z', '2026-12-05T00:00:00Z', JSON.stringify([{ importo: -13, conto_id: a.id }])];
const p1 = await q(`select processa_scadenza($1,$2,$3,$4::jsonb) as ok`, args);
const p2 = await q(`select processa_scadenza($1,$2,$3,$4::jsonb) as ok`, args);
console.log('scadenza 1a volta', p1[0].ok, '| 2a volta (altro device)', p2[0].ok, '->', await saldi());

// atomicità: conto inesistente in FK -> tutto annullato
try {
  await q(`select registra_movimenti($1::jsonb)`, [JSON.stringify([{ importo: -5, conto_id: a.id }, { importo: 5, conto_id: '99999999-9999-9999-9999-999999999999' }])]);
} catch (e) { console.log('errore atteso:', e.message.slice(0, 60)); }
console.log('dopo errore (invariato) ->', await saldi());

// idempotenza: stessa operazione (stessi id) inviata due volte
const op = JSON.stringify([{ id: 'aaaaaaaa-0000-4000-8000-000000000001', importo: -100, conto_id: a.id, nota: 'offline' }]);
const etfOp = JSON.stringify([{ id: 'bbbbbbbb-0000-4000-8000-000000000001', etf_id: etf.id, importo_investito: 100, prezzo_eseguito: 100, quantita_comprata: 1 }]);
const r1 = await q(`select registra_movimenti($1::jsonb, true, $2, 100, $3::jsonb) as r`, [op, ob.id, etfOp]);
const r2 = await q(`select registra_movimenti($1::jsonb, true, $2, 100, $3::jsonb) as r`, [op, ob.id, etfOp]);
console.log('idempotenza: 1° invio', r1[0].r.length, '| 2° invio', r2[0].r.length, '->', await saldi(),
  '| ob', (await q(`select importo_attuale from obiettivi`))[0].importo_attuale, '| lotti', (await q(`select count(*)::int n from movimenti_etf`))[0].n);
