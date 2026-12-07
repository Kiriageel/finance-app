// Collezione: link di ricerca del prezzo e ordine di rivalutazione (src/utils/collezione.js).
// Uso: node --import ./register.mjs test-collezione.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { giocoCardmarket, testoCardmarket, linkPrezzo, ultimaValutazione, ordinePerRivalutazione } = await import(`${base}/collezione.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}

console.log('Gioco riconosciuto');
verifica('Pokémon con accento', giocoCardmarket('Carte Pokémon') === 'Pokemon');
verifica('One Piece dalla categoria', giocoCardmarket('One Piece TCG', 'Luffy') === 'OnePiece');
verifica('Yu-Gi-Oh! con trattini', giocoCardmarket(null, 'Yu-Gi-Oh! Drago Bianco') === 'YuGiOh');
verifica('Dragon Ball', giocoCardmarket('Dragon Ball Fusion World') === 'DragonBallSuper');
verifica('sconosciuto → null', giocoCardmarket('Monete', 'Lira 1946') === null);

console.log('Testo di ricerca');
verifica('toglie lingua e condizione', testoCardmarket('Charizard ex 201/165 JAP NM') === 'Charizard ex 201/165', testoCardmarket('Charizard ex 201/165 JAP NM'));
verifica('toglie sigillato e gioco', testoCardmarket('Pokémon Booster Box Evoluzioni Prismatiche ITA sigillato') === 'Booster Box Evoluzioni Prismatiche');
verifica('non tocca le parole interne', testoCardmarket('Dark Magician Girl') === 'Dark Magician Girl');

console.log('Link');
const l = linkPrezzo({ nome: 'Charizard ex 201/165 JAP', categoria: 'Pokemon' });
verifica('Cardmarket con gioco e ricerca ripulita', l.cardmarket === 'https://www.cardmarket.com/it/Pokemon/Products/Search?searchString=Charizard%20ex%20201%2F165', l.cardmarket);
verifica('eBay: solo vendite concluse, nome completo', l.ebay.includes('LH_Sold=1') && l.ebay.includes('_nkw=Charizard%20ex%20201%2F165%20JAP'), l.ebay);
const m = linkPrezzo({ nome: 'Lira 1946', categoria: 'Monete' });
verifica('gioco sconosciuto: niente Cardmarket, sì Google', m.cardmarket === null && m.google.includes('Lira%201946'));
verifica('senza nome → null', linkPrezzo({ nome: '  ' }) === null);

console.log('Ordine di rivalutazione');
const items = [
  { id: 'a', valore_stimato: 10, data_acquisto: '2024-01-01', storico_valori_fisici: [{ data: '2026-11-01' }] },
  { id: 'b', valore_stimato: 50, data_acquisto: '2024-03-01', storico_valori_fisici: [] },
  { id: 'c', valore_stimato: 500, data_acquisto: '2024-03-01', storico_valori_fisici: [] },
  { id: 'd', valore_stimato: 5, data_acquisto: '2023-06-01', storico_valori_fisici: [{ data: '2025-01-01' }] }
];
verifica('ultima valutazione = storico più recente', ultimaValutazione(items[0]) === new Date('2026-11-01').getTime());
verifica('senza storico = data di acquisto', ultimaValutazione(items[1]) === new Date('2024-03-01').getTime());
const ordine = ordinePerRivalutazione(items).map(i => i.id).join('');
verifica('prima i più vecchi, a parità i più preziosi', ordine === 'cbda', ordine);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
