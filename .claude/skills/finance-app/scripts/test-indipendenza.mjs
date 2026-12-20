// Indipendenza finanziaria (src/utils/indipendenza.js). Dati finti.
// Uso: node --import ./register.mjs test-indipendenza.mjs file:///C:/Progetti/finance-app
const radice = process.argv[2];
const I = await import(`${radice}/src/utils/indipendenza.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

console.log('Flusso degli ultimi 12 mesi completi');
const categorie = [{ id: 1, nome: 'Stipendio' }, { id: 2, nome: 'Spesa' }, { id: 3, nome: 'Mutuo casa' }, { id: 4, nome: 'Investimenti ETF' }];
const tx = [];
for (let m = 1; m <= 12; m++) {
  const mm = String(m).padStart(2, '0');
  tx.push({ data: `2026-${mm}-05`, importo: 2000, categoria_id: 1 });
  tx.push({ data: `2026-${mm}-10`, importo: -800, categoria_id: 2 });
  tx.push({ data: `2026-${mm}-15`, importo: -500, categoria_id: 3 });
  tx.push({ data: `2026-${mm}-20`, importo: -300, categoria_id: 4 }); // PAC: risparmio, non spesa
  tx.push({ data: `2026-${mm}-21`, importo: -1000, categoria_id: null }); // giroconto
}
tx.push({ data: '2027-01-03', importo: -9999, categoria_id: 2 }); // mese corrente: escluso
tx.push({ data: '2025-12-31', importo: -9999, categoria_id: 2 }); // fuori finestra
const f = I.flussoAnnuo(tx, categorie, new Date(2027, 0, 15));
verifica('entrate, spese, mutuo', f.entrate === 24000 && f.spese === 15600 && f.mutuo === 6000, JSON.stringify(f));
verifica('risparmio = entrate − spese (il PAC resta risparmio)', f.risparmio === 8400 && f.mesi === 12);

console.log('Fine del mutuo');
verifica('stipula 2024 + 30 anni = 2054', I.annoFineMutuo({ dataStipula: '2024-06-01', durataAnni: '30' }) === 2054);
verifica('dati mancanti → null', I.annoFineMutuo({}) === null);

console.log('Simulazione');
const base = { patrimonio: 100000, spese: 20000, risparmio: 10000, rendimento: 0, prelievo: 4, annoInizio: 2027 };
const s0 = I.simulaIndipendenza(base);
verifica('obiettivo = spese × 25', s0.obiettivoOggi === 500000);
verifica('avanzamento 20%', s0.avanzamento === 20);
verifica('a rendimento zero: (500k − 100k) / 10k = 40 anni', s0.anno === 2067 && s0.anni === 40, JSON.stringify({ a: s0.anno }));
const s1 = I.simulaIndipendenza({ ...base, rendimento: 5 });
verifica('con rendimento arriva prima', s1.anno !== null && s1.anno < 2067);
verifica('serie parte da oggi', s0.serie[0].patrimonio === 100000 && s0.serie[0].anno === 2027);
const gia = I.simulaIndipendenza({ ...base, patrimonio: 600000 });
verifica('già raggiunto → anno corrente', gia.anno === 2027 && gia.anni === 0 && gia.avanzamento === 100);
const mai = I.simulaIndipendenza({ ...base, risparmio: 0, patrimonio: 0 });
verifica('senza risparmio né patrimonio → mai', mai.anno === null);

console.log('Mutuo e scenari');
const conMutuo = { ...base, mutuo: 6000, fineMutuo: 2035 };
const sm = I.simulaIndipendenza(conMutuo);
verifica('obiettivo dopo il mutuo: (20k − 6k) × 25 = 350k', sm.obiettivoDopoMutuo === 350000);
verifica('la fine del mutuo anticipa il traguardo', sm.anno < s0.anno, `${sm.anno} vs ${s0.anno}`);
const sc = I.scenari(base, [{ id: 'extra', modifica: { extraMensile: 100 } }, { id: 'taglio', modifica: { taglioSpese: 10 } }]);
verifica('+100 €/mese: prima', sc[0].anniGuadagnati > 0);
verifica('spese −10%: prima (obiettivo più basso e più risparmio)', sc[1].anniGuadagnati > sc[0].anniGuadagnati, JSON.stringify(sc));

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
