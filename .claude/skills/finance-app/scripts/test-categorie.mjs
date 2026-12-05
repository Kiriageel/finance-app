// Suggeritore di categorie che impara dallo storico (src/utils/categorizer.js).
// Uso: node --import ./register.mjs test-categorie.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { creaSuggeritore, normalizzaDescrizione } = await import(`${base}/categorizer.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

const categorie = [
  { id: 'spesa', nome: 'Spesa', is_entrata: false },
  { id: 'casa', nome: 'Casa', is_entrata: false },
  { id: 'svago', nome: 'Svago', is_entrata: false },
  { id: 'trasporti', nome: 'Trasporti', is_entrata: false },
  { id: 'stip', nome: 'Stipendio', is_entrata: true }
];
const oggi = Date.parse('2026-12-01');
const giorni = n => new Date(oggi - n * 86400000).toISOString().slice(0, 10);
const tx = (nota, categoria_id, eta = 10) => ({ nota, categoria_id, data: giorni(eta), importo: -10 });
const storico = [
  tx('PAGAMENTO POS ESSELUNGA MILANO 12/03 CARTA 1234', 'spesa'),
  tx('Esselunga', 'spesa', 30),
  tx('Esselunga', 'spesa', 60),
  tx('Brico Milano', 'casa'),
  tx('Cinema Milano', 'svago'),
  tx('Netflix', 'svago', 400),      // vecchia scelta…
  tx('Netflix', 'casa', 5),         // …sostituita da una recente
  tx('Netflix', 'casa', 35),
  tx('Giroconto', null),            // senza categoria: ignorata
  { nota: 'Stipendio ACME', categoria_id: 'stip', data: giorni(20), importo: 2000 }
];
const s = creaSuggeritore(storico, categorie, oggi);

console.log('normalizzazione');
verifica('toglie valuta e accenti', normalizzaDescrizione('[12.00 USD] Caffè Città!') === 'caffe citta');

console.log('storico');
verifica('esercente già visto', s('Esselunga')?.categoria.id === 'spesa');
verifica('descrizione bancaria con rumore', s('PAG. POS ESSELUNGA VIA ROMA 9876')?.categoria.id === 'spesa');
verifica('parola a metà mentre si scrive', s('essel')?.categoria.id === 'spesa');
verifica('le scelte recenti contano di più', s('Netflix')?.categoria.id === 'casa');
verifica('parola ambigua (città) da sola non basta', s('Milano') === null, JSON.stringify(s('Milano')));
verifica('segno rispettato: un\'entrata non va su una spesa', s('Esselunga', { entrata: true }) === null);
verifica('entrata riconosciuta', s('Stipendio ACME dicembre', { entrata: true })?.categoria.id === 'stip');

console.log('ripiego sulle regole');
const r = s('Trenitalia Frecciarossa');
verifica('regola fissa quando lo storico non sa', r?.categoria.id === 'trasporti' && r.origine === 'regole', JSON.stringify(r));
verifica('nessun suggerimento per testo vuoto', s('  ') === null);

console.log(`\n${ok} ok, ${ko} falliti`);
if (ko) process.exit(1);
