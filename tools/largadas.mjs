// Genera api/_largadas.js con el largo del recorrido de cada esquina de largada: de la esquina por
// todos los edificios con fachada propia y al escudo (lo mismo que calcula el juego para el puntaje)
import { readFileSync, writeFileSync } from 'node:fs';
import { candidatosLargada } from '../src/largadas.js';
import { edificiosObjetivo, largoRecorrido } from '../src/objetivos.js';
const mapa = JSON.parse(readFileSync(new URL('../public/mapa.json', import.meta.url)));
const objs = edificiosObjetivo(mapa);
const ds = candidatosLargada(mapa).map((it) => largoRecorrido(objs, it.x, it.y));
writeFileSync(new URL('../api/_largadas.js', import.meta.url), `// Generado por tools/largadas.mjs: no editar\nexport const LARGADAS = ${JSON.stringify(ds)};\n`);
console.log('largadas:', ds.length, 'edificios:', objs.length, 'recorrido min/máx:', Math.min(...ds), Math.max(...ds));
