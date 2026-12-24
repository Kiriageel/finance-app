// Backup → ripristino → backup: i dati devono tornare identici (src/utils/backup.js).
// Uso: node --import ./register.mjs test-ripristino.mjs file:///C:/Progetti/finance-app/src/utils
import assert from 'node:assert/strict';
import { supabase } from './mock-supabase.mjs';
const base = process.argv[2];
const bk = await import(`${base}/backup.js`);

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// Dati "difficili": due categorie con lo stesso nome (entrata e uscita), due conti omonimi, giroconto,
// movimento senza categoria, tag, oggetto senza storico, ETF con vendita, automazioni collegate.
const dati = {
  conti: [
    { id: id(1), nome: 'Banca', saldo_iniziale: 1234.56 },
    { id: id(2), nome: 'Banca', saldo_iniziale: 10 },
    { id: id(3), nome: 'Contanti', saldo_iniziale: 0 }
  ],
  categorie: [
    { id: id(10), nome: 'Altro', is_entrata: false, icona: 'tag', colore_hex: '#111111' },
    { id: id(11), nome: 'Altro', is_entrata: true, icona: 'gift', colore_hex: '#222222' },
    { id: id(12), nome: 'Spesa', is_entrata: false, icona: 'cart', colore_hex: '#333333' }
  ],
  transazioni: [
    { id: 't1', importo: -20, data: '2026-11-03T09:00:00.000Z', nota: 'Regalo', tags: ['famiglia'], conto_id: id(2), categoria_id: id(10) },
    { id: 't2', importo: 50, data: '2026-11-04T09:00:00.000Z', nota: 'Rimborso', tags: [], conto_id: id(1), categoria_id: id(11) },
    { id: 't3', importo: -100, data: '2026-11-05T09:00:00.000Z', nota: 'Giroconto', tags: [], conto_id: id(1), categoria_id: null },
    { id: 't4', importo: 100, data: '2026-11-05T09:00:00.000Z', nota: 'Giroconto', tags: [], conto_id: id(3), categoria_id: null }
  ],
  categorieInv: [{ id: 'ci1', nome: 'Orologi' }, { id: 'ci2', nome: 'Giochi' }],
  invFisici: [
    { id: id(20), nome: 'Orologio', categoria: 'Orologi', prezzo_acquisto: 500, data_acquisto: '2024-01-01T00:00:00.000Z', valore_stimato: 700, is_venduto: false,
      storico_valori_fisici: [{ data: '2024-01-01T00:00:00.000Z', valore: 500 }, { data: '2025-01-01T00:00:00.000Z', valore: 700 }] },
    { id: id(21), nome: 'Lego', categoria: 'Giochi', prezzo_acquisto: 80, data_acquisto: '2025-05-01T00:00:00.000Z', valore_stimato: 90, is_venduto: true, storico_valori_fisici: [] }
  ],
  invFinanziari: [{ id: id(30), simbolo: 'VWCE.DE', nome: 'Vanguard', movimenti_etf: [
    { data: '2025-01-02T00:00:00.000Z', importo_investito: 1000, prezzo_eseguito: 100, quantita_comprata: 10 },
    { data: '2025-06-02T00:00:00.000Z', importo_investito: -200, prezzo_eseguito: 120, quantita_comprata: -2 }
  ] }],
  obiettivi: [{ id: id(40), nome: 'Viaggio', importo_target: 2000, importo_attuale: 300 }],
  speseRicorrenti: [
    { id: 's1', nome: 'PAC', importo: 100, frequenza: 'Mensile', data_prossima_scadenza: '2026-12-10T00:00:00.000Z', conto_id: id(2), categoria_id: null, conto_destinazione_id: null, etf_collegato_id: id(30), obiettivo_collegato_id: null },
    { id: 's2', nome: 'Risparmio', importo: 50, frequenza: 'Trimestrale', data_prossima_scadenza: '2027-01-01T00:00:00.000Z', conto_id: id(1), categoria_id: id(10), conto_destinazione_id: id(3), etf_collegato_id: null, obiettivo_collegato_id: id(40) }
  ]
};

// Le righe preparate per il DB, rimesse nella forma in cui l'app le carica
function comeCaricate(r) {
  return {
    conti: r.conti, categorie: r.categorie, transazioni: r.transazioni, categorieInv: r.categorie_investimento,
    invFisici: r.investimenti_fisici.map(f => ({ ...f, storico_valori_fisici: r.storico_valori_fisici.filter(s => s.investimento_id === f.id) })),
    invFinanziari: r.investimenti_finanziari.map(e => ({ ...e, movimenti_etf: r.movimenti_etf.filter(m => m.etf_id === e.id) })),
    obiettivi: r.obiettivi, speseRicorrenti: r.spese_ricorrenti
  };
}
const senzaData = b => ({ ...b, dataEsportazione: null });
const senzaId = v => JSON.parse(JSON.stringify(v, (k, x) => (/^(id|contoId|categoriaId|contoDestinazioneId|etfId|obiettivoId)$/.test(k) ? undefined : x)));
const originale = bk.costruisciBackup(dati);
const viaJson = JSON.parse(JSON.stringify(originale)); // come dal file

// 1. Stesso account: id mantenuti → backup identico
const p1 = bk.preparaRipristino(viaJson);
assert.deepEqual(p1.avvisi, []);
assert.deepEqual(senzaData(bk.costruisciBackup(comeCaricate(p1.righe))), senzaData(originale));
console.log('✓ andata e ritorno identici (stesso account)');

// 2. Altro account: id tutti nuovi → stesso contenuto, collegamenti intatti
const p2 = bk.preparaRipristino(viaJson, { nuovoId: bk.idNuovi });
assert.ok(p2.righe.conti.every(c => !Object.values(dati.conti).some(o => o.id === c.id)));
assert.deepEqual(senzaId(senzaData(bk.costruisciBackup(comeCaricate(p2.righe)))), senzaId(senzaData(originale)));
const regalo = p2.righe.transazioni.find(t => t.nota === 'Regalo');
assert.equal(p2.righe.conti.find(c => c.id === regalo.conto_id).saldo_iniziale, 10, 'conto omonimo giusto');
console.log('✓ andata e ritorno con id nuovi: collegamenti corretti anche con nomi doppi');

// 3. Backup vecchio (solo nomi): le categorie omonime si scelgono in base al segno
const vecchio = senzaId(viaJson);
delete vecchio.versione;
const p3 = bk.preparaRipristino(vecchio);
const cat = idCat => p3.righe.categorie.find(c => c.id === idCat);
assert.equal(cat(p3.righe.transazioni.find(t => t.nota === 'Regalo').categoria_id).is_entrata, false);
assert.equal(cat(p3.righe.transazioni.find(t => t.nota === 'Rimborso').categoria_id).is_entrata, true);
assert.equal(p3.versione, 1);
console.log('✓ backup vecchio: categorie omonime scelte per segno');

// 4. Backup dell'app SwiftUI: date in secondi dal 2001, niente storico → uno dal valore stimato
const swift = { conti: [{ nome: 'C', saldoIniziale: 5 }], investimentiFisici: [{ nome: 'X', categoria: 'Monete', dataAcquisto: 0, valoreStimato: 9 }], speseRicorrenti: [{ nome: 'Orfana', contoNome: 'Inesistente' }] };
const p4 = bk.preparaRipristino(swift);
assert.equal(p4.righe.investimenti_fisici[0].data_acquisto, '2001-01-01T00:00:00.000Z');
assert.equal(p4.righe.storico_valori_fisici.length, 1);
assert.deepEqual(p4.righe.categorie_investimento.map(c => c.nome), ['Monete'], 'categoria della collezione ricreata');
assert.equal(p4.righe.spese_ricorrenti.length, 0);
assert.match(p4.avvisi.join(), /1 automazioni senza un conto valido/);
console.log('✓ formato SwiftUI e automazioni orfane segnalate');

// 5. File che non sono backup
assert.throws(() => bk.preparaRipristino([1, 2]), /Struttura/);
assert.throws(() => bk.preparaRipristino({ foo: 1 }), /non sembra un backup/);
console.log('✓ file non validi rifiutati');

// 6. Riepilogo per il confronto
const rr = bk.riepilogoRighe(p1.righe);
assert.deepEqual(rr, { conti: 3, saldoTotale: 1244.56, categorie: 3, transazioni: 4, etf: 1, lotti: 2, oggetti: 2, obiettivi: 1, automazioni: 2 });
assert.match(bk.testoRiepilogo(rr), /3 conti \(saldo totale 1\.?244,56 €\), 4 movimenti/);
console.log('✓ riepilogo');

// 7. ripristinaBackup: funzione SQL, id già usati altrove (riprova con id nuovi), migrazione mancante (ripiego)
const chiamate = [];
let modo = 'ok';
supabase.rpc = async (nome, { p_dati }) => {
  chiamate.push(p_dati);
  if (modo === 'conflitto' && chiamate.length === 1) return { data: null, error: { code: '23505', message: 'duplicate key' } };
  if (modo === 'mancante') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
  return { data: {}, error: null };
};
let esito = await bk.ripristinaBackup(viaJson);
assert.equal(esito.atomico, true);
assert.equal(chiamate[0].conti[0].id, id(1), 'stesso account: id mantenuti');

chiamate.length = 0; modo = 'conflitto';
esito = await bk.ripristinaBackup(viaJson);
assert.equal(chiamate.length, 2);
assert.notEqual(chiamate[1].conti[0].id, id(1), 'seconda prova con id nuovi');
assert.ok(esito.categorie.every(c => chiamate[1].categorie.some(x => x.id === c.id)));

chiamate.length = 0; modo = 'mancante';
const operazioni = [];
supabase.from = tabella => ({
  delete: () => ({ neq: async () => { operazioni.push(`del:${tabella}`); return { error: null }; } }),
  insert: async righe => { operazioni.push(`ins:${tabella}:${righe.length}`); return { error: null }; }
});
esito = await bk.ripristinaBackup(viaJson);
assert.equal(esito.atomico, false);
assert.equal(operazioni.filter(o => o.startsWith('del:')).length, 10);
assert.ok(operazioni.indexOf('ins:conti:3') < operazioni.indexOf('ins:transazioni:4'), 'prima i conti, poi i movimenti');
console.log('✓ ripristino: transazione unica, conflitto di id, ripiego senza migrazione');

// 8. Budget ricollegato alle categorie ripristinate con id nuovi
const budget = { [id(10)]: 100, [id(12)]: 300, 'sparita': 5 };
const nuovo = bk.rimappaBudget(budget, dati.categorie, p2.righe.categorie);
const idSpesa = p2.righe.categorie.find(c => c.nome === 'Spesa').id;
const idAltroUscita = p2.righe.categorie.find(c => c.nome === 'Altro' && !c.is_entrata).id;
assert.deepEqual(nuovo, { [idAltroUscita]: 100, [idSpesa]: 300 });
assert.deepEqual(bk.rimappaBudget(budget, dati.categorie, p1.righe.categorie), { [id(10)]: 100, [id(12)]: 300 });
console.log('✓ budget ricollegato');

// 9. Preferenze nel backup: sì budget/mutuo/scadenze irregolari, mai la chiave Gemini né la data dell'ultimo backup
const prefs = {
  finance_app_budget_categorie: '{"x":100}',
  finance_app_mutuo_config: '{"rata":620}',
  finance_app_scadenze_irregolari: '[{"nome":"Condominio"}]',
  finance_app_gemini_api_key: 'SEGRETA',
  finance_app_ultimo_backup: '2026-12-01',
  chiave_sconosciuta: 'no'
};
const salvate = bk.preferenzeDaSalvare(k => (k in prefs ? prefs[k] : null));
assert.equal(salvate.finance_app_budget_categorie, '{"x":100}');
assert.equal(salvate.finance_app_scadenze_irregolari, '[{"nome":"Condominio"}]');
assert.ok(!('finance_app_gemini_api_key' in salvate), 'la chiave Gemini non finisce nel file');
assert.ok(!('finance_app_ultimo_backup' in salvate));
assert.ok(!('chiave_sconosciuta' in salvate));
const conPrefs = bk.costruisciBackup({ ...dati, impostazioni: salvate });
assert.deepEqual(JSON.parse(JSON.stringify(conPrefs)).impostazioni, salvate, 'le preferenze sopravvivono al JSON');
assert.deepEqual(bk.preferenzeDaRipristinare({ ...prefs, finance_app_monthly_salary: 2000 }), {
  finance_app_budget_categorie: '{"x":100}',
  finance_app_mutuo_config: '{"rata":620}',
  finance_app_scadenze_irregolari: '[{"nome":"Condominio"}]'
}, 'solo chiavi note e valori testuali; Gemini e data backup ignorati');
assert.deepEqual(bk.preferenzeDaRipristinare(undefined), {}, 'backup vecchio senza preferenze');
assert.deepEqual(bk.preferenzeDaRipristinare(['x']), {});
console.log('✓ preferenze nel backup (senza chiave Gemini)');

console.log('\nRipristino: tutti i controlli superati');
