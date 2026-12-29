// Previsione del saldo (src/utils/previsione.js).
const base = process.argv[2];
const { stipendioAbituale, stipendiPrevisti, spesaQuotidiana, versamentiPartner, interessiPrevisti, prevediSaldo } = await import(`${base}/previsione.js`);

let ok = 0, ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, typeof dettaglio === 'string' ? dettaglio : JSON.stringify(dettaglio)); }
}
const oggi = new Date(2026, 10, 10, 9);
const iso = (a, m, g) => new Date(a, m - 1, g, 12).toISOString();
const st = (m, g, importo = 2000) => ({ categoria_id: 'S', conto_id: 'A', importo, data: iso(2026, m, g) });

console.log('Stipendio');
const storico = [st(7, 27), st(8, 27), st(9, 26), st(10, 27), st(7, 15, 1900), { ...st(10, 3, 80) }];
const s = stipendioAbituale({ transazioni: storico, categoriaId: 'S', oggi });
verifica('importo mediano, giorno e conto', s.importo === 2000 && s.giorno === 27 && s.conto_id === 'A', s);
verifica('nessuno stipendio recente → null', stipendioAbituale({ transazioni: [st(6, 27)], categoriaId: 'S', oggi }) === null);
verifica('senza categoria → null', stipendioAbituale({ transazioni: storico, categoriaId: '', oggi }) === null);
verifica('30 giorni: uno, tra 17', JSON.stringify(stipendiPrevisti({ stipendio: s, oggi, giorni: 30 }).map(e => e.tra)) === '[17]', stipendiPrevisti({ stipendio: s, oggi }));
verifica('60 giorni: due', stipendiPrevisti({ stipendio: s, oggi, giorni: 60 }).length === 2);
const sNov = stipendioAbituale({ transazioni: [...storico, st(11, 25)], categoriaId: 'S', oggi: new Date(2026, 10, 26) });
verifica('già arrivato in anticipo: non si ripete', stipendiPrevisti({ stipendio: sNov, oggi: new Date(2026, 10, 26), giorni: 20 }).length === 0);
verifica('in ritardo di 2 giorni: domani', stipendiPrevisti({ stipendio: s, oggi: new Date(2026, 10, 29), giorni: 20 })[0]?.tra === 1);
verifica('in ritardo di 8 giorni: non promesso', stipendiPrevisti({ stipendio: s, oggi: new Date(2026, 11, 5), giorni: 15 }).length === 0);
const conBusta = stipendiPrevisti({ stipendio: s, buste: [{ data_valuta: '2026-11-25', netto: 2150 }], oggi });
verifica('busta paga: importo e data esatti', conBusta.length === 1 && conBusta[0].tra === 15 && conBusta[0].importo === 2150, conBusta);

console.log('Spese quotidiane');
const spese = [];
for (let k = 0; k < 90; k++) spese.push({ categoria_id: 'X', conto_id: 'A', importo: -10, data: new Date(2026, 10, 10 - k, 12).toISOString(), nota: 'Bar' });
verifica('10 € al giorno', spesaQuotidiana({ transazioni: spese, oggi }) === 10, spesaQuotidiana({ transazioni: spese, oggi }));
const extra = [
  { categoria_id: 'X', conto_id: 'A', importo: -900, data: iso(2026, 11, 2), nota: 'Divano' },
  { categoria_id: 'X', conto_id: 'A', importo: -600, data: iso(2026, 11, 5), nota: 'Addebito automatico: Mutuo' },
  { categoria_id: 'X', conto_id: 'A', importo: -80, data: iso(2026, 9, 5), nota: 'Bolletta Luce' },
  { categoria_id: null, conto_id: 'A', importo: -500, data: iso(2026, 9, 5), nota: 'Giroconto' }
];
verifica('un mese anomalo, automazioni, bollette e giroconti non contano', spesaQuotidiana({ transazioni: [...spese, ...extra], oggi }) === 10, spesaQuotidiana({ transazioni: [...spese, ...extra], oggi }));
verifica('altro conto → 0', spesaQuotidiana({ transazioni: spese, contoId: 'B', oggi }) === 0);
verifica('storico sotto 30 giorni → 0', spesaQuotidiana({ transazioni: spese.slice(0, 20), oggi }) === 0);
const partner = [0, 30, 60].map(k => ({ categoria_id: 'V', conto_id: 'A', importo: 150, data: new Date(2026, 10, 10 - k, 12).toISOString() }));
const conPartner = { transazioni: [...spese, ...partner], cointestati: { A: { quota: 50 } }, oggi };
verifica('cointestato: versamenti del partner a parte, spese intere', versamentiPartner(conPartner) === 5 && spesaQuotidiana(conPartner) === spesaQuotidiana({ transazioni: spese, oggi }));
const generoso = partner.map(t => ({ ...t, importo: 900 }));
verifica('versamenti oltre le spese: l\'eccedenza resta (30 al giorno)', versamentiPartner({ ...conPartner, transazioni: generoso }) === 30
  && prevediSaldo({ conti: [{ id: 'A', saldo_iniziale: 100 }], oggi, giorni: 30, spesaGiornaliera: 10, partnerGiornaliero: 30 }).saldoFinale === 700);
verifica('conto non cointestato: nessun versamento', versamentiPartner({ ...conPartner, cointestati: {} }) === 0);

console.log('Interessi');
const config = { A: { attivo: true, tipo: 'fisso', tasso: 3, ritenuta: false } };
const int = interessiPrevisti({ config, conti: [{ id: 'A', saldo_iniziale: 12000 }], oggi, giorni: 60 });
verifica('primo dicembre e primo gennaio', int.map(e => e.tra).join() === '21,52' && Math.abs(int[0].importo - 30) < 0.01, int);
verifica('senza tasso o cointestato → niente', interessiPrevisti({ config: { A: { attivo: true, tipo: 'bce' } }, conti: [{ id: 'A', saldo_iniziale: 1 }], oggi }).length === 0
  && interessiPrevisti({ config, conti: [{ id: 'A', saldo_iniziale: 12000 }], cointestati: { A: {} }, oggi }).length === 0);

console.log('Previsione');
const conti = [{ id: 'A', saldo_iniziale: 1000 }, { id: 'B', saldo_iniziale: 500 }];
const ricorrenti = [
  { importo: 700, conto_id: 'A', frequenza: 'Mensile', data_prossima_scadenza: '2026-11-15' },
  { importo: 200, conto_id: 'A', conto_destinazione_id: 'B', frequenza: 'Mensile', data_prossima_scadenza: '2026-11-20' }
];
const comune = {
  conti, ricorrenti, oggi, giorni: 30, contoBollette: 'A', spesaGiornaliera: 10,
  piani: [{ nome: 'Condominio', conto_id: 'A', rate: [{ data: '2026-11-18', importo: 100, pagata: null }, { data: '2026-11-19', importo: null, pagata: null }, { data: '2026-11-12', importo: 50, pagata: { data: '2026-11-12', importo: 50 } }] }],
  bollette: [{ scadenza: '2026-11-16', importo: 60 }, { scadenza: '2026-11-12', importo: 99, pagata_il: '2026-11-12' }],
  stipendi: [{ tra: 17, importo: 2000, conto_id: 'A' }], interessi: [{ tra: 21, importo: 3, conto_id: 'B' }]
};
const t = prevediSaldo({ ...comune, contoId: 'tutti' });
verifica('tutti: saldo finale', t.saldoFinale === 1500 - 700 - 100 - 60 + 2000 + 3 - 300, t);
verifica('tutti: il giroconto si annulla', !t.voci.some(v => v.chiave === 'giroconti'));
verifica('serie di giorni+1 valori, da oggi', t.serie.length === 31 && t.serie[0] === 1500);
verifica('minimo il giorno prima dello stipendio', t.giornoMinimo === 16 && t.saldoMinimo === 1500 - 700 - 100 - 60 - 160, t);
verifica('rata senza importo segnalata', t.daDefinire === 1);
verifica('le voci spiegano la differenza', Math.abs(t.voci.reduce((x, v) => x + v.totale, 0) - t.deltaNetto) < 0.01, t.voci);
const a = prevediSaldo({ ...comune, contoId: 'A' });
verifica('conto A: scoperto prima dello stipendio', a.rischioScoperto && a.saldoMinimo === 1000 - 700 - 60 - 100 - 200 - 160, a);
const b = prevediSaldo({ ...comune, contoId: 'B', spesaGiornaliera: 0 });
verifica('conto B: giroconto in entrata e interessi', b.saldoFinale === 703, b);
verifica('scadenza saltata: conta da oggi e poi il mese dopo', prevediSaldo({ conti, contoId: 'A', oggi, giorni: 30, ricorrenti: [{ importo: 10, conto_id: 'A', frequenza: 'Mensile', data_prossima_scadenza: '2026-11-08' }] }).saldoFinale === 980);
verifica('annuale lontana: ignorata', prevediSaldo({ conti, oggi, ricorrenti: [{ importo: 10, conto_id: 'A', frequenza: 'Annuale', data_prossima_scadenza: '2027-06-01' }] }).saldoFinale === 1500);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
