// "La tua settimana" (src/utils/settimana.js): stessi numeri della notifica (api/_pianifica.js), scadenze ordinate.
import assert from 'node:assert/strict';
const base = process.argv[2].replace(/\/\.?$/, '');
const { calcolaSettimana, scadenzeVicine } = await import(`${base}/src/utils/settimana.js`);
const { riepilogoSettimana } = await import(`${base}/api/_pianifica.js`);
const oggi = new Date(2027, 0, 3, 12);
const mv = (g, importo, categoria_id = 'spesa') => ({ data: `${g}T10:00:00Z`, importo, categoria_id });
const tx = [
  mv('2027-01-03', -60), mv('2026-12-28', -20, 'casa'), mv('2026-12-30', -15.5),
  mv('2026-12-30', -500, null), mv('2026-12-30', 900), mv('2026-12-27', -100), mv('2026-12-20', -999), mv('2027-01-04', -999)
];
const s = calcolaSettimana(tx, oggi);
assert.deepEqual([s.dal, s.al, s.speso, s.prima, s.differenza], ['2026-12-28', '2027-01-03', 95.5, 100, -4.5]);
assert.deepEqual(s.categorie, [{ id: 'spesa', totale: 75.5 }, { id: 'casa', totale: 20 }]);
const n = riepilogoSettimana({ movimenti: tx, categorie: [{ id: 'spesa', nome: 'Spesa' }, { id: 'casa', nome: 'Casa' }], adesso: oggi });
assert.match(n.titolo, /95,50/);
assert.match(n.corpo, /^4,50\s€ in meno dei 7 giorni prima\.\nSpesa 75,50\s€ · Casa 20,00\s€$/);
assert.equal(n.url, '/?settimana=1');
assert.equal(calcolaSettimana([mv('2027-01-03', -5)], oggi).differenza, null, 'senza spese prima: nessun confronto');
assert.deepEqual(calcolaSettimana([], oggi).categorie, []);
const rata = (id, data) => ({ id, data, importo: null, pagata: null });
const v = scadenzeVicine({
  oggi,
  speseRicorrenti: [{ id: 'n', nome: 'Netflix', importo: 13, data_prossima_scadenza: '2027-01-06T09:00:00Z' }, { id: 'z', nome: 'Lontana', importo: 9, data_prossima_scadenza: '2027-01-20T09:00:00Z' }],
  piani: [{ id: 'p', nome: 'Bollo', rate: [rata('r1', '2027-01-04'), rata('r2', '2027-01-02'), rata('r3', '2027-02-02')] }],
  bollette: [{ id: 'b', fornitore: 'Luce', fornitura: 'luce', importo: 80, scadenza: '2027-01-08', domiciliata: false, pagata_il: null, storica: false }]
});
assert.deepEqual(v.map(x => [x.id, x.labelDiff]), [['r2', 'In ritardo'], ['r1', 'Domani'], ['n', 'Tra 3 giorni'], ['bolletta-b', 'Tra 5 giorni']]);
assert.deepEqual(scadenzeVicine({ speseRicorrenti: null, oggi }), []);
console.log('✓ la tua settimana: stessi numeri della notifica, scadenze dalla più vicina');

// --- commento di Gemini: contesto, prompt e salvataggio
const { contestoSettimana, costruisciPromptSettimana, generaCommentoSettimana, improntaSettimana, leggiCommentoSettimana } = await import(`${base}/src/utils/commentoSettimana.js`);
const storia = [
  { ...mv('2027-01-02', -60), nota: 'Supermercato' }, { ...mv('2026-12-29', -300, 'casa'), nota: 'Addebito automatico: rata' },
  mv('2026-12-20', -80), mv('2026-12-05', -40), mv('2026-11-20', -999), mv('2027-01-02', -500, null)
];
const sett = calcolaSettimana(storia, oggi);
const con = contestoSettimana({ settimana: sett, transazioni: storia, budget: { spesa: 200 }, oggi });
assert.equal(con.media, 30, 'media di 120 su 4 settimane');
assert.deepEqual(con.categorie, [{ id: 'casa', totale: 300, media: 0, budget: null }, { id: 'spesa', totale: 60, media: 30, budget: { speso: 60, limite: 200 } }]);
assert.deepEqual(con.maggiori.map(m => [m.importo, m.automatico]), [[300, true], [60, false]]);
assert.equal(contestoSettimana({ settimana: sett, transazioni: storia.slice(0, 3), oggi }).media, null, 'storico corto: nessuna media');
const dati = { settimana: sett, contesto: con, inArrivo: v, nomi: { spesa: 'Spesa', casa: 'Casa' } };
const prompt = costruisciPromptSettimana(dati);
for (const pezzo of ['Spesa: 60,00 € (media 30,00 €); budget del mese: speso 60,00 € su 200,00 €', '300,00 € Casa (addebito automatico', '(Supermercato)', 'Bollo: importo da definire, domani', 'giorno 3 di un mese di 31']) assert.ok(prompt.includes(pezzo), pezzo);
assert.ok(!/undefined|NaN|null/.test(prompt));
localStorage.setItem('finance_app_gemini_api_key', 'finta');
const rispondi = testo => { globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: testo }] } }] }), { status: 200 }); };
rispondi(JSON.stringify({ titolo: 'Settimana regolare', sintesi: 'Tutto nella norma.', consigli: ['Uno'] }));
await generaCommentoSettimana(dati);
assert.equal(leggiCommentoSettimana(sett).commento.titolo, 'Settimana regolare');
assert.equal(leggiCommentoSettimana(sett).impronta, improntaSettimana(sett));
const dopo = calcolaSettimana(storia, new Date(2027, 0, 5, 12));
assert.notEqual(leggiCommentoSettimana(dopo).impronta, improntaSettimana(dopo), 'due giorni dopo: visibile ma da aggiornare');
assert.equal(leggiCommentoSettimana(calcolaSettimana(storia, new Date(2027, 0, 12, 12))), null, 'settimana del tutto diversa: non si mostra');
rispondi('{}');
await assert.rejects(generaCommentoSettimana(dati));
assert.equal(leggiCommentoSettimana(sett).commento.titolo, 'Settimana regolare', 'risposta vuota: resta il commento di prima');
console.log('✓ commento della settimana: media, budget, prompt completo, salvataggio');
