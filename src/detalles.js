import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './texturas.js';
import { T } from './colision.js';

const PI = Math.PI;

// Mismo hash que el shader de fachadas (h13), emulando float32
const f32 = Math.fround;
const fract = (x) => f32(x - Math.floor(x));
export function h13(x, y, z) {
  let a = fract(f32(x * f32(0.1031))), b = fract(f32(y * f32(0.1031))), c = fract(f32(z * f32(0.1031)));
  const d = f32(f32(a * f32(c + 31.32)) + f32(b * f32(b + 31.32)) + f32(c * f32(a + 31.32)));
  a = f32(a + d); b = f32(b + d); c = f32(c + d);
  return fract(f32(f32(a + b) * c));
}

function dentro(px, py, pts) {
  let r = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (((yi > py) !== (yj > py)) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

function instancias(esc, lista, geo, mat, { sombra = false, colores = null, lejos = null } = {}) {
  const porChunk = new Map();
  for (const it of lista) {
    const c = esc.chunk(it.x, it.y);
    let a = porChunk.get(c);
    if (!a) { a = []; porChunk.set(c, a); }
    a.push(it);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const cc = new THREE.Color();
  for (const [c, a] of porChunk) {
    const im = new THREE.InstancedMesh(geo, mat, a.length);
    a.forEach((it, k) => {
      p.set(it.x, it.h ?? 0, -it.y);
      q.setFromAxisAngle(up, it.ang ?? 0);
      s.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      m4.compose(p, q, s);
      im.setMatrixAt(k, m4);
      if (colores) im.setColorAt(k, cc.set(it.color));
    });
    im.computeBoundingSphere();
    im.castShadow = sombra;
    im.receiveShadow = true;
    c.grupo.add(im);
    (c.menores ||= []).push(im);
    // versión liviana para los chunks lejanos (se cambia junto con las copas de los árboles)
    if (lejos) (c.lodHojas ||= []).push({ im, cerca: geo, lejos });
  }
}

// ---------------------------------------------------------------- tanques de agua y salas de máquinas en los techos
export function techos(esc, lista) {
  const r = rng(404);
  const tanques = [], patas = [], salas = [];
  const COL_TANQUE = ['#1c1c1e', '#1c1c1e', '#2a4f7a', '#d8d2c0', '#8a8f94', '#3d5c3a'];
  for (const t of lista) {
    const { pts, h, f } = t;
    if (f < 2) continue;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; }
    cx /= pts.length; cy /= pts.length;
    if (!dentro(cx, cy, pts)) continue;
    const nT = f >= 6 ? 2 + ((r() * 2) | 0) : 1 + (r() < 0.4 ? 1 : 0);
    for (let k = 0; k < nT; k++) {
      const x = cx + (r() - 0.5) * 3, y = cy + (r() - 0.5) * 3;
      if (!dentro(x, y, pts)) continue;
      const alto = f >= 6 ? 2.6 : 0.5;
      const color = COL_TANQUE[(r() * COL_TANQUE.length) | 0];
      tanques.push({ x, y, h: h + alto, color, sy: 0.9 + r() * 0.3, ang: r() * PI });
      patas.push({ x, y, h, sy: alto, ang: r() * PI });
    }
    if (f >= 6 && r() < 0.8) {
      const x = cx + (r() - 0.5) * 2, y = cy + (r() - 0.5) * 2;
      if (dentro(x, y, pts)) salas.push({ x, y, h, ang: r() * PI, sx: 1 + r() * 0.6, sz: 1 + r() * 0.5, color: ['#bdb6aa', '#a8a39b', '#cbc3b4'][(r() * 3) | 0] });
    }
  }
  // tanque tricapa típico (cilindro con tapa)
  const tq = mergeGeometries([
    (() => { const g = new THREE.CylinderGeometry(0.62, 0.62, 1.15, 16, 1); g.translate(0, 0.58, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.2, 0.62, 0.22, 16, 1); g.translate(0, 1.26, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 12, 1); g.translate(0, 1.42, 0); return g; })(),
  ].map((g) => g.toNonIndexed()));
  const mt = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  instancias(esc, tanques, tq, mt, { sombra: esc.calidad.sombraArboles, colores: true });
  // base de hierro (cuatro patas, escala en y = altura)
  const pata = [];
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) { const g = new THREE.BoxGeometry(0.07, 1, 0.07); g.translate(x, 0.5, z); pata.push(g); }
  instancias(esc, patas, mergeGeometries(pata), esc.M.metal);
  // sala de máquinas del ascensor
  const sala = new THREE.BoxGeometry(3.2, 2.6, 2.8); sala.translate(0, 1.3, 0);
  instancias(esc, salas, sala, new THREE.MeshStandardMaterial({ roughness: 0.92 }), { sombra: true, colores: true });
}

// ---------------------------------------------------------------- toldos de lona sobre los locales
export function crearToldos(esc) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const combos = [['#1f5f3a', '#efe8d8'], ['#8c1d1d', '#efe8d8'], ['#1d3f7a', '#e8e4da'], ['#3a3a3a', '#3a3a3a'], ['#b5651d', '#f1e3c6'], ['#5b1f4a', '#5b1f4a'], ['#2a6e72', '#f0ece2'], ['#9a2a2a', '#9a2a2a']];
  combos.forEach(([a, b], i) => {
    for (let k = 0; k < 16; k++) { x.fillStyle = k % 2 ? b : a; x.fillRect(k * 16, i * 32, 16, 32); }
  });
  // suciedad
  const r = rng(9);
  for (let i = 0; i < 4000; i++) { x.globalAlpha = 0.05; x.fillStyle = r() > 0.5 ? '#000' : '#fff'; x.fillRect(r() * 256, r() * 256, 2, 2); }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  esc.M.toldo = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide });
  esc.nCombosToldo = combos.length;
}

// Llamado por cada muro de frente comercial: agrega toldos sobre algunos locales abiertos
export function toldosEnMuro(esc, p, q, L, nx, ny, seed) {
  const nLoc = Math.max(1, Math.floor(L / 4.6 + 0.5));
  const lw = L / nLoc;
  const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
  for (let cid = 0; cid < nLoc; cid++) {
    const h = h13(cid, 7, seed);
    if (h < 0.22) continue; // cortina metálica baja
    if (h13(cid, 21, seed) > 0.38) continue;
    const a = cid * lw + lw * 0.08, b = cid * lw + lw * 0.92;
    const combo = Math.floor(h13(cid, 22, seed) * esc.nCombosToldo);
    const v0 = 1 - (combo + 0.1) / esc.nCombosToldo, v1 = 1 - (combo + 0.9) / esc.nCombosToldo;
    const sal = 1.25, y0 = 3.2, y1 = 2.6;
    const P = (t, o, y) => [p[0] + ux * t + nx * o, y, -(p[1] + uy * t + ny * o)];
    const A = P(a, 0.02, y0), B = P(b, 0.02, y0), C = P(b, sal, y1), D = P(a, sal, y1);
    const C2 = P(b, sal, y1 - 0.28), D2 = P(a, sal, y1 - 0.28);
    const reps = (b - a) / 1.0;
    const pos = [...A, ...B, ...C, ...A, ...C, ...D, ...D, ...C, ...C2, ...D, ...C2, ...D2];
    const uv = [0, v0, reps, v0, reps, v1, 0, v0, reps, v1, 0, v1, 0, v1, reps, v1, reps, v0, 0, v1, reps, v0, 0, v0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const mx = p[0] + ux * (a + b) / 2, my = p[1] + uy * (a + b) / 2;
    esc.agregar('toldo', g, mx, my);
  }
}

// ---------------------------------------------------------------- autos estacionados
// Cada modelo es una sola geometría (carrocería, vidrios, ruedas, ópticas, patentes) con un material
// común: los vértices llevan color y parámetros (cuánto toma el color de la instancia, rugosidad,
// metal y laca), así cada auto es una sola llamada de dibujo por chunk.
const MAT = {
  pintura: [1, 0.32, 0.25, 1], vidrio: [0, 0.03, 0.15, 1], goma: [0, 0.88, 0, 0], plastico: [0, 0.62, 0, 0],
  llanta: [0, 0.28, 0.85, 0], cromo: [0, 0.12, 1, 0], optica: [0, 0.05, 0.4, 1], luzRoja: [0, 0.18, 0, 1],
  patente: [0, 0.45, 0, 0], laca: [0, 0.32, 0.25, 1], manija: [0, 0.4, 0.5, 0],
};
// Perfil lateral suavizado (centrípeto) con pasaruedas recortados
function suavizar(pts, n) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  return c.getPoints(n).map((v) => [v.x, v.y]);
}
function perfilConArcos(pts, ruedas, radio = 0.43) {
  // pts: contorno sin la línea de abajo (de atrás-abajo a adelante-abajo por arriba)
  const s = new THREE.Shape();
  const y0 = pts[0][1];
  s.moveTo(pts[0][0], y0);
  for (const x of ruedas) {
    s.lineTo(x - radio, y0);
    s.absarc(x, 0.33, radio, Math.PI - Math.asin((y0 - 0.33) / radio), Math.asin((y0 - 0.33) / radio), true);
  }
  s.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  for (let i = pts.length - 2; i >= 1; i--) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}
function extruir(shape, ancho, bevel, segs = 1, curvas = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: ancho - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segs, curveSegments: curvas });
  g.translate(0, 0, -(ancho - bevel * 2) / 2);
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
function conColor(g, c) {
  const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}
// Color y parámetros de material por vértice
function pintar(g, c, mat) {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng.attributes.uv) ng.deleteAttribute('uv');
  const col = c instanceof Function ? null : new THREE.Color(c).convertSRGBToLinear();
  const n = ng.attributes.position.count, a = new Float32Array(n * 3), b = new Float32Array(n * 4);
  const P = ng.attributes.position, tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const cc = col || tmp.set(c(P.getX(i), P.getY(i), P.getZ(i))).convertSRGBToLinear();
    a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b;
    b.set(mat, i * 4);
  }
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
  ng.setAttribute('aMat', new THREE.BufferAttribute(b, 4));
  return ng;
}
const MODELOS = {
  // contorno (atrás-abajo ... adelante-abajo, por arriba), ruedas, vidrio (adelante-abajo, adelante-arriba,
  // atrás-arriba, atrás-abajo), techo, puertas (bordes x de las juntas), ancho, largo (medio)
  sedan: {
    cuerpo: [[-2.2, 0.36], [-2.27, 0.6], [-2.22, 0.84], [-2.0, 0.97], [-1.6, 1.0], [0.0, 0.98], [1.3, 0.93], [1.95, 0.86], [2.23, 0.74], [2.27, 0.55], [2.18, 0.36]],
    ruedas: [-1.38, 1.36], vidrio: [[1.25, 0.94], [0.42, 1.38], [-0.98, 1.38], [-1.66, 0.99]], techo: [[-1.0, 1.35], [0.43, 1.38], [0.5, 1.44], [-0.95, 1.45]],
    puertas: [0.84, -0.22, -1.0], ancho: 1.76, largo: 2.27,
  },
  hatch: {
    cuerpo: [[-1.9, 0.38], [-1.97, 0.66], [-1.95, 0.95], [-1.8, 0.99], [0.0, 0.97], [1.15, 0.93], [1.7, 0.85], [1.94, 0.73], [1.97, 0.55], [1.9, 0.38]],
    ruedas: [-1.22, 1.24], vidrio: [[1.1, 0.94], [0.33, 1.41], [-1.5, 1.43], [-1.86, 0.99]], techo: [[-1.58, 1.39], [0.34, 1.41], [0.41, 1.48], [-1.52, 1.49]],
    puertas: [0.72, -0.35, -1.05], ancho: 1.7, largo: 1.97,
  },
  pickup: {
    cuerpo: [[-2.6, 0.48], [-2.63, 0.82], [-0.62, 0.82], [-0.6, 1.08], [1.45, 1.06], [2.3, 0.98], [2.58, 0.82], [2.62, 0.62], [2.52, 0.48]],
    ruedas: [-1.62, 1.62], vidrio: [[1.4, 1.07], [0.75, 1.68], [-0.42, 1.7], [-0.5, 1.07]], techo: [[-0.48, 1.66], [0.76, 1.66], [0.82, 1.75], [-0.46, 1.77]],
    puertas: [1.02, 0.15, -0.55], ancho: 1.86, largo: 2.63, alto: 1.8, caja: true, suaveDesde: 3,
  },
};
MODELOS.taxi = { ...MODELOS.sedan, taxi: true };

// Esculpe: techo más angosto que la cintura (tumblehome), frente y cola redondeados en planta y
// flancos levemente abombados. Se aplica igual a todo lo que va pegado a la carrocería.
function esculpirPos(g, m) {
  const P = g.attributes.position;
  const yb = m.vidrio[0][1], yt = m.techo[3][1], L = m.largo;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const tv = Math.min(1, Math.max(0, (y - yb) / (yt - yb)));
    const t = Math.min(1, Math.abs(x) / L);
    let f = 1 - 0.16 * tv * tv * (3 - 2 * tv) - 0.11 * Math.pow(t, 5);
    f *= 1 + 0.03 * Math.sin(Math.min(1, Math.max(0, (y - 0.3) / (yb - 0.3))) * Math.PI);
    P.setZ(i, z * f);
  }
  return g;
}
function esculpir(g, m) {
  esculpirPos(g, m);
  g.deleteAttribute('normal');
  return toCreasedNormals(g, Math.PI / 5);
}

function geometriasAuto(m, simple = false) {
  const partes = [];
  const L = m.largo, W = m.ancho, yb = m.vidrio[0][1];
  const ag = (g, c, mat) => partes.push(pintar(g, c, mat));
  const caja = (w, h, d, x, y, z, c, mat, pegada = false) => {
    const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1).toNonIndexed(); g.translate(x, y, z);
    if (pegada) esculpirPos(g, m);
    ag(g, c, mat);
  };
  // carrocería: perfil suavizado y extruido con bordes redondeados
  const k0 = m.suaveDesde || 0;
  const perfil = [...m.cuerpo.slice(0, k0), ...suavizar(m.cuerpo.slice(k0), simple ? 12 : 22)];
  const carroceria = extruir(perfilConArcos(perfil, m.ruedas), W, 0.13, simple ? 1 : 2, simple ? 3 : 5);
  // techo apoyado sobre el vidrio, sin visera
  const [vT0, vR0] = [m.vidrio[1], m.vidrio[2]];
  const formaTecho = [[vR0[0] + 0.03, vR0[1] - 0.05], [vT0[0] - 0.07, vT0[1] - 0.05], [vT0[0] - 0.06, vT0[1] + 0.02], [vR0[0] + 0.07, vR0[1] + 0.03]];
  const techo = extruir(new THREE.Shape(formaTecho.map(([a, b]) => new THREE.Vector2(a, b))), W - 0.3, 0.07, simple ? 1 : 2);
  const cuerpo = esculpir(mergeGeometries([carroceria, techo]), m);
  // taxi del Gran Mendoza: techo, parantes, puertas y paragolpes amarillos; capó y guardabarros negros
  const AMARILLO = '#f6c81c', NEGRO = '#151515';
  const [pd, pb, pt] = m.puertas;
  const colorTaxi = (x, y) => (y > yb - 0.02 || (y < 0.62 && Math.abs(x) > L - 0.32) || (x < pd && x > pt) ? AMARILLO : NEGRO);
  ag(cuerpo, m.taxi ? colorTaxi : '#ffffff', m.taxi ? MAT.laca : MAT.pintura);
  // superficie real del frente y de la cola a una altura (el bisel agranda el perfil)
  const Pc = cuerpo.attributes.position;
  const extremo = (y, s) => {
    let best = -9;
    for (let i = 0; i < Pc.count; i++) if (Math.abs(Pc.getY(i) - y) < 0.07) best = Math.max(best, Pc.getX(i) * s);
    return best > 0 ? best * s : s * L;
  };
  const frente = (y, d) => extremo(y, 1) - d / 2 + 0.015, cola = (y, d) => extremo(y, -1) + d / 2 - 0.015;
  // vidrios y parantes (A, B y C) del color de la carrocería
  const vid = esculpir(extruir(new THREE.Shape(m.vidrio.map(([a, b]) => new THREE.Vector2(a, b))), W - 0.17, 0.06, simple ? 1 : 2), m);
  ag(vid, '#0e1317', MAT.vidrio);
  const [vA, vT, vR, vC] = m.vidrio;
  const banda = (p, q, e) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), nx = (-dy / l) * e, ny = (dx / l) * e;
    return new THREE.Shape([new THREE.Vector2(p[0] - nx, p[1] - ny), new THREE.Vector2(q[0] - nx, q[1] - ny), new THREE.Vector2(q[0] + nx, q[1] + ny), new THREE.Vector2(p[0] + nx, p[1] + ny)]);
  };
  const hw = (W - 0.17) / 2;
  const parantes = [banda(vA, vT, 0.05), banda(vR, vC, m.caja ? 0.06 : 0.12), banda([pb, yb], [pb + (vT[0] - vA[0]) * 0.08, vT[1]], 0.055)];
  for (const sh of parantes) for (const s of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.09, bevelEnabled: false }); g.deleteAttribute('uv');
    g.translate(0, 0, s > 0 ? hw - 0.07 : -hw - 0.02);
    esculpirPos(g, m);
    ag(g, m.taxi ? AMARILLO : '#ffffff', m.taxi ? MAT.laca : MAT.pintura);
  }
  // juntas de puertas, manijas y moldura de cintura, pegadas a los flancos
  if (!simple) for (const s of [-1, 1]) {
    const z = s * (W / 2 + 0.004);
    for (const x of m.puertas) caja(0.014, yb - 0.5, 0.02, x, 0.5 + (yb - 0.5) / 2, z, '#0c0c0c', MAT.plastico, true);
    for (const x of [m.puertas[1], m.puertas[2]]) if (x > -L + 0.5) caja(0.15, 0.035, 0.03, x + 0.2, yb - 0.12, s * (W / 2 + 0.01), '#4c4f53', MAT.manija, true);
    caja(L * 1.05, 0.025, 0.02, 0.05, yb + 0.012, s * (W / 2 - 0.04), '#141414', MAT.plastico, true);
    // espejo del color de la carrocería sobre un pie negro
    caja(0.06, 0.05, 0.1, vA[0] - 0.12, yb + 0.06, s * (W / 2 - 0.02), '#151515', MAT.plastico);
    caja(0.14, 0.12, 0.2, vA[0] - 0.14, yb + 0.12, s * (W / 2 + 0.12), m.taxi ? NEGRO : '#ffffff', m.taxi ? MAT.laca : MAT.pintura);
    // zócalo oscuro bajo las puertas
    caja(Math.abs(m.ruedas[1] - m.ruedas[0]) - 0.95, 0.12, 0.03, (m.ruedas[0] + m.ruedas[1]) / 2, 0.42, s * (W / 2 + 0.0), '#1b1c1e', MAT.plastico, true);
  }
  // ruedas: cubierta, llanta de aleación de cinco rayos y buje (de lejos: cubierta y llanta lisa)
  const perfilGoma = [[0.21, -0.11], [0.32, -0.11], [0.338, 0], [0.32, 0.11], [0.21, 0.11]].map(([a, b]) => new THREE.Vector2(a, b));
  const zr = W / 2 - 0.14, segR = simple ? 8 : 12;
  for (const x of m.ruedas) for (const s of [-1, 1]) {
    const z = s * zr;
    const goma = new THREE.LatheGeometry(perfilGoma, segR); goma.rotateX(PI / 2); goma.translate(x, 0.33, z); goma.deleteAttribute('uv');
    ag(goma, '#141414', MAT.goma);
    const tapa = new THREE.CircleGeometry(0.212, segR); if (s < 0) tapa.rotateY(PI); tapa.translate(x, 0.33, z + s * 0.05);
    ag(tapa, simple ? '#7d8085' : '#2a2b2d', simple ? MAT.llanta : MAT.plastico);
    if (simple) continue;
    const aro = new THREE.RingGeometry(0.17, 0.214, segR, 1); if (s < 0) aro.rotateY(PI); aro.translate(x, 0.33, z + s * 0.085);
    ag(aro, '#c2c5c9', MAT.llanta);
    for (let k = 0; k < 5; k++) {
      const r = new THREE.BoxGeometry(0.17, 0.05, 0.03); r.translate(0.1, 0, 0); r.rotateZ((k / 5) * PI * 2 + x);
      r.translate(x, 0.33, z + s * 0.072); ag(r, '#c2c5c9', MAT.llanta);
    }
    const buje = new THREE.CircleGeometry(0.05, 6); if (s < 0) buje.rotateY(PI); buje.translate(x, 0.33, z + s * 0.09);
    ag(buje, '#8d9196', MAT.cromo);
  }
  // ópticas: faros envolventes, luces traseras en banda, giros
  const yF = m.alto ? 0.86 : 0.7, yT = m.alto ? 0.9 : 0.8;
  for (const s of [-1, 1]) {
    caja(0.09, 0.13, 0.36, frente(yF, 0.09), yF, s * (W / 2 - 0.27), '#dfe6ea', MAT.optica, true);
    if (!simple) caja(0.07, 0.07, 0.2, frente(yF, 0.07) + 0.005, yF, s * (W / 2 - 0.27), '#9aa2a8', MAT.cromo, true);
    if (!simple) caja(0.08, 0.05, 0.12, frente(yF - 0.1, 0.08), yF - 0.1, s * (W / 2 - 0.2), '#e08a14', MAT.optica, true);
    caja(0.08, 0.13, 0.42, cola(yT, 0.08), yT, s * (W / 2 - 0.27), '#8c0b0e', MAT.luzRoja, true);
    if (!simple) caja(0.085, 0.04, 0.14, cola(yT - 0.03, 0.085) - 0.004, yT - 0.03, s * (W / 2 - 0.33), '#d9d9d9', MAT.optica, true);
  }
  // parrilla, paragolpes (parte baja negra) y patentes Mercosur
  caja(0.05, 0.15, W - 0.75, frente(yF - 0.06, 0.05), yF - 0.06, 0, '#101112', MAT.plastico);
  if (!simple) caja(0.05, 0.025, W - 0.8, frente(yF - 0.01, 0.05) + 0.006, yF - 0.01, 0, '#9aa0a6', MAT.cromo);
  caja(0.1, 0.14, W - 0.1, frente(0.42, 0.1), 0.42, 0, '#191a1b', MAT.plastico, true);
  caja(0.1, 0.12, W - 0.1, cola(0.44, 0.1), 0.44, 0, '#191a1b', MAT.plastico, true);
  for (const [s, y] of [[1, 0.52], [-1, m.caja ? 0.72 : 0.6]]) {
    const x = s > 0 ? frente(y, 0.02) + 0.01 : cola(y, 0.02) - 0.01;
    caja(0.02, 0.13, 0.42, x, y, 0, '#f1f1ec', MAT.patente);
    if (simple) continue;
    caja(0.022, 0.03, 0.42, x + s * 0.002, y + 0.05, 0, '#1d3f8f', MAT.patente);
    caja(0.024, 0.04, 0.3, x + s * 0.003, y - 0.015, 0, '#2a2a2a', MAT.patente);
  }
  if (m.caja) {
    // caja de carga abierta: piso y borde interior oscuro
    // caja de carga abierta: piso oscuro, barandas laterales, portón y frente contra la cabina
    const yc = m.cuerpo[1][1] + 0.13, xa = m.cuerpo[1][0] - 0.1, xb = m.cuerpo[2][0], hb = 0.3;
    const pint = (w, h, d, x, y, z) => caja(w, h, d, x, y, z, '#ffffff', MAT.pintura);
    caja(xb - xa - 0.1, 0.012, W - 0.2, (xa + xb) / 2, yc + 0.006, 0, '#121212', MAT.plastico);
    for (const sg of [-1, 1]) {
      pint(xb - xa, hb, 0.07, (xa + xb) / 2, yc + hb / 2, sg * (W / 2 - 0.02));
      caja(xb - xa, 0.03, 0.09, (xa + xb) / 2, yc + hb + 0.015, sg * (W / 2 - 0.02), '#161616', MAT.plastico);
    }
    pint(0.07, hb, W - 0.05, xa + 0.035, yc + hb / 2, 0);
    caja(0.09, 0.03, W - 0.05, xa + 0.035, yc + hb + 0.015, 0, '#161616', MAT.plastico);
  }
  if (m.taxi) {
    // cartel de techo
    caja(0.32, 0.15, 0.62, -0.25, m.techo[3][1] + 0.08, 0, '#f6f2e4', MAT.optica);
    caja(0.34, 0.03, 0.64, -0.25, m.techo[3][1] + 0.01, 0, '#151515', MAT.plastico);
  }
  return mergeGeometries(partes);
}

function materialAuto() {
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.06 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 aMat;\nvarying vec4 vMat;\n' + sh.vertexShader.replace('#include <color_vertex>', `
      vColor = vec4(1.0);
      vColor.rgb *= color.rgb;
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aMat.x);
      #endif
      vMat = aMat;`);
    sh.fragmentShader = 'varying vec4 vMat;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vMat.z;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= vMat.w;\n#endif');
  };
  mat.customProgramCacheKey = () => 'auto-mendoza-1';
  return mat;
}

export function autos(esc) {
  const m2 = esc.m2, mapa = esc.mapa;
  const r = rng(2024);
  // colores más comunes del parque automotor: blancos y grises, negros, algún rojo, azul o bordó
  const COLORES = ['#e6e7e3', '#e6e7e3', '#d9dbdc', '#b9bdc1', '#9ea2a6', '#6c7176', '#4a4e53', '#151618', '#151618', '#8c1116', '#1d3460', '#2f4b6e', '#5a1a22', '#c2b59a', '#7d1d12'];
  const lista = [];
  const hechos = [];
  const cercaCruce = (x, y, d) => mapa.inters.some((it) => Math.abs(it.x - x) < d && Math.abs(it.y - y) < d);
  mapa.streets.forEach((s, si) => {
    if (s.t === 'ped' || s.w < 9) return;
    const p = s.p;
    const lado = h13(si, 3, 7) < 0.5 ? 1 : -1;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 8) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      const nx = -uy * lado, ny = ux * lado;
      const off = s.w / 2 - 1.18;
      for (let t = 3 + r() * 3; t < L - 3; t += 5.4 + r() * 1.4) {
        if (r() < 0.38) continue;
        const x = ax + ux * t + nx * off, y = ay + uy * t + ny * off;
        if (cercaCruce(x, y, s.w / 2 + 12)) continue;
        let ok = true;
        for (const [a, b] of [[0, 0], [2.4, 1], [2.4, -1], [-2.4, 1], [-2.4, -1]]) {
          if (m2.tipo(x + ux * a + nx * b, y + uy * a + ny * b) !== T.ASFALTO) { ok = false; break; }
        }
        if (!ok) continue;
        if (hechos.some(([hx, hy]) => Math.abs(hx - x) < 5 && Math.abs(hy - y) < 5)) continue;
        hechos.push([x, y]);
        const ang = Math.atan2(uy, ux) + (r() < 0.15 ? PI : 0);
        const tr = r();
        const modelo = tr < 0.1 ? 'taxi' : tr < 0.48 ? 'sedan' : tr < 0.8 ? 'hatch' : 'pickup';
        const mm = MODELOS[modelo];
        let color = COLORES[(r() * COLORES.length) | 0];
        if (modelo === 'pickup' && r() < 0.4) color = ['#e6e7e3', '#9ea2a6', '#151618'][(r() * 3) | 0];
        lista.push({ x, y, h: 0, ang, color, modelo, sx: 0.96 + r() * 0.08, sy: 0.97 + r() * 0.06, sz: 0.98 + r() * 0.04 });
        m2.agregarBajo(x, y, ang, mm.largo, mm.ancho / 2, mm.alto ? 1.75 : 1.42);
      }
    }
  });
  const mat = materialAuto();
  const sombra = esc.calidad.sombras > 0 && esc.calidad.detalle >= 2;
  for (const [k, m] of Object.entries(MODELOS)) {
    const sub = lista.filter((a) => a.modelo === k);
    if (!sub.length) continue;
    instancias(esc, sub, geometriasAuto(m), mat, { sombra, colores: true, lejos: geometriasAuto(m, true) });
  }
  esc.autos = lista;
}

// ---------------------------------------------------------------- baldosas podotáctiles de alerta (Ord. 3939/2017)
// Losetas graníticas amarillas con botones, al pie de cada senda peatonal.
export function podotactiles(esc) {
  const m2 = esc.m2, mapa = esc.mapa;
  const n = 256;
  const c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d');
  const r = rng(77);
  x.fillStyle = '#d9a91f'; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 2500; i++) { x.globalAlpha = 0.25; x.fillStyle = ['#f0c84a', '#a8801a', '#e9d39a', '#6b5520'][(r() * 4) | 0]; x.fillRect(r() * n, r() * n, 1.5, 1.5); }
  x.globalAlpha = 1;
  // botones troncocónicos (6 x 6 por loseta)
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const cx = (i + 0.5) * n / 6, cy = (j + 0.5) * n / 6;
    const g = x.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, 13);
    g.addColorStop(0, '#f6d860'); g.addColorStop(0.7, '#d9a91f'); g.addColorStop(1, '#8a6a14');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 12, 0, 7); x.fill();
  }
  x.strokeStyle = 'rgba(60,45,20,0.8)'; x.lineWidth = 3; x.strokeRect(0, 0, n, n);
  // suciedad
  for (let i = 0; i < 60; i++) { x.globalAlpha = 0.08; x.fillStyle = '#3a3226'; x.beginPath(); x.arc(r() * n, r() * n, 6 + r() * 20, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  // normal a partir del brillo de los botones
  const alt = document.createElement('canvas'); alt.width = alt.height = n;
  const a = alt.getContext('2d');
  a.fillStyle = '#000'; a.fillRect(0, 0, n, n);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const cx = (i + 0.5) * n / 6, cy = (j + 0.5) * n / 6;
    const g = a.createRadialGradient(cx, cy, 5, cx, cy, 13);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#000');
    a.fillStyle = g; a.beginPath(); a.arc(cx, cy, 13, 0, 7); a.fill();
  }
  const d = a.getImageData(0, 0, n, n).data, nm = new Uint8Array(n * n * 4);
  const h = (i, j) => d[((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4] / 255;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * 4, dy = (h(i, j + 1) - h(i, j - 1)) * 4, l = Math.hypot(dx, dy, 1), k = (j * n + i) * 4;
    nm[k] = (-dx / l * 0.5 + 0.5) * 255; nm[k + 1] = (dy / l * 0.5 + 0.5) * 255; nm[k + 2] = (1 / l * 0.5 + 0.5) * 255; nm[k + 3] = 255;
  }
  const tn = new THREE.DataTexture(nm, n, n, THREE.RGBAFormat);
  tn.wrapS = tn.wrapT = THREE.RepeatWrapping; tn.generateMipmaps = true; tn.minFilter = THREE.LinearMipmapLinearFilter; tn.magFilter = THREE.LinearFilter; tn.needsUpdate = true;
  esc.M.podo = new THREE.MeshStandardMaterial({ map: t, normalMap: tn, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });

  const inter = new Set(mapa.inters.map((it) => `${it.x},${it.y}`));
  const usados = [];
  for (const s of mapa.streets) {
    if (s.t === 'ped') continue;
    const p = s.p, avenida = s.w >= 13;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 14) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      for (const [qx, qy, sg] of [[ax, ay, 1], [bx, by, -1]]) {
        if (!inter.has(`${qx},${qy}`)) continue;
        const dd = 9 + (avenida ? 1.5 : 0);
        const cx = qx + ux * dd * sg, cy = qy + uy * dd * sg;
        for (const lado of [-1, 1]) {
          const nx = -uy * lado, ny = ux * lado;
          // primer punto de vereda saliendo de la calle
          let hallado = null;
          for (let o = s.w / 2; o < s.w / 2 + 3.5; o += 0.2) {
            const px = cx + nx * o, py = cy + ny * o;
            if (m2.tipo(px, py) === T.VEREDA && m2.tipo(px + nx * 0.8, py + ny * 0.8) === T.VEREDA) { hallado = [px + nx * 0.45, py + ny * 0.45]; break; }
          }
          if (!hallado) continue;
          const [px, py] = hallado;
          let ok = true;
          for (const k of [-1, 1]) if (m2.tipo(px + ux * k * 1.1, py + uy * k * 1.1) !== T.VEREDA) ok = false;
          if (!ok || usados.some(([x2, y2]) => Math.hypot(x2 - px, y2 - py) < 2)) continue;
          usados.push([px, py]);
          const g = new THREE.PlaneGeometry(2.4, 0.8);
          const uv = g.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 6, uv.getY(k) * 2);
          g.rotateX(-PI / 2);
          g.rotateY(Math.atan2(uy, ux));
          g.translate(px, 0.206, -py);
          esc.agregar('podo', g, px, py);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- cables aéreos
// En el centro mendocino el cielo de las calles está cruzado por cables: la catenaria del trolebús
// en las avenidas (riendas transversales + dos pares de hilos de contacto) y el tendido de servicios.
export function cables(esc) {
  const mapa = esc.mapa, r = rng(808);
  const porChunk = new Map();
  const tramo = (ax, ay, ah, bx, by, bh, flecha, n = 8) => {
    const c = esc.chunk((ax + bx) / 2, (ay + by) / 2);
    let a = porChunk.get(c);
    if (!a) { a = []; porChunk.set(c, a); }
    let px = ax, py = ay, ph = ah;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, h = ah + (bh - ah) * t - flecha * 4 * t * (1 - t);
      a.push(px, ph, -py, x, h, -y);
      px = x; py = y; ph = h;
    }
  };
  const cercaCruce = (x, y, d) => mapa.inters.some((it) => Math.abs(it.x - x) < d && Math.abs(it.y - y) < d);
  mapa.streets.forEach((s, si) => {
    if (s.t === 'ped') return;
    const p = s.p, w = s.w;
    const troley = w >= 15;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 12) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux;
      const e = w / 2 + 0.8;
      if (troley) {
        const vanos = [];
        for (let t = 4; t < L - 2; t += 30) vanos.push(Math.min(t, L - 2));
        for (const t of vanos) {
          const cx = ax + ux * t, cy = ay + uy * t;
          tramo(cx + nx * e, cy + ny * e, 7.4, cx - nx * e, cy - ny * e, 7.4, 0.45, 10);
        }
        // hilos de contacto: un par por mano
        for (const o of [w / 4 - 0.3, w / 4 + 0.3, -w / 4 - 0.3, -w / 4 + 0.3]) {
          for (let k = 0; k + 1 < vanos.length; k++) {
            const t0 = vanos[k], t1 = vanos[k + 1];
            tramo(ax + ux * t0 + nx * o, ay + uy * t0 + ny * o, 6.0, ax + ux * t1 + nx * o, ay + uy * t1 + ny * o, 6.0, 0.12, 6);
          }
        }
      }
      // tendido de servicios que cruza la calle en diagonal, algo flojo
      for (let t = 8 + r() * 20; t < L - 6; t += 26 + r() * 30) {
        const cx = ax + ux * t, cy = ay + uy * t;
        if (cercaCruce(cx, cy, w / 2 + 4)) continue;
        const d = (r() - 0.5) * 10, hs = 6.3 + r() * 1.6;
        const hilos = 1 + ((r() * 3) | 0);
        for (let k = 0; k < hilos; k++) {
          const dd = k * 0.25;
          tramo(cx + nx * e + ux * (d + dd), cy + ny * e + uy * (d + dd), hs + k * 0.15, cx - nx * e - ux * (d - dd), cy - ny * e - uy * (d - dd), hs - 0.4 + k * 0.1, 0.5 + r() * 0.5, 8);
        }
      }
    }
  });
  const mat = new THREE.LineBasicMaterial({ color: 0x17181a });
  for (const [c, a] of porChunk) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    g.computeBoundingSphere();
    const l = new THREE.LineSegments(g, mat);
    c.grupo.add(l);
    (c.menores ||= []).push(l);
    esc.sinAO.push(l);
  }
}

// ---------------------------------------------------------------- mesas de bar con sombrilla en la peatonal
export function cafes(esc) {
  const mapa = esc.mapa, m2 = esc.m2, r = rng(4242);
  const sets = [];
  mapa.streets.forEach((s) => {
    if (s.t !== 'ped') return;
    const p = s.p;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux;
      for (const lado of [1, -1]) {
        for (let t = 5 + r() * 4; t < L - 4; t += 3.4 + r() * 1.2) {
          if (r() < 0.35) { t += 6; continue; } // tramos sin bar
          const off = s.w / 2 - 2.0;
          const x = ax + ux * t + nx * off * lado, y = ay + uy * t + ny * off * lado;
          const tp = m2.tipo(x, y);
          if (tp !== T.VEREDA && tp !== T.ASFALTO) continue;
          if (sets.some((o) => Math.hypot(o.x - x, o.y - y) < 3)) continue;
          if (mapa.bancos.some((b) => Math.hypot(b[0] - x, b[1] - y) < 2.6)) continue;
          if (esc.pergola && Math.hypot(esc.pergola.x - x, esc.pergola.y - y) < 6.5) continue;
          if (mapa.trees.some((a) => Math.abs(a[0] - x) < 2.2 && Math.abs(a[1] - y) < 2.2)) continue;
          sets.push({ x, y, h: tp === T.VEREDA ? 0.2 : 0.03, ang: r() * PI, color: r() < 0.7 ? '#b3151b' : ['#1e4d2b', '#f0ece0', '#1c3a6b'][(r() * 3) | 0] });
        }
      }
    }
  });
  if (!sets.length) return;
  // sombrilla: lona octogonal con faldón
  const lona = new THREE.ConeGeometry(1.45, 0.42, 8, 1, true); lona.translate(0, 2.42, 0);
  const falda = new THREE.CylinderGeometry(1.45, 1.45, 0.2, 8, 1, true); falda.translate(0, 2.11, 0);
  const geoLona = mergeGeometries([lona.toNonIndexed(), falda.toNonIndexed()]);
  geoLona.deleteAttribute('uv');
  const partes = [];
  const cil = (r0, r1, h, x, y, z, c, seg = 10) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg).toNonIndexed(); g.translate(x, y, z); partes.push(conColor(g, c)); };
  const caja = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); partes.push(conColor(g, c)); };
  cil(0.025, 0.025, 2.6, 0, 1.3, 0, '#d8d8d8', 6);            // mástil
  cil(0.36, 0.36, 0.03, 0, 0.74, 0, '#e9e6de', 16);           // tapa de mesa
  cil(0.03, 0.03, 0.72, 0.0, 0.36, 0.0, '#3a3a3a', 6);        // pie
  cil(0.22, 0.24, 0.03, 0, 0.015, 0, '#3a3a3a', 10);
  for (let k = 0; k < 4; k++) {                                // sillas de bar
    const a = (k / 4) * PI * 2 + 0.4, cx = Math.cos(a) * 0.72, cz = Math.sin(a) * 0.72;
    const g = [];
    const silla = (w, h, d, x, y, z, c) => { const b = new THREE.BoxGeometry(w, h, d).toNonIndexed(); b.translate(x, y, z); g.push(conColor(b, c)); };
    silla(0.42, 0.04, 0.42, 0, 0.45, 0, '#b8b2a6');
    silla(0.42, 0.42, 0.04, 0, 0.68, 0.2, '#b8b2a6');
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) silla(0.03, 0.45, 0.03, lx, 0.225, lz, '#4a4a4a');
    const sg = mergeGeometries(g);
    sg.rotateY(-a - PI / 2); sg.translate(cx, 0, cz);
    partes.push(sg);
  }
  const geoMuebles = mergeGeometries(partes);
  const mLona = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
  const mMuebles = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
  instancias(esc, sets, geoLona, mLona, { sombra: esc.calidad.detalle >= 1, colores: true });
  instancias(esc, sets, geoMuebles, mMuebles, { sombra: esc.calidad.detalle >= 2 });
  for (const o of sets) m2.agregarBajo(o.x, o.y, o.ang, 0.9, 0.9, 0.9);
}

// ---------------------------------------------------------------- peatonal Sarmiento: guardas claras en zigzag y pérgola roja
// En la peatonal renovada los adoquines grises oscuros están cruzados por franjas de piedra clara
// en diagonal, y en el medio hay una pérgola de columnas rojas cubierta de enredadera.
export function peatonalSarmiento(esc) {
  const mapa = esc.mapa, M = esc.M;
  const pos = [], uv = [], idx = [];
  const franja = (ax, ay, bx, by, ancho) => {
    const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy * ancho / 2, ny = ux * ancho / 2;
    const b = pos.length / 3;
    for (const [x, y] of [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]) { pos.push(x, 0.045, -y); uv.push(x, y); }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  let mejor = null;
  mapa.streets.forEach((s) => {
    if (s.t !== 'ped') return;
    const p = s.p, w = s.w, m = w / 2 - 0.4;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux;
      if (mapa.names[s.n] === 'Sarmiento' && (!mejor || L > mejor.L)) mejor = { ax, ay, ux, uy, nx, ny, L, w };
      // bordes claros a lo largo y zigzag de lado a lado
      franja(ax + nx * m, ay + ny * m, bx + nx * m, by + ny * m, 0.3);
      franja(ax - nx * m, ay - ny * m, bx - nx * m, by - ny * m, 0.3);
      const paso = 2 * m * Math.tan((38 * PI) / 180);
      let lado = 1;
      for (let t = 2; t + paso < L - 2; t += paso) {
        franja(ax + ux * t + nx * m * lado, ay + uy * t + ny * m * lado, ax + ux * (t + paso) - nx * m * lado, ay + uy * (t + paso) - ny * m * lado, 0.45);
        lado = -lado;
      }
    }
  });
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const mat = M.vereda.clone();
    mat.color = new THREE.Color(0xf2ede2);
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2;
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
    esc.scene.add(m);
  }
  if (!mejor) return;
  // pérgola en el tramo más largo, sobre una plataforma baja de piedra
  const { ax, ay, ux, uy, L } = mejor;
  const tp = L * 0.5 + 6.5; // entre dos maceteros
  const cx = ax + ux * tp, cy = ay + uy * tp, ang = Math.atan2(uy, ux);
  const grupo = new THREE.Group();
  grupo.position.set(cx, 0.03, -cy); grupo.rotation.y = ang;
  const A = 5.2, B = 4.0, H = 3.3; // largo (a lo largo de la calle), ancho, alto
  const mRojo = new THREE.MeshStandardMaterial({ color: 0x9b1b1e, roughness: 0.55 });
  const mGris = new THREE.MeshStandardMaterial({ color: 0x34383c, roughness: 0.6, metalness: 0.4 });
  const plat = new THREE.Mesh(new THREE.BoxGeometry(A + 1.6, 0.16, B + 1.6), M.vereda);
  plat.position.y = 0.08; plat.receiveShadow = plat.castShadow = true; grupo.add(plat);
  const cols = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.CylinderGeometry(0.2, 0.2, H, 14); c.translate(sx * A / 2, H / 2 + 0.16, sz * B / 2); cols.push(c);
  }
  const mc = new THREE.Mesh(mergeGeometries(cols), mRojo); mc.castShadow = mc.receiveShadow = true; grupo.add(mc);
  const vigas = [];
  for (const sz of [-1, 1]) { const v = new THREE.BoxGeometry(A + 1.2, 0.22, 0.14); v.translate(0, H + 0.16, sz * B / 2); vigas.push(v); }
  for (let k = 0; k <= 10; k++) { const v = new THREE.BoxGeometry(0.08, 0.12, B + 1.0); v.translate(-A / 2 - 0.4 + (k / 10) * (A + 0.8), H + 0.33, 0); vigas.push(v); }
  const mv = new THREE.Mesh(mergeGeometries(vigas), mGris); mv.castShadow = true; grupo.add(mv);
  // enredadera: racimos de hojas tendidos sobre el techo y colgando por los bordes
  const r = rng(91), racimos = [];
  for (let k = 0; k < 90; k++) {
    const g = new THREE.IcosahedronGeometry(0.6 + r() * 0.5, 1);
    const borde = k > 62;
    const x = (r() - 0.5) * (A + 1.4), z = borde ? (r() < 0.5 ? -1 : 1) * (B / 2 + 0.3) : (r() - 0.5) * (B + 1.2);
    g.scale(1.3, borde ? 1.1 : 0.45, 1.3);
    g.translate(x, H + (borde ? 0.0 : 0.55) + r() * 0.2, z);
    racimos.push(g);
  }
  const mHoja = new THREE.MeshStandardMaterial({ map: M.hojasPlanta, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xb6d27a, roughness: 0.85 });
  const mh = new THREE.Mesh(mergeGeometries(racimos), mHoja); mh.castShadow = true; grupo.add(mh);
  esc.scene.add(grupo);
  esc.sinAO.push(mh);
  // columnas sólidas para la colisión
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * A / 2, lz = sz * B / 2;
    // local (x a lo largo, z = -y lateral en el mapa) -> mapa
    const x = cx + ux * lx + uy * lz, y = cy + uy * lx - ux * lz;
    esc.m2.agregarBajo(x, y, ang, 0.25, 0.25, 3);
  }
  esc.pergola = { x: cx, y: cy };
  // arbolado de la peatonal: dos hileras en cazuelas, como en la foto (la calle queda techada por las copas)
  const rt = rng(515);
  mapa.streets.forEach((s) => {
    if (s.t !== 'ped' || mapa.names[s.n] !== 'Sarmiento') return;
    const p = s.p, off = s.w / 2 - 0.9;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 6) continue;
      const ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux;
      for (const lado of [1, -1]) for (let t = 3 + rt() * 2; t < L - 3; t += 7 + rt() * 2) {
        const x = ax + ux * t + nx * off * lado, y = ay + uy * t + ny * off * lado;
        if (Math.hypot(x - cx, y - cy) < 6) continue;
        const tp = esc.m2.tipo(x, y);
        if (tp !== T.ASFALTO && tp !== T.VEREDA) continue;
        mapa.trees.push([x, y, 0.8 + rt() * 0.25]);
        esc.m2.agregarBajo(x, y, 0, 0.3, 0.3, 3);
      }
    }
  });
}
