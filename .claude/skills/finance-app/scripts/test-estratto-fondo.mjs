// Estratto conto annuale del fondo pensione (src/utils/estrattoFondo.js) + rendita con coefficiente (prelieviFondo.js).
// Uso: node --import ./register.mjs test-estratto-fondo.mjs file:///C:/Progetti/finance-app
// Testo FINTO (persona, date e importi inventati) con la stessa struttura del prospetto COVIP letto da pdf.js.
const radice = process.argv[2];
const E = await import(`${radice}/src/utils/estrattoFondo.js`);
const F = await import(`${radice}/src/utils/fondoPensione.js`);
const P = await import(`${radice}/src/utils/prelieviFondo.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

const estratto2025 = `CASSA di PREVIDENZA dei Dipendenti
Prospetto delle prestazioni pensionistiche -
Fase di Accumulo 2025
Cognome e nome:  ROSSI MARIO  Numero di iscrizione:  12345
Luogo e data di nascita:  MILANO, 01/02/1990  Data di adesione a FONDO DI PROVA  01/03/2023
Residenza:  VIA FINTA 1  Data di adesione alla previdenza  01/03/2023
complementare:
Codice fiscale:  XXXXXX00X00X000X  Data prevista per il pensionamento di  01/02/2057
vecchiaia:
Quanto hai finora maturato nella tua posizione individuale
–  +  =
€ 9.000,00  € 0,00  € 600,00  € 9.600,00
Hai versato  Hai già richiesto  Risultato netto della  Posizione individuale al
gestione  31/12/2025
Quanto potresti ricevere quando andrai in pensione
€ 300.000,00  (posizione finale)
/€ 12.000,00 annui  (corrispondente valore della rata di rendita annua)
Posizione individuale al 31/12/2024  4.000,00
Sviluppo della posizione individuale  Dall’iscrizione  Nel corso del 2025
•  contributi lavoratore  2.000,00  1.000,00
•  contributi datore di lavoro  1.500,00  700,00
•  TFR  5.500,00  3.000,00
Hai versato  •  contributi aggiuntivi del datore di lavoro  0,00  0,00
•  premi di risultato  0,00  0,00
•  reintegri di anticipazioni  0,00  0,00
•  trasferimenti da altra forma pensionistica*  0,00  0,00
•  anticipazioni  0,00  0,00
Risultato netto della gestione  600,00  500,00
Posizione individuale al 31/12/2025  9.600,00
(valori in euro)  Posizione individuale a fine 31/12/2024  Posizione individuale a fine 31/12/2025
BILANCIATO  100,00%  80,000  50,000  4.000,00
CRESCITA  100,00%  240,000  40,000  9.600,00
TOTALE  100,00%  4.000,00  100,00%  9.600,00
Dettaglio delle operazioni effettuate nell'anno
CT  27/01/25  BILANCIATO  50,00  40,00  150,00  0,00  0,00  0,00  240,00  31/01  51,000  4,706
SI  28/02/25  CRESCITA  0,00  0,00  0,00  4.100,00  0,00  0,00  4.100,00  28/02  38,000  107,895
CT  26/03/25  CRESCITA  50,00  40,00  150,00  0,00  0,00  0,00  240,00  31/03  38,500  6,234
CT  20/12/25  CRESCITA  100,00  80,00  300,00  0,00  0,00  0,00  480,00  31/12  40,000  12,000
TOTALE  CRESCITA  1.000,00  700,00  3.000,00  4.100,00  0,00  0,00  8.800,00  240,000
Rendimenti netti medi annui
CRESCITA  No  8,00%  10,00%  7,00%  6,00%  5,00%
Benchmark  9,00%  11,00%  6,50%  5,50%  4,50%
`;

console.log('Lettura dell\'estratto');
const r = E.leggiEstrattoConto(estratto2025);
const e = r.estratto || {};
verifica('letto', r.ok, r.motivo);
verifica('anno e data', e.anno === 2025 && e.data === '2025-12-31');
verifica('riepilogo', e.versato === 9000 && e.richiesto === 0 && e.risultato === 600 && e.posizione === 9600);
verifica('date: adesione, pensionamento, nascita', e.adesione === '2023-03-01' && e.pensionamento === '2057-02-01' && e.nascita === '1990-02-01');
verifica('divisione dall\'iscrizione', e.divisione?.aderente === 2000 && e.divisione.azienda === 1500 && e.divisione.tfr === 5500, JSON.stringify(e.divisione));
verifica('risultato dell\'anno', e.risultatoAnno === 500);
verifica('comparto dell\'anno (non quello dell\'anno prima)', e.profilo === 'CRESCITA' && e.quote === 240 && e.valoreQuota === 40);
verifica('proiezione COVIP', e.covip?.posizioneFinale === 300000 && e.covip.renditaAnnua === 12000);
verifica('rendimenti del comparto', JSON.stringify(e.rendimentiComparti?.CRESCITA) === '{"anno":8,"a3":10,"a5":7,"a10":6,"a20":5}');
verifica('valore quota mensile', JSON.stringify(e.quoteMensili?.CRESCITA) === '[["2025-02-28",38],["2025-03-31",38.5],["2025-12-31",40]]', JSON.stringify(e.quoteMensili?.CRESCITA));
verifica('niente dati personali nel risultato (a parte la data di nascita)', !JSON.stringify(e).includes('ROSSI') && !JSON.stringify(e).includes('XXXXXX'));

console.log('Scarti (mai indovinare)');
verifica('non è un estratto', !E.leggiEstrattoConto('Busta paga di dicembre').ok);
verifica('riepilogo che non torna → scartato', !E.leggiEstrattoConto(estratto2025.replace('€ 600,00  € 9.600,00', '€ 600,00  € 9.900,00')).ok);
verifica('anno mancante → scartato', !E.leggiEstrattoConto(estratto2025.replace('Fase di Accumulo 2025', 'Fase di Accumulo')).ok);
const divRotta = E.leggiEstrattoConto(estratto2025.replace('•  TFR  5.500,00', '•  TFR  5.900,00'));
verifica('divisione che non somma → senza divisione ma valido', divRotta.ok && !divRotta.estratto.divisione);
const conTrasf = E.leggiEstrattoConto(estratto2025.replace('altra forma pensionistica*  0,00', 'altra forma pensionistica*  100,00').replace('•  TFR  5.500,00', '•  TFR  5.400,00'));
verifica('con trasferimenti: divisione omessa (non classificabile)', conTrasf.ok && !conTrasf.estratto.divisione);
const multi = E.leggiEstrattoConto(estratto2025
  .replace('CRESCITA  100,00%  240,000  40,000  9.600,00', 'CRESCITA  83,33%  200,000  40,000  8.000,00\nSICUREZ.  16,67%  1.600,000  1,000  1.600,00'));
verifica('più comparti: posizione per comparto, senza profilo unico', multi.ok && multi.estratto.comparti.length === 2 && !multi.estratto.profilo && multi.estratto.comparti[1].comparto === 'SICUREZZA');

console.log('Applicazione alla configurazione');
const base = F.normalizzaConfig({ iscrizione: '2023-01-15', fotografie: [{ data: '2026-11-30', controvalore: 14000, quote: 320, tfr: 8000, aderente: 2800, azienda: 2600 }] });
const conE = F.normalizzaConfig(E.applicaEstratto(base, e));
verifica('estratto salvato per anno', conE.estratti[2025]?.posizione === 9600);
verifica('fotografia di fine anno aggiunta', conE.fotografie.map(f => f.data).join() === '2025-12-31,2026-11-30' && conE.fotografie[0].tfr === 5500);
verifica('data di adesione corretta', conE.iscrizione === '2023-03-01');
verifica('nascita ed età pensione', conE.nascita === '1990-02-01' && conE.eta_pensione === 67);
verifica('profilo impostato', conE.profilo === 'Crescita');
const nascitaGiaData = E.applicaEstratto({ ...base, nascita: '1990-02-02' }, e);
verifica('nascita già inserita non sovrascritta', nascitaGiaData.nascita === '1990-02-02');
const reimport = E.applicaEstratto(conE, e);
verifica('reimportare non duplica', reimport.fotografie.length === 2 && Object.keys(reimport.estratti).length === 1);

console.log('Uso dei dati');
verifica('rendimenti del comparto attuale', E.rendimentiComparto(conE)?.a20 === 5 && E.rendimentiComparto(conE).comparto === 'CRESCITA');
verifica('coefficiente di rendita 4%', E.coefficienteRendita(conE) === 0.04);
verifica('coefficiente assurdo → null', E.coefficienteRendita({ estratti: { 2025: { anno: 2025, covip: { posizioneFinale: 1000, renditaAnnua: 900 } } } }) === null);
const st = E.storicoAnni(conE);
verifica('anno per anno', st.righe.length === 1 && st.righe[0].risultatoAnno === 500 && st.righe[0].rendimentoComparto === 8);
verifica('anno in corso dal valore quota: 40 → 43,75 = +9,4%', st.inCorso?.variazioneQuota === 9.4 && st.inCorso.valoreQuota === 43.75, JSON.stringify(st.inCorso));
const serie = E.serieValoreQuota(conE);
verifica('serie valore quota con l\'ultima fotografia', serie.length === 4 && serie[3][0] === '2026-11-30' && serie[3][1] === 43.75);
const s = F.statoFondo(conE, []);
verifica('periodo fra estratto e fotografia', s.periodo?.dal === '2025-12-31' && s.periodo.versato === 4400 && s.periodo.rendimento === 0, JSON.stringify(s.periodo));

console.log('Rendita con il coefficiente del fondo');
const rv = P.renditaMensile(120000, 9, 1, 20, 0.04);
verifica('vitalizia: 120.000 × 4% / 12 = 400 lordi, 364 netti', rv.lorda === 400 && rv.netta === 364 && rv.vitalizia && rv.durataAnni === null);
const pl = P.proiezioneLeggibile({ montante: 10000, imponibile: 9000 }, { nascita: '1990-06-01', iscrizione: '2020-01-01', oggi: '2026-06-01', rendimento: 0, versamentoAnnuo: 0, coefficienteRendita: 0.04 });
verifica('proiezione con rendita vitalizia', pl.pensione.renditaVitalizia && pl.pensione.renditaMensileNetta > 0);

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
