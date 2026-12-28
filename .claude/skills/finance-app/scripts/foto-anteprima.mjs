// Fotografa ogni scheda dell'anteprima (dati finti) a larghezza iPhone, iPad e PC: controllo visivo dopo
// modifiche grafiche, senza login e senza toccare i dati veri. Uso dalla radice: npm run anteprima:foto
//   [-- --schede home,conti] [--misure iphone,pc] [--nascosto]
// Avvia da solo il server di sviluppo di Vite e Chrome/Edge headless (protocollo DevTools, nessuna
// dipendenza da installare). Foto in anteprima-foto/<scheda>-<misura>.png (cartella ignorata da git);
// segnala gli errori della console e le schede finite nell'ErrorBoundary (codice di uscita 1).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const arg = nome => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : null; };
// scheda oppure scheda:vista (sotto-vista: analisi:budget, conti:mutuo, portafoglio:1 = ETF…)
const TUTTE = 'home,conti,conti:scadenze,conti:mutuo,analisi,analisi:cashflow,analisi:patrimonio,analisi:budget,analisi:503020,analisi:abbonamenti,analisi:riepilogo,portafoglio,portafoglio:1,portafoglio:2,portafoglio:3,altro,altro:backup,altro:sync,altro:pin,altro:riconcilia,altro:notifiche,altro:gemini,altro:orario,altro:categorie,altro:automazioni,altro:interessi';
const SCHEDE = (arg('schede') || TUTTE).split(',');
const MISURE = { iphone: { w: 390, h: 844, mobile: true, scala: 2 }, ipad: { w: 820, h: 1180, mobile: true, scala: 2 }, pc: { w: 1440, h: 900, mobile: false, scala: 1 } };
const scelte = (arg('misure') || 'iphone,ipad,pc').split(',').filter(m => MISURE[m]);
const nascosto = process.argv.includes('--nascosto');
const uscita = path.join(radice, 'anteprima-foto');
mkdirSync(uscita, { recursive: true });

const BROWSER = [
  process.env.BROWSER_ANTEPRIMA,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].filter(Boolean).find(p => existsSync(p));
if (!BROWSER) { console.error('✗ Chrome o Edge non trovati (imposta BROWSER_ANTEPRIMA)'); process.exit(1); }

// 1. Server di sviluppo di Vite
const { createServer } = await import('vite');
const server = await createServer({ root: radice, logLevel: 'error', server: { port: 5199, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, '');

// 2. Browser headless con porta DevTools
const profilo = mkdtempSync(path.join(tmpdir(), 'anteprima-'));
const browser = spawn(BROWSER, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profilo}`, '--no-first-run', '--hide-scrollbars', '--mute-audio',
  ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), // sessioni cloud: si gira come root
  'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsBrowser = await new Promise((ok, ko) => {
  let testo = '';
  const t = setTimeout(() => ko(new Error('il browser non risponde')), 20000);
  browser.stderr.on('data', d => { testo += d; const m = testo.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); ok(m[1]); } });
});

function collega(url) {
  const ws = new WebSocket(url);
  let n = 0;
  const attese = new Map();
  const ascoltatori = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && attese.has(m.id)) { const { ok, ko } = attese.get(m.id); attese.delete(m.id); m.error ? ko(new Error(m.error.message)) : ok(m.result); }
    else ascoltatori.forEach(fn => fn(m));
  };
  const pronto = new Promise(ok => { ws.onopen = ok; });
  return {
    pronto,
    invia: (method, params = {}, sessionId) => new Promise((ok, ko) => { const id = ++n; attese.set(id, { ok, ko }); ws.send(JSON.stringify({ id, method, params, sessionId })); }),
    ascolta: fn => ascoltatori.push(fn),
    chiudi: () => ws.close()
  };
}

const cdp = collega(wsBrowser);
await cdp.pronto;
const attendi = ms => new Promise(r => setTimeout(r, ms));
let problemi = 0;

try {
  for (const voce of SCHEDE) {
    const [scheda, vista] = voce.split(':');
    const etichetta = vista ? `${scheda}-${vista}` : scheda;
    for (const nome of scelte) {
      const m = MISURE[nome];
      const { targetId } = await cdp.invia('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.invia('Target.attachToTarget', { targetId, flatten: true });
      const s = (metodo, p) => cdp.invia(metodo, p, sessionId);
      const errori = [];
      cdp.ascolta(msg => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Runtime.exceptionThrown') errori.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errori.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
      });
      await s('Runtime.enable');
      await s('Page.enable');
      await s('Emulation.setDeviceMetricsOverride', { width: m.w, height: m.h, deviceScaleFactor: m.scala, mobile: m.mobile });
      if (m.mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
      await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await s('Page.navigate', { url: `${base}/anteprima.html?tab=${scheda}${vista ? `&vista=${vista}` : ''}&foto=1${nascosto ? '&nascosto=1' : ''}` });
      // Attesa: caricamento dei moduli di Vite, componenti lazy e grafici
      let stabile = 0, altezzaPrima = 0;
      for (let i = 0; i < 40 && stabile < 3; i++) {
        await attendi(300);
        const { result } = await s('Runtime.evaluate', { expression: 'document.readyState === "complete" ? document.documentElement.scrollHeight : 0', returnByValue: true });
        stabile = result.value > 0 && result.value === altezzaPrima ? stabile + 1 : 0;
        altezzaPrima = result.value;
      }
      await attendi(400);
      const { result: rotta } = await s('Runtime.evaluate', { expression: '!!document.body.innerText.match(/Qualcosa è andato storto|Si è verificato un errore/i)', returnByValue: true });
      const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      const file = path.join(uscita, `${etichetta}-${nome}${nascosto ? '-nascosto' : ''}.png`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      const avvisi = [...new Set(errori.filter(Boolean))];
      if (rotta.value) avvisi.unshift('la scheda è finita nell\'ErrorBoundary');
      problemi += avvisi.length ? 1 : 0;
      console.log(`${avvisi.length ? '✗' : '✓'} ${etichetta} · ${nome} (${m.w}px) → ${path.relative(radice, file)}`);
      avvisi.slice(0, 5).forEach(a => console.log(`    ${String(a).split('\n')[0].slice(0, 200)}`));
      await cdp.invia('Target.closeTarget', { targetId });
    }
  }
} finally {
  cdp.chiudi();
  browser.kill();
  await server.close();
  await attendi(300);
  try { rmSync(profilo, { recursive: true, force: true }); } catch { /* il browser può tenere aperto qualche file per un attimo */ }
}
console.log(problemi ? `\n${problemi} foto con errori` : `\n✓ Foto in ${path.relative(radice, uscita)}/`);
process.exit(problemi ? 1 : 0);
