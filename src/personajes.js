import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { texTapaLibro, texLomoLibro, rng } from './texturas.js';

const PI = Math.PI;

// Huesos: posición de articulación (para 1,78 m) y padre
const HUESOS = [
  ['cadera', [0, 0.98, 0], -1],
  ['columna', [0, 1.08, 0], 0],
  ['pecho', [0, 1.27, 0], 1],
  ['cuello', [0, 1.48, 0], 2],
  ['cabeza', [0, 1.56, 0], 3],
  ['brazoL', [0.19, 1.43, 0], 2],
  ['antebrazoL', [0.215, 1.15, 0], 5],
  ['manoL', [0.23, 0.89, 0], 6],
  ['brazoR', [-0.19, 1.43, 0], 2],
  ['antebrazoR', [-0.215, 1.15, 0], 8],
  ['manoR', [-0.23, 0.89, 0], 9],
  ['musloL', [0.095, 0.95, 0], 0],
  ['piernaL', [0.095, 0.52, 0], 11],
  ['pieL', [0.095, 0.09, 0], 12],
  ['musloR', [-0.095, 0.95, 0], 0],
  ['piernaR', [-0.095, 0.52, 0], 14],
  ['pieR', [-0.095, 0.09, 0], 15],
];
export const H = Object.fromEntries(HUESOS.map((h, i) => [h[0], i]));

// ---------------------------------------------------------------- material
let MATERIAL = null;
export function materialPersonaje() {
  if (MATERIAL) return MATERIAL;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough;\nvarying float vRough;\nvarying vec3 vPosL;')
      .replace('#include <common>', '#include <common>\nattribute float aTipo;\nvarying float vTipo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRough = aRough;\nvPosL = transformed;\nvTipo = aTipo;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vRough;
varying vec3 vPosL;
varying float vTipo;
float ph(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float pn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(ph(i), ph(i+vec3(1,0,0)), f.x), mix(ph(i+vec3(0,1,0)), ph(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(ph(i+vec3(0,0,1)), ph(i+vec3(1,0,1)), f.x), mix(ph(i+vec3(0,1,1)), ph(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float telaK = smoothstep(0.55, 0.7, vRough);
float trama = pn(vPosL * vec3(260.0, 260.0, 260.0));
float arrugas = pn(vPosL * vec3(9.0, 22.0, 9.0));
diffuseColor.rgb *= 1.0 + telaK * ((trama - 0.5) * 0.16 + (arrugas - 0.5) * 0.22);
float esPiel = 1.0 - step(0.5, abs(vTipo - 1.0));
float esPelo = 1.0 - step(0.5, abs(vTipo - 2.0));
float esJean = 1.0 - step(0.5, abs(vTipo - 3.0));
// piel: manchas de rubor y poros
float rubor = pn(vPosL * 14.0);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.9, 0.88), esPiel * smoothstep(0.45, 0.8, rubor) * 0.6);
diffuseColor.rgb *= 1.0 + esPiel * (pn(vPosL * 180.0) - 0.5) * 0.06;
// pelo: mechones estirados
float hebra = pn(vec3(vPosL.x * 700.0, vPosL.y * 60.0, vPosL.z * 700.0));
diffuseColor.rgb *= 1.0 + esPelo * (hebra - 0.5) * 0.55;
// jean: sarga diagonal y desgaste en muslos y rodillas
float sarga = step(0.5, fract((vPosL.x + vPosL.z) * 220.0 + vPosL.y * 220.0));
float gaste = smoothstep(0.45, 0.85, pn(vPosL * vec3(7.0, 3.0, 7.0)));
diffuseColor.rgb *= 1.0 + esJean * ((sarga - 0.5) * 0.14);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.4, 1.45) + 0.03, esJean * gaste * 0.45);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float hh = telaK * (trama * 0.0006 + arrugas * 0.004) + esPelo * hebra * 0.0012 + esJean * sarga * 0.00025;
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec2 dh = vec2(dFdx(hh), dFdy(hh));
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // luz de borde cálida (contraluz del atardecer) que despega al personaje del fondo
  float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.75, 0.5) * fr * 0.35;
#if NUM_DIR_LIGHTS > 0
  // piel: luz que se dispersa bajo la superficie en la zona de penumbra (tono rojizo)
  float nl = dot(normal, directionalLights[0].direction);
  float sss = smoothstep(-0.45, 0.1, nl) * (1.0 - smoothstep(0.1, 0.6, nl));
  totalEmissiveRadiance += esPiel * diffuseColor.rgb * vec3(0.9, 0.28, 0.16) * sss * directionalLights[0].color * 0.12;
#endif
}`);
  };
  m.customProgramCacheKey = () => 'personaje3';
  MATERIAL = m;
  return m;
}

// ---------------------------------------------------------------- cuerpo
const col = new THREE.Color();
// tipo de superficie por parte: 0 tela/otros, 1 piel, 2 pelo, 3 jean
let TIPO = 0;
function parte(geo, color, hueso, rough = 0.75) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.uv1) g.deleteAttribute('uv1');
  const n = g.attributes.position.count;
  col.set(color);
  const c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), r = new Float32Array(n), tp = new Float32Array(n).fill(TIPO);
  for (let i = 0; i < n; i++) {
    c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
    si[i * 4] = hueso; sw[i * 4] = 1; r[i] = rough;
  }
  g.setAttribute('aTipo', new THREE.BufferAttribute(tp, 1));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setAttribute('aRough', new THREE.BufferAttribute(r, 1));
  return g;
}

// Cilindro entre dos puntos
function segmento(a, b, r0, r1, seg = 12, escalaZ = 1) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const L = va.distanceTo(vb);
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, false);
  g.scale(1, 1, escalaZ);
  const dir = vb.clone().sub(va).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  g.applyQuaternion(q);
  const m = va.clone().add(vb).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}
function esfera(c, r, esc = [1, 1, 1], ws = 14, hs = 10) {
  const g = new THREE.SphereGeometry(r, ws, hs);
  g.scale(...esc);
  g.translate(...c);
  return g;
}
function caja(c, s, rot = null) {
  const g = new THREE.BoxGeometry(...s);
  if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  g.translate(...c);
  return g;
}

/*
 opciones:
  tipo: 'traje' | 'remera'
  altura, ancho (hombros), panza
  piel, pelo, peinado: 'engominado' | 'calvo' | 'corto' | 'despeinado'
  traje, camisa, corbata, pantalon, zapatos
  bigote, anteojos, zombie
*/
export function construirCuerpo(o) {
  const s = o.altura / 1.78;
  const w = o.ancho;
  const P = [];
  const Y = (y) => y * s;
  const piel = o.zombie ? new THREE.Color(o.piel).lerp(new THREE.Color('#a9ae9c'), 0.35).getStyle() : o.piel;
  const esTraje = o.tipo === 'traje';
  const torso = esTraje ? o.traje : o.remera;
  const panza = o.panza;
  const add = (geo, color, hueso, rough) => {
    TIPO = color === piel ? 1 : color === o.pelo ? 2 : (color === o.pantalon && o.tipo !== 'traje') ? 3 : 0;
    P.push(parte(geo, color, hueso, rough));
    TIPO = 0;
  };

  // ---- cabeza
  const cy = Y(1.655);
  add(esfera([0, cy, 0.005], 0.105, [1, 1.16, 1.06], 18, 14), piel, H.cabeza, 0.6);
  add(esfera([0, cy - 0.055, 0.03], 0.082, [1, 0.8, 1]), piel, H.cabeza, 0.6); // mandíbula
  add(caja([0, cy - 0.005, 0.112], [0.026, 0.05, 0.03], [0.25, 0, 0]), piel, H.cabeza, 0.6); // nariz
  for (const sx of [-1, 1]) add(esfera([sx * 0.104, cy, -0.005], 0.026, [0.55, 1, 0.8]), piel, H.cabeza, 0.6); // orejas
  // ojos
  for (const sx of [-1, 1]) {
    add(esfera([sx * 0.037, cy + 0.022, 0.094], o.zombie ? 0.019 : 0.016, [1, 0.8, 0.6], 10, 8), '#f4f1ea', H.cabeza, 0.3);
    if (!o.zombie) add(esfera([sx * 0.037, cy + 0.022, 0.104], 0.0085, [1, 1, 0.5], 8, 6), '#2b1d14', H.cabeza, 0.2);
    // cejas
    add(caja([sx * 0.038, cy + 0.048, 0.1], [0.045, 0.009, 0.012], [0, 0, (o.zombie ? -0.35 : 0.12) * sx]), o.pelo, H.cabeza);
  }
  add(caja([0, cy - 0.05, 0.1], [0.045, 0.007, 0.01]), o.zombie ? '#5a2a2a' : '#8a4a40', H.cabeza); // boca
  if (o.zombie) add(caja([0, cy - 0.062, 0.096], [0.03, 0.016, 0.01]), '#3a1a1a', H.cabeza); // boca abierta
  if (o.bigote) add(caja([0, cy - 0.032, 0.106], [0.06, 0.014, 0.014]), o.pelo, H.cabeza, 0.8);
  if (o.anteojos) {
    for (const sx of [-1, 1]) {
      const aro = new THREE.TorusGeometry(0.022, 0.003, 6, 16);
      aro.translate(sx * 0.037, cy + 0.022, 0.112);
      add(aro, '#1a1a1a', H.cabeza, 0.3);
    }
    add(caja([0, cy + 0.024, 0.112], [0.03, 0.004, 0.004]), '#1a1a1a', H.cabeza, 0.3);
  }
  // pelo
  const capa = (rotX, theta, esc, color) => {
    const g = new THREE.SphereGeometry(0.113, 18, 10, 0, PI * 2, 0, theta);
    g.scale(...esc);
    g.rotateX(rotX);
    g.translate(0, cy + 0.012, -0.004);
    add(g, color, H.cabeza, o.peinado === 'engominado' ? 0.25 : 0.85);
  };
  if (o.peinado === 'calvo') {
    const g = new THREE.SphereGeometry(0.112, 18, 6, 0, PI * 2, PI * 0.42, PI * 0.2);
    g.scale(1.02, 1.12, 1.08); g.rotateX(-0.5); g.translate(0, cy + 0.0, -0.01);
    add(g, o.pelo, H.cabeza, 0.8);
  } else {
    capa(-0.45, PI * 0.5, [1.03, 1.12, 1.1], o.pelo);
    if (o.peinado === 'despeinado' || o.zombie) {
      const r = rng(Math.floor(o.altura * 1000));
      for (let k = 0; k < 9; k++) {
        const pu = new THREE.ConeGeometry(0.025, 0.07, 5);
        const a = r() * PI * 2, inc = 0.5 + r() * 0.6;
        pu.rotateX(inc); pu.rotateY(a);
        pu.translate(Math.sin(a) * 0.05, cy + 0.11, Math.cos(a) * 0.05 - 0.01);
        add(pu, o.pelo, H.cabeza, 0.9);
      }
    }
    if (o.peinado === 'corto') capa(-0.2, PI * 0.42, [1.02, 1.08, 1.05], o.pelo);
  }

  // ---- cuello y torso
  add(segmento([0, Y(1.46), 0], [0, Y(1.58), 0.005], 0.052, 0.048, 10), piel, H.cuello, 0.6);
  if (esTraje) {
    add(segmento([0, Y(1.44), -0.004], [0, Y(1.5), 0.002], 0.064, 0.058, 14), o.camisa, H.pecho, 0.6); // cuello camisa
  } else {
    add(segmento([0, Y(1.445), 0], [0, Y(1.475), 0], 0.068, 0.062, 14), new THREE.Color(torso).multiplyScalar(0.85).getStyle(), H.pecho);
  }
  const anchoP = 0.2 * w;
  // pecho
  add(segmento([0, Y(1.22), 0], [0, Y(1.46), 0], anchoP * 0.95, anchoP * 1.02, 20, 0.7), torso, H.pecho, 0.85);
  add(segmento([-0.17 * w, Y(1.42), 0], [0.17 * w, Y(1.42), 0], 0.075, 0.075, 12, 1).rotateY(0), torso, H.pecho, 0.85); // hombros
  for (const sx of [-1, 1]) add(esfera([sx * 0.175 * w, Y(1.42), 0], 0.075), torso, H.pecho, 0.85);
  // abdomen
  add(segmento([0, Y(1.0), 0], [0, Y(1.24), 0], (0.172 + panza * 0.03) * w, anchoP * 0.95, 20, 0.7 + panza * 0.08), torso, H.columna, 0.85);
  if (panza > 0.3) add(esfera([0, Y(1.1), 0.05 * panza], 0.15 * w, [1, 0.85, 0.75 + panza * 0.25]), torso, H.columna, 0.85);
  if (esTraje) {
    // camisa en V y corbata
    const zf = anchoP * 0.64;
    const v = new THREE.BufferGeometry();
    const t = [-0.055, Y(1.445), zf - 0.004, 0.055, Y(1.445), zf - 0.004, 0, Y(1.24), zf + 0.012];
    v.setAttribute('position', new THREE.Float32BufferAttribute([...t, t[0], t[1], t[2] - 0.004, t[6], t[7], t[8] - 0.004, t[3], t[4], t[5] - 0.004], 3));
    v.computeVertexNormals();
    add(v, o.camisa, H.pecho, 0.6);
    // solapas
    for (const sx of [-1, 1]) {
      const sl = new THREE.BufferGeometry();
      const p = [sx * 0.055, Y(1.445), zf - 0.002, sx * 0.1, Y(1.4), zf - 0.01, 0, Y(1.235), zf + 0.016];
      sl.setAttribute('position', new THREE.Float32BufferAttribute(sx > 0 ? [...p.slice(0, 3), ...p.slice(6, 9), ...p.slice(3, 6)] : p, 3));
      sl.computeVertexNormals();
      add(sl, new THREE.Color(torso).multiplyScalar(0.7).getStyle(), H.pecho, 0.6);
    }
    const flojo = o.zombie ? 1 : 0;
    const nudoY = Y(1.43) - flojo * 0.05;
    add(caja([0.004 * flojo, nudoY, zf + 0.012], [0.03, 0.026, 0.02]), o.corbata, H.pecho, 0.5);
    const tie = new THREE.BufferGeometry();
    const ty0 = nudoY - 0.012, ty1 = Y(1.2);
    const tz = zf + 0.016;
    tie.setAttribute('position', new THREE.Float32BufferAttribute([
      -0.013, ty0, tz, 0.013, ty0, tz, 0.028, ty1 + 0.03, tz + 0.01,
      -0.013, ty0, tz, 0.028, ty1 + 0.03, tz + 0.01, -0.028, ty1 + 0.03, tz + 0.01,
      -0.028, ty1 + 0.03, tz + 0.01, 0.028, ty1 + 0.03, tz + 0.01, 0, ty1, tz + 0.012,
    ], 3));
    tie.computeVertexNormals();
    if (flojo) tie.rotateZ(0.18).translate(0.05, 0.02, 0);
    add(tie, o.corbata, H.pecho, 0.5);
    // botones
    for (const by of [1.13, 1.05]) add(esfera([0, Y(by), (0.172 + panza * 0.03) * w * 0.68 + 0.008], 0.009, [1, 1, 0.5], 6, 4), '#111', H.columna, 0.3);
    // faldón del saco
    add(segmento([0, Y(0.82), 0], [0, Y(1.0), 0], 0.188 * w, (0.176 + panza * 0.03) * w, 18, 0.7), torso, H.cadera, 0.85);
    if (o.zombie) add(segmento([0, Y(0.76), 0.01], [0, Y(0.84), 0.01], 0.17 * w, 0.18 * w, 14, 0.7), o.camisa, H.cadera, 0.7); // camisa afuera
  } else {
    // remera: dobladillo
    add(segmento([0, Y(0.9), 0], [0, Y(1.0), 0], 0.178 * w, 0.175 * w, 16, 0.68), torso, H.cadera, 0.9);
  }
  // cadera / pantalón
  add(segmento([0, Y(0.83), 0], [0, Y(0.95), 0], 0.165 * w, 0.168 * w, 14, 0.7), o.pantalon, H.cadera, 0.8);
  if (!esTraje) add(segmento([0, Y(0.94), 0], [0, Y(0.965), 0], 0.17 * w, 0.17 * w, 14, 0.7), '#3a2a1a', H.cadera, 0.5); // cinto

  // ---- piernas
  for (const [sx, hm, hp, hf] of [[1, H.musloL, H.piernaL, H.pieL], [-1, H.musloR, H.piernaR, H.pieR]]) {
    const x = sx * 0.095;
    add(segmento([x, Y(0.52), 0], [x, Y(0.97), 0], 0.072, 0.1, 14), o.pantalon, hm, 0.8);
    add(esfera([x, Y(0.52), 0], 0.072), o.pantalon, hp, 0.8);
    add(segmento([x, Y(0.1), -0.005], [x, Y(0.52), 0], 0.06, 0.072, 14), o.pantalon, hp, 0.8);
    // zapato
    const zap = new THREE.CapsuleGeometry(0.052, 0.17, 4, 10);
    zap.rotateX(PI / 2);
    zap.scale(1, 0.8, 1);
    zap.translate(x, 0.05, 0.045);
    add(zap, o.zapatos, hf, esTraje ? 0.25 : 0.6);
    if (!esTraje) {
      const suela = caja([x, 0.012, 0.045], [0.1, 0.024, 0.27]);
      add(suela, '#f0f0f0', hf, 0.7);
    }
  }

  // ---- brazos
  for (const [sx, hb, ha, hm] of [[1, H.brazoL, H.antebrazoL, H.manoL], [-1, H.brazoR, H.antebrazoR, H.manoR]]) {
    const hx = sx * 0.19 * w, ex = sx * 0.215 * w, mx = sx * 0.23 * w;
    if (esTraje) {
      add(segmento([ex, Y(1.15), 0], [hx, Y(1.43), 0], 0.056, 0.068, 14), torso, hb, 0.85);
      add(esfera([ex, Y(1.15), 0], 0.056), torso, ha, 0.85);
      add(segmento([mx, Y(0.92), 0.005], [ex, Y(1.15), 0], 0.047, 0.056, 14), torso, ha, 0.85);
      add(segmento([mx, Y(0.9), 0.005], [mx, Y(0.925), 0.005], 0.041, 0.041, 10), o.camisa, ha, 0.6); // puño
    } else {
      add(segmento([sx * 0.205 * w, Y(1.28), 0], [hx, Y(1.43), 0], 0.074, 0.07, 14), torso, hb, 0.9); // manga
      add(segmento([ex, Y(1.15), 0], [sx * 0.2 * w, Y(1.31), 0], 0.047, 0.057, 14), piel, hb, 0.6);
      add(esfera([ex, Y(1.15), 0], 0.047), piel, ha, 0.6);
      add(segmento([mx, Y(0.92), 0.005], [ex, Y(1.15), 0], 0.036, 0.048, 14), piel, ha, 0.6);
    }
    // mano
    add(esfera([mx, Y(0.865), 0.01], 0.042, [0.62, 1.05, 1.08], 12, 10), piel, hm, 0.6);          // palma
    const dedos = new THREE.CapsuleGeometry(0.03, 0.05, 4, 10); dedos.scale(0.62, 1, 1.25);
    dedos.rotateX(0.18); dedos.translate(mx, Y(0.8), 0.016);
    add(dedos, piel, hm, 0.6);                                                                     // dedos juntos
    const pul = new THREE.CapsuleGeometry(0.012, 0.035, 3, 8); pul.rotateX(0.5); pul.rotateZ(sx * 0.3);
    pul.translate(mx - sx * 0.006, Y(0.85), 0.047);
    add(pul, piel, hm, 0.6);                                                                       // pulgar
  }

  const g = mergeGeometries(P);
  g.computeBoundingSphere();
  g.boundingSphere.radius = 1.4;
  g.boundingSphere.center.set(0, 1, 0);
  return g;
}

function crearEsqueleto(altura) {
  const s = altura / 1.78;
  const huesos = [];
  HUESOS.forEach(([nombre, p, padre]) => {
    const b = new THREE.Bone();
    b.name = nombre;
    const pw = [p[0], p[1] * s, p[2]];
    if (padre >= 0) {
      const pp = HUESOS[padre][1];
      b.position.set(pw[0] - pp[0], pw[1] - pp[1] * s, pw[2] - pp[2]);
      huesos[padre].add(b);
    } else b.position.set(...pw);
    huesos.push(b);
  });
  return huesos;
}

// ---------------------------------------------------------------- libro
let LIBRO = null;
// Un solo material con atlas (tapa | lomo | contratapa | páginas) para dibujar cada libro en una pasada
export function recursosLibro() {
  if (LIBRO) return LIBRO;
  const tapa = texTapaLibro().image, lomo = texLomoLibro().image;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 384;
  const x = c.getContext('2d');
  x.drawImage(tapa, 0, 0, 256, 384);
  x.drawImage(lomo, 256, 0, 64, 384);
  x.fillStyle = '#0b1528'; x.fillRect(320, 0, 64, 384);
  x.fillStyle = '#f3eee0'; x.fillRect(384, 0, 128, 384);
  x.fillStyle = 'rgba(120,100,80,0.18)';
  for (let i = 0; i < 128; i += 3) x.fillRect(384 + i, 0, 1, 384);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
  const geo = new THREE.BoxGeometry(0.16, 0.235, 0.032);
  // caras: +x, -x, +y, -y, +z, -z → páginas, lomo, páginas, páginas, tapa, contratapa
  const zonas = [[0.75, 1], [0.5, 0.625], [0.75, 1], [0.75, 1], [0, 0.5], [0.625, 0.75]];
  const uv = geo.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const [u0, u1] = zonas[f];
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
    }
  }
  geo.clearGroups();
  LIBRO = { geo, mat };
  return LIBRO;
}
export function crearLibro(escala = 1) {
  const { geo, mat } = recursosLibro();
  const m = new THREE.Mesh(geo, mat);
  m.scale.setScalar(escala);
  m.castShadow = true;
  return m;
}
// Pila de libros en una sola geometría
export function geometriaPila(n = 5, escala = 1.4) {
  const { geo } = recursosLibro();
  const partes = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(escala, escala, escala);
  for (let i = 0; i < n; i++) {
    e.set(-Math.PI / 2, 0, ((i * 0.7) % 1.2) - 0.3);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3((i % 2) * 0.03, 0.025 + i * 0.047, 0), q, sc);
    partes.push(geo.clone().applyMatrix4(m));
  }
  return mergeGeometries(partes);
}

// ---------------------------------------------------------------- variantes
const PIELES = ['#f1c9a5', '#e0ac85', '#c98f68', '#f5d2b8', '#b97d58', '#e8b996'];
const TRAJES = ['#23262b', '#1b2333', '#2f3238', '#141518', '#3b3f46', '#26303f', '#2a2a2e', '#3d3a36'];
const CORBATAS = ['#7a1424', '#1c2f6b', '#4a1030', '#8c6a1a', '#2d4a2a', '#5e1a1a', '#4a4f8a', '#9a2a2a'];
const PELOS = ['#1d1612', '#3a2a1e', '#6b6560', '#bdb8b0', '#2b2016', '#8a8580', '#4a3a2a'];

export function variantesTraje(n, semilla = 5) {
  const r = rng(semilla);
  const out = [];
  for (let i = 0; i < n; i++) {
    const peinados = ['engominado', 'engominado', 'calvo', 'corto', 'engominado'];
    out.push({
      tipo: 'traje',
      altura: 1.66 + r() * 0.24,
      ancho: 0.94 + r() * 0.16,
      panza: r() < 0.4 ? r() : 0,
      piel: PIELES[(r() * PIELES.length) | 0],
      pelo: PELOS[(r() * PELOS.length) | 0],
      peinado: peinados[(r() * peinados.length) | 0],
      traje: TRAJES[i % TRAJES.length],
      camisa: r() < 0.75 ? '#f2f2ee' : '#cfe0f2',
      corbata: CORBATAS[(r() * CORBATAS.length) | 0],
      pantalon: TRAJES[i % TRAJES.length],
      zapatos: r() < 0.7 ? '#111111' : '#3a2416',
      bigote: r() < 0.3,
      anteojos: r() < 0.25,
      zombie: false,
    });
  }
  return out;
}

export const PROTAGONISTA = {
  tipo: 'remera', altura: 1.76, ancho: 1.0, panza: 0, piel: '#e3b48f', pelo: '#3b2a1c', peinado: 'corto',
  remera: '#f4f2ec', pantalon: '#3d5a86', zapatos: '#e9e9e9', bigote: false, anteojos: false, zombie: false,
};

// ---------------------------------------------------------------- personaje
export class Personaje {
  constructor(geo, opciones, sombra) {
    this.opc = opciones;
    this.huesos = crearEsqueleto(opciones.altura);
    this.mesh = new THREE.SkinnedMesh(geo, materialPersonaje());
    this.mesh.add(this.huesos[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.huesos));
    this.mesh.castShadow = sombra;
    this.mesh.frustumCulled = true;
    this.base = this.huesos.map((b) => b.position.clone());
    this.fase = Math.random() * PI * 2;
    this.lanzar = 0;
    this.respira = Math.random() * 10;
  }

  cambiarGeometria(geo) { this.mesh.geometry = geo; }

  // pose: { vel, correr (0..1), aire, caido, agarrar, zombie, festejo, rendido, dt }
  animar(p) {
    const b = this.huesos, B = this.base;
    const dt = p.dt;
    for (const h of b) h.rotation.set(0, 0, 0);
    b[0].position.copy(B[0]);
    this.respira += dt;
    const k = Math.min(1, p.vel / 6);
    const zancada = p.zombie ? 1.1 : 1.6 + k * 1.2;
    this.fase += (dt * p.vel / zancada) * PI;
    const f = this.fase;
    const sf = Math.sin(f), cf = Math.cos(f);

    if (p.zombie) {
      const a = Math.min(1, p.vel / 0.8);
      b[H.musloL].rotation.x = -0.3 * sf * a;
      b[H.musloR].rotation.x = 0.22 * sf * a;
      b[H.piernaL].rotation.x = 0.1 + 0.25 * Math.max(0, cf) * a;
      b[H.piernaR].rotation.x = 0.05;
      b[H.pieR].rotation.x = 0.25; // arrastra el pie
      b[H.columna].rotation.x = 0.18;
      b[H.columna].rotation.z = 0.05 * Math.sin(f * 0.5);
      b[H.cabeza].rotation.x = 0.42;
      b[H.cabeza].rotation.z = 0.12 * Math.sin(this.respira * 0.7);
      b[H.brazoL].rotation.set(-0.95, 0, -0.32);
      b[H.brazoR].rotation.set(-0.95, 0, 0.32);
      b[H.antebrazoL].rotation.set(-0.85, 0, 0);
      b[H.antebrazoR].rotation.set(-0.85, 0, 0);
      b[0].position.y = B[0].y - 0.03 + Math.abs(sf) * 0.015;
      return;
    }
    if (p.festejo) {
      const t = this.respira * 8;
      b[H.brazoL].rotation.set(0, 0, 2.6 + Math.sin(t) * 0.3);
      b[H.brazoR].rotation.set(0, 0, -2.6 - Math.sin(t + 1) * 0.3);
      b[H.antebrazoL].rotation.z = 0.4; b[H.antebrazoR].rotation.z = -0.4;
      b[0].position.y = B[0].y + Math.abs(Math.sin(t * 0.5)) * 0.18;
      b[H.cabeza].rotation.x = -0.25;
      return;
    }
    if (p.rendido) {
      b[H.brazoL].rotation.set(0, 0, 2.7);
      b[H.brazoR].rotation.set(0, 0, -2.7);
      b[H.antebrazoL].rotation.z = 0.6; b[H.antebrazoR].rotation.z = -0.6;
      b[H.cabeza].rotation.x = 0.3;
      b[H.musloL].rotation.x = -0.9; b[H.musloR].rotation.x = -0.9;
      b[H.piernaL].rotation.x = 1.8; b[H.piernaR].rotation.x = 1.8;
      b[H.pieL].rotation.x = -0.9; b[H.pieR].rotation.x = -0.9;
      b[0].position.y = B[0].y - 0.42;
      return;
    }

    // ---- carrera / caminata
    const A = 0.25 + 0.6 * k, Bk = 0.4 + 1.1 * k;
    b[H.musloL].rotation.x = -A * sf;
    b[H.musloR].rotation.x = A * sf;
    b[H.piernaL].rotation.x = 0.1 + Bk * Math.max(0, cf);
    b[H.piernaR].rotation.x = 0.1 + Bk * Math.max(0, -cf);
    b[H.pieL].rotation.x = -0.15 * sf;
    b[H.pieR].rotation.x = 0.15 * sf;
    const brazo = 0.2 + 0.75 * k;
    b[H.brazoL].rotation.x = brazo * sf;
    b[H.brazoR].rotation.x = -brazo * sf;
    b[H.brazoL].rotation.z = 0.08; b[H.brazoR].rotation.z = -0.08;
    b[H.antebrazoL].rotation.x = -(0.3 + 1.0 * k) - 0.2 * Math.max(0, sf) * k;
    b[H.antebrazoR].rotation.x = -(0.3 + 1.0 * k) - 0.2 * Math.max(0, -sf) * k;
    b[H.columna].rotation.x = 0.04 + 0.16 * k;
    b[H.pecho].rotation.y = 0.18 * sf * k;
    b[0].rotation.y = -0.1 * sf * k;
    b[H.cabeza].rotation.x = -0.1 * k;
    b[0].position.y = B[0].y - 0.02 * k + Math.abs(cf) * 0.05 * k;
    if (p.vel < 0.2) {
      // reposo con respiración
      const r = Math.sin(this.respira * 1.8);
      b[H.pecho].rotation.x = 0.02 * r;
      b[H.brazoL].rotation.z = 0.1; b[H.brazoR].rotation.z = -0.1;
      b[H.antebrazoL].rotation.x = -0.15; b[H.antebrazoR].rotation.x = -0.15;
    }
    if (p.agarrar) {
      b[H.brazoL].rotation.x = -1.35 + 0.1 * Math.sin(this.respira * 9);
      b[H.brazoR].rotation.x = -1.35 + 0.1 * Math.cos(this.respira * 9);
      b[H.brazoL].rotation.z = -0.1; b[H.brazoR].rotation.z = 0.1;
      b[H.antebrazoL].rotation.x = -0.25; b[H.antebrazoR].rotation.x = -0.25;
    }
    if (p.aire) {
      b[H.musloL].rotation.x = -0.9; b[H.musloR].rotation.x = -0.2;
      b[H.piernaL].rotation.x = 1.2; b[H.piernaR].rotation.x = 0.7;
      b[H.brazoL].rotation.set(-0.6, 0, 0.5); b[H.brazoR].rotation.set(0.5, 0, -0.5);
    }
    if (p.caido) {
      const t = this.respira * 10;
      b[H.brazoL].rotation.set(-0.5, 0, 1.6 + Math.sin(t) * 0.5);
      b[H.brazoR].rotation.set(-0.5, 0, -1.6 - Math.cos(t) * 0.5);
      b[H.columna].rotation.x = 0.35;
      b[H.cabeza].rotation.x = -0.3;
    }
    // tiro del libro (brazo derecho)
    if (this.lanzar > 0) {
      const t = 1 - this.lanzar / 0.35;
      const ang = t < 0.4 ? -2.6 * (t / 0.4) : -2.6 + 3.4 * ((t - 0.4) / 0.6);
      b[H.brazoR].rotation.set(ang, 0, -0.2);
      b[H.antebrazoR].rotation.x = t < 0.4 ? -1.2 : -0.3;
      b[H.pecho].rotation.y = -0.4 + t * 0.8;
      this.lanzar = Math.max(0, this.lanzar - dt);
    }
  }
}

// Fábrica con geometrías compartidas. Si se cargaron los avatares realistas (personajesReales.js) los usa;
// si no, arma los personajes simples de siempre.
export class Fabrica {
  constructor(sombras, reales = null) {
    this.sombras = sombras;
    this.reales = reales;
    this.variantes = variantesTraje(14, 31);
    this.geoNormal = this.variantes.map((v) => construirCuerpo(v));
    this.geoZombie = this.variantes.map((v) => construirCuerpo({ ...v, zombie: true }));
    this.geoProta = construirCuerpo(PROTAGONISTA);
    recursosLibro();
  }
  protagonista() {
    if (this.reales) return this.reales.protagonista(this.sombras);
    return new Personaje(this.geoProta, PROTAGONISTA, this.sombras);
  }
  perseguidor(i) {
    if (this.reales) return this.reales.perseguidor(i, this.sombras);
    const k = i % this.variantes.length;
    const p = new Personaje(this.geoNormal[k], this.variantes[k], this.sombras);
    p.variante = k;
    return p;
  }
  zombificar(p) {
    if (p.real) {
      p.zombificar();
      if (!p.libro) {
        const l = crearLibro(1.05);
        l.position.set(0, -0.12, 0.4);
        l.rotation.set(0.6, 0, 0);
        p.ancla.add(l);
        p.libro = l;
      }
      return;
    }
    p.cambiarGeometria(this.geoZombie[p.variante]);
    if (!p.libro) {
      const l = crearLibro(1.05);
      l.position.set(0, 0.07, 0.42);
      l.rotation.set(0.5, 0, 0);
      p.huesos[H.pecho].add(l);
      p.libro = l;
    }
  }
  normalizar(p) {
    if (p.real) p.normalizar();
    else p.cambiarGeometria(this.geoNormal[p.variante]);
  }
}
