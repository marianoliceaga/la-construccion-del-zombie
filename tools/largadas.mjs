// Genera api/_largadas.js con las distancias de cada esquina de largada
import { readFileSync, writeFileSync } from 'node:fs';
import { candidatosLargada } from '../src/largadas.js';
const mapa = JSON.parse(readFileSync(new URL('../public/mapa.json', import.meta.url)));
const ds = candidatosLargada(mapa).map((it) => it.d);
writeFileSync(new URL('../api/_largadas.js', import.meta.url), `// Generado por tools/largadas.mjs: no editar\nexport const LARGADAS = ${JSON.stringify(ds)};\n`);
console.log('largadas:', ds.length);
