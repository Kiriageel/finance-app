// Obiettivi con una data (src/utils/obiettivi.js) e scadenze dell'auto (src/utils/scadenzeAuto.js).
const base = process.argv[2];
const { conData, leggiDateObiettivi, pianoObiettivo, ritmoObiettivo, testiObiettivo } = await import(`${base}/obiettivi.js`);
const { annoRevisione, dataScadenzaAuto, impostaScadenzaAuto, propostaScadenza, SCADENZE_AUTO } = await import(`${base}/scadenzeAuto.js`);
const { aggiungiMesi, annullaPagamento, normalizzaPiani, salvaPianoIn, segnaPagata } = await import(`${base}/scadenzeIrregolari.js`);

let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}
const oggi = new Date(2026, 11, 29);
const euro = v => `${Math.round(v)} €`;

console.log('Obiettivi');
const ob = { id: 'o', nome: 'Viaggio', importo_target: 4000, importo_attuale: 2200 };
const versa = (data, importo, nota = 'Versamento: Viaggio', categoria_id = null) => ({ data: `${data}T12:00:00Z`, importo: -importo, nota, categoria_id });
const p = (extra = {}, o = ob) => pianoObiettivo({ obiettivo: o, data: '2027-09-29', transazioni: [], ricorrenti: [], oggi, ...extra });
verifica('1.800 € in 9 mesi = 200 al mese', p().alMese === 200 && p().stato === 'data', p());
verifica('fermo: solo quanto serve', testiObiettivo(p(), '2027-09-29', euro).join('|') === 'Per settembre 2027 servono 200 € al mese', testiObiettivo(p(), '2027-09-29', euro));
const versamenti = [versa('2026-12-10', 150), versa('2026-11-10', 150), versa('2026-10-10', 150), versa('2026-06-10', 900), versa('2026-12-11', 999, 'Versamento: Altro'), versa('2026-12-12', 999, 'Versamento: Viaggio', 'cat')];
verifica('ritmo: media dei versamenti di 90 giorni', ritmoObiettivo({ obiettivo: ob, transazioni: versamenti, oggi }) === 150);
verifica('indietro: quanto manca al mese', testiObiettivo(p({ transazioni: versamenti }), '2027-09-29', euro)[1] === 'Ne metti 150 €: ne mancano 50 €');
const auto300 = [{ obiettivo_collegato_id: 'o', importo: 300, frequenza: 'Mensile' }, { obiettivo_collegato_id: 'x', importo: 900, frequenza: 'Mensile' }];
verifica('automazione e suoi versamenti non si sommano', ritmoObiettivo({ obiettivo: ob, transazioni: versamenti, ricorrenti: auto300, oggi }) === 300);
verifica('in linea', p({ ricorrenti: auto300 }).inTempo && testiObiettivo(p({ ricorrenti: auto300 }), '2027-09-29', euro)[1] === 'Ne metti 300 €: sei in linea');
verifica('senza data: mese di arrivo', testiObiettivo(p({ data: undefined, ricorrenti: auto300 }), undefined, euro)[0] === 'Al ritmo attuale: pronto per giugno 2027', p({ data: undefined, ricorrenti: auto300 }));
verifica('senza data e senza versamenti: niente', testiObiettivo(p({ data: undefined }), undefined, euro).length === 0);
verifica('data passata, raggiunto, scadenza vicina', p({ data: '2026-12-01' }).stato === 'passata' && p({}, { ...ob, importo_attuale: 4000 }).stato === 'raggiunto' && p({ data: '2027-01-05' }).alMese === 1800 && p({ data: '2026-12-29' }).alMese === 1800);
verifica('obiettivo nuovo: diviso per i mesi di vita', ritmoObiettivo({ obiettivo: { ...ob, created_at: '2026-12-01T00:00:00Z' }, transazioni: versamenti.slice(0, 1), oggi }) === 150);
verifica('date: aggiunta, tolta, dati rovinati', conData({ a: '2027-01-01' }, 'b', '2027-02-02').b === '2027-02-02' && !('a' in conData({ a: '2027-01-01' }, 'a', '')) && Object.keys(leggiDateObiettivi('{x')).length === 0 && Object.keys(leggiDateObiettivi('{"a":"0002-01-01"}')).length === 0);

console.log('Scadenze dell\'auto');
const [assicurazione, bollo, revisione, tagliando] = SCADENZE_AUTO;
const categorie = [{ id: 'A', nome: 'Auto' }, { id: 'C', nome: 'Casa' }];
const transazioni = [
  { id: 1, data: '2026-08-10T10:00:00Z', importo: -480, nota: 'Assicurazione auto', categoria_id: 'C', conto_id: 'k' },
  { id: 2, data: '2026-08-14T10:00:00Z', importo: -9000, nota: 'Acquisto auto', categoria_id: 'A', conto_id: 'w' },
  { id: 3, data: '2026-05-02T10:00:00Z', importo: -20, nota: 'Marca da bollo', categoria_id: 'C', conto_id: 'k' },
  { id: 4, data: '2026-05-03T10:00:00Z', importo: -200, nota: 'Assicurazione casa', categoria_id: 'C', conto_id: 'k' }
];
const dati = { transazioni, categorie };
verifica('proposta dall\'ultimo pagamento, le altre polizze escluse', propostaScadenza({ tipo: assicurazione, ...dati, oggi }) === '2027-08-10' && propostaScadenza({ tipo: bollo, ...dati, oggi }) === null);
verifica('proposta sempre nel futuro', propostaScadenza({ tipo: assicurazione, ...dati, oggi: new Date(2028, 8, 1) }) === '2029-08-10');
verifica('revisione: 4 anni, poi ogni 2', annoRevisione(2024, oggi) === 2028 && annoRevisione(2021, oggi) === 2027 && annoRevisione(NaN, oggi) === null);
let piani = impostaScadenzaAuto([{ id: 'altro', nome: 'Condominio', rate: [] }], assicurazione, '2027-08-10', dati);
verifica('piano creato con importo, conto e categoria dell\'ultimo pagamento', piani.length === 2 && piani[1].rate[0].importo === 480 && piani[1].conto_id === 'k' && piani[1].categoria_id === 'C' && piani[1].ogniMesi === 12, piani[1]);
verifica('conto cointestato: niente importo a metà', impostaScadenzaAuto([], assicurazione, '2027-08-10', { ...dati, cointestati: { k: {} } })[0].rate[0].importo === null);
piani = impostaScadenzaAuto(piani, assicurazione, '2027-08-20', dati);
verifica('cambiare la data non duplica', piani[1].rate.length === 1 && dataScadenzaAuto(piani, assicurazione) === '2027-08-20');
piani = impostaScadenzaAuto(piani, revisione, '2027-03-31', dati);
verifica('mai pagata: conto dell\'acquisto, importo da definire', piani[2].conto_id === 'w' && piani[2].rate[0].importo === null && piani[2].categoria_id === 'A', piani[2]);
const rata = piani[1].rate[0];
const pagati = segnaPagata(piani, 'auto-assicurazione', rata.id, { data: '2027-08-18', importo: 510 });
verifica('pagata: nasce la successiva dalla scadenza, con il nuovo importo', pagati[1].rate.length === 2 && dataScadenzaAuto(pagati, assicurazione) === '2028-08-20' && pagati[1].rate[1].importo === 510, pagati[1]);
verifica('salvata e riletta resta uguale', JSON.stringify(normalizzaPiani(JSON.stringify(pagati))[1]) === JSON.stringify(pagati[1]));
verifica('annullare il pagamento toglie la successiva', annullaPagamento(pagati, 'auto-assicurazione', rata.id)[1].rate.length === 1);
verifica('modifica dall\'editor: la ripetizione resta', salvaPianoIn(piani, { id: 'auto-revisione', nome: 'Revisione auto', rate: piani[2].rate })[2].ogniMesi === 24);
verifica('un piano normale non si ripete', segnaPagata([{ id: 'x', nome: 'X', rate: [{ id: 'r', data: '2027-01-01', importo: 5, pagata: null }] }], 'x', 'r', { data: '2027-01-01', importo: 5 })[0].rate.length === 1);
verifica('togliere la data: via il piano, ma i pagamenti restano', !impostaScadenzaAuto(piani, revisione, '', dati).some(x => x.id === 'auto-revisione') && impostaScadenzaAuto(pagati, assicurazione, '', dati)[1].rate.length === 1);
verifica('mesi corti', aggiungiMesi('2028-02-29', 12) === '2029-02-28' && aggiungiMesi('2026-12-31', 2) === '2027-02-28' && tagliando.ogniMesi === 12);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
