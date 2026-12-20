// Busta paga dalle email: lettura del cedolino (src/utils/bustaPaga.js), controllo server (api/_stipendi.js)
// e copia della funzione dentro lo script Google (scriptApps).
// Uso: node --import ./register.mjs test-busta-paga.mjs file:///C:/Progetti/finance-app
// I testi sono FINTI (nomi, codici e importi inventati) ma con la stessa struttura del cedolino reale.
const radice = process.argv[2];
const { leggiBustaPaga, configStipendio, movimentoStipendio, stipendioGiaPresente, nomeMeseBusta } = await import(`${radice}/src/utils/bustaPaga.js`);
const { validaBusta, validaFondo } = await import(`${radice}/api/_stipendi.js`);
const { scriptApps } = await import(`${radice}/src/utils/bollette.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

// Ordine "a colonne" (etichetta e valore su righe consecutive), come l'estrazione del PDF reale
const colonne = `START_CED@00000000 XXXXXX00X00X000X
ASS VOCE DESCRIZIONE DATA ORE/GIORNI DATO BASE/FIG TRATTENUTE COMPETENZE
Data di assunzione
01/02/2020
Periodo di paga
Novembre 2026
Codice Fiscale
RSSMRA90A01H501Z
Stipendio
2.500,00
RAL
35.000,00
Coordinate Bancarie
IT00X0000000000000000000000
Imponibile Fiscale
3.000,00
Ritenute prev. IVS
280,00
TFR dest. F.P.C.
210,50
Totale ctr. F.P.C.
160,25
Tot. ded. mese F.P.C.
160,25
Totale Competenze
3.210,40
Data valuta
27/11/2026
Contrib. Tax Sep. A.P. Imp.Tax Separata A.P.
Netto a pagare
2.105,25
Imposta lorda
700,00
Totale Trattenute
1.105,15
1 N_IT V_01000 Retribuzione ordinaria 11/2026 30,00 83,33 2.500,00
1 S_CRED V_21000 Straordinario Feriale 25% 10/2026 8,25 16,00 132,00
1/2 20/11/2026 - 04:02`;

// Ordine "a righe" (etichette di una riga della tabella prima dei loro valori), possibile con Google Docs
const righe = `Cedolino paga ${'x'.repeat(200)}
Periodo di paga Matricola
Dicembre 2026 123456
Totale Trattenute Totale Competenze
2.300,10 6.500,00
Data valuta Netto a pagare
20/12/2026 4.199,90
1 N_IT V_13000 Tredicesima mensilità 12/2026 12,00 200,00 3.000,00`;

console.log('Lettura del cedolino');
const a = leggiBustaPaga(colonne, '2026_11_D_CED_ORD_ROSSI_MARIO.pdf');
verifica('ordine a colonne: letto', a.ok, a.motivo);
verifica('netto 2105,25', a.busta?.netto === 2105.25, a.busta?.netto);
verifica('mese 2026-11', a.busta?.mese === '2026-11');
verifica('data valuta 2026-11-27', a.busta?.data_valuta === '2026-11-27', a.busta?.data_valuta);
verifica('senza tredicesima', a.busta?.tredicesima === false);
verifica('fondo pensione letto', a.busta?.fondo?.tfr === 210.5 && a.busta.fondo.contributi === 160.25 && a.busta.fondo.deducibile === 160.25, JSON.stringify(a.busta?.fondo));

const b = leggiBustaPaga(righe, '2026_12_D_CED_ORD_ROSSI_MARIO.pdf');
verifica('ordine a righe: letto', b.ok, b.motivo);
verifica('netto 4199,90 con la terna coerente', b.busta?.netto === 4199.9, b.busta?.netto);
verifica('data valuta 2026-12-20', b.busta?.data_valuta === '2026-12-20');
verifica('tredicesima riconosciuta', b.busta?.tredicesima === true);
verifica('senza righe del fondo: busta valida, niente fondo', b.ok && b.busta.fondo === undefined);
const fondoAssurdo = leggiBustaPaga(colonne.replace('210,50', '9.999,00'));
verifica('fondo non plausibile: busta valida, fondo ignorato', fondoAssurdo.ok && fondoAssurdo.busta.fondo === undefined);
const dedOltre = leggiBustaPaga(colonne.replace('Tot. ded. mese F.P.C.\n160,25', 'Tot. ded. mese F.P.C.\n900,00'));
verifica('deducibile oltre i contributi: fondo ignorato', dedOltre.ok && dedOltre.busta.fondo === undefined);
verifica('senza nome file va bene lo stesso', leggiBustaPaga(righe).ok);

console.log('Scarti (mai indovinare)');
const rotto = colonne.replace('2.105,25', '2.150,25');
verifica('netto incoerente con i totali → scartata', !leggiBustaPaga(rotto).ok && /competenze/.test(leggiBustaPaga(rotto).motivo));
verifica('mese a una cifra nel nome del file', leggiBustaPaga(colonne, '2026_11_D_CED_ORD_X.pdf').ok && !leggiBustaPaga(colonne, '2026_9_D_CED_ORD_X.pdf').ok && leggiBustaPaga(colonne.replace('Novembre 2026', 'Settembre 2026').replace('27/11/2026', '26/09/2026'), '2026_9_D_CED_ORD_X.pdf').ok);
verifica('mese del file diverso → scartata', !leggiBustaPaga(colonne, '2026_10_D_CED_ORD_X.pdf').ok);
verifica('senza netto → scartata', !leggiBustaPaga(colonne.replace('Netto a pagare', 'Netto')).ok);
verifica('senza periodo → scartata', !leggiBustaPaga(colonne.replace('Periodo di paga', 'Periodo')).ok);
verifica('data valuta lontana → scartata', !leggiBustaPaga(colonne.replace('27/11/2026', '27/03/2025')).ok);
verifica('testo vuoto → scartata', !leggiBustaPaga('').ok);

console.log('Controllo server');
verifica('busta valida', validaBusta({ mese: '2026-12', netto: 4199.9, data_valuta: '2026-12-20', tredicesima: true }).ok);
verifica('mese non valido', !validaBusta({ mese: '2026-13', netto: 1000, data_valuta: '2026-12-20' }).ok);
verifica('netto negativo', !validaBusta({ mese: '2026-12', netto: -5, data_valuta: '2026-12-20' }).ok);
verifica('netto testo', !validaBusta({ mese: '2026-12', netto: 'tanti', data_valuta: '2026-12-20' }).ok);
verifica('data inesistente', !validaBusta({ mese: '2026-02', netto: 1000, data_valuta: '2026-02-30' }).ok);
verifica('data lontana', !validaBusta({ mese: '2026-12', netto: 1000, data_valuta: '2026-06-20' }).ok);
verifica('fondo valido passa', JSON.stringify(validaBusta({ mese: '2026-12', netto: 2000, data_valuta: '2026-12-20', fondo: { tfr: 210.5, contributi: 160.25, deducibile: 160.25 } }).fondo) === '{"tfr":210.5,"contributi":160.25,"deducibile":160.25}');
verifica('fondo assente → null', validaBusta({ mese: '2026-12', netto: 2000, data_valuta: '2026-12-20' }).fondo === null);
verifica('fondo negativo → null', validaFondo({ tfr: -1, contributi: 10 }, 2000) === null);
verifica('fondo testo → null', validaFondo({ tfr: 'x', contributi: 10 }, 2000) === null);
verifica('fondo oltre il netto → null', validaFondo({ tfr: 2500, contributi: 10 }, 2000) === null);
verifica('deducibile oltre i contributi → null', validaFondo({ tfr: 10, contributi: 10, deducibile: 50 }, 2000) === null);
verifica('deducibile mancante ammesso', validaFondo({ tfr: 10, contributi: 10 }, 2000)?.deducibile === null);
verifica('tredicesima solo se true', validaBusta({ mese: '2026-12', netto: 1000, data_valuta: '2026-12-20', tredicesima: 'si' }).busta.tredicesima === false);

console.log('Copia nello script Google');
const script = scriptApps({ url: 'https://esempio.test', codice: 'a'.repeat(64) });
verifica('lo script contiene la funzione', script.includes('const leggiBustaPaga = (function'));
verifica('lo script invia a /api/stipendi', script.includes("/api/stipendi"));
verifica('cerca i PDF e riconosce i cedolini CED_ORD', script.includes('filename:pdf') && script.includes('CED_ORD'));
verifica('funzione di diagnosi', script.includes('function diagnosiBustaPaga()'));
verifica('recupero dello storico in installa', script.includes('function recuperaStoricoBuste()') && /installa\(\) \{[\s\S]*recuperaStoricoBuste\(\);/.test(script));
// La funzione copiata nello script funziona da sola (nessun riferimento esterno)
const inizio = script.indexOf('const leggiBustaPaga = (');
const copia = new Function(`${script.slice(inizio, script.indexOf('\n// --- fine lettore', inizio))}\nreturn leggiBustaPaga;`)();
const c = copia(colonne, '2026_11_D_CED_ORD_ROSSI_MARIO.pdf');
verifica('la copia nello script legge come l\'originale', c.ok && c.busta.netto === 2105.25 && c.busta.data_valuta === '2026-11-27' && c.busta.fondo?.tfr === 210.5);

console.log('Lato app');
const conti = [{ id: 'c1', nome: 'Conto deposito' }, { id: 'c2', nome: 'Conto Personale' }];
const categorie = [{ id: 'k1', nome: 'Spesa' }, { id: 'k2', nome: 'Stipendio', is_entrata: true }, { id: 'k3', nome: 'Altre entrate', is_entrata: true }];
const cfg = configStipendio({}, conti, categorie);
verifica('predefiniti: Conto Personale e categoria Stipendio', cfg.conto_id === 'c2' && cfg.categoria_id === 'k2');
const scelta = configStipendio({ stipendio: { conto_id: 'c1', categoria_id: 'k3' } }, conti, categorie);
verifica('la scelta dell\'utente prevale', scelta.conto_id === 'c1' && scelta.categoria_id === 'k3');
verifica('conto cancellato → ripiego sul predefinito', configStipendio({ stipendio: { conto_id: 'zzz' } }, conti, categorie).conto_id === 'c2');
const busta = b.busta;
const mov = movimentoStipendio(busta, cfg);
verifica('entrata positiva sul conto, alla data valuta', mov.importo === 4199.9 && mov.conto_id === 'c2' && mov.categoria_id === 'k2' && new Date(mov.data).getDate() === 20);
verifica('nota leggibile', mov.nota === 'Stipendio dicembre 2026 (con tredicesima) · busta paga', mov.nota);
verifica('senza conto niente movimento', movimentoStipendio(busta, { conto_id: '' }) === null);
verifica('nome del mese', nomeMeseBusta('2026-03') === 'marzo 2026');
const manuale = [{ id: 't1', importo: 4199.9, data: new Date(2026, 11, 19, 9).toISOString(), categoria_id: 'k2', nota: '' }];
verifica('stipendio inserito a mano riconosciuto', stipendioGiaPresente(busta, manuale, cfg)?.id === 't1');
verifica('importo diverso → non è lo stesso', !stipendioGiaPresente(busta, [{ ...manuale[0], importo: 3000 }], cfg));
verifica('mese diverso → non è lo stesso', !stipendioGiaPresente(busta, [{ ...manuale[0], data: new Date(2026, 9, 20).toISOString() }], cfg));
verifica('riconosciuto anche dalla nota', !!stipendioGiaPresente(busta, [{ ...manuale[0], categoria_id: null, nota: 'Stipendio dicembre' }], cfg));

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
