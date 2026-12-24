// Colori di categorie e conti (src/utils/aspetto.js): scurisci, sfondoTenue, mappaColoriConti.
// Uso: node --import ./register.mjs test-aspetto.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { scurisci, sfondoTenue, mappaColoriConti, PALETTE } = await import(`${base}/aspetto.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

verifica('scurisci dimezza i canali', scurisci('#80C0FF', 0.5) === '#406080', scurisci('#80C0FF', 0.5));
verifica('scurisci con fattore 1 non cambia il colore', scurisci('#6aa2ff', 1).toLowerCase() === '#6aa2ff');
verifica('scurisci con fattore 0 dà il nero', scurisci('#ffffff', 0) === '#000000');
verifica('fattore fuori scala limitato a 0–1', scurisci('#102030', 2) === '#102030' && scurisci('#102030', -1) === '#000000');
verifica('colore non valido restituito com\'è', scurisci('blu', 0.5) === 'blu' && scurisci(undefined, 0.5) === undefined);
verifica('il risultato è sempre un esadecimale a 6 cifre', PALETTE.every(c => /^#[0-9a-f]{6}$/.test(scurisci(c, 0.84))));
verifica('sfondoTenue in rgba', sfondoTenue('#ff0000', 0.2) === 'rgba(255,0,0,0.2)');
const mappa = mappaColoriConti([{ id: 'a' }, { id: 'b' }], { b: '#123456' });
verifica('colore scelto dall\'utente prima di quello per ordine', mappa.a === PALETTE[0] && mappa.b === '#123456');

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
