// Rigenera skill-esterne.json (dal PC, quando si aggiunge o aggiorna una skill): node .claude/cloud/genera-elenco.mjs
// Per ogni skill: repository, commit preciso, cartella, file con la loro impronta SHA-256.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const SKILL = [
  { nome: 'apple-design', repo: 'dickwu/apple-design-skill', commit: 'eb3fb3a0dccdd957c53a48a28c258cd9163d942b', cartella: '', solo: /^(SKILL\.md|LICENSE|NOTICE\.md|references\/|assets\/|scripts\/)/ },
  { nome: 'frontend-design', repo: 'anthropics/claude-plugins-official', commit: null, cartella: 'plugins/frontend-design/skills/frontend-design/' },
  { nome: 'unslop', repo: 'heydamir/unslop', commit: '7b01aa91a3f0074dadc00d6d4b3d098ab12dcbfd', cartella: 'skills/unslop/' },
  { nome: 'web-design-guidelines', repo: 'vercel-labs/agent-skills', commit: null, cartella: 'skills/web-design-guidelines/' },
  { nome: 'find-skills', repo: 'vercel-labs/skills', commit: 'cf40f6eb937e8ec9212250622e95d59b276f6802', cartella: 'skills/find-skills/' }
];

const gh = p => JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const elenco = [];
for (const s of SKILL) {
  // commit: null = ultima versione della cartella (dopo la generazione resta comunque bloccata nell'elenco)
  const commit = s.commit || gh(`repos/${s.repo}/commits?per_page=1&path=${s.cartella.replace(/\/$/, '')}`)[0].sha;
  const albero = gh(`repos/${s.repo}/git/trees/${commit}?recursive=1`);
  if (albero.truncated) throw new Error(`${s.nome}: elenco dei file incompleto`);
  const percorsi = albero.tree.filter(f => f.type === 'blob' && f.path.startsWith(s.cartella))
    .map(f => f.path.slice(s.cartella.length)).filter(p => !s.solo || s.solo.test(p));
  if (!percorsi.includes('SKILL.md')) throw new Error(`${s.nome}: SKILL.md non trovato`);
  const file = {};
  await Promise.all(percorsi.map(async p => {
    const url = `https://raw.githubusercontent.com/${s.repo}/${commit}/${(s.cartella + p).split('/').map(encodeURIComponent).join('/')}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    file[p] = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
  }));
  elenco.push({ nome: s.nome, repo: s.repo, commit, cartella: s.cartella, file: Object.fromEntries(Object.entries(file).sort(([a], [b]) => (a < b ? -1 : 1))) });
  console.log(`✓ ${s.nome}: ${percorsi.length} file (${commit.slice(0, 7)})`);
}
writeFileSync(new URL('./skill-esterne.json', import.meta.url), JSON.stringify(elenco, null, 1) + '\n');
