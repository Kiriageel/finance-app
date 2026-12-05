// Dopo `npm run build`: la pagina iniziale deve precaricare solo i chunk leggeri (Recharts resta lazy).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const radice = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const html = readFileSync(path.join(radice, 'dist/index.html'), 'utf8');
const risorse = [...html.matchAll(/assets\/([^"]+)/g)].map(m => m[1]);
const ammessi = /^(index|vendor-react|vendor-supabase|vendor-icons)-[\w-]+\.(js|css)$/;
const intrusi = risorse.filter(r => !ammessi.test(r));
console.log('Precaricati:', risorse.join(', '));
if (intrusi.length) {
  console.error(`✗ Chunk non previsti nella pagina iniziale: ${intrusi.join(', ')} (Recharts importato in modo statico?)`);
  process.exit(1);
}
console.log('✓ Avvio leggero: solo i chunk previsti');
