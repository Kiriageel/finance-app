// Hook SessionStart: nelle sessioni cloud di Claude Code (avviate dal telefono o da claude.ai/code) installa
// le skill esterne e le dipendenze, così si parte come sul PC. Sul PC non fa nulla.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.CLAUDE_CODE_REMOTE !== 'true') process.exit(0);

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Ciò che va su stdout entra nella conversazione: solo i problemi, l'output di npm va su stderr
try {
  const { installaSkill } = await import('./installa-skill.mjs');
  const { fallite } = await installaSkill(path.join(radice, '.claude/skills'));
  if (fallite.length) console.log(`Skill non installate: ${fallite.join('; ')}. Dillo all'utente.`);
} catch (err) {
  console.log(`Installazione delle skill non riuscita: ${err.message}. Dillo all'utente.`);
}

const segno = path.join(radice, 'node_modules/.installato-da-claude');
const impronta = createHash('sha256').update(readFileSync(path.join(radice, 'package-lock.json'))).digest('hex');
if (!existsSync(segno) || readFileSync(segno, 'utf8') !== impronta) {
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: radice, stdio: ['ignore', 2, 2] });
  if (r.status === 0) writeFileSync(segno, impronta);
  else console.log('Installazione delle dipendenze non riuscita: esegui `npm ci` prima di `npm run verifica`.');
}
