// Genera le icone PNG dell'app da public/icon.svg (sorgente unica).
// Uso: node genera.mjs <repo>/public
import { Resvg } from '@resvg/resvg-js';
import fs from 'fs';
import path from 'path';
const dir = process.argv[2];
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const png = (s, size) => new Resvg(s, { fitTo: { mode: 'width', value: size } }).render().asPng();
// Icone app: quadrate e piene (iOS/Android applicano la propria maschera)
for (const [nome, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(path.join(dir, nome), png(svg, size));
}
// Favicon della scheda browser: angoli arrotondati (nessun sistema li applica)
const arrotondata = svg.replace(/<rect width="512" height="512" fill="([^"]+)"\/>/, '<rect width="512" height="512" rx="112" fill="$1"/>');
fs.writeFileSync(path.join(dir, 'favicon.png'), png(arrotondata, 64));
fs.writeFileSync(path.join(dir, 'favicon.svg'), arrotondata);
console.log('icone generate in', dir);
