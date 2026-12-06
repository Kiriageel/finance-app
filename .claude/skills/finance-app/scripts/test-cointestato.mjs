// Conti cointestati e divisione del mutuo (src/utils/cointestato.js).
// Uso: node --import ./register.mjs test-cointestato.mjs file:///C:/Progetti/finance-app/src/utils
const base = process.argv[2];
const {
  leggiCointestati, quotaConto, saldoPersonale, transazioniPersonali, ricorrentiPersonali,
  notaVersamentoPartner, isVersamentoPartner, isEntrataPartner, riepilogoCointestato, calcolaDivisioneMutuo, simulaVersamentoCapitale, mensilitaCoperte, spostaMeseYM, CHIAVE_COINTESTATI
} = await import(`${base}/cointestato.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b, eps = 0.01) => Math.abs(a - b) < eps;

console.log('Impostazioni e quote');
localStorage.setItem(CHIAVE_COINTESTATI, JSON.stringify({ joint: { quota: 50, partner: ' Sara ' }, rotto: { quota: 0 }, pieno: { quota: 100 } }));
const coint = leggiCointestati();
verifica('scarta quote 0 e 100 (non sono cointestati)', Object.keys(coint).join() === 'joint', JSON.stringify(coint));
verifica('nome partner ripulito', coint.joint.partner === 'Sara');
localStorage.setItem(CHIAVE_COINTESTATI, '{non json');
verifica('JSON rovinato → nessun cointestato', Object.keys(leggiCointestati()).length === 0);
verifica('conto personale pesa 1', quotaConto('mio', coint) === 1);
verifica('conto cointestato pesa la quota', quotaConto('joint', coint) === 0.5);

const conti = [{ id: 'mio', saldo_iniziale: 1000 }, { id: 'joint', saldo_iniziale: 3349.98 }];
verifica('saldo personale = conti personali + quota del cointestato', vicino(saldoPersonale(conti, coint), 2674.99), saldoPersonale(conti, coint));
verifica('senza cointestati il saldo è la somma', saldoPersonale(conti, {}) === 4349.98);

const txs = [
  { id: 1, conto_id: 'mio', importo: -10, categoria_id: 'c' },
  { id: 2, conto_id: 'joint', importo: -100.35, categoria_id: 'c' }
];
verifica('senza cointestati stesso array (nessun ricalcolo)', transazioniPersonali(txs, {}) === txs);
const pers = transazioniPersonali(txs, coint);
verifica('transazioni del cointestato dimezzate', vicino(pers[1].importo, -50.175, 0.006) && pers[0] === txs[0], JSON.stringify(pers));
verifica('l\'originale non viene toccato', txs[1].importo === -100.35);
const conEntrate = transazioniPersonali([
  { id: 3, conto_id: 'joint', importo: 500, categoria_id: 'entrate', nota: 'Versamento Sara' },
  { id: 4, conto_id: 'joint', importo: 500, categoria_id: null, nota: 'Versamento di Sara' },
  { id: 5, conto_id: 'joint', importo: 500, categoria_id: null, nota: 'Giroconto' },
  { id: 6, conto_id: 'mio', importo: 2000, categoria_id: 'stipendio', nota: '' }
], coint);
verifica('versamenti del partner tolti dalle tue entrate', conEntrate.map(t => t.id).join() === '5,6', JSON.stringify(conEntrate));
verifica('isEntrataPartner: con categoria sì, giroconto no', isEntrataPartner({ importo: 500, categoria_id: 'x' }) && !isEntrataPartner({ importo: 500, categoria_id: null, nota: 'Giroconto' }));

const ric = ricorrentiPersonali([
  { conto_id: 'joint', importo: 567.5 },
  { conto_id: 'mio', conto_destinazione_id: 'joint', importo: 500 }
], coint);
verifica('ricorrente sul cointestato alla quota', ric[0].importo === 283.75);
verifica('giroconto verso il cointestato resta intero', ric[1].importo === 500);

console.log('Versamenti del partner');
const nota = notaVersamentoPartner('Sara');
verifica('nota del versamento', nota === 'Versamento di Sara');
verifica('riconosciuto senza categoria e positivo', isVersamentoPartner({ nota, importo: 500, categoria_id: null }));
verifica('non confuso con un versamento obiettivo', !isVersamentoPartner({ nota: 'Versamento: Vacanze', importo: 500, categoria_id: null }));
verifica('con categoria non è un versamento partner', !isVersamentoPartner({ nota, importo: 500, categoria_id: 'x' }));

console.log('Riepilogo conto cointestato');
const oggi = new Date(2026, 11, 6);
const mov = [];
// 6 mesi completi (giu–nov) + dicembre in corso
for (let m = 5; m <= 11; m++) {
  const d = `2026-${String(m + 1).padStart(2, '0')}-02T10:00:00.000Z`;
  mov.push({ conto_id: 'joint', data: d, importo: 500, categoria_id: null, nota: 'Giroconto' });
  // Il partner versa a volte come entrata con categoria (come nello storico reale), a volte dal pulsante
  mov.push(m % 2
    ? { conto_id: 'joint', data: d, importo: 500, categoria_id: 'entrate', nota: 'Versamento Sara' }
    : { conto_id: 'joint', data: d, importo: 500, categoria_id: null, nota: 'Versamento di Sara' });
  mov.push({ conto_id: 'joint', data: d, importo: -567.5, categoria_id: 'mutuo', nota: '' });
  mov.push({ conto_id: 'joint', data: d, importo: -150, categoria_id: 'bollette', nota: '' });
}
mov.push({ conto_id: 'joint', data: '2026-11-20T10:00:00.000Z', importo: 30, categoria_id: 'rimborsi', nota: '' });
mov.push({ conto_id: 'joint', data: '2026-11-21T10:00:00.000Z', importo: -200, categoria_id: null, nota: 'Versamento: Vacanze' });
mov.push({ conto_id: 'mio', data: '2026-11-21T10:00:00.000Z', importo: -999, categoria_id: 'bollette', nota: '' });
const r = riepilogoCointestato({ contoId: 'joint', transazioni: mov, oggi });
verifica('versato da me (tutto lo storico)', r.versatoMio === 3500, r.versatoMio);
verifica('versato dal partner: ogni entrata che non è un tuo giroconto', r.versatoPartner === 3530, r.versatoPartner);
verifica('versamenti del mese', r.versatoMioMese === 500 && r.versatoPartnerMese === 500);
verifica('uscite del mese', r.usciteMese === 717.5, r.usciteMese);
verifica('media uscite su 6 mesi completi (esclusi altri conti e obiettivi)', r.mediaUsciteMensili === 717.5, r.mediaUsciteMensili);
verifica('versamenti medi di entrambi', r.mediaVersamentiMensili === 1005, r.mediaVersamentiMensili);
verifica('copertura mensile', r.copertura === 287.5, r.copertura);
verifica('categorie ordinate per peso', r.categorie[0].categoria_id === 'mutuo' && vicino(r.categorie[0].quota, 79.09), JSON.stringify(r.categorie));
const nuovo = riepilogoCointestato({ contoId: 'joint', transazioni: mov.filter(t => t.data >= '2026-11'), oggi });
verifica('conto recente: media sui soli mesi con movimenti', nuovo.mesiConDati === 1 && nuovo.mediaUsciteMensili === 717.5, JSON.stringify(nuovo));

console.log('Divisione del mutuo (valori del foglio)');
const cfg = {
  quotaMia: 131451.428571428, quotaPartner: 73028.5714285714,
  rataMia: 284, rataPartner: 284, rataIntera: 567.5,
  dataPrimaRata: '2025-05-28', oggi
};
const d = calcolaDivisioneMutuo(cfg);
verifica('quote 9/14 e 5/14', vicino(d.percMia, 900 / 14) && vicino(d.percPartner, 500 / 14));
verifica('19 rate pagate (28/05/2025 → 28/11/2026)', d.ratePagate === 19, d.ratePagate);
verifica('pagato a testa 19 × 284', d.pagatoMio === 5396 && d.pagatoPartner === 5396);
verifica('residuo partner', vicino(d.residuoPartner, 67632.57), d.residuoPartner);
verifica('residuo mio', vicino(d.residuoMio, 126055.43), d.residuoMio);
verifica('rate residue partner (239)', d.rateResiduePartner === 239, d.rateResiduePartner);
verifica('rate residue mie (239 a metà + 103 intere)', d.rateResidueMie === 342, d.rateResidueMie);
verifica('il partner finisce prima', d.primaFinisce === 'partner');
verifica('fine partner nel 2046', d.finePartner?.getFullYear() === 2046, d.finePartner);
verifica('prossima rata a dicembre 2026', d.prossimaRata?.data.getMonth() === 11 && d.prossimaRata.mia === 284);

const conExtra = calcolaDivisioneMutuo({ ...cfg, extraPartner: 284 });
verifica('un versamento extra riduce il residuo', vicino(conExtra.residuoPartner, 67348.57) && conExtra.rateResiduePartner === 238, JSON.stringify([conExtra.residuoPartner, conExtra.rateResiduePartner]));
verifica('dati mancanti → null', calcolaDivisioneMutuo({ ...cfg, quotaPartner: 0 }) === null);
verifica('data non valida → null', calcolaDivisioneMutuo({ ...cfg, dataPrimaRata: 'boh' }) === null);
const prima = calcolaDivisioneMutuo({ ...cfg, oggi: new Date(2025, 0, 1) });
verifica('prima della prima rata: nulla pagato', prima.ratePagate === 0 && vicino(prima.residuoMio, 131451.43));
const finito = calcolaDivisioneMutuo({ ...cfg, oggi: new Date(2070, 0, 1) });
verifica('a mutuo finito: residui a zero', finito.residuoMio === 0 && finito.residuoPartner === 0 && !finito.prossimaRata);
verifica('totale pagato = totale da restituire', vicino(finito.pagatoMio + finito.pagatoPartner, 204480));

console.log('Versamento straordinario di capitale');
const baseMutuo = { ...cfg };
const v = simulaVersamentoCapitale({ base: baseMutuo, chiVersa: 'mia', importo: 50000, interessiRisparmiati: 20000, opzione: 'durata' });
verifica('rate già pagate invariate', v.dopo.ratePagate === 19 && v.dopo.pagatoMio === v.prima.pagatoMio && v.dopo.pagatoPartner === v.prima.pagatoPartner);
verifica('il mio residuo scende di capitale + interessi risparmiati', vicino(v.dopo.residuoMio, v.prima.residuoMio - 70000), v.dopo.residuoMio);
verifica('il residuo del partner non cambia', vicino(v.dopo.residuoPartner, v.prima.residuoPartner));
verifica('finito io, il partner paga la rata intera e chiude prima (219 rate)', v.dopo.rateResiduePartner === 219, v.dopo.rateResiduePartner);
verifica('finisco prima del partner', v.dopo.rateResidueMie === 198 && v.dopo.primaFinisce === 'mia', JSON.stringify([v.dopo.rateResidueMie, v.dopo.primaFinisce]));
verifica('il mio costo totale scende degli interessi risparmiati', vicino(v.costoTotale.dopo.mia, v.costoTotale.prima.mia - 20000) && vicino(v.costoTotale.dopo.partner, v.costoTotale.prima.partner));
verifica('nessuna eccedenza', v.eccedenza === 0);

const vr = simulaVersamentoCapitale({ base: baseMutuo, chiVersa: 'mia', importo: 50000, interessiRisparmiati: 15000, opzione: 'rata', rataNuova: 350 });
verifica('riduci rata: il partner paga la sua, io la differenza', vr.rateFuture.rataPartner === 284 && vr.rateFuture.rataMia === 66, JSON.stringify(vr.rateFuture));
verifica('riduci rata: prossima rata con i nuovi importi', vr.dopo.prossimaRata.mia === 66 && vr.dopo.prossimaRata.partner === 284);
verifica('riduci rata: passato invariato', vr.dopo.pagatoMio === vr.prima.pagatoMio);

const vp = simulaVersamentoCapitale({ base: baseMutuo, chiVersa: 'partner', importo: 30000, interessiRisparmiati: 10000 });
verifica('versa il partner: scende il suo residuo, non il mio', vicino(vp.dopo.residuoPartner, vp.prima.residuoPartner - 40000) && vicino(vp.dopo.residuoMio, vp.prima.residuoMio));

const ve = simulaVersamentoCapitale({ base: baseMutuo, chiVersa: 'mia', importo: 130000, interessiRisparmiati: 10000 });
verifica('versamento oltre la propria quota: eccedenza segnalata', vicino(ve.eccedenza, 140000 - ve.prima.residuoMio), ve.eccedenza);
verifica('l\'eccedenza riduce il residuo dell\'altro', ve.dopo.residuoMio === 0 && vicino(ve.dopo.residuoPartner, ve.prima.residuoPartner - ve.eccedenza));
const vz = simulaVersamentoCapitale({ base: baseMutuo, chiVersa: 'mia', importo: 50000, interessiRisparmiati: 15000, opzione: 'rata', rataNuova: 200 });
verifica('rata nuova sotto quella del partner: io a 0, il partner paga tutta la rata nuova', vz.rateFuture.rataMia === 0 && vz.rateFuture.rataPartner === 200 && vz.dopo.prossimaRata.mia === 0);
verifica('importo nullo → null', simulaVersamentoCapitale({ base: baseMutuo, importo: 0 }) === null);

console.log('Rate del mutuo già scadute (date.js)');
const { rateScaduteDalla } = await import(`${base}/date.js`);
verifica('6 dicembre 2026: 19 rate (quella del 28 dicembre non ancora)', rateScaduteDalla('2025-04-28', new Date(2026, 11, 6)) === 19);
verifica('28 dicembre 2026: 20 rate', rateScaduteDalla('2025-04-28', new Date(2026, 11, 28, 9)) === 20);
verifica('prima della prima rata: 0', rateScaduteDalla('2025-04-28', new Date(2025, 4, 27)) === 0);
verifica('stipula il 31: a fine febbraio la rata è scaduta', rateScaduteDalla('2025-01-31', new Date(2025, 1, 28, 9)) === 1);
verifica('stessi conti della divisione del mutuo', rateScaduteDalla('2025-04-28', oggi) === d.ratePagate);
verifica('data non valida: 0', rateScaduteDalla('boh') === 0);

console.log('Mensilità coperte dai versamenti');
const oggiM = new Date(2026, 11, 6);
const pari = mensilitaCoperte({ versato: 10000, mensile: 500, dalMese: '2025-05', oggi: oggiM });
verifica('20 mensilità da maggio 2025 = coperto fino a dicembre 2026, in pari', pari.mesiCoperti === 20 && pari.ultimoMese === '2026-12' && pari.anticipo === 0, JSON.stringify(pari));
const avanti = mensilitaCoperte({ versato: 10500, mensile: 500, dalMese: '2025-05', oggi: oggiM });
verifica('due versamenti a dicembre → coperto fino a gennaio, +1 mese', avanti.ultimoMese === '2027-01' && avanti.anticipo === 1);
const indietro = mensilitaCoperte({ versato: 9750, mensile: 500, dalMese: '2025-05', oggi: oggiM });
verifica('manca dicembre: fino a novembre, -1 mese e 250 € di resto', indietro.ultimoMese === '2026-11' && indietro.anticipo === -1 && indietro.resto === 250, JSON.stringify(indietro));
const niente = mensilitaCoperte({ versato: 0, mensile: 500, dalMese: '2026-12', oggi: oggiM });
verifica('nessun versamento: nessun mese coperto, -1', niente.ultimoMese === null && niente.anticipo === -1);
verifica('dati mancanti → null', mensilitaCoperte({ versato: 100, mensile: 0, dalMese: '2025-05' }) === null && mensilitaCoperte({ versato: 100, mensile: 500, dalMese: 'boh' }) === null);
verifica('sposta mese a cavallo d\'anno', spostaMeseYM('2026-12', 1) === '2027-01' && spostaMeseYM('2027-01', -1) === '2026-12');
localStorage.setItem(CHIAVE_COINTESTATI, JSON.stringify({ joint: { quota: 50, partner: 'Sara', mensile: '500', dalMese: '2025-05' }, j2: { quota: 50, dalMese: '05/2025' } }));
const lette = leggiCointestati();
verifica('impostazioni con quota mensile e primo mese', lette.joint.mensile === 500 && lette.joint.dalMese === '2025-05' && !('dalMese' in lette.j2), JSON.stringify(lette));
verifica('riepilogo: primo mese con versamenti', r.primoVersamento === '2026-06', r.primoVersamento);

console.log(`\n${ok} superati, ${ko} falliti`);
process.exit(ko ? 1 : 0);
