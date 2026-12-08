// Bollette dalle email: riconoscimento del testo (api/_bollette.js) e logica dell'app (src/utils/bollette.js).
// Uso: node --import ./register.mjs test-bollette.mjs file:///C:/Progetti/finance-app
const base = process.argv[2];
const { leggiBolletta, importoItaliano, dataItaliana, tipoFornitura, testoPulito } = await import(`${base}/api/_bollette.js`);
const app = await import(`${base}/src/utils/bollette.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

// Testo di una vera email Illumia (dati personali sostituiti)
const EMAIL = {
  id: '18c0ffee',
  mittente: 'Servizio Clienti Illumia <noreply@doc.illumia.it>',
  oggetto: 'Fattura GAS Nr. 422600855342 del 10/11/2026',
  testo: `Gentile CLIENTE,
ti inviamo in allegato la Fattura n. 422600855342 del 10/11/2026 in formato PDF.
Fornitura: Gas Naturale
Totale da pagare: EURO 26,42
Scadenza: 30/11/2026
Gentile Cliente, l'importo sarà pagato mediante DOMICILIAZIONE BANCARIA presso BANCA ESEMPIO SPA
Vai all'Area Clienti
Cordiali saluti,
Servizio Clienti Illumia`
};

console.log('Email Illumia');
const r = leggiBolletta(EMAIL);
verifica('riconosciuta', r.ok, JSON.stringify(r));
const b = r.bolletta || {};
verifica('id stabile = fornitore + numero', b.id === 'illumia-422600855342', b.id);
verifica('importo 26,42', b.importo === 26.42, b.importo);
verifica('scadenza 2026-11-30', b.scadenza === '2026-11-30', b.scadenza);
verifica('emissione 2026-11-10', b.data_emissione === '2026-11-10', b.data_emissione);
verifica('fornitura gas', b.fornitura === 'gas', b.fornitura);
verifica('domiciliata', b.domiciliata === true);

console.log('Varianti');
const html = leggiBolletta({ ...EMAIL, testo: '<p>Fornitura: <b>Energia Elettrica</b></p><p>Totale da pagare: <b>EURO&nbsp;1.234,56</b></p><p>Scadenza: <b>05/01/2027</b></p><p>Fattura n. 99887766 del 15/12/2026</p>', oggetto: 'Fattura LUCE Nr. 99887766 del 15/12/2026' });
verifica('HTML, luce, migliaia, non domiciliata', html.ok && html.bolletta.fornitura === 'luce' && html.bolletta.importo === 1234.56 && html.bolletta.scadenza === '2027-01-05' && !html.bolletta.domiciliata, JSON.stringify(html));
verifica('formato cambiato → scartata con motivo', leggiBolletta({ ...EMAIL, testo: 'Fornitura: Gas\nImporto: 26,42' }).motivo?.includes('importo'));
verifica('senza scadenza → scartata', leggiBolletta({ ...EMAIL, testo: EMAIL.testo.replace('Scadenza: 30/11/2026', '') }).ok === false);
verifica('data impossibile → scartata', leggiBolletta({ ...EMAIL, testo: EMAIL.testo.replace('30/11/2026', '31/11/2026') }).ok === false);
verifica('nota di credito → scartata', leggiBolletta({ ...EMAIL, oggetto: 'Nota di credito Nr. 1234 del 10/11/2026' }).ok === false);
verifica('altro mittente → non riconosciuta', leggiBolletta({ mittente: 'promo@negozio.it', oggetto: 'Offerta', testo: 'Totale da pagare: EURO 10,00' }).motivo === 'fornitore non riconosciuto');
verifica('importo enorme → da controllare', leggiBolletta({ ...EMAIL, testo: EMAIL.testo.replace('26,42', '12.000,00') }).ok === false);
verifica('"rimborso" nel testo standard non blocca', leggiBolletta({ ...EMAIL, testo: EMAIL.testo + '\nPer richiedere un rimborso visita il sito' }).ok);

console.log('Utilità');
verifica('importi italiani', importoItaliano('1.234,56') === 1234.56 && importoItaliano('26,42') === 26.42 && importoItaliano('26.42') === 26.42 && importoItaliano(null) === null);
verifica('date italiane', dataItaliana('5/1/2027') === '2027-01-05' && dataItaliana('29/02/2027') === null);
verifica('forniture', tipoFornitura('Gas Naturale') === 'gas' && tipoFornitura('Energia elettrica') === 'luce' && tipoFornitura('Servizio idrico') === 'acqua' && tipoFornitura('TARI') === 'altro');
verifica('testo pulito conserva gli a capo', testoPulito('<p>a</p><p>b&nbsp; c</p>') === 'a\nb c', JSON.stringify(testoPulito('<p>a</p><p>b&nbsp; c</p>')));

console.log('App');
const oggi = new Date(2026, 11, 1); // 1 dicembre 2026
const lista = [
  { id: 'a', fornitore: 'Illumia', fornitura: 'gas', numero: '1', importo: 26.42, scadenza: '2026-11-30', domiciliata: true, pagata_il: null },
  { id: 'b', fornitore: 'Illumia', fornitura: 'luce', numero: '2', importo: 40, scadenza: '2026-12-01', domiciliata: true, pagata_il: null },
  { id: 'c', fornitore: 'Illumia', fornitura: 'luce', numero: '3', importo: 50, scadenza: '2026-12-20', domiciliata: true, pagata_il: null },
  { id: 'd', fornitore: 'Illumia', fornitura: 'gas', numero: '4', importo: 30, scadenza: '2026-11-15', domiciliata: false, pagata_il: null },
  { id: 'e', fornitore: 'Illumia', fornitura: 'gas', numero: '5', importo: 20, scadenza: '2026-11-10', domiciliata: true, pagata_il: '2026-11-10T10:00:00Z' }
];
verifica('da addebitare: domiciliate scadute o di oggi, non pagate', app.bolletteDaAddebitare(lista, oggi).map(x => x.id).join() === 'a,b');
const config = { conto_id: 'C', categorie: { gas: 'cat-gas' } };
const tx = app.movimentoBolletta(lista[0], config, [{ id: 'C' }]);
verifica('movimento: uscita, data scadenza, categoria per fornitura', tx.importo === -26.42 && tx.conto_id === 'C' && tx.categoria_id === 'cat-gas'
  && new Date(tx.data).getDate() === 30 && tx.nota === 'Bolletta Illumia Gas n. 1', JSON.stringify(tx));
verifica('categoria mancante → senza categoria', app.movimentoBolletta(lista[1], config, [{ id: 'C' }]).categoria_id === null);
verifica('conto non configurato o inesistente → nessun movimento', app.movimentoBolletta(lista[0], { categorie: {} }) === null && app.movimentoBolletta(lista[0], config, [{ id: 'X' }]) === null);
verifica('prossime 7 giorni con scadute', app.bolletteProssime(lista, oggi, 7).map(x => x.id).join() === 'd,a,b');
verifica('totale del mese da pagare', app.totaleBolletteNelMese(lista, oggi) === 90);
verifica('codice: 64 cifre esadecimali, sempre diverso', /^[a-f0-9]{64}$/.test(app.generaCodice()) && app.generaCodice() !== app.generaCodice());
verifica('impronta SHA-256 nota', await app.improntaCodice('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
const s = app.scriptApps({ url: 'https://esempio.app', codice: 'f'.repeat(64) });
verifica('script con URL, codice e funzione installa', s.includes("URL_APP = 'https://esempio.app'") && s.includes('f'.repeat(64)) && s.includes('function installa()') && s.includes('/api/bollette'));

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
