// Mutuo: interessi per anno, detrazione 730, confronto PAC/rimborso anticipato (src/utils/mutuo.js).
// Uso: node --import ./register.mjs test-mutuo.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { interessiPerAnno, stimaDetrazione730, confrontoMutuoPac, valoreAttualeRate } = await import(`${base}/mutuo.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b, eps = 0.01) => Math.abs(a - b) < eps;
const rataEsatta = (c, tan, mesi) => { const i = tan / 1200; return c * i / (1 - Math.pow(1 + i, -mesi)); };

console.log('Interessi per anno solare');
const r100 = Math.round(rataEsatta(100000, 3, 240) * 100) / 100;
const cfg = { capitaleIniziale: '100000', tan: '3', rataAttuale: String(r100), durataAnni: '20', dataStipula: '2025-04-28' };
const anni = interessiPerAnno(cfg);
verifica('primo anno: 8 rate (da maggio a dicembre)', anni[2025]?.rate === 8, JSON.stringify(anni[2025]));
verifica('anno pieno: 12 rate', anni[2026]?.rate === 12);
const capitaleTot = Object.values(anni).reduce((t, v) => t + v.capitale, 0);
verifica('la somma del capitale restituisce il prestito', vicino(capitaleTot, 100000, 2), capitaleTot);
const rateTot = Object.values(anni).reduce((t, v) => t + v.rate, 0);
verifica('240 rate in tutto', rateTot === 240, rateTot);
verifica('interessi decrescenti negli anni', anni[2026].interessi > anni[2027].interessi && anni[2027].interessi > anni[2040].interessi);
verifica('dati incompleti → nessun anno', Object.keys(interessiPerAnno({ capitaleIniziale: '0', tan: '3', rataAttuale: '500', dataStipula: '2025-01-01' })).length === 0);
verifica('rata che non copre gli interessi → nessun anno', Object.keys(interessiPerAnno({ ...cfg, rataAttuale: '200' })).length === 0);

console.log('Detrazione 730');
const d = stimaDetrazione730({ config: cfg, anno: 2026, quota: 100 });
verifica('sotto il tetto: 19% degli interessi', vicino(d.detrazione, Math.round(anni[2026].interessi * 0.19 * 100) / 100), JSON.stringify(d));
verifica('dichiarazione l\'anno dopo', d.annoDichiarazione === 2027);
const d50 = stimaDetrazione730({ config: cfg, anno: 2026, quota: 50 });
verifica('intestato al 50%: metà detrazione', vicino(d50.detrazione, d.detrazione / 2, 0.02), `${d50.detrazione} vs ${d.detrazione}`);
const grande = { ...cfg, capitaleIniziale: '200000', rataAttuale: String(Math.round(rataEsatta(200000, 3, 240) * 100) / 100) };
const dG = stimaDetrazione730({ config: grande, anno: 2026, quota: 100 });
verifica('oltre 4.000 € di interessi: detrazione massima 760 €', dG.oltreTetto && dG.detrazione === 760, JSON.stringify(dG));
const dG50 = stimaDetrazione730({ config: grande, anno: 2026, quota: 50 });
verifica('tetto diviso tra gli intestatari: 380 € al 50%', dG50.detrazione === 380, dG50.detrazione);
verifica('anno fuori dal piano → null', stimaDetrazione730({ config: cfg, anno: 2060 }) === null);

console.log('Valore attuale delle rate');
verifica('rate esatte → capitale', vicino(valoreAttualeRate({ rata: rataEsatta(100000, 3, 240), mesi: 240, tan: 3 }), 100000, 0.02));
verifica('tasso zero → somma delle rate', valoreAttualeRate({ rata: 100, mesi: 12, tan: 0 }) === 1200);

console.log('Confronto PAC / rimborso anticipato');
const base2 = { debito: 100000, rata: rataEsatta(100000, 3, 240), tan: 3, mesi: 240, pac: 300 };
const zero = confrontoMutuoPac({ ...base2, rendimento: 0 });
verifica('ETF allo 0%: conviene il mutuo', zero.conviene === 'mutuo' && zero.differenza < 0, JSON.stringify(zero));
const alto = confrontoMutuoPac({ ...base2, rendimento: 10 });
verifica('ETF al 10%: conviene il PAC', alto.conviene === 'pac' && alto.differenza > 0);
verifica('mettendo il PAC sul mutuo finisce prima', zero.mesiAnticipo > 24, zero.mesiAnticipo);
verifica('…e si risparmiano interessi', zero.interessiRisparmiati > 5000, zero.interessiRisparmiati);
verifica('nello scenario PAC il mutuo finisce all\'ultima rata', zero.pac.meseFine === 240, zero.pac.meseFine);
verifica('stesso esborso nei due scenari (senza detrazione)', vicino(zero.pac.versato + zero.pac.interessi + 100000, zero.mutuo.versato + zero.mutuo.interessi + 100000, 1));
const p = alto.pareggio;
verifica('pareggio sopra il TAN (le plusvalenze pagano il 26%)', p > 3 && p < 3 / 0.74 + 0.5, p);
const sotto = confrontoMutuoPac({ ...base2, rendimento: p - 0.05 }).differenza;
const sopra = confrontoMutuoPac({ ...base2, rendimento: p + 0.05 }).differenza;
verifica('il pareggio separa "conviene il mutuo" da "conviene il PAC"', sotto < 0 && sopra > 0, `${sotto} / ${sopra}`);
const conDetr = confrontoMutuoPac({ ...base2, rendimento: 5, detrazione: { attiva: true, quota: 100 } });
verifica('con la detrazione il mutuo "costa" meno: pareggio più basso', conDetr.pareggio < p, `${conDetr.pareggio} vs ${p}`);
const meta = confrontoMutuoPac({ ...base2, rendimento: 5, detrazione: { attiva: true, quota: 50 } });
verifica('mutuo intero intestato al 50%: metà delle detrazioni', vicino(meta.pac.detrazioni, conDetr.pac.detrazioni / 2, 1), `${meta.pac.detrazioni} vs ${conDetr.pac.detrazioni}`);
const parte = confrontoMutuoPac({ ...base2, rendimento: 5, detrazione: { attiva: true, quota: 50, sullaParte: true } });
verifica('mutuo diviso: interessi della tua parte tutti tuoi, ma entro metà tetto', parte.pac.detrazioni > meta.pac.detrazioni && parte.pac.detrazioni < conDetr.pac.detrazioni, `${parte.pac.detrazioni}`);
const piccola = confrontoMutuoPac({ ...base2, debito: 40000, rata: rataEsatta(40000, 3, 240), rendimento: 5, detrazione: { attiva: true, quota: 50, sullaParte: true } });
const piccola100 = confrontoMutuoPac({ ...base2, debito: 40000, rata: rataEsatta(40000, 3, 240), rendimento: 5, detrazione: { attiva: true, quota: 100 } });
verifica('mutuo diviso sotto il tetto: detrai tutti gli interessi della tua parte', vicino(piccola.pac.detrazioni, piccola100.pac.detrazioni, 1));
verifica('detrazioni maggiori se non si anticipa', conDetr.pac.detrazioni > conDetr.mutuo.detrazioni);
verifica('dati non validi → null', confrontoMutuoPac({ ...base2, pac: 0, rendimento: 5 }) === null
  && confrontoMutuoPac({ ...base2, rata: 200, rendimento: 5 }) === null);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
