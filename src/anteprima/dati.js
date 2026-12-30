// Dati finti dell'anteprima: plausibili, deterministici (stesso seme → stesse cifre) e sempre relativi
// a oggi, così il righello, il mese e le scadenze mostrano qualcosa di realistico in qualunque giorno.
// Solo nomi e cifre inventati: il repository è pubblico.

function generatore(seme) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const id = (p, n) => `00000000-0000-4000-${p}-${String(n).padStart(12, '0')}`;

export function creaDatiAnteprima(oggi = new Date()) {
  const r = generatore(20261224);
  const tra = (min, max) => Math.round((min + r() * (max - min)) * 100) / 100;

  const conti = [
    { id: id('a000', 1), nome: 'Conto Personale', saldo_iniziale: 4820.35 },
    { id: id('a000', 2), nome: 'Conto Deposito', saldo_iniziale: 12000 },
    { id: id('a000', 3), nome: 'Carta prepagata', saldo_iniziale: 146.2 },
    { id: id('a000', 4), nome: 'Contanti', saldo_iniziale: 85 }
  ];
  const [personale, deposito, carta] = conti;

  const cat = (n, nome, isEntrata = false) => ({ id: id('c000', n), nome, is_entrata: isEntrata, icona: null, colore_hex: null });
  const categorie = [
    cat(1, 'Stipendio', true), cat(2, 'Rimborsi', true),
    cat(10, 'Spesa'), cat(11, 'Ristoranti'), cat(12, 'Trasporti'), cat(13, 'Casa'), cat(14, 'Bollette'),
    cat(15, 'Svago'), cat(16, 'Salute'), cat(17, 'Abbonamenti'), cat(18, 'Mutuo'), cat(19, 'Investimenti'), cat(20, 'Regali')
  ];
  const C = Object.fromEntries(categorie.map(c => [c.nome, c.id]));

  // Movimenti: 13 mesi fino a oggi
  const transazioni = [];
  let n = 0;
  const aggiungi = (d, importo, categoria, nota, conto = personale.id) => {
    if (d > oggi) return;
    transazioni.push({ id: id('t000', ++n), data: `${iso(d)}T10:00:00.000Z`, importo, nota, tags: [], conto_id: conto, categoria_id: categoria });
  };
  for (let m = 12; m >= 0; m--) {
    const y = oggi.getFullYear(), mm = oggi.getMonth() - m;
    const giorno = g => new Date(y, mm, g);
    const giorniMese = new Date(y, mm + 1, 0).getDate();
    aggiungi(giorno(27), 2180, C.Stipendio, 'Stipendio');
    if (m === 12 - 11 || m === 12 - 5) aggiungi(giorno(15), 2180, C.Stipendio, 'Tredicesima');
    aggiungi(giorno(5), -620, C.Mutuo, 'Addebito automatico: ' + 'Rata mutuo');
    aggiungi(giorno(10), -300, C.Investimenti, 'Addebito automatico: ' + 'PAC VWCE');
    aggiungi(giorno(3), -13.99, C.Abbonamenti, 'Addebito automatico: ' + 'Netflix');
    aggiungi(giorno(8), -10.99, C.Abbonamenti, 'Addebito automatico: Spotify', carta.id);
    aggiungi(giorno(14), m > 4 ? -2.99 : -3.99, C.Abbonamenti, 'iCloud'); // a mano: non è tra le automazioni
    aggiungi(giorno(12), -45, C.Svago, 'Addebito automatico: ' + 'Palestra');
    aggiungi(giorno(18), -tra(55, 140), C.Bollette, 'Luce e gas');
    for (let g = 2; g <= giorniMese; g += 3 + Math.floor(r() * 3)) aggiungi(giorno(g), -tra(18, 95), C.Spesa, r() < 0.5 ? 'Esselunga' : 'Mercato');
    for (let k = 0; k < 3; k++) aggiungi(giorno(1 + Math.floor(r() * giorniMese)), -tra(22, 70), C.Ristoranti, ['Pizzeria', 'Sushi', 'Trattoria'][k]);
    for (let k = 0; k < 4; k++) aggiungi(giorno(1 + Math.floor(r() * giorniMese)), -tra(8, 48), C.Trasporti, r() < 0.5 ? 'Benzina' : 'Treno', carta.id);
    if (r() < 0.6) aggiungi(giorno(1 + Math.floor(r() * giorniMese)), -tra(25, 180), C.Casa, 'Casa');
    if (r() < 0.4) aggiungi(giorno(1 + Math.floor(r() * giorniMese)), -tra(20, 90), C.Salute, 'Farmacia');
    if (r() < 0.3) aggiungi(giorno(1 + Math.floor(r() * giorniMese)), tra(20, 120), C.Rimborsi, 'Rimborso');
  }
  // Auto comprata cinque mesi fa: serve al costo dell'auto (Analisi → Riepilogo)
  aggiungi(new Date(oggi.getFullYear(), oggi.getMonth() - 5, 8), -4800, C.Trasporti, 'Acquisto auto');
  aggiungi(new Date(oggi.getFullYear(), oggi.getMonth() - 5, 8), -420, C.Trasporti, 'Assicurazione auto');
  // Spese insolite: un doppio addebito e un importo fuori dal solito
  const fa = g => new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - g);
  aggiungi(fa(1), -64.3, C.Ristoranti, 'Osteria');
  aggiungi(fa(1), -64.3, C.Ristoranti, 'Osteria');
  aggiungi(fa(4), -138, C.Trasporti, 'Benzina', carta.id);
  // Giroconto del mese: due righe senza categoria
  const g1 = new Date(oggi.getFullYear(), oggi.getMonth(), Math.max(1, oggi.getDate() - 2));
  transazioni.push({ id: id('t000', ++n), data: `${iso(g1)}T09:00:00.000Z`, importo: -200, nota: 'Giroconto', tags: [], conto_id: personale.id, categoria_id: null });
  transazioni.push({ id: id('t000', ++n), data: `${iso(g1)}T09:00:00.000Z`, importo: 200, nota: 'Giroconto', tags: [], conto_id: deposito.id, categoria_id: null });
  transazioni.sort((a, b) => (a.data < b.data ? 1 : -1));

  // ETF: 18 lotti mensili da 300 € a prezzi crescenti, 2 ETF
  const prezziLive = { 'VWCE.MI': 131.42, 'EIMI.MI': 33.18 };
  const valuteLive = { 'VWCE.MI': 'EUR', 'EIMI.MI': 'EUR' };
  const lotti = (etfId, simbolo, importo, base, crescita) => Array.from({ length: 18 }, (_, i) => {
    const d = new Date(oggi.getFullYear(), oggi.getMonth() - 17 + i, 10);
    const prezzo = Math.round(base * (1 + crescita * i + (r() - 0.5) * 0.05) * 100) / 100;
    return { id: id('e100', i + 1 + (simbolo === 'EIMI.MI' ? 100 : 0)), etf_id: etfId, data: iso(d), importo_investito: importo, prezzo_eseguito: prezzo, quantita_comprata: Math.round((importo / prezzo) * 10000) / 10000 };
  }).filter(l => new Date(l.data) <= oggi);
  const invFinanziari = [
    { id: id('e000', 1), simbolo: 'VWCE.MI', nome: 'Vanguard FTSE All-World', movimenti_etf: lotti(id('e000', 1), 'VWCE.MI', 250, 108, 0.011) },
    { id: id('e000', 2), simbolo: 'EIMI.MI', nome: 'iShares Core MSCI EM IMI', movimenti_etf: lotti(id('e000', 2), 'EIMI.MI', 50, 30, 0.005) }
  ];

  const categorieInv = [{ id: id('f100', 1), nome: 'Carte collezionabili' }, { id: id('f100', 2), nome: 'LEGO' }];
  const invFisici = [
    { id: id('f000', 1), nome: 'Charizard Base Set PSA 8', categoria: 'Carte collezionabili', prezzo_acquisto: 420, valore_stimato: 610, data_acquisto: '2025-03-14', is_venduto: false,
      storico_valori_fisici: [{ id: id('f200', 1), data: '2025-09-01', valore: 540 }, { id: id('f200', 2), data: '2026-06-01', valore: 610 }] },
    { id: id('f000', 2), nome: 'LEGO 10294 Titanic', categoria: 'LEGO', prezzo_acquisto: 629.99, valore_stimato: 720, data_acquisto: '2024-11-29', is_venduto: false, storico_valori_fisici: [] }
  ];

  const obiettivi = [
    { id: id('b000', 1), nome: 'Viaggio in Giappone', importo_target: 4000, importo_attuale: 2350 },
    { id: id('b000', 2), nome: 'Fondo emergenza', importo_target: 10000, importo_attuale: 7200 },
    { id: id('b000', 3), nome: 'Auto nuova', importo_target: 15000, importo_attuale: 3100 }
  ];

  const prossimo = (giorno, mesiAvanti = 0) => {
    let d = new Date(oggi.getFullYear(), oggi.getMonth() + mesiAvanti, giorno);
    if (d < new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate())) d = new Date(oggi.getFullYear(), oggi.getMonth() + 1 + mesiAvanti, giorno);
    return iso(d);
  };
  const ric = (k, nome, importo, frequenza, giorno, categoria, extra = {}) => ({
    id: id('d000', k), nome, importo, frequenza, data_prossima_scadenza: prossimo(giorno), conto_id: personale.id,
    categoria_id: categoria, conto_destinazione_id: null, etf_collegato_id: null, obiettivo_collegato_id: null, ...extra
  });
  const speseRicorrenti = [
    ric(1, 'Rata mutuo', 620, 'Mensile', 5, C.Mutuo),
    ric(2, 'PAC VWCE', 250, 'Mensile', 10, C.Investimenti, { etf_collegato_id: id('e000', 1) }),
    ric(3, 'PAC EIMI', 50, 'Mensile', 10, C.Investimenti, { etf_collegato_id: id('e000', 2) }),
    ric(4, 'Netflix', 13.99, 'Mensile', 3, C.Abbonamenti),
    ric(5, 'Spotify', 10.99, 'Mensile', 8, C.Abbonamenti, { conto_id: carta.id }),
    ric(6, 'Palestra', 45, 'Mensile', 12, C.Svago),
    ric(7, 'Assicurazione auto', 480, 'Annuale', Math.min(28, oggi.getDate() + 9), C.Trasporti),
    ric(8, 'Risparmio sul deposito', 200, 'Mensile', 28, null, { conto_destinazione_id: deposito.id })
  ];

  const scadBolletta = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + 6);
  const bollette = [
    { id: id('g000', 1), fornitore: 'Energia Verde', fornitura: 'luce', numero: 'F-2026-118', data_emissione: iso(new Date(oggi.getFullYear(), oggi.getMonth(), Math.max(1, oggi.getDate() - 8))),
      importo: 74.6, scadenza: iso(scadBolletta), domiciliata: true, pagata_il: null }
  ];

  return { conti, categorie, transazioni, invFinanziari, prezziLive, valuteLive, categorieInv, invFisici, obiettivi, speseRicorrenti, bollette, bustePaga: [] };
}

/** Preferenze finte (localStorage in memoria): budget, stipendio, fotografie del patrimonio. */
export function preferenzeAnteprima(dati, patrimonio, oggi = new Date()) {
  const C = Object.fromEntries(dati.categorie.map(c => [c.nome, c.id]));
  const fotografie = {};
  for (let i = 11; i >= 1; i--) {
    const d = new Date(oggi.getFullYear(), oggi.getMonth() - i + 1, 0);
    fotografie[`${d.getFullYear()}-${pad(d.getMonth() + 1)}`] = Math.round((patrimonio - i * 410 + Math.sin(i) * 300) * 100) / 100;
  }
  const treMesiFa = new Date(oggi.getFullYear(), oggi.getMonth() - 3, 1);
  const dal = `${treMesiFa.getFullYear()}-${pad(treMesiFa.getMonth() + 1)}`;
  return {
    finance_app_budget_riporto: JSON.stringify({ [C.Ristoranti]: { dal, limiti: { [dal]: 150 } }, [C.Svago]: { dal, limiti: { [dal]: 60 } } }),
    finance_app_monthly_salary: '2180',
    finance_app_budget_categorie: JSON.stringify({ [C.Spesa]: 450, [C.Ristoranti]: 150, [C.Trasporti]: 120, [C.Svago]: 100 }),
    finance_app_ultimo_backup: new Date(oggi.getFullYear(), oggi.getMonth(), 1).toISOString(),
    finance_app_storico_patrimonio: JSON.stringify(fotografie),
    finance_app_obiettivi_date: JSON.stringify({ [dati.obiettivi[0].id]: `${oggi.getFullYear() + 1}-09-15` }),
    finance_app_interessi: JSON.stringify({
      [dati.conti[1].id]: { attivo: true, tipo: 'fisso', tasso: 2.5, ritenuta: true, categoria_id: C.Rimborsi, dalMese: `${oggi.getFullYear()}-${pad(oggi.getMonth() + 1)}` }
    })
  };
}
