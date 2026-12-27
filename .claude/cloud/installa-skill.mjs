// Scarica le skill elencate in skill-esterne.json (versione bloccata, impronta controllata file per file).
// Usato da prepara.mjs nelle sessioni cloud. A mano: node .claude/cloud/installa-skill.mjs <cartella>
// Non sono nel repository perché è pubblico e alcune contengono testi di terzi (.gitignore le esclude).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTEMPORANEI = 16;
const sha = b => createHash('sha256').update(b).digest('hex');

async function scarica(url, impronta) {
  let errore;
  for (let prova = 0; prova < 2; prova++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const dati = Buffer.from(await r.arrayBuffer());
      if (sha(dati) !== impronta) throw new Error('contenuto diverso da quello atteso');
      return dati;
    } catch (err) {
      errore = err;
    }
  }
  throw new Error(`${url}: ${errore.message}`);
}

/** Installa le skill mancanti. Una skill compare solo se è completa. Ritorna { installate, fallite }. */
export async function installaSkill(destinazione, elenco = JSON.parse(readFileSync(new URL('./skill-esterne.json', import.meta.url), 'utf8'))) {
  const esito = { installate: [], fallite: [] };
  mkdirSync(destinazione, { recursive: true });
  for (const s of elenco) {
    const finale = path.join(destinazione, s.nome);
    if (existsSync(path.join(finale, 'SKILL.md'))) continue;
    // Accanto a .claude/skills, non dentro: una cartella a metà non deve sembrare una skill
    const temporanea = mkdtempSync(path.join(destinazione, '..', '.skill-in-arrivo-'));
    try {
      const coda = Object.entries(s.file);
      // allSettled: prima di pulire si aspettano anche i download ancora in corso
      const esiti = await Promise.allSettled(Array.from({ length: CONTEMPORANEI }, async () => {
        for (let voce = coda.shift(); voce; voce = coda.shift()) {
          const [file, impronta] = voce;
          const url = `https://raw.githubusercontent.com/${s.repo}/${s.commit}/${(s.cartella + file).split('/').map(encodeURIComponent).join('/')}`;
          let dati;
          try {
            dati = await scarica(url, impronta);
          } catch (err) {
            coda.length = 0; // inutile continuare: la skill sarebbe incompleta
            throw err;
          }
          const dove = path.join(temporanea, file);
          mkdirSync(path.dirname(dove), { recursive: true });
          writeFileSync(dove, dati);
        }
      }));
      const errore = esiti.find(e => e.status === 'rejected');
      if (errore) throw errore.reason;
      renameSync(temporanea, finale);
      esito.installate.push(s.nome);
    } catch (err) {
      esito.fallite.push(`${s.nome} (${err.message})`);
      rmSync(temporanea, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  return esito;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('Indica la cartella di destinazione'); process.exit(1); }
  const { installate, fallite } = await installaSkill(path.resolve(process.argv[2]));
  console.log(`Installate: ${installate.join(', ') || 'nessuna (già presenti)'}`);
  if (fallite.length) { console.error(`Non riuscite: ${fallite.join('; ')}`); process.exit(1); }
}
