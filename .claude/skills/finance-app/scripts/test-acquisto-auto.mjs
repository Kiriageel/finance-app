// "Me lo posso permettere?" (src/utils/acquisto.js) e costo dell'auto (src/utils/costoAuto.js).
const base = process.argv[2];
const { leggiEuro, valutaAcquisto, GIORNI_SERIE } = await import(`${base}/acquisto.js`);
const { acquistoAuto, calcolaCostoAuto, leggiConfigAuto } = await import(`${base}/costoAuto.js`);

let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, JSON.stringify(dettaglio)); }
}

console.log('Importi scritti a mano');
verifica('punto delle migliaia e virgola', leggiEuro('1.200') === 1200 && leggiEuro('1.200,50 €') === 1200.5 && leggiEuro('1200.5') === 1200.5 && leggiEuro('12.000') === 12000);
verifica('testo non valido', [leggiEuro('abc'), leggiEuro(''), leggiEuro('-5')].every(Number.isNaN));

console.log('Me lo posso permettere?');
// 3.000 € oggi, −20 al giorno, +1.200 ogni 30 giorni: cresce di 600 € al mese
const serie = Array.from({ length: GIORNI_SERIE + 1 }, (_, g) => 3000 - 20 * g + 1200 * Math.floor(g / 30));
const v = (importo, tra = 0, cuscinetto = 1000) => valutaAcquisto({ serie, importo, tra, cuscinetto });
verifica('sì: minimo il giorno prima dell\'accredito', v(500).esito === 'si' && v(500).giornoMinimo === 29 && v(500).minimo === 1920, v(500));
verifica('stretto: sotto il cuscinetto, con la prima data buona', v(2000).esito === 'stretto' && v(2000).quando > 0 && v(2000, v(2000).quando).esito === 'si' && v(2000, v(2000).quando - 1).esito !== 'si', v(2000));
verifica('no: saldo negativo', v(2900).esito === 'no');
verifica('troppo anche tra sei mesi', v(50000).quando === null);
verifica('spesa futura: conta solo dal suo giorno', v(500, 60).minimo > v(500).minimo && v(500, 60).giornoMinimo >= 60);
verifica('già sotto senza la spesa', v(10, 0, 5000).giaSotto);
verifica('importo assente → null', valutaAcquisto({ serie, importo: NaN }) === null);

console.log('Costo dell\'auto');
const oggi = new Date(2026, 11, 15);
let n = 0;
const tx = (data, importo, categoria_id, nota) => ({ id: ++n, data: `${data}T12:00:00.000Z`, importo: -importo, categoria_id, nota });
const categorie = [{ id: 'A', nome: 'Auto' }, { id: 'T', nome: 'Trasporti' }, { id: 'C', nome: 'Casa' }];
const compra = [tx('2026-08-10', 1000, 'A', 'Anticipo auto'), tx('2026-08-15', 9000, 'A', 'Acquisto auto')];
const spese = [
  tx('2026-08-12', 480, 'C', 'Assicurazione auto'), tx('2026-09-10', 100, 'T', 'Benzina'), tx('2026-10-10', 100, 'A', 'Carburante'),
  tx('2026-11-10', 200, 'A', 'Gomme'), tx('2026-10-11', 30, 'T', 'Treno'), tx('2026-07-01', 70, 'A', 'Benzina vecchia auto')
];
const a = acquistoAuto([...compra, ...spese], categorie);
verifica('anticipo e saldo sommati', a.prezzo === 10000 && a.data === '2026-08-15', a);
const c = calcolaCostoAuto({ transazioni: [...compra, ...spese], categorie, oggi });
const voce = (r, k) => r.voci.find(x => x.chiave === k)?.mese ?? 0;
verifica('acquisto e treno fuori dalle spese, benzina nei Trasporti dentro', Math.abs(voce(c, 'carburante') - 200 / c.mesi) < 0.02 && voce(c, 'altro') === 0, c);
verifica('assicurazione pagata una volta: divisa per 12', voce(c, 'annuali') === 40, c);
verifica('svalutazione stimata tra 1% e 1,4% al mese', voce(c, 'svalutazione') > 100 && voce(c, 'svalutazione') < 140 && !c.valoreNoto && c.pocoStorico, c);
verifica('spese prima dell\'acquisto escluse', c.totaleMese < 300, c);
const k = calcolaCostoAuto({ transazioni: [...compra, ...spese], categorie, config: { valore: 9600, km: 4000 }, oggi });
verifica('valore indicato e costo al km', Math.abs(voce(k, 'svalutazione') - 400 / k.mesi) < 0.02 && k.valoreNoto && Math.abs(k.alKm - (k.totaleMese * k.mesi) / 4000) < 0.01, k);
const anno2 = calcolaCostoAuto({ transazioni: [...compra, ...spese, tx('2027-08-12', 500, 'C', 'Assicurazione auto')], categorie, oggi: new Date(2027, 11, 15) });
verifica('dopo più di un anno: solo l\'ultima assicurazione', voce(anno2, 'annuali') === 41.67, anno2);
verifica('niente auto → null', calcolaCostoAuto({ transazioni: spese.slice(1, 2), categorie, oggi }) === null);
verifica('configurazione corrotta → vuota', Object.keys(leggiConfigAuto('{no')).length === 0 && Object.keys(leggiConfigAuto('[1]')).length === 0);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
