// Esegue tutti i test dei moduli (senza browser). Uso dalla radice del progetto: npm test
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const cartella = path.dirname(fileURLToPath(import.meta.url));
const radice = path.resolve(cartella, '../../../..');
const url = p => pathToFileURL(path.join(radice, p)).href;

const TEST = [
  ['test-utils.mjs', url('src/utils')],
  ['test-ai.mjs', url('src/utils/aiAdvisor.js')],
  ['test-notifiche-report.mjs', url('.')],
  ['test-budget-backup.mjs', url('src/utils')],
  ['test-budget-riporto.mjs', url('src/utils')],
  ['test-categorie.mjs', url('src/utils')],
  ['test-registro-errori.mjs', url('src/utils')],
  ['test-ripristino.mjs', url('src/utils')],
  ['test-cointestato.mjs', url('src/utils')],
  ['test-mutuo.mjs', url('src/utils')],
  ['test-collezione.mjs', url('src/utils')],
  ['test-etf.mjs', url('src/utils')],
  ['test-automazioni.mjs', url('src/utils')],
  ['test-scadenze-irregolari.mjs', url('src/utils')],
  ['test-bollette.mjs', url('.')],
  ['test-proposta-budget.mjs', url('src/utils')],
  ['test-busta-paga.mjs', url('.')],
  ['test-fondo-pensione.mjs', url('.')],
  ['test-prelievi-fondo.mjs', url('.')],
  ['test-estratto-fondo.mjs', url('.')],
  ['test-indipendenza.mjs', url('.')],
  ['test-aspetto.mjs', url('src/utils')],
  ['test-cruscotto.mjs', url('src/utils')],
  ['test-settimana.mjs', url('.')],
  ['test-quote.mjs', url('.')],
  ['test-interessi.mjs', url('src/utils')],
  ['test-previsione.mjs', url('src/utils')],
  ['test-acquisto-auto.mjs', url('src/utils')],
  ['test-obiettivi-auto.mjs', url('src/utils')],
  ['test-abbonamenti.mjs', url('src/utils')],
  ['test-spese-insolite.mjs', url('src/utils')],
  ['test-report-annuale.mjs', url('src/utils')]
];

let falliti = 0;
for (const [file, arg] of TEST) {
  console.log(`\n▶ ${file}`);
  const r = spawnSync(process.execPath, ['--no-deprecation', '--import', './register.mjs', file, arg], { cwd: cartella, stdio: 'inherit' });
  if (r.status !== 0) { falliti++; console.log(`✗ ${file} non superato (codice ${r.status})`); }
}
console.log(falliti ? `\n✗ ${falliti} file di test non superati` : `\n✓ Tutti i ${TEST.length} file di test superati`);
process.exit(falliti ? 1 : 0);
