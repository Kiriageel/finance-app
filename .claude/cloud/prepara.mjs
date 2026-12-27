// Hook SessionStart: nelle sessioni cloud di Claude Code (avviate dal telefono o da claude.ai/code) installa
// le dipendenze, così `npm run verifica` funziona subito. Sul PC non fa nulla.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.CLAUDE_CODE_REMOTE !== 'true') process.exit(0);

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const segno = path.join(radice, 'node_modules/.installato-da-claude');
const impronta = createHash('sha256').update(readFileSync(path.join(radice, 'package-lock.json'))).digest('hex');
if (existsSync(segno) && readFileSync(segno, 'utf8') === impronta) process.exit(0);

// L'output di npm va su stderr: lo stdout dell'hook finirebbe nel contesto della conversazione
const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: radice, stdio: ['ignore', 2, 2] });
if (r.status === 0) writeFileSync(segno, impronta);
else console.log('Installazione delle dipendenze non riuscita: esegui `npm ci` prima di `npm run verifica`.');
