// Edificios emblemáticos: la manzana frente a la Plaza Independencia sobre calle Chile, con el
// Plaza Hotel (hoy Park Hyatt, 1922) y su torre nueva detrás y el Teatro Independencia (1925),
// y el Banco de la Nación en la esquina de Necochea y 9 de Julio.
// Fachadas con textura de módulo (color, relieve y rugosidad) y la geometría que da volumen:
// columnas, frontones, cornisas, balaustradas y escalinatas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './texturas.js';
import { T } from './colision.js';

const PI = Math.PI;
const calle = (t) => t === T.VEREDA || t === T.ASFALTO || t === T.ACEQUIA;

// Polígono del mapa en sentido antihorario (el exterior de cada muro queda a la derecha)
export function antihorario(pts) {
  let a2 = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  return a2 < 0 ? pts.slice().reverse() : pts;
}

// Datos de un muro p→q: dirección, normal hacia afuera y punto medio
function muro(p, q) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
  return { p, q, L, ux, uy, nx: uy, ny: -ux, mx: (p[0] + q[0]) / 2, my: (p[1] + q[1]) / 2 };
}

// Marco local de un muro: X a lo largo, Y arriba, Z hacia afuera; origen al pie, en el medio
function marco(m) {
  return new THREE.Matrix4().makeBasis(
    new THREE.Vector3(m.ux, 0, -m.uy), new THREE.Vector3(0, 1, 0), new THREE.Vector3(m.nx, 0, -m.ny),
  ).setPosition(m.mx, 0, -m.my);
}

const caja = (arr, w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y + h / 2, z); arr.push(b); return b; };

// Plano con UV en metros de módulo (para revestir cuerpos salientes con la textura de fachada)
function panel(w, h, anchoMod, altoTex, x, y0, z) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / anchoMod), (uv.getY(i) * h + y0) / altoTex);
  g.translate(x, y0 + h / 2, z);
  return g;
}

// Columna clásica (basa, fuste con éntasis y capitel jónico o corintio) parada en (x, y0, z)
function columna(arr, x, y0, z, alto, r, orden) {
  const plinto = new THREE.BoxGeometry(r * 2.7, 0.28, r * 2.7); plinto.translate(x, y0 + 0.14, z); arr.push(plinto);
  const toro = new THREE.TorusGeometry(r * 1.08, r * 0.24, 6, 18); toro.rotateX(PI / 2); toro.translate(x, y0 + 0.38, z); arr.push(toro);
  const hCap = orden === 'corintio' ? r * 2.6 : r * 1.0;
  const hF = alto - 0.5 - hCap - 0.2;
  const f = new THREE.CylinderGeometry(r * 0.86, r, hF, 18); f.translate(x, y0 + 0.5 + hF / 2, z); arr.push(f);
  const yc = y0 + 0.5 + hF;
  const collarino = new THREE.TorusGeometry(r * 0.88, r * 0.1, 5, 18); collarino.rotateX(PI / 2); collarino.translate(x, yc, z); arr.push(collarino);
  if (orden === 'corintio') {
    // campana con dos coronas de hojas de acanto y volutas en las esquinas
    const campana = new THREE.CylinderGeometry(r * 1.3, r * 0.88, hCap, 16); campana.translate(x, yc + hCap / 2, z); arr.push(campana);
    for (let fila = 0; fila < 2; fila++) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * PI * 2 + fila * (PI / 8);
        const h = new THREE.SphereGeometry(1, 6, 5); h.scale(r * 0.34, hCap * (0.3 - fila * 0.04), r * 0.2);
        h.rotateY(-a);
        const rr = r * (0.98 + fila * 0.14);
        h.translate(x + Math.cos(a) * rr, yc + hCap * (0.3 + fila * 0.3), z + Math.sin(a) * rr);
        arr.push(h);
      }
    }
    for (let k = 0; k < 4; k++) {
      const a = PI / 4 + (k * PI) / 2;
      const v = new THREE.SphereGeometry(r * 0.26, 8, 6); v.translate(x + Math.cos(a) * r * 1.35, yc + hCap * 0.86, z + Math.sin(a) * r * 1.35); arr.push(v);
    }
    caja(arr, r * 3.0, 0.2, r * 3.0, x, yc + hCap, z);
  } else {
    const eq = new THREE.CylinderGeometry(r * 1.1, r * 0.9, hCap * 0.6, 16); eq.translate(x, yc + hCap * 0.3, z); arr.push(eq);
    for (const s of [-1, 1]) { const v = new THREE.CylinderGeometry(r * 0.45, r * 0.45, r * 2.2, 12); v.rotateX(PI / 2); v.translate(x + s * r * 1.05, yc + hCap * 0.45, z); arr.push(v); }
    caja(arr, r * 2.6, 0.18, r * 2.6, x, yc + hCap * 0.8, z);
  }
}

// Balaustrada a lo largo de X (centrada en x0), de alto h, sobre y0, en profundidad z
function balaustrada(arr, largo, x0, y0, z, h = 0.95, paso = 0.3) {
  const n = Math.max(2, Math.floor(largo / paso));
  const perfil = [[0, 0], [0.1, 0], [0.11, 0.1], [0.06, 0.2], [0.11, 0.5], [0.06, 0.66], [0.09, 0.74], [0, 0.74]]
    .map(([a, b]) => new THREE.Vector2(a, b * (h - 0.25) / 0.74));
  const base = new THREE.LatheGeometry(perfil, 6);
  for (let i = 0; i < n; i++) {
    const b = base.clone(); b.translate(x0 - largo / 2 + (i + 0.5) * (largo / n), y0 + 0.12, z); arr.push(b);
  }
  caja(arr, largo, 0.12, 0.34, x0, y0, z);
  caja(arr, largo + 0.06, 0.13, 0.36, x0, y0 + h - 0.13, z);
  // pilares cada ~3 m
  const np = Math.max(1, Math.round(largo / 3));
  for (let i = 0; i <= np; i++) caja(arr, 0.36, h + 0.05, 0.4, x0 - largo / 2 + (i * largo) / np, y0, z);
}

// Frontón triangular macizo con sus cornisas inclinadas
function fronton(arr, base, alto, y0, z0, prof) {
  const t = new THREE.Shape();
  t.moveTo(-base / 2, 0); t.lineTo(base / 2, 0); t.lineTo(0, alto); t.closePath();
  const tri = new THREE.ExtrudeGeometry(t, { depth: prof, bevelEnabled: false });
  tri.translate(0, y0, z0); arr.push(tri);
  const ang = Math.atan2(alto, base / 2), lr = Math.hypot(base / 2, alto) + 0.45;
  for (const s of [-1, 1]) {
    const b = new THREE.BoxGeometry(lr, 0.34, prof + 0.35);
    b.translate(0, 0.17, 0); b.rotateZ(-s * ang);
    b.translate(s * base / 4, y0 + alto / 2 - 0.02, z0 + (prof + 0.35) / 2 - 0.02);
    arr.push(b);
  }
  caja(arr, base + 0.5, 0.3, prof + 0.4, 0, y0 - 0.3, z0 + (prof + 0.4) / 2 - 0.05);
}

// Escudo de Mendoza chico, en bajorrelieve (para tímpanos y paños): piezas [geometría, color]
// listas para juntar con el resto de la piedra en una sola malla de colores por vértice
function escudoChico(escala, x, y, z) {
  const oval = (a0, a1) => {
    const s = new THREE.Shape(); s.moveTo(0, 0);
    for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; s.lineTo(Math.cos(a) * 0.62, Math.sin(a) * 0.8); }
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false });
  };
  const aro = new THREE.TorusGeometry(1, 0.07, 6, 32); aro.scale(0.68, 0.86, 1); aro.translate(0, 0, 0.08);
  const sol = new THREE.CircleGeometry(0.3, 16, 0, PI); sol.translate(0, 0.92, 0.1);
  const piezas = [[oval(0, PI), 0x5aa0dc], [oval(PI, PI * 2), 0xf0eee8], [aro, 0xc99a3a], [sol, 0xd8aa48]];
  for (const [g] of piezas) { g.scale(escala, escala, escala); g.translate(x, y, z); }
  return piezas;
}

// Reviste los muros de un polígono con una textura de módulo; los muros que no dan a la calle
// toman una franja lisa del módulo (u fijo).
function revestir(mundo, pts, H, mat, anchoMod, altoTex, uLiso, aCalle) {
  const pos = [], uv = [], nor = [];
  for (let i = 0; i < pts.length; i++) {
    const m = muro(pts[i], pts[(i + 1) % pts.length]);
    if (m.L < 0.3) continue;
    const deco = aCalle(m);
    const nb = Math.max(1, Math.round(m.L / anchoMod));
    const e = 0.03;
    const A = [m.p[0] + m.nx * e, -(m.p[1] + m.ny * e)], B = [m.q[0] + m.nx * e, -(m.q[1] + m.ny * e)];
    const u0 = deco ? 0 : uLiso, u1 = deco ? nb : uLiso;
    for (const [P, y, u] of [[A, 0, u0], [B, 0, u1], [B, H, u1], [A, 0, u0], [B, H, u1], [A, H, u0]]) {
      pos.push(P[0], y, P[1]); uv.push(u, y / altoTex); nor.push(m.nx, 0, -m.ny);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const malla = new THREE.Mesh(g, mat);
  malla.receiveShadow = true;
  return malla;
}

// Junta listas de geometrías por material en un grupo (una llamada de dibujo por material).
// Cada entrada es [geometrías, material, conUV, color]: las que comparten material se funden juntas;
// con color, se pinta por vértice (para que piedra, granito, madera y escudos vayan en una sola malla).
const MAT_COLOR = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
function juntar(grupo, lista) {
  const porMat = new Map();
  const c = new THREE.Color();
  for (const [arr, mat, conUV, color] of lista) {
    if (!arr.length) continue;
    if (!porMat.has(mat)) porMat.set(mat, []);
    for (const x of arr) {
      const pieza = Array.isArray(x) ? x : [x, color];
      const g = pieza[0].index ? pieza[0].toNonIndexed() : pieza[0];
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(conUV && k === 'uv')) g.deleteAttribute(k);
      if (mat === MAT_COLOR) {
        c.set(pieza[1]).convertSRGBToLinear();
        const n = g.attributes.position.count, col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      porMat.get(mat).push(g);
    }
  }
  for (const [mat, geos] of porMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    grupo.add(m);
  }
}

const matFachada = (t) => new THREE.MeshStandardMaterial({ map: t.color, bumpMap: t.alto, bumpScale: 1.4, roughnessMap: t.rug, roughness: 1 });

// ------------------------------------------------------------------ manzana Chile / Espejo / 25 de Mayo / Sarmiento
// Línea municipal sobre calle Chile y su normal hacia adentro de la manzana (oeste)
const CHILE = { x: -49.8, y: 25.1, dx: 0.2165, dy: 0.9763 };
const ADENTRO = [-CHILE.dy, CHILE.dx];
const RETIRO = 4.4; // la fachada del hotel queda detrás de su terraza elevada
const enManzana = (t, s) => [CHILE.x + CHILE.dx * t + ADENTRO[0] * s, CHILE.y + CHILE.dy * t + ADENTRO[1] * s];
// Lotes del mapa que ocupa el hotel sobre Chile (se reemplazan) y el del fondo (pasa a patio interno)
const LOTES_HOTEL = [[-47.8, 55.4], [-47.8, 86.4], [-46.1, 94.1]];
const LOTE_FONDO = [-58.65, 57.7];

// Lotes del mapa que ocupa el Banco Nación en Necochea y 9 de Julio (los reemplaza el banco)
const LOTES_BANCO = [[475.6, 287.1], [491.8, 301.2], [505.1, 302.9], [510.6, 333.8]];

// Clase de un lote del mapa que arma un edificio emblemático: 'hotel', 'banco', 'fondo' o null
export function claseLoteEmblematico(pts) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  if (LOTES_HOTEL.some(([x, y]) => Math.hypot(cx - x, cy - y) < 1.5)) return 'hotel';
  if (LOTES_BANCO.some(([x, y]) => Math.hypot(cx - x, cy - y) < 1.5)) return 'banco';
  if (Math.hypot(cx - LOTE_FONDO[0], cy - LOTE_FONDO[1]) < 1.5) return 'fondo';
  return null;
}

export function plazaHotel(mundo) {
  const H = 12;
  // largo del frente: desde la esquina de Sarmiento hasta el teatro
  const tN = (100.0 - CHILE.y - ADENTRO[1] * RETIRO) / CHILE.dy;
  const pts = antihorario([enManzana(0.9, RETIRO), enManzana(tN, RETIRO), enManzana(tN, 21), enManzana(0.9, 21)]);
  mundo.lote(pts, H, 6, '#ebe9e4', 22, null);
  // torre del hotel (siete pisos, 2001) retirada detrás de la fachada histórica
  const torre = antihorario([enManzana(16, 15), enManzana(66, 15), enManzana(66, 28), enManzana(16, 28)]);
  mundo.lote(torre, 4.2 + 6 * 3.1 + 0.8, 3, '#e9e8e3', 41, null, 7);

  const tx = TX.texPlazaHotel();
  const mFach = matFachada(tx);
  const sonda = (m) => calle(mundo.m2.tipo(m.mx + m.nx * (RETIRO + 1.5), m.my + m.ny * (RETIRO + 1.5))) || calle(mundo.m2.tipo(m.mx + m.nx * 3, m.my + m.ny * 3));
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  const grupo = mundo.chunk(cx / 4, cy / 4).grupo;
  grupo.add(revestir(mundo, pts, H, mFach, 3.8, 12, 0.03, sonda));

  const piedra = [];
  const mVidrio = new THREE.MeshStandardMaterial({ color: 0x1c2228, roughness: 0.08, metalness: 0.4 });
  const mBronce = new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: 0.35, metalness: 0.8 });

  // muros que dan a la calle: cornisa con vuelo y balaustrada de coronamiento
  const frente = muro(pts[0], pts[1]);
  for (let i = 0; i < pts.length; i++) {
    const m = muro(pts[i], pts[(i + 1) % pts.length]);
    if (!sonda(m)) continue;
    const M = marco(m);
    const loc = [];
    caja(loc, m.L + 0.6, 0.45, 0.55, 0, 10.95, 0.25);
    balaustrada(loc, m.L - 0.6, 0, H, -0.25);
    for (const g of loc) { g.applyMatrix4(M); piedra.push(g); }
  }
  // ---- frente sobre calle Chile (marco local)
  const M = marco(frente), L = frente.L;
  const loc = { piedra: [], basa: [], vidrio: [], madera: [], fachada: [], granito: [], bronce: [] };
  // terraza elevada con balaustrada hasta la línea municipal, cortada por la escalinata central
  const hT = 1.2, anchoEsc = 5.6;
  const tramo = (L - anchoEsc) / 2;
  for (const s of [-1, 1]) {
    const xc = s * (anchoEsc / 2 + tramo / 2);
    caja(loc.basa, tramo, hT, RETIRO, xc, 0, RETIRO / 2);
    balaustrada(loc.piedra, tramo - 0.4, xc, hT, RETIRO - 0.25, 0.9);
  }
  for (const s of [-1, 1]) {
    const b = []; balaustrada(b, RETIRO - 0.4, 0, hT, 0, 0.9);
    for (const g of b) { g.rotateY(PI / 2); g.translate(s * (L / 2 - 0.2), 0, RETIRO / 2); loc.piedra.push(g); }
  }
  // escalinata de granito con descanso
  caja(loc.granito, anchoEsc, hT, 1.6, 0, 0, 0.8);
  for (let k = 0; k < 6; k++) caja(loc.granito, anchoEsc, hT - k * 0.2, 0.47, 0, 0, 1.6 + 0.235 + k * 0.47);
  caja(loc.basa, 0.5, hT + 0.15, RETIRO, -anchoEsc / 2 - 0.25, 0, RETIRO / 2);
  caja(loc.basa, 0.5, hT + 0.15, RETIRO, anchoEsc / 2 + 0.25, 0, RETIRO / 2);
  // cuerpo central saliente revestido con la fachada (tres módulos), con frontis
  const anchoC = 11.4, vuelo = 0.7;
  loc.fachada.push(panel(anchoC, H - 0.6, 3.8, 12, 0, 0, vuelo + 0.01));
  for (const s of [-1, 1]) {
    const lado = panel(vuelo, H - 0.6, 3.8, 12, 0, 0, 0); lado.rotateY(s * PI / 2); lado.translate(s * anchoC / 2, 0, vuelo / 2);
    // u fijo: franja lisa de pilastra
    const uv = lado.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 0.03);
    loc.fachada.push(lado);
  }
  // dos columnas corintias en el ingreso; el entablamento del cuerpo central vuela sobre ellas
  for (const s of [-1, 1]) columna(loc.piedra, s * 2.35, hT, vuelo + 0.75, 9.9 - hT, 0.38, 'corintio');
  caja(loc.piedra, anchoC, 1.05, 1.0, 0, 9.9, vuelo + 0.5);
  caja(loc.piedra, anchoC + 0.6, 0.45, vuelo + 1.35, 0, 10.95, (vuelo + 1.35) / 2);
  fronton(loc.piedra, anchoC + 0.4, 2.6, 11.7, 0, vuelo + 1.3);
  // ingreso: arco con abanico vidriado y puerta giratoria de bronce y vidrio
  caja(loc.piedra, 3.6, 0.3, 0.3, 0, hT, vuelo + 0.15);
  for (const s of [-1, 1]) caja(loc.piedra, 0.35, 3.5, 0.32, s * 1.6, hT, vuelo + 0.16);
  const arco = new THREE.TorusGeometry(1.6, 0.17, 6, 24, PI); arco.translate(0, hT + 3.5, vuelo + 0.16); loc.piedra.push(arco);
  const abanico = new THREE.CircleGeometry(1.45, 20, 0, PI); abanico.translate(0, hT + 3.5, vuelo + 0.06); loc.vidrio.push(abanico);
  caja(loc.vidrio, 2.9, 3.5, 0.08, 0, hT, vuelo + 0.04);
  const giro = new THREE.CylinderGeometry(1.2, 1.2, 2.9, 20, 1, true, -PI / 2, PI); giro.translate(0, hT + 1.45, vuelo); loc.vidrio.push(giro);
  const tapa = new THREE.CylinderGeometry(1.28, 1.28, 0.45, 20, 1, false, -PI / 2, PI); tapa.translate(0, hT + 3.1, vuelo); loc.bronce.push(tapa);
  // cartela ornamental sobre el arco
  const cartela = new THREE.SphereGeometry(1, 12, 8); cartela.scale(1.25, 0.55, 0.18); cartela.translate(0, hT + 5.75, vuelo + 0.05); loc.piedra.push(cartela);

  // lo armado en coordenadas del mundo (cornisas y balaustradas de todos los muros) pasa al marco del frente
  const Minv = M.clone().invert();
  for (const g of piedra) g.applyMatrix4(Minv);
  const local = new THREE.Group();
  juntar(local, [
    [loc.piedra, MAT_COLOR, false, 0xf1efea], [piedra, MAT_COLOR, false, 0xf1efea], [loc.basa, MAT_COLOR, false, 0xdedcd6],
    [loc.granito, MAT_COLOR, false, 0x5d5c5a], [loc.vidrio, mVidrio], [loc.bronce, mBronce], [loc.fachada, mFach, true],
  ]);
  // inscripción PLAZA-HOTEL en el friso del cuerpo central
  const ins = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 0.55),
    new THREE.MeshStandardMaterial({ map: TX.texInscripcion('PLAZA-HOTEL', '#efede8'), roughness: 0.8 }));
  ins.position.set(0, 10.45, vuelo + 1.012);
  local.add(ins);
  local.applyMatrix4(M);
  grupo.add(local);
  // columnas: no se atraviesan (están sobre la terraza, que ya es parte del lote)
  return pts;
}

export function teatroIndependencia(mundo, pts0) {
  let pts = antihorario(pts0);
  // rotar el polígono para que los muros del frente (hacia la plaza) queden seguidos
  const haciaPlaza = (i) => { const m = muro(pts[i], pts[(i + 1) % pts.length]); return m.nx * 0.9763 - m.ny * 0.2165 > 0.9; };
  for (let k = 0; k < pts.length && (!haciaPlaza(0) || haciaPlaza(pts.length - 1)); k++) pts = [...pts.slice(1), pts[0]];
  const H = 15;
  mundo.lote(pts, H, 6, '#cbb9a9', 11, null);
  const tx = TX.texTeatroIndependencia();
  const mFach = matFachada(tx);
  // frente: los muros que miran a la plaza (este), tomados como uno solo
  const plaza = [0.9763, -0.2165];
  let i0 = -1, i1 = -1;
  for (let i = 0; i < pts.length; i++) {
    const m = muro(pts[i], pts[(i + 1) % pts.length]);
    if (m.nx * plaza[0] + m.ny * plaza[1] > 0.9) { if (i0 < 0) i0 = i; i1 = i; }
  }
  const sonda = (m) => calle(mundo.m2.tipo(m.mx + m.nx * 3, m.my + m.ny * 3));
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  const grupo = mundo.chunk(cx / pts.length, cy / pts.length).grupo;
  grupo.add(revestir(mundo, pts, H, mFach, 3.6, 15, 0.1, sonda));

  const mundoP = [];
  const mVidrio = new THREE.MeshStandardMaterial({ color: 0x1c2228, roughness: 0.08, metalness: 0.4 });
  // cornisa con vuelo en los muros a la calle (no en el frente, que tiene su propio entablamento)
  for (let i = 0; i < pts.length; i++) {
    const m = muro(pts[i], pts[(i + 1) % pts.length]);
    if (!sonda(m) || (i >= i0 && i <= i1)) continue;
    const loc = [];
    caja(loc, m.L + 0.5, 0.5, 0.55, 0, 13.6, 0.25);
    for (const g of loc) { g.applyMatrix4(marco(m)); mundoP.push(g); }
  }
  if (i0 < 0) return;
  const fr = muro(pts[i0], pts[(i1 + 1) % pts.length]);
  const L = fr.L;
  const loc = { piedra: [], granito: [], vidrio: [], madera: [], fachada: [] };
  // cuerpos laterales almohadillados, salientes
  const anchoL = 4.2, vueloL = 0.5;
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - anchoL / 2);
    loc.fachada.push(panel(anchoL, H, 3.6, 15, x, 0, vueloL + 0.01));
    const lado = panel(vueloL, H, 3.6, 15, 0, 0, 0); lado.rotateY(-s * PI / 2); lado.translate(x - s * anchoL / 2, 0, vueloL / 2);
    const uv = lado.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, 0.1);
    loc.fachada.push(lado);
    balaustrada(loc.piedra, anchoL - 0.3, x, H, vueloL - 0.2, 1.0);
  }
  caja(loc.granito, L, 0.9, 0.18, 0, 0, 0.09);
  // cuatro columnas corintias
  const zC = 1.75, xs = [-5.5, -2.0, 2.0, 5.5];
  for (const x of xs) {
    columna(loc.piedra, x, 0, zC, 12.5, 0.56, 'corintio');
    const wx = fr.mx + fr.ux * x + fr.nx * zC, wy = fr.my + fr.uy * x + fr.ny * zC;
    mundo.m2.agregarBajo(wx, wy, Math.atan2(fr.uy, fr.ux), 0.65, 0.65, 12);
  }
  // entablamento: arquitrabe, friso con la inscripción y cornisa con modillones
  const anchoE = L - 2 * anchoL + 1.2, profE = zC + 0.75;
  caja(loc.piedra, anchoE, 0.75, profE, 0, 12.5, profE / 2);
  caja(loc.piedra, anchoE, 0.85, profE - 0.1, 0, 13.25, (profE - 0.1) / 2);
  caja(loc.piedra, L + 0.4, 0.5, profE + 0.45, 0, 14.1, (profE + 0.45) / 2);
  for (let x = -L / 2 + 0.5; x <= L / 2 - 0.4; x += 0.7) caja(loc.piedra, 0.22, 0.2, 0.4, x, 13.9, profE + 0.1);
  fronton(loc.piedra, anchoE + 2.2, 2.9, 14.9, 0, profE + 0.2);
  // paño central: puertas de madera, escudo en bajorrelieve y ventanal tripartito
  caja(loc.piedra, 3.6, 0.25, 0.25, 0, 3.9, 0.12);
  caja(loc.madera, 3.1, 3.9, 0.14, 0, 0, 0.07);
  for (const x of [-0.78, 0.78]) caja(loc.vidrio, 0.9, 2.5, 0.16, x, 0.9, 0.08);
  caja(loc.piedra, 3.6, 2.6, 0.12, 0, 4.4, 0.06);
  caja(loc.piedra, 3.7, 0.25, 0.35, 0, 7.0, 0.17);
  caja(loc.vidrio, 3.3, 2.4, 0.08, 0, 7.25, 0.04);
  for (const x of [-1.69, -0.55, 0.55, 1.69]) caja(loc.piedra, 0.12, 2.4, 0.14, x, 7.25, 0.07);
  caja(loc.piedra, 3.3, 0.1, 0.14, 0, 9.0, 0.07);

  const Mf = marco(fr), Minv = Mf.clone().invert();
  for (const g of mundoP) g.applyMatrix4(Minv);
  const local = new THREE.Group();
  juntar(local, [
    [loc.piedra, MAT_COLOR, false, 0xd3c2b3], [mundoP, MAT_COLOR, false, 0xd3c2b3], [loc.granito, MAT_COLOR, false, 0x7f8985],
    [loc.madera, MAT_COLOR, false, 0x6a3f24], [escudoChico(1.0, 0, 5.7, 0.13), MAT_COLOR],
    [loc.vidrio, mVidrio], [loc.fachada, mFach, true],
  ]);
  const ins = new THREE.Mesh(new THREE.PlaneGeometry(anchoE - 1.6, 0.7),
    new THREE.MeshStandardMaterial({ map: TX.texInscripcion('TEATRO INDEPENDENCIA', '#cbb8a8'), roughness: 0.85 }));
  ins.position.set(0, 13.67, profE - 0.1 + 0.015);
  local.add(ins);
  local.applyMatrix4(Mf);
  grupo.add(local);
}

// ------------------------------------------------------------------ Banco de la Nación (Necochea y 9 de Julio)
// Un solo piso muy alto de piedra gris sobre zócalo de granito rojo: columnas jónicas adosadas entre
// ventanales en arco, entablamento con dentículos y ático con balaustradas. En la ochava, un pórtico
// de cuatro columnas exentas con la puerta, el reloj en su cartela y la escalinata entre los granitos.
const ESQ_BANCO = [504.9, 272.3]; // esquina de los lotes sobre la ochava
const POR_NECOCHEA = [-0.9775, 0.2117]; // hacia el oeste por Necochea
const POR_9JULIO = [0.2252, 0.9743]; // hacia el norte por 9 de Julio

const OCH = 5, FRENTE = 35.9, FONDO = 58;
const enBanco = (a, b) => [ESQ_BANCO[0] + POR_NECOCHEA[0] * a + POR_9JULIO[0] * b, ESQ_BANCO[1] + POR_NECOCHEA[1] * a + POR_9JULIO[1] * b];
const PTS_BANCO = antihorario([enBanco(FRENTE, 0), enBanco(OCH, 0), enBanco(0, OCH), enBanco(0, FONDO), enBanco(FRENTE, FONDO)]);

// ¿El punto cae dentro del banco? (para no colgarle carteles de negocios: tiene sus placas de bronce)
export function dentroBancoNacion(x, y) {
  let c = false;
  for (let i = 0, j = PTS_BANCO.length - 1; i < PTS_BANCO.length; j = i++) {
    const [xi, yi] = PTS_BANCO[i], [xj, yj] = PTS_BANCO[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function bancoNacion(mundo) {
  const pts = PTS_BANCO;
  const muros = pts.map((p, i) => muro(p, pts[(i + 1) % pts.length]));
  const iOch = muros.findIndex((m) => Math.abs(m.L - OCH * Math.SQRT2) < 0.3);
  const aCalle = (m) => calle(mundo.m2.tipo(m.mx + m.nx * 3, m.my + m.ny * 3));
  const H = 11.7, TEX_H = 13.2, MOD = 4.0;
  mundo.lote(pts, H, 6, '#cfccc4', 17, null);
  const tx = TX.texBancoNacion();
  const grupo = mundo.chunk(muros[iOch].mx, muros[iOch].my).grupo;
  grupo.add(revestir(mundo, pts, H, matFachada(tx), MOD, TEX_H, 0.06, (m) => m !== muros[iOch] && aCalle(m)));

  const P = { piedra: [], clara: [], granito: [], hierro: [], puerta: [], blanco: [], bronce: [] };
  const aMundo = (lista, M) => { for (const g of lista) g.applyMatrix4(M); };
  for (const m of muros) {
    if (m !== muros[iOch] && !aCalle(m)) continue;
    const L = m.L, M = marco(m), loc = { piedra: [], clara: [], granito: [] };
    const och = m === muros[iOch];
    // zócalo de granito saliente y entablamento: listel, cornisa con dentículos y albardilla
    caja(loc.granito, L + 0.2, 1.6, 0.14, 0, 0, 0.07);
    caja(loc.piedra, L + 0.6, 0.16, 0.34, 0, 10.95, 0.17);
    for (let x = -L / 2 + 0.15; x <= L / 2 - 0.1; x += 0.28) caja(loc.clara, 0.13, 0.16, 0.16, x, 11.0, 0.42);
    caja(loc.piedra, L + 0.9, 0.42, och ? 1.7 : 0.82, 0, 11.16, och ? 0.85 : 0.41);
    caja(loc.clara, L + 1.0, 0.12, och ? 1.8 : 0.9, 0, 11.58, och ? 0.9 : 0.45);
    if (och) {
      // pórtico: entablamento sobre las columnas exentas, columnas, podio de granito y escalinata
      caja(loc.piedra, L, 0.95, 1.2, 0, 10.0, 0.6);
      caja(loc.clara, L, 0.08, 1.25, 0, 10.45, 0.62);
      for (const x of [-2.95, -1.55, 1.55, 2.95]) {
        columna(loc.piedra, x, 1.6, 0.6, 8.4, 0.42, 'jonico');
        const wx = m.mx + m.ux * x + m.nx * 0.6, wy = m.my + m.uy * x + m.ny * 0.6;
        mundo.m2.agregarBajo(wx, wy, Math.atan2(m.uy, m.ux), 0.5, 0.5, 10);
      }
      for (const sg of [-1, 1]) caja(loc.granito, L / 2 - 1.3, 1.6, 1.15, sg * (L / 4 + 0.65), 0, 0.575);
      for (let k = 0; k < 8; k++) caja(loc.granito, 2.6, 0.2 * (k + 1), 0.3, 0, 0, 2.4 - k * 0.3 - 0.15);
      mundo.m2.agregarBajo(m.mx + m.nx * 1.2, m.my + m.ny * 1.2, Math.atan2(m.uy, m.ux), L / 2, 1.2, 0.6);
      // puerta de dos hojas con tableros, dintel con cornisa, cartela con el reloj
      caja(P.puerta, 2.3, 4.5, 0.1, 0, 1.6, 0.05);
      aMundo(P.puerta, M);
      const hojas = [];
      for (const x of [-0.56, 0.56]) {
        caja(hojas, 0.8, 2.2, 0.08, x, 2.0, 0.12);
        caja(hojas, 0.8, 1.4, 0.08, x, 4.4, 0.12);
        caja(hojas, 0.22, 0.12, 0.1, x, 3.95, 0.14);
      }
      caja(hojas, 0.06, 4.5, 0.12, 0, 1.6, 0.11);
      caja(loc.clara, 2.9, 0.22, 0.3, 0, 6.1, 0.15);
      caja(loc.piedra, 3.2, 0.35, 0.45, 0, 6.32, 0.22);
      caja(loc.clara, 2.5, 0.75, 0.16, 0, 6.67, 0.08);
      const reloj = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 28); reloj.rotateX(PI / 2); reloj.translate(0, 8.05, 0.22);
      const aro = new THREE.TorusGeometry(0.47, 0.07, 6, 28); aro.translate(0, 8.05, 0.22);
      loc.clara.push(aro);
      for (const sg of [-1, 1]) {
        const voluta = new THREE.TorusGeometry(0.16, 0.05, 5, 12, PI * 1.5); voluta.rotateZ(sg > 0 ? 0 : PI / 2); voluta.translate(sg * 0.62, 7.75, 0.14);
        const hoja = new THREE.SphereGeometry(1, 8, 6); hoja.scale(0.5, 0.18, 0.1); hoja.rotateZ(sg * 0.5); hoja.translate(sg * 0.55, 8.55, 0.14);
        loc.clara.push(voluta, hoja);
      }
      const remate = new THREE.SphereGeometry(1, 10, 6, 0, PI * 2, 0, PI / 2); remate.scale(0.35, 0.3, 0.12); remate.translate(0, 8.6, 0.12);
      loc.clara.push(remate);
      const ag1 = new THREE.BoxGeometry(0.04, 0.3, 0.02); ag1.translate(0, 8.15, 0.27);
      const ag2 = new THREE.BoxGeometry(0.22, 0.035, 0.02); ag2.translate(0.1, 8.05, 0.27);
      aMundo([reloj], M); P.blanco.push(reloj);
      aMundo([ag1, ag2], M); P.hierro.push(ag1, ag2);
      aMundo(hojas, M); P.puerta.push(...hojas);
      // ático: dados en los extremos y balaustrada al medio, con el mástil
      for (const sg of [-1, 1]) caja(loc.piedra, 1.7, 1.35, 0.9, sg * (L / 2 - 0.85), 11.7, -0.3);
      balaustrada(loc.clara, L - 3.4, 0, 11.7, -0.25, 1.2, 0.38);
      const mastil = new THREE.CylinderGeometry(0.05, 0.07, 6.5, 8); mastil.translate(0, 11.7 + 3.25, -1.2);
      aMundo([mastil], M); P.hierro.push(mastil);
    } else {
      // columnas jónicas adosadas entre los ventanales y ático con balaustradas entre dados
      const nb = Math.max(1, Math.round(L / MOD)), paso = L / nb;
      for (let k = 0; k <= nb; k++) {
        const x = -L / 2 + k * paso;
        columna(loc.piedra, x, 1.6, 0.2, 8.4, 0.4, 'jonico');
        caja(loc.piedra, 0.95, 1.35, 0.9, x, 11.7, -0.3);
        caja(loc.clara, 1.05, 0.1, 1.0, x, 13.05, -0.3);
        if (k < nb) balaustrada(loc.clara, paso - 0.95, x + paso / 2, 11.7, -0.25, 1.2, 0.38);
      }
    }
    for (const k of Object.keys(loc)) { aMundo(loc[k], M); P[k].push(...loc[k]); }
  }
  const local = new THREE.Group();
  juntar(local, [
    [P.piedra, MAT_COLOR, false, 0xcfccc4], [P.clara, MAT_COLOR, false, 0xdad7d0], [P.granito, MAT_COLOR, false, 0x7d4c42],
    [P.puerta, MAT_COLOR, false, 0xb7b3aa], [P.hierro, MAT_COLOR, false, 0x2a2a29], [P.blanco, MAT_COLOR, false, 0xf4f2ec],
  ]);
  // placas de bronce con el nombre a los lados de la escalinata (una sola malla)
  const och = muros[iOch], placas = [];
  for (const sg of [-1, 1]) {
    const g = new THREE.PlaneGeometry(2.1, 0.15); g.translate(sg * (och.L / 4 + 0.65), 0.95, 1.16); placas.push(g);
  }
  const gp = mergeGeometries(placas); gp.applyMatrix4(marco(och));
  local.add(new THREE.Mesh(gp, new THREE.MeshStandardMaterial({
    map: TX.texInscripcion('BANCO DE LA NACIÓN ARGENTINA', '#b38d45', 1344, 96), roughness: 0.35, metalness: 0.8,
  })));
  grupo.add(local);
}

export { muro, marco, caja, panel, columna, balaustrada, fronton, revestir, juntar, MAT_COLOR, matFachada };
