// "Proponi budget": storico, proposta locale, prompt e validazione della risposta Gemini (src/utils/propostaBudget.js).
// Uso: node --import ./register.mjs test-proposta-budget.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const m = await import(`${base}/propostaBudget.js`);
const { mesiCompleti, storicoCategorie, propostaDaStorico, costruisciPromptBudget, validaPropostaAI, tettoSpesa, arrotonda5 } = m;

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

const oggi = new Date(2026, 11, 20); // 20 dicembre 2026
const categorie = [
  { id: 'spesa', nome: 'Spesa', is_entrata: false },
  { id: 'rist', nome: 'Ristoranti', is_entrata: false },
  { id: 'casa', nome: 'Casa', is_entrata: false },
  { id: 'raro', nome: 'Elettronica', is_entrata: false },
  { id: 'mai', nome: 'Animali', is_entrata: false },
  { id: 'stip', nome: 'Stipendio', is_entrata: true }
];
const tx = [];
const mesi = mesiCompleti(oggi, 6);
mesi.forEach((ym, i) => {
  tx.push({ id: `s${i}`, data: `${ym}-10T10:00:00Z`, importo: -(300 + i * 20), categoria_id: 'spesa' });
  tx.push({ id: `r${i}`, data: `${ym}-12T10:00:00Z`, importo: -(i === 5 ? 400 : 120), categoria_id: 'rist' });
  tx.push({ id: `c${i}`, data: `${ym}-02T10:00:00Z`, importo: -600, categoria_id: 'casa' });
  tx.push({ id: `e${i}`, data: `${ym}-27T10:00:00Z`, importo: 2000, categoria_id: 'stip' });
  tx.push({ id: `g${i}`, data: `${ym}-15T10:00:00Z`, importo: -500, categoria_id: null }); // giroconto: escluso
});
tx.push({ id: 'raro1', data: `${mesi[2]}-05T10:00:00Z`, importo: -900, categoria_id: 'raro' });
tx.push({ id: 'rimb', data: `${mesi[0]}-20T10:00:00Z`, importo: 20, categoria_id: 'rist' }); // rimborso
tx.push({ id: 'dic25', data: '2025-12-20T10:00:00Z', importo: -700, categoria_id: 'spesa' }); // fuori finestra
tx.push({ id: 'gen26', data: '2026-01-20T10:00:00Z', importo: -480, categoria_id: 'rist' }); // stesso mese anno prima del target (gennaio)
tx.push({ id: 'ora', data: '2026-12-05T10:00:00Z', importo: -50, categoria_id: 'rist' });
const ricorrenti = [
  { id: 'mutuo', nome: 'Mutuo', importo: 650, frequenza: 'Mensile', categoria_id: 'casa' },
  { id: 'pac', nome: 'PAC', importo: 300, frequenza: 'Mensile', categoria_id: 'casa', conto_destinazione_id: 'x' },
  { id: 'ass', nome: 'Assicurazione', importo: 360, frequenza: 'Annuale', categoria_id: 'casa' }
];

console.log('Finestra');
verifica('6 mesi completi, escluso il corrente', mesi.join() === '2026-06,2026-07,2026-08,2026-09,2026-10,2026-11', mesi.join());

console.log('Storico');
const st = storicoCategorie({ transazioni: tx, categorie, speseRicorrenti: ricorrenti, oggi });
const riga = id => st.righe.find(r => r.id === id);
verifica('dopo metà mese si pianifica il mese successivo', st.meseTarget === '2027-01', st.meseTarget);
verifica('mediana spesa (340+360)/2 = 350', riga('spesa').mediana === 350, riga('spesa').mediana);
verifica('rimborso riduce la spesa del mese', riga('rist').mesi[0] === 100, riga('rist').mesi.join());
verifica('mediana ristoranti robusta al picco', riga('rist').mediana === 120, riga('rist').mediana);
verifica('massimo ristoranti 400', riga('rist').max === 400);
verifica('mese in corso separato', riga('rist').meseInCorso === 50);
verifica('stesso mese anno prima del target (gennaio 2026)', riga('rist').stessoMeseAnnoPrima === 480, riga('rist').stessoMeseAnnoPrima);
verifica('fisse: mutuo + assicurazione/12, PAC escluso', riga('casa').fisseMensili === 680, riga('casa').fisseMensili);
verifica('entrate mediane 2000', st.entrateMediane === 2000);
verifica('categorie di entrata escluse dalle righe', !riga('stip'));

console.log('Proposta locale');
const pb = propostaDaStorico(st);
const p = id => pb.find(r => r.id === id);
verifica('spesa 350', p('spesa')?.proposto === 350);
verifica('casa non sotto le fisse (680)', p('casa')?.proposto === 680, p('casa')?.proposto);
verifica('categoria occasionale esclusa', !p('raro'));
verifica('categoria mai usata esclusa', !p('mai'));
verifica('arrotondamento a 5 per eccesso', arrotonda5(121) === 125 && arrotonda5(-3) === 0);

console.log('Utente nuovo (solo 2 mesi di storico)');
const stNuovo = storicoCategorie({ transazioni: tx.filter(t => t.data >= `${mesi[4]}`), categorie, speseRicorrenti: [], oggi });
verifica('solo i mesi disponibili', stNuovo.mesi.length === 2, stNuovo.mesi.join());
verifica('mediana senza zeri finti', stNuovo.righe.find(r => r.id === 'spesa').mediana === 390, stNuovo.righe.find(r => r.id === 'spesa').mediana);

console.log('Prompt');
const prompt = costruisciPromptBudget({ storico: st, base: pb, budgetAttuale: { rist: 100 }, obiettivi: [{ nome: 'Viaggio', importo_target: 3000, importo_attuale: 1000 }, { nome: 'Fatto', importo_target: 10, importo_attuale: 10 }] });
verifica('mese in italiano', prompt.includes('gennaio 2027'));
verifica('contiene gli id delle categorie', prompt.includes('"id": "spesa"') && prompt.includes('"id": "casa"'));
verifica('tetto = 80% delle entrate', prompt.includes('"tetto_massimo_totale_budget": 1600'));
verifica('budget attuale riportato', prompt.includes('"budget_attuale": 100'));
verifica('solo obiettivi non raggiunti', prompt.includes('"mancano": 2000') && !prompt.includes('Fatto'));
verifica('categorie mai usate non inviate', !prompt.includes('"id": "mai"'));
verifica('chiede solo JSON', prompt.includes('ESCLUSIVAMENTE con un oggetto JSON'));

console.log('Validazione risposta');
const v = validaPropostaAI({
  sintesi: 'ok',
  budget: [
    { id: 'spesa', importo: 342, motivo: 'm1' },
    { id: 'casa', importo: 100, motivo: 'sotto le fisse' },
    { id: 'inventata', importo: 50 },
    { id: 'rist', importo: 99999, motivo: 'assurdo' },
    { id: 'spesa', importo: 10 },
    { id: 'raro', importo: 'boh' }
  ],
  consigli: ['a', 'b', 'c', 'd']
}, { storico: st, base: pb });
const vr = id => v.righe.find(r => r.id === id);
verifica('categoria inventata scartata', !vr('inventata'));
verifica('duplicato ignorato (vale il primo)', vr('spesa')?.motivo === 'm1');
verifica('mai sotto le fisse', vr('casa')?.proposto >= 680, vr('casa')?.proposto);
verifica('importo assurdo limitato', vr('rist')?.proposto <= 800, vr('rist')?.proposto);
verifica('importo non numerico scartato', !vr('raro'));
verifica('totale entro il tetto', v.righe.reduce((s, r) => s + r.proposto, 0) <= tettoSpesa({ storico: st }), v.righe.reduce((s, r) => s + r.proposto, 0));
verifica('al massimo 3 consigli', v.consigli.length === 3);

const vuota = validaPropostaAI({ budget: 'niente' }, { storico: st, base: pb });
verifica('risposta inutilizzabile → proposta locale', vuota.usataBase && vuota.righe.length === pb.length);
const mancante = validaPropostaAI({ budget: [{ id: 'spesa', importo: 300 }] }, { storico: st, base: pb });
verifica('categorie dimenticate riprese dallo storico', mancante.righe.find(r => r.id === 'casa')?.fonte === 'storico');

const senzaEntrate = storicoCategorie({ transazioni: tx.filter(t => t.categoria_id !== 'stip'), categorie, oggi });
verifica('senza entrate niente tetto', tettoSpesa({ storico: senzaEntrate }) === null);

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
