// Fondo pensione, prelievi (src/utils/prelieviFondo.js): aliquote, date chiave, proiezione, scenari.
// Uso: node --import ./register.mjs test-prelievi-fondo.mjs file:///C:/Progetti/finance-app
// Date e importi INVENTATI (il repository è pubblico).
const radice = process.argv[2];
const P = await import(`${radice}/src/utils/prelieviFondo.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b, t = 0.01) => Math.abs(a - b) <= t;

console.log('Aliquota sulle prestazioni');
verifica('fino a 15 anni: 15%', P.aliquotaPrestazione(0) === 15 && P.aliquotaPrestazione(15) === 15);
verifica('16 anni: 14,7%', P.aliquotaPrestazione(16) === 14.7);
verifica('25 anni: 12%', P.aliquotaPrestazione(25) === 12);
verifica('35 anni: 9%', P.aliquotaPrestazione(35) === 9);
verifica('oltre 35: resta 9%', P.aliquotaPrestazione(44) === 9);

console.log('Anni compiuti');
verifica('giorno prima dell\'anniversario', P.anniCompiuti('2020-05-10', '2028-05-09') === 7);
verifica('anniversario', P.anniCompiuti('2020-05-10', '2028-05-10') === 8);
verifica('date invertite → 0', P.anniCompiuti('2028-01-01', '2020-01-01') === 0);

console.log('Date chiave');
const t = P.tappeFondo({ nascita: '1990-03-15', iscrizione: '2020-02-01' });
verifica('anticipi dopo 8 anni', t.anticipi === '2028-02-01');
verifica('riduzione dal 16° anno', t.inizioRiduzione === '2036-02-01');
verifica('aliquota minima dopo 35 anni', t.aliquotaMinima === '2055-02-01');
verifica('pensione a 67 anni', t.pensione === '2057-03-15');
verifica('RITA 5 anni prima', t.rita === '2052-03-15');
verifica('37 anni alla pensione → 9%', t.anniAllaPensione === 37 && t.aliquotaAllaPensione === 9 && t.requisitoPensione);
verifica('29 febbraio', P.tappeFondo({ nascita: '1992-02-29', iscrizione: '2020-02-29' }).anticipi === '2028-02-29' && P.tappeFondo({ nascita: '1992-02-29', iscrizione: '2020-02-29' }).pensione === '2059-02-28');
verifica('dati mancanti → null', P.tappeFondo({ nascita: '', iscrizione: '2020-01-01' }) === null);

console.log('Proiezione');
const zero = P.proiezione({ montante: 1000, imponibile: 900, anni: 0 });
verifica('zero anni → invariato', zero.montante === 1000 && zero.imponibile === 900);
const soloRend = P.proiezione({ montante: 1000, imponibile: 900, rendimento: 10, anni: 2 });
verifica('solo rendimento: 1000 → 1210, imponibile invariato', soloRend.montante === 1210 && soloRend.imponibile === 900);
const soloVers = P.proiezione({ montante: 0, imponibile: 0, versamentoAnnuo: 1200, anni: 3 });
verifica('solo versamenti senza rendimento', soloVers.montante === 3600 && soloVers.imponibile === 3600);
const mezzo = P.proiezione({ montante: 1000, imponibile: 1000, versamentoAnnuo: 1200, anni: 0.5 });
verifica('mezzo anno', mezzo.montante === 1600 && mezzo.imponibile === 1600);

console.log('Prelievo');
const p = P.prelievo({ montante: 12000, imponibile: 10000 }, 100, 23);
verifica('tasse solo sulla parte tassabile', p.lordo === 12000 && p.tasse === 2300 && p.netto === 9700);
const p30 = P.prelievo({ montante: 12000, imponibile: 10000 }, 30, 23);
verifica('30% in proporzione', p30.lordo === 3600 && p30.tasse === 690 && p30.netto === 2910);
verifica('montante zero', P.prelievo({ montante: 0, imponibile: 0 }, 50, 15).netto === 0);

console.log('Scenari');
const s = P.scenariPrelievo({ montante: 12000, imponibile: 10000 }, {
  nascita: '1990-03-15', iscrizione: '2020-02-01', oggi: '2026-06-01', rendimento: 0, versamentoAnnuo: 1000
});
const sc = Object.fromEntries(s.scenari.map(x => [x.id, x]));
verifica('6 anni di iscrizione, aliquota 15%', s.anniOggi === 6 && s.aliquotaOggi === 15);
verifica('riscatto oggi al 23%', sc.riscatto.data === '2026-06-01' && sc.riscatto.netto === 9700);
verifica('sanitario oggi al 15% sul 75%', sc.sanitario.lordo === 9000 && sc.sanitario.aliquota === 15);
verifica('anticipi dal 2028 con il montante proiettato', sc.altro.data === '2028-02-01' && vicino(sc.altro.montante, 12000 + 1000 * (Date.UTC(2028, 1, 1) - Date.UTC(2026, 5, 1)) / (365.25 * 86400000), 0.02));
verifica('pensione: aliquota 9%, 50% in capitale', sc.pensione.aliquota === 9 && vicino(sc.pensione.lordo, sc.pensione.montante / 2));
verifica('netto totale alla pensione', sc.pensione.nettoTotale > sc.pensione.netto);
verifica('tabella aliquote: da 15% a 9%', s.aliquote[0].aliquota === 15 && s.aliquote[s.aliquote.length - 1].aliquota === 9 && s.aliquote.some(x => x.aliquota === 14.7));
verifica('netto su 10.000 al 9%', s.aliquote[s.aliquote.length - 1].nettoSu10000 === 9100);
const giaPassati = P.scenariPrelievo({ montante: 5000, imponibile: 5000 }, { nascita: '1970-01-01', iscrizione: '2010-01-01', oggi: '2026-06-01', rendimento: 0, versamentoAnnuo: 0 });
verifica('anticipi già maturati → oggi', giaPassati.scenari.find(x => x.id === 'casa').data === '2026-06-01');
verifica('senza posizione → null', P.scenariPrelievo({ montante: 0, imponibile: 0 }, { nascita: '1990-01-01', iscrizione: '2020-01-01', oggi: '2026-01-01' }) === null);

console.log('Versamento annuo dai cedolini');
const v = Array.from({ length: 8 }, (_, i) => ({ mese: `2026-${String(i + 1).padStart(2, '0')}`, tfr: 200, contributi: 100 }));
verifica('8 mesi → riportati a 12', P.versamentoAnnuoDaCedolini(v) === 3600);
verifica('meno di 6 mesi → null', P.versamentoAnnuoDaCedolini(v.slice(0, 5)) === null);

console.log('Proiezione leggibile');
verifica('rendimento storico: 1000 su 10.000 versati in 2 anni → 10%/anno', P.rendimentoStorico({ iscrizione: '2024-01-01', dataFotografia: '2026-01-01', versato: 10000, rendimento: 1000 }) === 10);
verifica('meno di un anno → null', P.rendimentoStorico({ iscrizione: '2026-01-01', dataFotografia: '2026-06-01', versato: 1000, rendimento: 10 }) === null);
verifica('valori assurdi limitati', P.rendimentoStorico({ iscrizione: '2024-01-01', dataFotografia: '2026-01-01', versato: 100, rendimento: 5000 }) === 15);
verifica('euro di oggi: 2% per 10 anni', vicino(P.inEuroDiOggi(12190, 10), 10000, 1));
const rm = P.renditaMensile(24000, 9, 0.5);
verifica('rendita: 24.000 in 20 anni → 100 €/mese, tasse 9% su metà', rm.lorda === 100 && rm.netta === 95.5);
const pl = P.proiezioneLeggibile({ montante: 10000, imponibile: 9000 }, { nascita: '1990-06-01', iscrizione: '2020-01-01', oggi: '2026-06-01', rendimento: 0, versamentoAnnuo: 1000 });
verifica('righe a 5, 10, 20 anni', pl.righe.map(r => r.anni).join() === '5,10,20' && pl.righe[0].data === '2031-06-01');
verifica('a 10 anni senza rendimento: 20.000, versato 19.000', pl.righe[1].valore === 20000 && pl.righe[1].versato === 19000 && pl.righe[1].rendimento === 1000);
verifica('netto riscatto al 23% sulla parte tassabile', pl.righe[1].nettoRiscatto === 20000 - 19000 * 0.23);
verifica('pensione 2057: capitale 50% al 9%, rendita sul resto', pl.pensione.data === '2057-06-01' && pl.pensione.aliquota === 9 && vicino(pl.pensione.capitaleLordo, pl.pensione.valore / 2) && pl.pensione.renditaMensileNetta > 0);
verifica('rendita tutta > rendita sulla metà', vicino(pl.pensione.renditaSoloMensileNetta, pl.pensione.renditaMensileNetta * 2, 0.02));
verifica('euro di oggi più bassi', pl.pensione.valoreOggi < pl.pensione.valore);
const vicinaPensione = P.proiezioneLeggibile({ montante: 10000, imponibile: 9000 }, { nascita: '1960-06-01', iscrizione: '2010-01-01', oggi: '2026-06-01', rendimento: 0, versamentoAnnuo: 0 });
verifica('orizzonti oltre la pensione esclusi', vicinaPensione.righe.length === 0);

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
