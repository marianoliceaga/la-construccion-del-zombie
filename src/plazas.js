// Plazas del centro de Mendoza con su aspecto actual: monumentos, fuentes, faroles coloniales,
// palmeras, bancos de azulejos (Plaza España), juegos y el Teatro Abierto de Plaza Independencia.
// Todo lo que es piedra o bronce se funde en una malla de colores por vértice por chunk; lo repetido
// (palmeras, faroles, bancos) va instanciado por chunk.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './texturas.js';

const PI = Math.PI;
// mallas agregadas por este módulo (para medir su costo)
export const MALLAS = [];
const SUELO = 0.2; // nivel del solado de las plazas
const CARRARA = '#ebe9e3', HIERRO = '#2a2f2b', AGUA_CLARA = '#cfe0ea';
const BRONCE = '#5a5440', PATINA = '#4d5a4a', GRANITO = '#8f8a84', GRANITO_C = '#aca69c', TRAVERTINO = '#e2d6bd', PIEDRA = '#c4bcae';

// ------------------------------------------------------------------ primitivas en coordenadas locales (y arriba, frente = +z)
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ARRIBA = V(0, 1, 0);
function caja(o, col, w, h, d, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); o.push([g, col]);
}
function cil(o, col, r0, r1, h, x = 0, y = 0, z = 0, seg = 12) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(x, y + h / 2, z); o.push([g, col]);
}
function palo(o, col, a, b, r0, r1 = r0, seg = 6) {
  const v = new THREE.Vector3().subVectors(b, a), L = v.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true); // sin tapas: las cubren articulaciones y apoyos
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ARRIBA, v.normalize()));
  g.translate(a.x, a.y, a.z);
  o.push([g, col]);
}
function bola(o, col, c, rx, ry = rx, rz = rx, det = 1) {
  const g = new THREE.IcosahedronGeometry(1, det); g.scale(rx, ry, rz); g.translate(c.x, c.y, c.z); o.push([g, col]);
}
// caja sin una de sus seis caras (orden de BoxGeometry: +x, -x, +y, -y, +z, -z)
function sinCara(g, cara) {
  const idx = Array.from(g.index.array), quita = new Set(idx.slice(cara * 6, cara * 6 + 6).map((_, k) => cara * 6 + k));
  g.setIndex(idx.filter((_, k) => !quita.has(k)));
  return g;
}
// aplica una matriz a las piezas agregadas desde el índice i0
function mover(o, i0, m) { for (let i = i0; i < o.length; i++) o[i][0].applyMatrix4(m); }
const enSitio = (x, y, y0, ang, s = 1) => new THREE.Matrix4().compose(V(x, y0, -y), new THREE.Quaternion().setFromAxisAngle(ARRIBA, ang), V(s, s, s));
// ángulo que lleva el frente local (+z) a la dirección (dx, dy) del mapa
const rumbo = (dx, dy) => Math.atan2(dx, -dy);

// Figura humana de alto h parada en el origen, mirando a +z. Las manos van a puntos dados (en fracciones de h).
function persona(o, col, h, { manoD = [0.24, 0.42, 0.05], manoI = [-0.24, 0.42, 0.05], tunica = false, capa = false, piernas = 'pie', det = 1 } = {}) {
  const k = (x, y, z) => V(x * h, y * h, z * h);
  if (piernas === 'pie') {
    for (const s of [-1, 1]) palo(o, col, k(s * 0.08, 0.5, 0), k(s * 0.1, 0.02, 0.02), 0.065 * h, 0.045 * h);
  } else if (piernas === 'monta') {
    for (const s of [-1, 1]) { palo(o, col, k(s * 0.1, 0.5, 0), k(s * 0.2, 0.36, 0.14), 0.06 * h, 0.05 * h); palo(o, col, k(s * 0.2, 0.36, 0.14), k(s * 0.2, 0.08, 0.04), 0.05 * h, 0.04 * h); }
  }
  if (tunica) cil(o, col, 0.2 * h, 0.12 * h, 0.58 * h, 0, 0, 0, 10);
  bola(o, col, k(0, 0.68, 0), 0.14 * h, 0.2 * h, 0.095 * h, det);
  bola(o, col, k(0, 0.79, 0), 0.19 * h, 0.06 * h, 0.1 * h, 0);
  if (capa) { const g = new THREE.CylinderGeometry(0.17 * h, 0.27 * h, 0.55 * h, 10, 1, true, PI * 0.5, PI); g.translate(0, 0.52 * h, -0.02 * h); o.push([g, col]); }
  for (const [s, m] of [[1, manoD], [-1, manoI]]) {
    const hombro = k(s * 0.18, 0.8, 0), mano = k(...m);
    const codo = hombro.clone().lerp(mano, 0.5); codo.x += s * 0.04 * h; codo.y -= 0.03 * h;
    palo(o, col, hombro, codo, 0.045 * h, 0.038 * h); palo(o, col, codo, mano, 0.038 * h, 0.03 * h);
  }
  palo(o, col, k(0, 0.82, 0), k(0, 0.9, 0), 0.04 * h);
  bola(o, col, k(0, 0.94, 0.005), 0.062 * h, 0.075 * h, 0.068 * h, det);
}

// ------------------------------------------------------------------ monumentos
// San Martín ecuestre (1904): caballo encabritado sobre pedestal de granito con escalinata.
function sanMartin(o) {
  caja(o, GRANITO, 10, 0.35, 10); caja(o, GRANITO, 8.4, 0.35, 8.4, 0, 0.35); caja(o, GRANITO, 7, 0.35, 7, 0, 0.7);
  caja(o, GRANITO_C, 3.6, 4.3, 5.8, 0, 1.05); caja(o, GRANITO, 4.1, 0.45, 6.3, 0, 5.35); caja(o, GRANITO, 4.0, 0.6, 6.2, 0, 1.05);
  caja(o, BRONCE, 1.6, 1.0, 0.08, 0, 3.2, 2.92); // placa
  for (const s of [-1, 1]) caja(o, BRONCE, 0.08, 1.5, 3.2, s * 1.83, 2.3, 0); // relieves laterales
  const y0 = 6.7, i0 = o.length;
  // caballo: grupa abajo, pecho alto (encabritado)
  const grupa = V(0, 1.55, -1.0), pecho = V(0, 2.55, 0.65);
  palo(o, PATINA, grupa, pecho, 0.62, 0.58, 10);
  bola(o, PATINA, grupa, 0.66, 0.68, 0.72); bola(o, PATINA, pecho, 0.62, 0.7, 0.62);
  const nuca = V(0, 3.55, 1.05); palo(o, PATINA, pecho, nuca, 0.4, 0.26, 8);
  const hocico = V(0, 3.4, 1.75); palo(o, PATINA, nuca, hocico, 0.24, 0.15, 8);
  bola(o, PATINA, V(0, 3.55, 1.25), 0.2, 0.26, 0.32);
  for (const s of [-1, 1]) {
    palo(o, PATINA, V(s * 0.1, 3.7, 1.0), V(s * 0.12, 3.95, 0.96), 0.06, 0.02, 4); // orejas
    // patas traseras apoyadas
    const cadera = V(s * 0.32, 1.35, -1.1), corva = V(s * 0.32, 0.7, -1.4);
    palo(o, PATINA, cadera, corva, 0.22, 0.13); palo(o, PATINA, corva, V(s * 0.3, 0.02, -0.95), 0.12, 0.1);
    // manos al aire, plegadas
    const hombro = V(s * 0.3, 2.3, 0.85), rodilla = V(s * 0.3, 2.15 + (s > 0 ? 0.25 : 0), 1.55);
    palo(o, PATINA, hombro, rodilla, 0.18, 0.12); palo(o, PATINA, rodilla, V(s * 0.3, 1.45 + (s > 0 ? 0.25 : 0), 1.7), 0.1, 0.09);
  }
  palo(o, PATINA, V(0, 1.7, -1.6), V(0, 0.4, -2.3), 0.2, 0.08, 6); // cola
  palo(o, PATINA, V(0, 0.45, -2.25), V(0, 0.02, -1.6), 0.08, 0.08, 4); // la cola toca el pedestal (tercer apoyo)
  // jinete con el brazo derecho extendido señalando
  const j0 = o.length;
  persona(o, PATINA, 2.05, { manoD: [0.34, 0.98, 0.42], manoI: [-0.12, 0.55, 0.32], capa: true, piernas: 'monta' });
  bola(o, PATINA, V(0, 2.08, 0), 0.24, 0.07, 0.11, 0); // bicornio
  mover(o, j0, new THREE.Matrix4().makeRotationX(-0.42).setPosition(0, 1.35, -0.05));
  mover(o, i0, new THREE.Matrix4().makeScale(1.7, 1.7, 1.7).setPosition(0, y0 - 0.9, 0));
}

// "Amistad" (Plaza Chile): San Martín y O'Higgins abrazados, en piedra, sobre un basamento escalonado.
function amistad(o) {
  caja(o, GRANITO, 6.5, 0.4, 5); caja(o, GRANITO_C, 5.2, 2.6, 3.4, 0, 0.4); caja(o, GRANITO, 5.6, 0.35, 3.8, 0, 3.0);
  caja(o, BRONCE, 2.4, 0.7, 0.06, 0, 1.6, 1.72);
  const i0 = o.length;
  persona(o, PIEDRA, 4.3, { manoD: [0.06, 0.66, 0.08], manoI: [-0.3, 0.45, 0.06], capa: true });
  mover(o, i0, new THREE.Matrix4().makeRotationY(-0.5).setPosition(-0.45, 3.35, 0));
  const i1 = o.length;
  persona(o, PIEDRA, 4.2, { manoD: [0.3, 0.45, 0.06], manoI: [-0.06, 0.66, 0.08], capa: true });
  mover(o, i1, new THREE.Matrix4().makeRotationY(0.5).setPosition(0.45, 3.35, 0));
}

// Loba capitolina con Rómulo y Remo (Plaza Italia)
function loba(o) {
  caja(o, TRAVERTINO, 2.6, 0.3, 1.6); caja(o, TRAVERTINO, 2.2, 1.9, 1.1, 0, 0.3); caja(o, TRAVERTINO, 2.5, 0.22, 1.4, 0, 2.2);
  const y = 2.42, i0 = o.length;
  palo(o, BRONCE, V(-0.75, 0.85, 0), V(0.7, 0.9, 0), 0.3, 0.33, 10);
  bola(o, BRONCE, V(0.75, 0.92, 0), 0.32, 0.36, 0.3); bola(o, BRONCE, V(-0.78, 0.85, 0), 0.3);
  palo(o, BRONCE, V(0.85, 1.05, 0), V(1.2, 1.45, 0), 0.2, 0.15, 8);
  palo(o, BRONCE, V(1.2, 1.45, 0), V(1.62, 1.32, 0), 0.15, 0.06, 6); // hocico (cabeza girada hacia el frente)
  for (const s of [-1, 1]) {
    palo(o, BRONCE, V(1.18, 1.55, s * 0.1), V(1.12, 1.78, s * 0.12), 0.07, 0.02, 4);
    palo(o, BRONCE, V(0.75, 0.8, s * 0.18), V(0.78, 0, s * 0.2), 0.1, 0.07);
    palo(o, BRONCE, V(-0.8, 0.8, s * 0.18), V(-0.85, 0, s * 0.2), 0.12, 0.07);
  }
  palo(o, BRONCE, V(-1.05, 0.95, 0), V(-1.4, 0.35, 0), 0.08, 0.04, 5);
  // mellizos mamando
  for (const s of [-1, 1]) { const g0 = o.length; persona(o, BRONCE, 0.55, { manoD: [0.2, 0.75, 0.2], manoI: [-0.2, 0.75, 0.2], piernas: 'monta', det: 0 }); mover(o, g0, new THREE.Matrix4().makeRotationY(s * 0.6 + PI / 2).setPosition(s * 0.25, 0.02, s * 0.35)); }
  mover(o, i0, new THREE.Matrix4().makeTranslation(0, y, 0));
}

function busto(o) {
  caja(o, GRANITO, 1.3, 0.25, 1.3); caja(o, GRANITO_C, 0.75, 1.55, 0.75, 0, 0.25); caja(o, GRANITO, 0.95, 0.15, 0.95, 0, 1.8);
  bola(o, BRONCE, V(0, 2.18, 0), 0.4, 0.26, 0.22); palo(o, BRONCE, V(0, 2.3, 0), V(0, 2.48, 0), 0.08);
  bola(o, BRONCE, V(0, 2.62, 0.02), 0.15, 0.19, 0.17);
}

// Friso "La Libertad, esa gesta anónima" (1995): muro en curva con figuras en relieve.
function friso(o) {
  const n = 9, R = 60, a0 = -0.15;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / (n - 1)) * (2 * -a0);
    const i0 = o.length;
    caja(o, '#b7aea0', 2.05, 2.9, 0.55, 0, 0, 0);
    caja(o, '#9d9486', 2.1, 0.25, 0.7, 0, 2.9, 0);
    const f0 = o.length;
    persona(o, '#7d6f5c', 1.7 + (k % 3) * 0.15, { manoD: [0.28, 0.75 + (k % 2) * 0.2, 0.05], manoI: [-0.28, 0.5 + ((k + 1) % 2) * 0.35, 0.05], det: 0 });
    mover(o, f0, new THREE.Matrix4().makeScale(1, 1, 0.35).setPosition(0, 0.5, 0.3));
    mover(o, i0, new THREE.Matrix4().makeRotationY(-a).setPosition(Math.sin(a) * R, 0, R - Math.cos(a) * R));
  }
}

// "Todo por amor" (Plaza Italia): Dante y Beatriz sobre la fuente renovada
function dante(o) {
  cil(o, TRAVERTINO, 1.5, 1.3, 1.0, 0, 0, 0, 16); cil(o, TRAVERTINO, 0.9, 0.8, 0.8, 0, 1.0, 0, 12);
  const i0 = o.length;
  persona(o, BRONCE, 3.0, { manoD: [0.32, 0.72, 0.4], manoI: [-0.15, 0.5, 0.12], tunica: true, capa: true });
  bola(o, BRONCE, V(0, 2.88, -0.02), 0.2, 0.12, 0.21, 0); // capucha
  mover(o, i0, new THREE.Matrix4().makeRotationY(0.25).setPosition(-0.35, 1.8, 0));
  const i1 = o.length;
  persona(o, BRONCE, 2.6, { manoD: [0.2, 0.95, 0.25], manoI: [-0.3, 0.8, 0.2], tunica: true });
  mover(o, i1, new THREE.Matrix4().makeRotationY(-0.6).setPosition(0.55, 1.8, 0.35));
}

// Monumento a la Hermandad Hispano-Argentina (Plaza España): exedra de travertino del polígono de OSM,
// friso en bajorrelieve y, sobre el pilar central, las figuras de España y la Argentina.
function hermandad(o, p, mundo) {
  const sh = new THREE.Shape();
  for (let i = 0; i < p.length; i += 2) i ? sh.lineTo(p[i], p[i + 1]) : sh.moveTo(p[i], p[i + 1]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2.6, bevelEnabled: false });
  g.rotateX(-PI / 2); g.translate(0, SUELO - 0.1, 0);
  o.push([g, TRAVERTINO]);
  const c = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false });
  c.rotateX(-PI / 2); c.translate(0, SUELO + 2.5, 0);
  o.push([c, '#d2c5aa']);
  // pilar central hacia la fuente
  let cx = 0, cy = 0; const n = p.length / 2;
  for (let i = 0; i < p.length; i += 2) { cx += p[i]; cy += p[i + 1]; }
  cx /= n; cy /= n;
  const fx = 308.2 - cx, fy = -379.9 - cy;
  const i0 = o.length;
  caja(o, TRAVERTINO, 3.0, 6.2, 1.8); caja(o, '#d2c5aa', 3.4, 0.4, 2.2, 0, 6.2);
  caja(o, '#b9a988', 2.4, 1.2, 0.06, 0, 3.2, 0.92); // relieve
  const f0 = o.length;
  persona(o, '#ece4d2', 2.6, { manoD: [0.16, 0.5, 0.1], manoI: [-0.3, 0.95, 0.1], tunica: true });
  mover(o, f0, new THREE.Matrix4().makeRotationY(-0.2).setPosition(-0.6, 6.6, 0));
  const f1 = o.length;
  persona(o, '#ece4d2', 2.6, { manoD: [0.3, 0.95, 0.1], manoI: [-0.16, 0.5, 0.1], tunica: true });
  mover(o, f1, new THREE.Matrix4().makeRotationY(0.2).setPosition(0.6, 6.6, 0));
  mover(o, i0, enSitio(cx, cy, SUELO - 0.1, rumbo(fx, fy)));
  return [cx, cy];
}

// Juegos infantiles: hamacas y tobogán sobre piso de caucho
function juegos(o, rr, planos, m) {
  const piso = new THREE.CylinderGeometry(5.5, 5.5, 0.05, 20); piso.translate(0, 0.03, 0); piso.applyMatrix4(m); planos.push([piso, '#a04a36']);
  const cols = ['#d23a2a', '#f0b323', '#2a6fc9', '#3aa357'];
  const c1 = cols[(rr() * 4) | 0], c2 = cols[(rr() * 4) | 0];
  // hamacas
  for (const s of [-1, 1]) {
    palo(o, c1, V(s * 2, 0, -3.6), V(s * 2, 2.6, -3), 0.06); palo(o, c1, V(s * 2, 0, -2.4), V(s * 2, 2.6, -3), 0.06);
  }
  palo(o, c1, V(-2.1, 2.6, -3), V(2.1, 2.6, -3), 0.06);
  for (const x of [-1, 1]) {
    for (const d of [-0.22, 0.22]) palo(o, '#555555', V(x + d, 2.58, -3), V(x + d, 0.5, -3), 0.015, 0.015, 3);
    caja(o, '#222222', 0.5, 0.05, 0.22, x, 0.48, -3);
  }
  // tobogán
  caja(o, c2, 1.3, 0.1, 1.3, 2.5, 1.6, 2);
  for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) palo(o, c2, V(2.5 + dx, 0, 2 + dz), V(2.5 + dx, 2.5, 2 + dz), 0.05);
  const techo = new THREE.ConeGeometry(1.05, 0.8, 4); techo.rotateY(PI / 4); techo.translate(2.5, 2.9, 2); o.push([techo, cols[(rr() * 4) | 0]]);
  for (let k = 0; k < 5; k++) caja(o, '#777777', 0.6, 0.05, 0.12, 2.5, 0.3 * k + 0.2, 0.6 - k * 0.05);
  const tob = new THREE.BoxGeometry(0.7, 0.06, 3.2); tob.rotateX(-0.5); tob.translate(2.5, 0.85, 4.05); o.push([tob, '#f0b323']);
  // calesita / sube y baja
  palo(o, '#2a6fc9', V(-2.8, 0.45, 2.5), V(-1.2, 0.45, 2.5), 0.06);
  caja(o, '#f0b323', 3.2, 0.06, 0.3, -2, 0.5, 2.5);
}

// Teatro Abierto de Plaza Independencia: gradas en abanico mirando al escenario
function teatroAbierto(o) {
  const cx = 27, cy = 72, n = 6, r0 = 10.5, r1 = 17.2, a0 = (79 * PI) / 180, a1 = (301 * PI) / 180;
  for (let i = 0; i < n; i++) {
    const ri = r0 + ((r1 - r0) * i) / n, re = r0 + ((r1 - r0) * (i + 1)) / n; // el escalón siguiente tapa el resto
    const sh = new THREE.Shape();
    sh.absarc(cx, cy, re, a0, a1, false);
    sh.absarc(cx, cy, ri, a1, a0, true);
    const h = 0.42 * (i + 1);
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 16 });
    g.rotateX(-PI / 2); g.translate(0, SUELO - 0.05, 0);
    o.push([g, i % 2 ? '#b9b2a6' : '#c3bcb0']);
  }
  // escenario
  const e = new THREE.CylinderGeometry(7, 7, 0.5, 28);
  e.translate(cx + 2, SUELO + 0.2, -cy);
  o.push([e, '#9e968a']);
}

// ------------------------------------------------------------------ fuentes
function dentro(o, x, y) {
  let c = false;
  for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) {
    const xi = o[i], yi = o[i + 1], xj = o[j], yj = o[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function areaFirmada(o) { let a = 0; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) a += o[j] * o[i + 1] - o[i] * o[j + 1]; return a / 2; }

// Pretil revestido (azulejos o venecitas) alrededor del agua: un tramo por lado, con UV en metros.
function pretil(o, uMetro, vAlto, alto = 0.72, yc = SUELO + 0.26) {
  const geos = [], ccw = areaFirmada(o) > 0;
  for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) {
    const ax = o[j], ay = o[j + 1], bx = o[i], by = o[i + 1];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 0.05) continue;
    let nx = (by - ay) / L, ny = -(bx - ax) / L;
    if (!ccw) { nx = -nx; ny = -ny; }
    const g = new THREE.BoxGeometry(L + 0.34, alto, 0.34);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (L + 0.34) / uMetro, uv.getY(k) * vAlto);
    g.rotateY(Math.atan2(by - ay, bx - ax));
    g.translate((ax + bx) / 2 + nx * 0.12, yc, -((ay + by) / 2 + ny * 0.12));
    geos.push(g);
  }
  return geos;
}

function chorro(jets, x, y, h, r = 0.09) {
  // columna de agua y la corona que cae en paraguas
  const g = new THREE.CylinderGeometry(r * 0.5, r, h, 5, 1, true); g.translate(x, SUELO + 0.15 + h / 2, -y); jets.push(g);
  const hc = Math.min(1.0, h * 0.3), c = new THREE.ConeGeometry(r * 2.6 + h * 0.04, hc, 6, 1, true); c.translate(x, SUELO + 0.15 + h - hc / 2, -y); jets.push(c);
}

// ------------------------------------------------------------------ fundido
// Colores por vértice en lineal; lo que pasa de 1 se emite (el vidrio de los faroles), así monumentos,
// faroles, gradas y juegos de una plaza van en una sola malla.
const MAT_PLAZA = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
MAT_PLAZA.onBeforeCompile = (sh) => {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 brillo = max(vColor.rgb - 1.0, 0.0);\ndiffuseColor.rgb = min(diffuseColor.rgb, vec3(1.0));')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += brillo;');
};
MAT_PLAZA.customProgramCacheKey = () => 'plazaBrillo';
const _c = new THREE.Color();
function sinFondo(g) {
  const N = g.attributes.normal, P = g.attributes.position, n = P.count, quedan = [];
  const piso = SUELO + 0.15;
  for (let t = 0; t < n; t += 3) {
    const abajo = N.getY(t) < -0.5 && P.getY(t) < piso && P.getY(t + 1) < piso && P.getY(t + 2) < piso;
    if (!abajo) quedan.push(t);
  }
  if (quedan.length * 3 === n) return g;
  const ng = new THREE.BufferGeometry();
  for (const [nombre, attr] of Object.entries(g.attributes)) {
    const it = attr.itemSize, a = new attr.array.constructor(quedan.length * 3 * it);
    quedan.forEach((t, j) => a.set(attr.array.subarray(t * it, (t + 3) * it), j * 3 * it));
    ng.setAttribute(nombre, new THREE.BufferAttribute(a, it));
  }
  return ng;
}
function fundir(lista) {
  const geos = lista.map(([g0, col]) => {
    const g = sinFondo(g0.index ? g0.toNonIndexed() : g0); // las caras de abajo apoyadas en el piso no se ven
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (col.isColor) _c.copy(col); else _c.set(col).convertSRGBToLinear();
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  });
  return new THREE.Mesh(mergeGeometries(geos), MAT_PLAZA);
}

// ------------------------------------------------------------------ armado
// Todo lo de una plaza cuelga de un solo chunk (el de su centro): menos llamadas de dibujo que repartirlo
// entre los chunks que pisa. Como los árboles y los autos, se recorta antes que los edificios (c.menores).
const NOMBRES = ['Plaza Independencia', 'Plaza San Martín', 'Plaza Chile', 'Plaza Italia', 'Plaza España', 'Plazoleta Pellegrini'];
function anclas(mundo) {
  const centros = [];
  for (const n of NOMBRES) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of mundo.mapa.plazas) {
      if (p.name !== n) continue;
      for (const s of p.side) for (let i = 0; i < s.o.length; i += 2) { x0 = Math.min(x0, s.o[i]); x1 = Math.max(x1, s.o[i]); y0 = Math.min(y0, s.o[i + 1]); y1 = Math.max(y1, s.o[i + 1]); }
    }
    if (x0 < x1) centros.push([(x0 + x1) / 2, (y0 + y1) / 2, mundo.chunk((x0 + x1) / 2, (y0 + y1) / 2)]);
  }
  return (x, y) => {
    let mejor = null, d = 140;
    for (const [cx, cy, c] of centros) { const e = Math.hypot(x - cx, y - cy); if (e < d) { d = e; mejor = c; } }
    return mejor || mundo.chunk(x, y);
  };
}
// instancias agrupadas por ancla: items [x, y, ang, y0, escala?, color?]
function instancias(ancla, items, geo, mat, sombra, sinAO) {
  const por = new Map(), hechas = [];
  for (const it of items) { const c = ancla(it[0], it[1]); (por.get(c) || por.set(c, []).get(c)).push(it); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const [c, a] of por) {
    const im = new THREE.InstancedMesh(geo, mat, a.length);
    a.forEach((it, k) => {
      q.setFromAxisAngle(ARRIBA, it[2]);
      const e = it[4] || [1, 1, 1];
      m4.compose(V(it[0], it[3], -it[1]), q, V(e[0], e[1], e[2]));
      im.setMatrixAt(k, m4);
      if (it[5]) im.setColorAt(k, it[5]);
    });
    im.computeBoundingSphere();
    im.castShadow = sombra; im.receiveShadow = true;
    c.grupo.add(im); MALLAS.push(im); hechas.push([c, im]); (c.menores ||= []).push(im);
    if (sinAO) sinAO.push(im);
  }
  return hechas;
}

export function plazas(mundo) {
  const D = mundo.mapa.plazaDet;
  if (!D) return;
  mundo.mallasPlazas = MALLAS;
  const ancla = anclas(mundo);
  const porChunk = new Map(); // chunk → {piezas: [[geo, color]], jets: [geo], azulejo: [geo], venecitas: [geo]}
  const de = (x, y) => {
    const c = ancla(x, y);
    let e = porChunk.get(c);
    if (!e) { e = { piezas: [], planos: [], jets: [], azulejo: [], venecitas: [], sombra: [] }; porChunk.set(c, e); }
    return e;
  };
  const colocar = (fn, x, y, ang, y0 = SUELO - 0.05, ...args) => {
    const o = de(x, y).piezas, i0 = o.length;
    fn(o, ...args);
    mover(o, i0, enSitio(x, y, y0, ang));
  };
  const rr = TX.rng(808);
  for (const m of D.monumentos) {
    if (m.k === 'hermandad') { const [cx, cy] = [m.p[0], m.p[1]]; hermandad(de(cx, cy).piezas, m.p, mundo); continue; }
    if (m.k === 'sanmartin') colocar(sanMartin, m.x, m.y, rumbo(-1, 0)); // mira al oeste, hacia la cordillera
    else if (m.k === 'amistad') colocar(amistad, m.x, m.y, rumbo(0.2, 1)); // de frente a la fuente de venecitas
    else if (m.k === 'loba') colocar(loba, m.x, m.y, rumbo(0.1, 1));
    else if (m.k === 'friso') colocar(friso, m.x, m.y, rumbo(81.5 - m.x, -16.1 - m.y));
    else if (m.k === 'busto') colocar(busto, m.x, m.y, rr() * PI * 2);
  }
  for (const f of D.fuentes) {
    const e = de(f.x, f.y);
    if (f.k === 'azulejo') {
      e.azulejo.push(...pretil(f.o, 1.2, 1.2));
      // fuente de dos tazas revestida en azulejos
      const t = new THREE.CylinderGeometry(1.6, 1.2, 0.5, 16); t.translate(f.x, SUELO + 0.6, -f.y);
      const p = new THREE.CylinderGeometry(0.35, 0.5, 1.2, 10); p.translate(f.x, SUELO + 0.1, -f.y);
      const t2 = new THREE.CylinderGeometry(0.9, 0.6, 0.35, 14); t2.translate(f.x, SUELO + 1.55, -f.y);
      const p2 = new THREE.CylinderGeometry(0.2, 0.28, 0.9, 8); p2.translate(f.x, SUELO + 1.0, -f.y);
      e.azulejo.push(t, p, t2, p2);
      chorro(e.jets, f.x, f.y, 2.6, 0.07);
    } else if (f.k === 'mosaico') {
      const t = new THREE.CylinderGeometry(1.2, 1.0, 0.7, 16); t.translate(f.x, SUELO + 0.35, -f.y);
      e.venecitas.push(...pretil(f.o, 2.0, 1), t);
      chorro(e.jets, f.x, f.y, 2.2, 0.08);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; chorro(e.jets, f.x + Math.cos(a) * 2.3, f.y + Math.sin(a) * 2.3, 1.1, 0.05); }
    } else if (f.k === 'dante') {
      const o = e.piezas, i0 = o.length;
      dante(o);
      mover(o, i0, enSitio(f.x, f.y, SUELO - 0.1, rumbo(0, -1)));
      for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; chorro(e.jets, f.x + Math.cos(a) * 4.6, f.y + Math.sin(a) * 4.6, 1.4 + (k % 2) * 0.9, 0.06); }
    } else if (f.k === 'bandera') {
      // fuente de aguas danzantes: hileras de chorros dentro de la medialuna
      const o = f.o;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); y0 = Math.min(y0, o[i + 1]); y1 = Math.max(y1, o[i + 1]); }
      const r2 = TX.rng(17);
      for (let x = x0 + 2; x < x1; x += 4.2) for (let y = y0 + 2; y < y1; y += 4.2) {
        if (!dentro(o, x, y)) continue;
        chorro(e.jets, x, y, 1.0 + r2() * 3.0, 0.06);
      }
    } else if (f.k === 'carrara') {
      // Plazoleta Pellegrini: fuente octogonal de mármol blanco de Carrara con taza central. El surtidor,
      // chico, va opaco en la malla de colores: sin malla transparente aparte.
      const o = e.piezas;
      for (const g of pretil(f.o, 1, 1, 0.58, SUELO + 0.27)) o.push([g, CARRARA]);
      const i0 = o.length;
      cil(o, CARRARA, 0.62, 0.5, 0.3, 0, 0.12, 0, 8);
      cil(o, CARRARA, 0.3, 0.22, 0.95, 0, 0.4, 0, 8);
      cil(o, CARRARA, 0.3, 1.15, 0.32, 0, 1.3, 0, 12);
      cil(o, CARRARA, 0.12, 0.42, 0.2, 0, 1.62, 0, 10);
      bola(o, CARRARA, V(0, 1.9, 0), 0.13, 0.13, 0.13, 0);
      mover(o, i0, enSitio(f.x, f.y, SUELO - 0.02, 0));
      const jets = [];
      chorro(jets, f.x, f.y, 2.1, 0.05);
      for (const g of jets) e.planos.push([g, AGUA_CLARA]);
    } else {
      // simples: un surtidor en el medio si cae en el agua
      if (dentro(f.o, f.x, f.y)) chorro(e.jets, f.x, f.y, 1.8, 0.07);
    }
  }
  for (const [x, y] of D.juegos) {
    const ang = rr() * PI * 2;
    colocar(juegos, x, y, ang, SUELO - 0.02, TX.rng(((x * 13 + y * 7) | 0) >>> 0 || 3), de(x, y).planos, enSitio(x, y, SUELO - 0.02, ang));
  }
  if (D.gradas.length) {
    const o = de(27, 72).planos;
    teatroAbierto(o);
  }

  faroles(mundo, D.faroles, de);
  bancosAzulejo(mundo, de);
  if (D.pellegrini) pellegrini(D.pellegrini, de);
  bancosHierro(mundo, de);

  // materiales compartidos (una llamada por material y chunk)
  const mJet = new THREE.MeshStandardMaterial({ color: 0xeef6ff, emissive: 0x1a2630, transparent: true, opacity: 0.36, roughness: 0.08, depthWrite: false });
  const mAz = new THREE.MeshStandardMaterial({ map: TX.texAzulejoSevillano(), roughness: 0.22, metalness: 0.0 });
  const mVe = new THREE.MeshStandardMaterial({ map: TX.texVenecitasChile(), roughness: 0.3 });
  const sombra = !!(mundo.luz && mundo.luz.castShadow); // monumentos y fuentes proyectan en todas las calidades
  // las palmeras, como el resto de los árboles, solo dan sombra donde los árboles la dan
  palmeras(mundo, ancla, sombra && mundo.calidad.sombraArboles ? de : null);
  // Sombra de sólidos cerrados: three dibuja en el mapa de sombras solo las caras de espaldas a la luz
  // (shadowSide = BackSide para materiales de una cara). El sol no se mueve, así que se eligen acá una vez.
  const sol = mundo.luz ? mundo.luz.position.clone().sub(mundo.luz.target.position).normalize() : ARRIBA;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3();
  const soloPos = (g) => {
    const P = (g.index ? g.toNonIndexed() : g).attributes.position, out = [];
    for (let t = 0; t < P.count; t += 3) {
      a.fromBufferAttribute(P, t); b.fromBufferAttribute(P, t + 1); cc.fromBufferAttribute(P, t + 2);
      b.sub(a); cc.sub(a);
      if (b.cross(cc).dot(sol) > 0) continue; // mira al sol: en el mapa de sombras no se dibuja
      for (let k = 0; k < 3; k++) out.push(P.getX(t + k), P.getY(t + k), P.getZ(t + k));
    }
    const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return n;
  };
  const mSombra = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  for (const [c, e] of porChunk) {
    // lo que se ve no proyecta: la sombra de toda la plaza (monumentos, revestidos y palmeras) la dibuja una
    // sola malla que ve solo la cámara de sombras (capa 1); lo visible va todo en una malla de colores
    if (sombra) for (const [g] of e.piezas) e.sombra.push(soloPos(g));
    const lista = e.piezas.concat(e.planos);
    if (lista.length) {
      const m = fundir(lista);
      m.castShadow = false; m.receiveShadow = true; c.grupo.add(m); MALLAS.push(m); (c.menores ||= []).push(m);
    }
    for (const [geos, mat] of [[e.azulejo, mAz], [e.venecitas, mVe]]) {
      if (!geos.length) continue;
      const m = new THREE.Mesh(mergeGeometries(geos.map((g) => { const n = g.index ? g.toNonIndexed() : g; return n; })), mat);
      m.castShadow = false; m.receiveShadow = true; c.grupo.add(m); MALLAS.push(m); (c.menores ||= []).push(m);
      if (sombra) e.sombra.push(soloPos(m.geometry));
    }
    if (e.jets.length) {
      const m = new THREE.Mesh(mergeGeometries(e.jets.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; })), mJet);
      m.renderOrder = 2; c.grupo.add(m); MALLAS.push(m); (c.menores ||= []).push(m);
    }
    if (e.sombra.length) {
      const m = new THREE.Mesh(mergeGeometries(e.sombra), mSombra);
      m.layers.set(1); m.castShadow = true; m.receiveShadow = false; c.grupo.add(m); MALLAS.push(m); (c.menores ||= []).push(m);
    }
  }
}

// Farol colonial de fundición de las plazas: base, fuste estriado, capitel y farol de cuatro caras.
function faroles(mundo, lista, de) {
  const p = [];
  // ~50 triángulos: sin tapas ocultas
  const b = new THREE.CylinderGeometry(0.17, 0.25, 0.6, 6, 1, true); b.translate(0, 0.3, 0); p.push(b);
  const f = new THREE.CylinderGeometry(0.06, 0.09, 2.95, 6, 1, true); f.translate(0, 2.07, 0); p.push(f);
  const k = new THREE.CylinderGeometry(0.16, 0.06, 0.24, 6, 1, true); k.translate(0, 3.6, 0); p.push(k);
  const techo = new THREE.ConeGeometry(0.34, 0.34, 4, 1, true); techo.rotateY(PI / 4); techo.translate(0, 4.44, 0); p.push(techo);
  const poste = mergeGeometries(p.map((g) => { g.deleteAttribute('uv'); return g.toNonIndexed(); }));
  // farol abierto arriba: la tapa superior queda bajo el techo
  const vidrio = new THREE.CylinderGeometry(0.25, 0.17, 0.56, 4, 1, true); vidrio.rotateY(PI / 4); vidrio.translate(0, 4.0, 0);
  const fondo = new THREE.CircleGeometry(0.17, 4); fondo.rotateX(PI / 2); fondo.rotateY(PI / 4); fondo.translate(0, 3.72, 0);
  const vidrioG = mergeGeometries([vidrio.toNonIndexed(), fondo.toNonIndexed()].map((g) => { g.deleteAttribute('uv'); return g; }));
  // vidrio: blanco cálido + brillo ámbar (lo que pasa de 1 lo emite MAT_PLAZA)
  const luz = new THREE.Color(0xffc878).convertSRGBToLinear().multiplyScalar(1.1);
  const cV = new THREE.Color(1 + luz.r, 1 + luz.g, 1 + luz.b);
  for (const [x, y] of lista) {
    const m = enSitio(x, y, SUELO - 0.02, 0), o = de(x, y).planos;
    o.push([poste.clone().applyMatrix4(m), '#26282c'], [vidrioG.clone().applyMatrix4(m), cV]);
  }
}

// Palmeras (fénix y washingtonias) de las plazas: tronco escamado y corona de hojas arqueadas,
// en una sola geometría con un atlas (izquierda hoja con transparencia, derecha tronco).
function atlasPalmera() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d');
  const fr = TX.texFronda().image;
  x.drawImage(fr, 0, 0, 64, 256);
  x.fillStyle = '#6e5a40'; x.fillRect(64, 0, 64, 256);
  const r = TX.rng(9);
  for (let y = 0; y < 256; y += 10) for (let k = 0; k < 4; k++) {
    const cx = 64 + k * 16 + ((y / 10) % 2) * 8;
    x.fillStyle = `rgb(${(110 + r() * 40) | 0},${(88 + r() * 30) | 0},${(60 + r() * 20) | 0})`;
    x.beginPath(); x.moveTo(cx, y); x.lineTo(cx + 8, y + 6); x.lineTo(cx, y + 12); x.lineTo(cx - 8, y + 6); x.closePath(); x.fill();
  }
  const t = TX.texDeCanvas(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
function geoPalmera(liviana) {
  const H = 7.5, partes = [];
  const tr = new THREE.CylinderGeometry(0.36, 0.48, H, liviana ? 6 : 10, 1, true); // recto: un solo tramo
  const uv = tr.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.52 + uv.getX(k) * 0.46, uv.getY(k));
  tr.translate(0, H / 2, 0);
  partes.push(tr.toNonIndexed());
  // piña de la copa
  const pi = new THREE.SphereGeometry(0.65, liviana ? 5 : 7, liviana ? 3 : 4); pi.scale(1, 0.8, 1); pi.translate(0, H + 0.1, 0);
  const pu = pi.attributes.uv; for (let k = 0; k < pu.count; k++) pu.setXY(k, 0.55 + pu.getX(k) * 0.4, pu.getY(k));
  partes.push(pi.toNonIndexed());
  // hojas: tiras arqueadas con quiebre en V a lo largo del raquis
  const r = TX.rng(61), NS = liviana ? 2 : 4, nH = liviana ? 15 : 22;
  for (let h = 0; h < nH; h++) {
    const az = (h / nH) * PI * 2 + r() * 0.3;
    const capa = h % 3; // tres pisos: arriba erguidas, medio horizontales, abajo colgando
    const el = [0.95, 0.45, 0.0][capa] + (r() - 0.5) * 0.25, L = 4.2 + r() * 1.2, cae = [0.9, 1.3, 1.9][capa];
    const pos = [], uvs = [];
    const pto = (s, lado) => {
      const d = s * L * Math.cos(el), y = H + 0.2 + s * L * Math.sin(el) - cae * s * s * L * 0.45;
      const ancho = 0.8 * Math.sin(Math.min(1, s * 1.2 + 0.08) * PI) ** 0.6;
      const lat = lado * ancho, alza = Math.abs(lado) * 0.18 * ancho;
      return [Math.cos(az) * d - Math.sin(az) * lat, y + alza, Math.sin(az) * d + Math.cos(az) * lat];
    };
    for (let i = 0; i < NS; i++) {
      const s0 = i / NS, s1 = (i + 1) / NS;
      for (const [la, lb, ua, ub] of [[-1, 0, 0, 0.25], [0, 1, 0.25, 0.5]]) {
        const a = pto(s0, la), b = pto(s0, lb), c = pto(s1, lb), d = pto(s1, la);
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        uvs.push(ua, 1 - s0, ub, 1 - s0, ub, 1 - s1, ua, 1 - s0, ub, 1 - s1, ua, 1 - s1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    // normales hacia arriba: sombreado de copa parejo de los dos lados
    const n = g.attributes.normal;
    for (let k = 0; k < n.count; k++) { const ny = n.getY(k); n.setXYZ(k, n.getX(k) * 0.4, Math.abs(ny) * 0.6 + 0.6, n.getZ(k) * 0.4); }
    partes.push(g);
  }
  return mergeGeometries(partes);
}
function palmeras(mundo, ancla, de) {
  const lista = mundo.mapa.trees.filter((t) => t[3] === 3);
  if (!lista.length) return;
  // como los demás árboles: copa completa cerca y liviana lejos (mismo cambio por distancia, c.lodHojas)
  const geo = geoPalmera(false), geoLejos = geoPalmera(true);
  const mat = new THREE.MeshStandardMaterial({ map: atlasPalmera(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.82 });
  const r = TX.rng(4242);
  const items = lista.map((t) => {
    const e = 0.75 + r() * 0.5;
    return [t[0], t[1], r() * PI * 2, SUELO, [e, e * (0.8 + r() * 0.5), e], new THREE.Color().setHSL(0.2 + r() * 0.05, 0.25, 0.75 + r() * 0.2)];
  });
  for (const [c, im] of instancias(ancla, items, geo, mat, false, mundo.sinAO)) (c.lodHojas ||= []).push({ im, cerca: geo, lejos: geoLejos });
  if (de) {
    // sombra: tronco y una estrella de hojas (~30 triángulos) en la malla de sombra de cada plaza
    const est = new THREE.Shape();
    for (let k = 0; k < 24; k++) { const a = (k / 24) * PI * 2, rr = k % 2 ? 1.6 : 4.6; k ? est.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : est.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const cop = new THREE.ShapeGeometry(est); cop.rotateX(-PI / 2); cop.translate(0, 7.3, 0);
    const tr = new THREE.CylinderGeometry(0.33, 0.45, 7.5, 5, 1, true); tr.translate(0, 3.75, 0);
    const proxy = mergeGeometries([tr.toNonIndexed(), cop.toNonIndexed()]);
    for (const a of ['normal', 'uv']) proxy.deleteAttribute(a);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const it of items) {
      q.setFromAxisAngle(ARRIBA, it[2]);
      m4.compose(V(it[0], it[3], -it[1]), q, V(...it[4]));
      de(it[0], it[1]).sombra.push(proxy.clone().applyMatrix4(m4));
    }
  }
}

// Bancos de Plaza España: banco de mampostería revestido en azulejos sevillanos
function bancosAzulejo(mundo, de) {
  const items = mundo.mapa.bancos.filter((b) => b[3] === 3);
  if (!items.length) return;
  const piezas = [];
  const pz = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv, n = g.attributes.normal;
    for (let k = 0; k < uv.count; k++) {
      const ax = Math.abs(n.getX(k)), ay = Math.abs(n.getY(k));
      const su = ax > 0.5 ? d : w, sv = ay > 0.5 ? d : h;
      uv.setXY(k, uv.getX(k) * su / 1.2, uv.getY(k) * sv / 0.6);
    }
    g.translate(x, y + h / 2, z); piezas.push(g.toNonIndexed());
  };
  pz(2.2, 0.42, 0.5, 0, 0, 0.02); pz(2.3, 0.08, 0.6, 0, 0.42, 0.02);
  pz(2.3, 0.62, 0.14, 0, 0.42, -0.26);
  for (const s of [-1, 1]) pz(0.14, 0.32, 0.6, s * 1.15, 0.5, 0.02);
  const geo = mergeGeometries(piezas);
  // horneados en la misma malla que el pretil de azulejos de la fuente (una llamada para toda la plaza)
  for (const [x, y, ang] of items) de(x, y).azulejo.push(geo.clone().applyMatrix4(enSitio(x, y, SUELO - 0.02, ang)));
}

// Plazoleta Pellegrini (Alem entre Primitivo de la Reta y San Juan): balaustrada blanca con pilares, cadenas
// en la entrada de Alem, pérgolas de columnas de mármol con vigas de hierro y canteros con flores.
// Lo que da sombra (pilares, zócalo, pasamanos, pérgolas) va con las piezas; balaustres, cadenas y flores
// no proyectan.
function pellegrini(P, de) {
  // balaustres: tronco de cono de cinco caras sin tapas (las cubren zócalo y pasamanos)
  const bal = new THREE.CylinderGeometry(0.05, 0.085, 0.58, 5, 1, true); bal.translate(0, 0.53, 0);
  for (const ln of P.bal) {
    const e = de(ln[0], ln[1]);
    const pilar = (x, y, ang) => {
      const o = e.piezas, i0 = o.length;
      caja(o, CARRARA, 0.42, 0.98, 0.42); o[o.length - 1][0] = sinCara(o[o.length - 1][0], 2); caja(o, CARRARA, 0.5, 0.08, 0.5, 0, 0.98);
      const remate = soloArriba(new THREE.OctahedronGeometry(1, 0)); remate.rotateY(PI / 4); remate.scale(0.17, 0.2, 0.17); remate.translate(0, 1.06, 0);
      o.push([remate, CARRARA]); // remate piramidal sobre el capitel
      mover(o, i0, enSitio(x, y, SUELO - 0.02, ang));
    };
    for (let i = 2; i < ln.length; i += 2) {
      const ax = ln[i - 2], ay = ln[i - 1], bx = ln[i], by = ln[i + 1];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 0.05) continue;
      const ang = Math.atan2(by - ay, bx - ax), m = enSitio((ax + bx) / 2, (ay + by) / 2, SUELO - 0.02, ang);
      const o = e.piezas, i0 = o.length;
      caja(o, CARRARA, L + 0.1, 0.24, 0.4); caja(o, CARRARA, L + 0.1, 0.1, 0.36, 0, 0.82);
      mover(o, i0, m);
      // pilares en las puntas y cada 3 m como mucho; balaustres cada 0.3 m entre pilares
      const n = Math.max(1, Math.ceil(L / 3.2));
      for (let k = 0; k <= n; k++) {
        if (k === 0 && i > 2) continue; // el del vértice ya lo puso el tramo anterior
        pilar(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, ang);
      }
      for (let k = 0; k < n; k++) {
        const tramo = L / n, nb = Math.max(1, Math.floor((tramo - 0.42) / 0.3));
        for (let j = 0; j < nb; j++) {
          const d = (k * tramo + 0.21 + ((j + 0.5) * (tramo - 0.42)) / nb) - L / 2;
          e.planos.push([bal.clone().applyMatrix4(new THREE.Matrix4().makeTranslation(d, 0, 0)).applyMatrix4(m), CARRARA]);
        }
      }
    }
  }
  // cadenas de la entrada: pilar → bolardo de mármol, colgando en catenaria
  for (const [ax, ay, bx, by] of P.cad) {
    const e = de(ax, ay), o = e.piezas, i0 = o.length;
    cil(o, CARRARA, 0.2, 0.16, 0.72, 0, 0, 0, 8); bola(o, CARRARA, V(0, 0.8, 0), 0.14, 0.14, 0.14, 0);
    mover(o, i0, enSitio(bx, by, SUELO - 0.02, 0));
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, y = SUELO + 0.95 * (1 - t) + 0.7 * t - 0.38 * Math.sin(t * PI);
      pts.push(V(ax + (bx - ax) * t, y, -(ay + (by - ay) * t)));
    }
    e.planos.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.055, 4, false), HIERRO]);
  }
  // pérgolas: ocho columnas de mármol, dos vigas y travesaños de hierro, enredadera arriba
  const rv = TX.rng(1929);
  for (const [x, y, ang, L, W] of P.per) {
    const e = de(x, y), o = e.piezas, i0 = o.length;
    for (const cx of [-L / 2, -L / 6, L / 6, L / 2]) for (const cz of [-W / 2, W / 2]) {
      caja(o, CARRARA, 0.46, 0.3, 0.46, cx, 0, cz);
      caja(o, CARRARA, 0.3, 2.3, 0.3, cx, 0.3, cz);
      caja(o, CARRARA, 0.42, 0.14, 0.42, cx, 2.6, cz);
    }
    for (const cz of [-W / 2, W / 2]) caja(o, HIERRO, L + 0.9, 0.26, 0.16, 0, 2.74, cz);
    for (let k = 0, n = Math.round(L / 0.75); k <= n; k++) caja(o, HIERRO, 0.09, 0.12, W + 0.7, -L / 2 + (k * L) / n, 3.0, 0);
    for (let k = 0; k < 3; k++) bola(o, '#6b8c48', V(-L / 2 + 1.2 + rv() * (L - 2.4), 3.2, (rv() - 0.5) * W * 0.5), 0.9 + rv() * 0.5, 0.16, 0.8, 0);
    mover(o, i0, enSitio(x, y, SUELO - 0.02, ang));
  }
  // flores en el borde de los canteros: mata redondeada con racimos de flores encima. Solo la mitad de
  // arriba de cada pieza: la de abajo queda bajo el césped (mata) o dentro de la mata (flores)
  const COLS = ['#b8363a', '#d77aa2', '#dcbc45', '#8a76c4'];
  const mata = soloArriba(new THREE.OctahedronGeometry(1, 0)); mata.scale(0.55, 0.3, 0.3); mata.translate(0, 0.3, 0);
  const flor = soloArriba(new THREE.OctahedronGeometry(1, 0)); flor.scale(0.13, 0.08, 0.11);
  const rf = TX.rng(77);
  for (const [x, y, ang, L, c] of P.flores) {
    const e = de(x, y), m = enSitio(x, y, 0, ang);
    e.planos.push([mata.clone().applyMatrix4(new THREE.Matrix4().makeScale(L / 1.0, 1, 1)).applyMatrix4(m), '#41622d']);
    for (let k = 0; k < 4; k++) {
      const g = flor.clone().translate((rf() - 0.5) * L * 0.8, 0.47 + rf() * 0.05, (rf() - 0.5) * 0.3);
      e.planos.push([g.applyMatrix4(m), COLS[k === 3 ? (c + 1) % 4 : c]]);
    }
  }
}
// triángulos con algún vértice por encima del ecuador (la media pieza de arriba)
function soloArriba(g) {
  g = g.index ? g.toNonIndexed() : g;
  const P = g.attributes.position, keep = [];
  for (let t = 0; t < P.count; t += 3) if (P.getY(t) + P.getY(t + 1) + P.getY(t + 2) > 0) keep.push(t);
  const n = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) { const it = a.itemSize, arr = new Float32Array(keep.length * 3 * it); keep.forEach((t, j) => arr.set(a.array.subarray(t * it, (t + 3) * it), j * 3 * it)); n.setAttribute(k, new THREE.BufferAttribute(arr, it)); }
  return n;
}

// Bancos de hierro forjado con tablas de madera (Plazoleta Pellegrini): en la malla de colores de la plaza
function bancosHierro(mundo, de) {
  const items = mundo.mapa.bancos.filter((b) => b[3] === 4);
  if (!items.length) return;
  const o = [];
  // sin caras que no se ven: tope de la pata delantera (bajo el larguero) y panza de las tablas del asiento
  for (const s of [-0.75, 0.75]) {
    caja(o, HIERRO, 0.07, 0.42, 0.06, s, 0, 0.18); o[o.length - 1][0] = sinCara(o[o.length - 1][0], 2);
    caja(o, HIERRO, 0.07, 0.86, 0.06, s, 0, -0.2);
    caja(o, HIERRO, 0.07, 0.05, 0.46, s, 0.4, -0.01);
  }
  for (let k = 0; k < 3; k++) { caja(o, '#7b5836', 1.8, 0.04, 0.12, 0, 0.44, 0.16 - k * 0.14); o[o.length - 1][0] = sinCara(o[o.length - 1][0], 3); }
  for (let k = 0; k < 2; k++) caja(o, '#7b5836', 1.8, 0.1, 0.035, 0, 0.6 + k * 0.17, -0.23);
  for (const [x, y, ang] of items) {
    const m = enSitio(x, y, SUELO - 0.02, ang), e = de(x, y);
    for (const [g, c] of o) e.planos.push([g.clone().applyMatrix4(m), c]);
  }
}
