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

console.log('Straordinarie e netto per categoria');
const cat3 = [{ id: 1, nome: 'Stipendio' }, { id: 2, nome: 'Spesa' }, { id: 6, nome: 'Auto' }];
const tx3 = [];
for (let m = 1; m <= 12; m++) {
  const mm = String(m).padStart(2, '0');
  tx3.push({ data: `2026-${mm}-05`, importo: 2500, categoria_id: 1 });
  tx3.push({ data: `2026-${mm}-10`, importo: -1200, categoria_id: 2 });
  tx3.push({ data: `2026-${mm}-12`, importo: -100, categoria_id: 6 }); // benzina
}
tx3.push({ data: '2026-06-01', importo: -22000, categoria_id: 6, nota: 'Auto nuova' });
tx3.push({ data: '2026-06-02', importo: 15000, categoria_id: 6, nota: 'Vendita auto vecchia' });
tx3.push({ data: '2026-07-01', importo: 80, categoria_id: 6, nota: 'Rimborso' });
const f3 = I.flussoAnnuo(tx3, cat3, new Date(2027, 0, 15));
verifica('acquisto e vendita auto esclusi (straordinari)', f3.straordinarie.length === 2 && f3.totaleStraordinarie === 7000 && f3.soglia === 1300, JSON.stringify({ s: f3.straordinarie.length, t: f3.totaleStraordinarie, soglia: f3.soglia }));
verifica('spese ordinarie: spesa + benzina − rimborso', f3.spese === 14400 + 1200 - 80 && f3.entrate === 30000, JSON.stringify(f3));
verifica('la vendita non è un\'entrata (categoria di spesa)', f3.perCategoria.every(c => !(c.nome === 'Auto' && c.tipo === 'entrata')));
const f3b = I.flussoAnnuo(tx3, cat3, new Date(2027, 0, 15), new Set(), { includiStraordinarie: true });
verifica('se incluse: conta la differenza 22.000 − 15.000', f3b.spese === 15520 + 7000 && f3b.entrate === 30000);
verifica('stipendio grande non è "straordinario" (categoria di entrata)', !f3.straordinarie.some(x => x.nome === 'Stipendio'));

const f3c = I.flussoAnnuo([...tx3, { data: '2026-03-01', importo: -1500, categoria_id: 7 }], [...cat3, { id: 7, nome: 'Assicurazione' }], new Date(2027, 0, 15), new Set(), { categorieFisse: new Set([7]) });
verifica('spesa annuale con automazione: non straordinaria', !f3c.straordinarie.some(s => s.nome === 'Assicurazione') && f3c.spese === 15520 + 1500);

const cat4 = [...cat3, { id: 8, nome: 'Altre entrate' }];
const tx4 = [...tx3.filter(t => t.nota !== 'Vendita auto vecchia'),
  { data: '2026-06-02', importo: 15000, categoria_id: 8, nota: 'Vendita auto vecchia' },
  { data: '2026-04-02', importo: 300, categoria_id: 8, nota: 'Rimborso spese' },
  { data: '2026-12-15', importo: 2500, categoria_id: 1, nota: 'Tredicesima' }];
const f4 = I.flussoAnnuo(tx4, cat4, new Date(2027, 0, 15));
verifica('vendita in una categoria di entrata: straordinaria', f4.straordinarie.some(s => s.importo === 15000) && f4.entrate === 30000 + 2500 + 300, JSON.stringify({ e: f4.entrate, s: f4.straordinarie }));
verifica('stipendio e tredicesima restano ordinari', !f4.straordinarie.some(s => s.nome === 'Stipendio'));
verifica('piccola entrata occasionale sotto soglia: ordinaria', !f4.straordinarie.some(s => s.importo === 300));
const f5 = I.flussoAnnuo([...tx4, { data: '2026-09-05', importo: 9000, categoria_id: 1, nota: 'Premio' }], cat4, new Date(2027, 0, 15));
verifica('entrata più del doppio del tipico nella categoria: straordinaria', f5.straordinarie.some(s => s.importo === 9000));

console.log('Scelte ricordate');
const tx6 = tx4.map((t, i) => ({ ...t, id: `t${i}` }));
const auto = tx6.find(t => t.importo === -22000).id;
const vendita = tx6.find(t => t.importo === 15000).id;
const benzina = tx6.find(t => t.importo === -100).id;
const g0 = I.flussoAnnuo(tx6, cat4, new Date(2027, 0, 15));
verifica('senza scelte: da decidere', g0.straordinarie.every(s => s.stato === 'da-decidere'));
let sc6 = I.cambiaScelta(null, auto, 'esclusa');
sc6 = I.cambiaScelta(sc6, vendita, 'inclusa');
const g1 = I.flussoAnnuo(tx6, cat4, new Date(2027, 0, 15), new Set(), { scelte: sc6 });
verifica('esclusa resta fuori, inclusa conta', g1.straordinarie.find(s => s.id === auto).stato === 'esclusa' && g1.straordinarie.find(s => s.id === vendita).stato === 'inclusa' && g1.entrate === g0.entrate + 15000);
const g2 = I.flussoAnnuo(tx6, cat4, new Date(2027, 0, 15), new Set(), { scelte: I.cambiaScelta(sc6, benzina, 'esclusa') });
verifica('si può escludere anche un movimento non rilevato', g2.spese === g1.spese - 100 && g2.straordinarie.some(s => s.id === benzina));
verifica('tornare automatico toglie la scelta', JSON.stringify(I.cambiaScelta(sc6, auto, null)) === JSON.stringify({ esclusi: [], inclusi: [vendita] }));
verifica('scelte rovinate → vuote', JSON.stringify(I.normalizzaScelte('x')) === '{"esclusi":[],"inclusi":[]}');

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

console.log('Categorie del PAC e mutuo dalla configurazione');
const categorie2 = [{ id: 1, nome: 'Stipendio' }, { id: 2, nome: 'Spesa' }, { id: 5, nome: 'Accantonamento' }];
const tx2 = [];
for (let m = 1; m <= 12; m++) {
  const mm = String(m).padStart(2, '0');
  tx2.push({ data: `2026-${mm}-05`, importo: 2000, categoria_id: 1 });
  tx2.push({ data: `2026-${mm}-10`, importo: -800, categoria_id: 2 });
  tx2.push({ data: `2026-${mm}-20`, importo: -400, categoria_id: 5 });
}
const senza = I.flussoAnnuo(tx2, categorie2, new Date(2027, 0, 15));
const conPac = I.flussoAnnuo(tx2, categorie2, new Date(2027, 0, 15), new Set([5]));
verifica('categoria del PAC senza nome riconoscibile: spesa se non collegata', senza.spese === 14400);
verifica('collegata a un\'automazione ETF: risparmio', conPac.spese === 9600 && conPac.risparmio === 14400);
verifica('elenco per categoria', conPac.perCategoria.find(c => c.nome === 'Accantonamento')?.tipo === 'risparmio' && conPac.perCategoria[0].tipo === 'entrata');
verifica('mutuo dalla categoria se c\'è', I.mutuoAnnuo({ mutuo: 6000, spese: 20000 }, { rataAttuale: '500' }) === 6000);
verifica('mutuo dalla rata della configurazione', I.mutuoAnnuo({ mutuo: 0, spese: 20000 }, { rataAttuale: '567,50' }) === 6810);
verifica('rata personale (divisione) prima della rata intera', I.mutuoAnnuo({ mutuo: 0, spese: 20000 }, { rataAttuale: '600' }, 300) === 3600);
verifica('mai oltre le spese', I.mutuoAnnuo({ mutuo: 0, spese: 1000 }, { rataAttuale: '600' }) === 1000);

console.log('Gemini: prompt e risposta');
const prompt = I.costruisciPromptIndipendenza({ eta: 30, patrimonio: 20000, entrate: 30000, spese: 25000, risparmio: 5000, mutuo: 6000, fineMutuo: 2050, perCategoria: conPac.perCategoria, annoBase: 2070, rendimento: 3, prelievo: 4, obiettivo: 625000, fondo: { valore: 10000, renditaMensileLorda: 1000 }, scenari: [{ testo: 'Risparmi 100 € in più al mese', anno: 2066 }] });
verifica('prompt con i dati e le spese per categoria', prompt.includes('Età: 30') && prompt.includes('Spesa:') && prompt.includes('Accantonamento') && prompt.includes('finisce nel 2050') && prompt.includes('nel 2066'));
verifica('risposta valida', I.validaValutazioneIndipendenza({ giudizio: ' Ok ', traguardo: { titolo: 'T', descrizione: 'D' }, leve: [{ titolo: 'A', dettaglio: 'x', euroMese: '120.4' }, { titolo: 'B', euroMese: -5 }], dubbi: ['d', ''] })?.leve[0].euroMese === 120);
const v = I.validaValutazioneIndipendenza({ giudizio: 'g', leve: [{ titolo: 'B', euroMese: -5 }, {}, { titolo: 'C' }, { titolo: 'D' }, { titolo: 'E' }, { titolo: 'F' }], dubbi: ['d', '', 3] });
verifica('leve ripulite (max 4, importi negativi → null), dubbi vuoti tolti', v.leve.length === 4 && v.leve[0].euroMese === null && v.dubbi.length === 1 && v.traguardo === null);
verifica('senza giudizio → scartata', I.validaValutazioneIndipendenza({ leve: [] }) === null && I.validaValutazioneIndipendenza(null) === null);
verifica('impronta stabile sui piccoli cambi', I.improntaIndipendenza({ patrimonio: 20010, spese: 25000, risparmio: 5000, annoBase: 2070, rendimento: 3, prelievo: 4 }) === I.improntaIndipendenza({ patrimonio: 20100, spese: 25000, risparmio: 5000, annoBase: 2070, rendimento: 3, prelievo: 4 }));

const avvolta = I.validaValutazioneIndipendenza([{ valutazione: { Giudizio: ['Frase uno.', 'Frase due.'], traguardo_intermedio: 'Fondo di emergenza di 6 mesi', leve: ['Ridurre le spese di casa', { nome: 'PAC', descrizione: 'x', euro_mese: '50,5' }], dati_sospetti: 'Spese una tantum' } }]);
verifica('forme alternative: array, involucro, chiavi diverse, stringhe', avvolta?.giudizio === 'Frase uno. Frase due.' && avvolta.traguardo?.descrizione === 'Fondo di emergenza di 6 mesi' && avvolta.leve.length === 2 && avvolta.leve[1].euroMese === 51 && avvolta.dubbi.length === 1, JSON.stringify(avvolta));
verifica('giudizio come oggetto con testo', I.validaValutazioneIndipendenza({ giudizio: { testo: 'ok' } })?.giudizio === 'ok');

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
