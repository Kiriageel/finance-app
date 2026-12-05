import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const [schema, mig] = process.argv.slice(2);
const db = new PGlite();
const pulisci = s => s.replace(/notify pgrst[^;]*;/g, '').replace(/create extension[^;]*;/gi, '');
const U1 = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
await db.exec(`create role anon; create role authenticated;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
insert into auth.users values ('${U1}'),('${U2}');`);
await db.exec(pulisci(readFileSync(schema, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8')));
await db.exec(pulisci(readFileSync(mig, 'utf8'))); // idempotente
const come = async (uid, sql, p) => {
  await db.exec(`set role authenticated; select set_config('test.uid', '${uid}', false);`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role;'); }
};
const ripristina = (uid, dati) => come(uid, 'select public.ripristina_backup($1::jsonb) as r', [JSON.stringify(dati)]);
const conta = async (uid, t) => (await come(uid, `select count(*)::int as n from public.${t}`))[0].n;

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const dati = {
  conti: [{ id: id(1), nome: 'Banca', saldo_iniziale: 1000.5 }, { id: id(2), nome: 'Contanti', saldo_iniziale: 50 }],
  categorie: [{ id: id(3), nome: 'Altro', is_entrata: false, icona: 'tag', colore_hex: '#fff' }, { id: id(4), nome: 'Altro', is_entrata: true }],
  obiettivi: [{ id: id(5), nome: 'Viaggio', importo_target: 1000, importo_attuale: 200 }],
  categorie_investimento: [{ id: id(6), nome: 'Orologi' }],
  investimenti_fisici: [{ id: id(7), nome: 'Rolex', categoria: 'Orologi', prezzo_acquisto: 5000, data_acquisto: '2024-01-01T00:00:00.000Z', valore_stimato: 6000, is_venduto: false }],
  storico_valori_fisici: [{ id: id(8), investimento_id: id(7), data: '2024-06-01T00:00:00.000Z', valore: 5500 }],
  investimenti_finanziari: [{ id: id(9), simbolo: 'VWCE.DE', nome: 'Vanguard' }],
  movimenti_etf: [{ id: id(10), etf_id: id(9), data: '2025-01-01T00:00:00.000Z', importo_investito: 100, prezzo_eseguito: 110.5, quantita_comprata: 0.905 }],
  transazioni: [
    { id: id(11), importo: -12.5, data: '2026-12-01T10:00:00.000Z', nota: 'Bar #colazione', tags: ['colazione'], conto_id: id(1), categoria_id: id(3) },
    { id: id(12), importo: 2000, data: '2026-12-01T10:00:00.000Z', nota: 'Stipendio', tags: [], conto_id: id(1), categoria_id: id(4) }
  ],
  spese_ricorrenti: [{ id: id(13), nome: 'PAC', importo: 100, frequenza: 'Mensile', data_prossima_scadenza: '2026-12-10T00:00:00.000Z', conto_id: id(1), categoria_id: null, conto_destinazione_id: null, etf_collegato_id: id(9), obiettivo_collegato_id: null }]
};

// U2 ha già dei dati suoi
await come(U2, `insert into public.conti (nome, saldo_iniziale) values ('Conto di U2', 7)`);

// 1. Ripristino completo per U1 (con dati preesistenti da sostituire)
await come(U1, `insert into public.conti (nome) values ('Vecchio')`);
const [{ r }] = await ripristina(U1, dati);
assert.deepEqual(r, { conti: 2, transazioni: 2, automazioni: 1 });
const tx = await come(U1, `select nota, tags, categoria_id from public.transazioni order by importo`);
assert.deepEqual(tx[0].tags, ['colazione']);
assert.equal(tx[1].categoria_id, id(4));
assert.equal((await come(U1, `select etf_collegato_id from public.spese_ricorrenti`))[0].etf_collegato_id, id(9));
for (const t of ['categorie', 'obiettivi', 'categorie_investimento', 'investimenti_fisici', 'storico_valori_fisici', 'investimenti_finanziari', 'movimenti_etf']) {
  assert.equal(await conta(U1, t), 1 + (t === 'categorie' ? 1 : 0), t);
}
assert.equal(await conta(U2, 'conti'), 1, 'i dati di U2 non vengono toccati');
console.log('✓ ripristino completo, tag e collegamenti corretti, altri utenti intatti');

// 2. Rieseguire con gli stessi id sullo stesso account funziona (i vecchi vengono cancellati prima)
await ripristina(U1, dati);
assert.equal(await conta(U1, 'transazioni'), 2);
console.log('✓ ripristino ripetuto con gli stessi id');

// 3. Tutto o niente: un lotto che punta a un ETF inesistente fa fallire tutto, i dati restano com'erano
const rotto = { ...dati, conti: [{ id: id(20), nome: 'Nuovo', saldo_iniziale: 1 }], movimenti_etf: [{ ...dati.movimenti_etf[0], etf_id: id(99) }] };
await assert.rejects(ripristina(U1, rotto));
assert.deepEqual((await come(U1, `select nome from public.conti order by nome`)).map(x => x.nome), ['Banca', 'Contanti']);
console.log('✓ errore a metà: nessuna modifica');

// 4. Stessi id su un altro account: errore 23505 (il client riprova con id nuovi), dati di U2 intatti
await assert.rejects(ripristina(U2, dati), e => e.code === '23505');
assert.equal(await conta(U2, 'conti'), 1);
console.log('✓ id già usati da un altro account: rifiutato senza danni');

// 5. Senza login non si può
await db.exec(`set role authenticated; select set_config('test.uid', '', false);`);
await assert.rejects(db.query('select public.ripristina_backup($1::jsonb)', ['{}']));
await db.exec('reset role;');
// 6. anon non può eseguirla
await db.exec(`set role anon;`);
await assert.rejects(db.query('select public.ripristina_backup($1::jsonb)', ['{}']));
await db.exec('reset role;');
console.log('✓ serve un utente autenticato');
