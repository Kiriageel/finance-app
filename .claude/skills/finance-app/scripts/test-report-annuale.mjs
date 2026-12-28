// Riepilogo dell'anno (src/utils/reportAnnuale.js) e resa della liquidità (src/utils/resaLiquidita.js).
const base = process.argv[2];
const { calcolaReportAnnuale, anniDisponibili, annoDaMostrare } = await import(`${base}/reportAnnuale.js`);
const { resaLiquidita, cuscinettoSuggerito, isInteresse, tassoAttuale } = await import(`${base}/resaLiquidita.js`);

let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}
let n = 0;
const tx = (data, importo, categoria_id, nota = '', conto_id = 'A') => ({ id: ++n, data: `${data}T12:00:00.000Z`, importo, categoria_id, nota, conto_id });
const categorie = [{ id: 'S', nome: 'Stipendio', is_entrata: true }, { id: 'I', nome: 'Interessi', is_entrata: true }, { id: 'C', nome: 'Casa' }, { id: 'R', nome: 'Ristoranti' }];
const oggi = new Date(2026, 10, 15);
const transazioni = [
  tx('2025-01-10', 1000, 'S'), tx('2025-03-10', -400, 'C'), tx('2025-06-10', -100, 'R'), tx('2025-12-10', -999, 'C'),
  tx('2026-01-10', 2000, 'S'), tx('2026-01-12', -300, 'C'), tx('2026-02-10', 1000, 'S'), tx('2026-02-12', -900, 'R', 'Cena'),
  tx('2026-03-01', 25, 'I', 'Interessi febbraio 2026'), tx('2026-04-01', -500, null, 'Giroconto'), tx('2026-11-03', -50, 'R')
];

console.log('Riepilogo dell\'anno');
const r = calcolaReportAnnuale({ transazioni, categorie, anno: 2026, patrimonio: 10000, fotografie: { '2025-12': 8000 }, oggi });
verifica('totali senza giroconti', r.entrate === 3025 && r.uscite === 1250 && r.risparmio === 1775 && r.tassoRisparmio === 58.7, r);
verifica('interessi ricevuti', r.interessi === 25);
verifica('anno in corso: confronto fino allo stesso giorno', r.annoPrima.uscite === 500 && r.annoPrima.entrate === 1000, r.annoPrima);
verifica('categorie cresciute e calate', r.cresciute[0].id === 'R' && r.cresciute[0].differenza === 850 && r.calate[0].id === 'C' && r.calate[0].differenza === -100, r);
verifica('mese migliore e peggiore, senza quello in corso', r.meseMigliore.mese === '2026-01' && r.mesePeggiore.mese === '2026-03', [r.meseMigliore, r.mesePeggiore]);
verifica('mesi fino a oggi', r.mesi.length === 11);
verifica('patrimonio dalla fotografia', r.patrimonio.inizio === 8000 && r.patrimonio.fine === 10000 && r.patrimonio.variazione === 2000 && !r.patrimonio.stimato, r.patrimonio);
verifica('senza fotografia: ricostruito e segnalato', calcolaReportAnnuale({ transazioni, categorie, anno: 2026, patrimonio: 10000, oggi }).patrimonio.stimato);
const v = calcolaReportAnnuale({ transazioni, categorie, anno: 2025, patrimonio: 10000, fotografie: { '2025-12': 8000 }, oggi });
verifica('anno concluso intero, senza anno prima', v.uscite === 1499 && v.annoPrima === null && v.cresciute.length === 0 && v.mesi.length === 12, v);
verifica('patrimonio di un anno concluso: 12 mesi', v.patrimonio.serie.length === 13 && v.patrimonio.fine === 8000, v.patrimonio);
const corto = calcolaReportAnnuale({ transazioni: transazioni.slice(6), categorie, anno: 2026, patrimonio: 10000, oggi });
verifica('storico iniziato a febbraio: segnalato, niente patrimonio inventato', corto.parzialeDa === '2026-02' && corto.patrimonio === null, corto);
verifica('anno vuoto', calcolaReportAnnuale({ transazioni: [], categorie, anno: 2026, patrimonio: 1, oggi }).vuoto);
verifica('anni disponibili', anniDisponibili(transazioni, oggi).join() === '2026,2025' && anniDisponibili([], oggi).join() === '2026');
verifica('a gennaio si apre l\'anno appena concluso', annoDaMostrare(transazioni, new Date(2027, 0, 3)) === 2026 && annoDaMostrare(transazioni, oggi) === 2026 && annoDaMostrare([], new Date(2027, 0, 3)) === 2027);
verifica('spese più alte senza addebiti automatici', calcolaReportAnnuale({ transazioni: [...transazioni, tx('2026-05-05', -5000, 'C', 'Addebito automatico: Mutuo')], categorie, anno: 2026, oggi }).speseMaggiori[0].importo === 900);

console.log('Resa della liquidità');
const conti = [{ id: 'A', nome: 'Banca', saldo_iniziale: 6000 }, { id: 'B', nome: 'Remunerato', saldo_iniziale: 10000 }, { id: 'J', nome: 'Casa', saldo_iniziale: 9000 }];
const voce = { attivo: true, tipo: 'fisso', tasso: 2, ritenuta: true, categoria_id: 'I' };
const tInt = [tx('2026-02-01', 20, 'I', 'Interessi gennaio 2026', 'B'), tx('2026-03-01', 21, 'I', '', 'B'), tx('2025-12-01', 99, 'I', 'Interessi novembre', 'B')];
const l = resaLiquidita({ conti, config: { B: voce }, cointestati: { J: { quota: 50 } }, transazioni: tInt, categorie, cuscinetto: 1000, oggi });
verifica('ricevuti nell\'anno, per categoria e per nota', l.ricevutiAnno === 41 && l.righe.find(x => x.id === 'B').ricevuti === 41, l);
verifica('cointestato escluso, cuscinetto tolto', l.altrove === 6000 && l.fermi === 5000, l);
verifica('guadagno netto annuo', l.guadagno === Math.round(5000 * 0.02 * 365 / 360 * 0.74 * 100) / 100, l.guadagno);
verifica('cuscinetto più alto dei soldi → 0', resaLiquidita({ conti, config: { B: voce }, cuscinetto: 99999, oggi }).fermi === 0);
verifica('nessun conto remunerato → null', resaLiquidita({ conti, config: {}, oggi }) === null);
verifica('BCE non raggiungibile: guadagno non inventato', resaLiquidita({ conti, config: { B: { attivo: true, tipo: 'bce' } }, oggi }).guadagno === null);
verifica('tasso BCE valido oggi, non quello futuro', tassoAttuale({ attivo: true, tipo: 'bce' }, [{ dal: '2026-01-01', tasso: 2 }, { dal: '2026-12-01', tasso: 3 }], oggi) === 2);
verifica('categoria condivisa (es. Rimborsi) senza interessi: non conta', !isInteresse({ importo: 5, categoria_id: 'X', nota: 'Rimborso cena' }));
verifica('categoria scelta per gli interessi ma usata anche per altro',
  resaLiquidita({ conti, config: { B: { ...voce, categoria_id: 'S' } }, transazioni: [tx('2026-02-01', 2000, 'S', 'Stipendio'), tx('2026-02-02', 5, 'S', 'Interessi gennaio', 'B')], oggi }).ricevutiAnno === 5);
verifica('cuscinetto suggerito a multipli di 50', cuscinettoSuggerito([tx('2026-10-02', -910, 'C'), tx('2026-09-02', -1010, 'C')], oggi) === 1000 && cuscinettoSuggerito([], oggi) === 1000);

console.log('Commento di Gemini');
const { costruisciPromptAnnuale, generaCommentoAnnuale, improntaAnnuale, leggiCommentoAnnuale } = await import(`${base}/commentoReport.js`);
const { generaCommentoReport, calcolaReportMensile, leggiCommentoSalvato } = await import(`${base}/reportMensile.js`);
const pr = costruisciPromptAnnuale(r);
verifica('prompt: anno in corso, confronto sullo stesso periodo, mese non concluso', /ancora in corso/.test(pr) && /Stesso periodo del 2025/.test(pr) && /novembre: .*mese non concluso/.test(pr) && !/undefined|NaN|null/.test(pr), pr);
const pv = costruisciPromptAnnuale(v);
verifica('prompt: anno concluso senza anno prima', /anno 2025 intero/.test(pv) && /non disponibile, non parlarne/.test(pv) && !/mese non concluso|undefined|NaN|null/.test(pv), pv);
verifica('prompt: storico parziale e patrimonio mancante', /partono da febbraio/.test(costruisciPromptAnnuale(corto)) && /Patrimonio: non disponibile/.test(costruisciPromptAnnuale(corto)));
localStorage.setItem('finance_app_gemini_api_key', 'K');
let risposta = { titolo: 'Un anno solido', sintesi: 'Bene.', bene: ['a', '', 'b'], attenzione: 'non una lista', consigli: ['1', '2', '3', '4', '5'] };
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(risposta) }] } }] }) });
const g = await generaCommentoAnnuale(r);
verifica('risposta ripulita', g.commento.bene.length === 2 && g.commento.attenzione.length === 0 && g.commento.consigli.length === 4, g);
verifica('salvato per anno', leggiCommentoAnnuale(2026)?.commento.titolo === 'Un anno solido' && leggiCommentoAnnuale(2025) === null);
verifica('anno in corso: un nuovo movimento non lo rende superato, il cambio di mese sì', improntaAnnuale({ ...r, uscite: 9999 }) === g.impronta && improntaAnnuale({ ...r, fine: '2026-12-01' }) !== g.impronta);
verifica('anno concluso: superato se cambiano i totali', improntaAnnuale(v) !== improntaAnnuale({ ...v, uscite: v.uscite + 10 }));
const mensile = calcolaReportMensile({ transazioni, categorie, mese: '2026-02' });
await generaCommentoReport(mensile);
verifica('report mensile: continua a funzionare', leggiCommentoSalvato('2026-02')?.commento.sintesi === 'Bene.');
risposta = {};
verifica('risposta vuota: errore e commento precedente intatto', await generaCommentoAnnuale(r).then(() => false, () => leggiCommentoAnnuale(2026)?.commento.sintesi === 'Bene.'));

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
