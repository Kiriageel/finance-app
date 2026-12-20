// Fondo pensione (src/utils/fondoPensione.js): posizione stimata, composizione, deducibilità, fotografie.
// Uso: node --import ./register.mjs test-fondo-pensione.mjs file:///C:/Progetti/finance-app
// Numeri INVENTATI (il repository è pubblico).
const radice = process.argv[2];
const F = await import(`${radice}/src/utils/fondoPensione.js`);

let ok = 0;
let ko = 0;
function verifica(nome, cond, dettaglio = '') {
  if (cond) { ok++; console.log('  ✓', nome); } else { ko++; console.log('  ✗', nome, dettaglio); }
}
const vicino = (a, b) => Math.abs(a - b) < 0.006;

console.log('Configurazione');
const vuota = F.normalizzaConfig(null);
verifica('predefiniti: 2% e 3%, IRPEF 35%', vuota.aliquote.aderente === 2 && vuota.aliquote.azienda === 3 && vuota.aliquota_irpef === 35);
verifica('senza fotografia nessuno stato', F.statoFondo(vuota, []) === null);
localStorage.setItem(F.CHIAVE_FONDO, '{rotto');
verifica('JSON rotto → predefiniti', F.leggiConfigFondo().fotografie.length === 0);
localStorage.removeItem(F.CHIAVE_FONDO);
const disordinata = F.normalizzaConfig({ fotografie: [{ data: '2026-06-30', controvalore: 1 }, { data: 'boh' }, { data: '2025-12-31', controvalore: 1 }] });
verifica('fotografie ordinate, date non valide scartate', disordinata.fotografie.map(f => f.data).join() === '2025-12-31,2026-06-30');

console.log('Divisione dei contributi');
const d = F.divisioneContributi(100, { aderente: 2, azienda: 3 });
verifica('2:3 → 40 / 60', d.aderente === 40 && d.azienda === 60);
const d2 = F.divisioneContributi(100.01, { aderente: 2, azienda: 3 });
verifica('la somma torna al centesimo', vicino(d2.aderente + d2.azienda, 100.01));
verifica('aliquote a zero → tutto all\'aderente', F.divisioneContributi(50, { aderente: 0, azienda: 0 }).aderente === 50);

console.log('Posizione stimata');
const config = F.normalizzaConfig({
  aliquote: { aderente: 2, azienda: 3 },
  fotografie: [
    { data: '2025-12-31', controvalore: 9000, quote: 250, tfr: 5000, aderente: 1700, azienda: 1800 },
    { data: '2026-11-30', controvalore: 11000, quote: 280, tfr: 5900, aderente: 2000, azienda: 2200 }
  ],
  dedotti: { importo: 1500, data: '2026-12-10' }
});
const versamenti = [
  { mese: '2026-11', tfr: 200, contributi: 150, deducibile: 150 }, // già nella fotografia
  { mese: '2026-12', tfr: 400, contributi: 300, deducibile: 300 },
  { mese: '2027-01', tfr: 200, contributi: 150, deducibile: 150 }
];
const s = F.statoFondo(config, versamenti);
verifica('usa l\'ultima fotografia', s.fotografia.data === '2026-11-30');
verifica('versato ufficiale 10.100', s.versatoUfficiale === 10100);
verifica('rendimento 900 (+8,9%)', s.rendimento === 900 && s.rendimentoPerc === 8.9, `${s.rendimento} ${s.rendimentoPerc}`);
verifica('valore quota', vicino(s.valoreQuota, 39.2857));
verifica('solo i mesi dopo la fotografia', s.mesiNuovi.map(v => v.mese).join() === '2026-12,2027-01');
verifica('nuovi versamenti: TFR 600, tuoi 180, azienda 270', s.nuovi.tfr === 600 && s.nuovi.aderente === 180 && s.nuovi.azienda === 270 && s.nuovi.totale === 1050);
verifica('stima = 11.000 + 1.050', s.stima.valore === 12050);
verifica('composizione della stima', s.stima.tfr === 6500 && s.stima.aderente === 2180 && s.stima.azienda === 2470 && s.stima.rendimento === 900);
verifica('periodo fra le due fotografie', s.periodo.versato === 1600 && s.periodo.rendimento === 400, JSON.stringify(s.periodo));
const negativo = F.statoFondo(F.normalizzaConfig({ fotografie: [{ data: '2026-03-31', controvalore: 9000, tfr: 6000, aderente: 2000, azienda: 2000 }] }), []);
verifica('rendimento negativo', negativo.rendimento === -1000 && negativo.rendimentoPerc === -10 && negativo.valoreQuota === null);

console.log('Deducibilità');
verifica('limite 2025 e 2026', F.limiteDeducibile(2025) === 5164.57 && F.limiteDeducibile(2026) === 5300);
const ded26 = F.deducibilitaAnno(config, versamenti, 2026);
verifica('dedotti 2026: valore del sito (dicembre già incluso)', ded26.dedotti === 1500 && ded26.daSito && ded26.daCedolini === 0, JSON.stringify(ded26));
verifica('residuo e percentuale', ded26.residuo === 3800 && ded26.perc === 28.3);
verifica('risparmio stimato al 35%', ded26.risparmioStimato === 525);
const ded27 = F.deducibilitaAnno(config, versamenti, 2027);
verifica('anno nuovo: solo cedolini', ded27.dedotti === 150 && !ded27.daSito);
const senzaDed = F.deducibilitaAnno(F.normalizzaConfig({}), [{ mese: '2026-05', tfr: 1, contributi: 80 }], 2026);
verifica('deducibile mancante → si usano i contributi', senzaDed.dedotti === 80);
const oltre = F.deducibilitaAnno(F.normalizzaConfig({ dedotti: { importo: 5600, data: '2026-12-01' } }), [], 2026);
verifica('oltre il limite: segnalato, risparmio sul limite', oltre.oltreLimite === 300 && oltre.perc === 100 && oltre.risparmioStimato === 1855);

console.log('Effetto del contributo');
const e = F.effettoContributo(config);
verifica('100 tuoi → 150 azienda, 35 di IRPEF', e.azienda === 150 && e.risparmio === 35 && e.costoNetto === 65 && e.totaleNelFondo === 250);
verifica('aliquota aderente zero → null', F.effettoContributo(F.normalizzaConfig({ aliquote: { aderente: 0, azienda: 3 } })) === null);

console.log('Fotografie inserite a mano');
const v = F.validaFotografia({ data: '2026-11-30', controvalore: 11000.004, quote: 280.1234, tfr: 5900, aderente: 2000, azienda: 2200 });
verifica('valida e arrotondata', v.ok && v.fotografia.controvalore === 11000 && v.fotografia.quote === 280.123);
verifica('data mancante', !F.validaFotografia({ controvalore: 10 }).ok);
verifica('controvalore zero', !F.validaFotografia({ data: '2026-11-30', controvalore: 0, tfr: 0, aderente: 0, azienda: 0 }).ok);
verifica('importo negativo', !F.validaFotografia({ data: '2026-11-30', controvalore: 100, tfr: -1, aderente: 0, azienda: 0 }).ok);
verifica('errore di battitura (zero in più)', !F.validaFotografia({ data: '2026-11-30', controvalore: 110000, tfr: 5900, aderente: 2000, azienda: 2200 }).ok);
verifica('quote facoltative', F.validaFotografia({ data: '2026-11-30', controvalore: 100, tfr: 50, aderente: 20, azienda: 20 }).fotografia.quote === null);
const conNuova = F.aggiungiFotografia(config, { data: '2026-11-30', controvalore: 11111, tfr: 5900, aderente: 2000, azienda: 2200 });
verifica('stessa data → sostituita', conNuova.fotografie.length === 2 && conNuova.fotografie[1].controvalore === 11111);
const conTerza = F.aggiungiFotografia(config, { data: '2026-06-30', controvalore: 10000, tfr: 5500, aderente: 1900, azienda: 2000 });
verifica('data intermedia → in ordine', conTerza.fotografie.map(f => f.data).join() === '2025-12-31,2026-06-30,2026-11-30');

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
