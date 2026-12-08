// Collezione: link di ricerca del prezzo e ordine di rivalutazione (src/utils/collezione.js).
// Uso: node --import ./register.mjs test-collezione.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const { giocoCardmarket, testoCardmarket, linkPrezzo, ultimaValutazione, ordinePerRivalutazione, serieValoreCollezione } = await import(`${base}/collezione.js`);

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

console.log('Serie del valore');
const oggi = new Date(2026, 3, 15); // 15 aprile 2026
const serie = serieValoreCollezione([
  { prezzo_acquisto: 100, valore_stimato: 180, data_acquisto: new Date(2026, 0, 10).toISOString(),
    storico_valori_fisici: [{ data: new Date(2026, 2, 5).toISOString(), valore: 150 }, { data: new Date(2026, 1, 20).toISOString(), valore: 120 }] },
  { prezzo_acquisto: 50, valore_stimato: 0, is_venduto: true, data_acquisto: new Date(2026, 1, 1).toISOString(),
    storico_valori_fisici: [{ data: new Date(2026, 2, 10).toISOString(), valore: 80 }] },
  { prezzo_acquisto: 999, valore_stimato: 999, data_acquisto: new Date(2027, 0, 1).toISOString() }
], oggi);
verifica('un punto per mese, da gennaio ad aprile', serie.map(p => p.mese).join() === '2026-01,2026-02,2026-03,2026-04', serie.map(p => p.mese).join());
verifica('gennaio: prezzo d\'acquisto', serie[0].valore === 100 && serie[0].speso === 100, JSON.stringify(serie[0]));
verifica('febbraio: storico non ordinato + oggetto nuovo', serie[1].valore === 170 && serie[1].speso === 150, JSON.stringify(serie[1]));
verifica('marzo: il venduto esce dalla serie', serie[2].valore === 150 && serie[2].speso === 100, JSON.stringify(serie[2]));
verifica('ultimo mese = valore stimato attuale', serie[3].valore === 180, JSON.stringify(serie[3]));
verifica('acquisti futuri ignorati, lista vuota → []', serieValoreCollezione([], oggi).length === 0);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
