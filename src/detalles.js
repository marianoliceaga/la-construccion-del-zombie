import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

function instancias(esc, lista, geo, mat, { sombra = false, colores = null } = {}) {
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
// Perfil lateral con pasaruedas recortados
function perfilConArcos(pts, ruedas, radio = 0.42) {
  // pts: contorno sin la línea de abajo (de atrás-abajo a adelante-abajo por arriba)
  const s = new THREE.Shape();
  const y0 = pts[0][1];
  s.moveTo(pts[0][0], y0);
  // línea de abajo con arcos (de atrás hacia adelante)
  for (const x of ruedas) {
    s.lineTo(x - radio, y0);
    s.absarc(x, 0.33, radio, Math.PI - Math.asin((y0 - 0.33) / radio), Math.asin((y0 - 0.33) / radio), true);
  }
  s.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  for (let i = pts.length - 2; i >= 1; i--) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}
function extruir(shape, ancho, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: ancho - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 5 });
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
const MODELOS = {
  // [contorno (atrás-abajo ... adelante-abajo, por arriba)], ruedas, cabina (vidrio), techo, ancho, largo
  sedan: {
    cuerpo: [[-2.2, 0.36], [-2.25, 0.62], [-2.2, 0.86], [-1.9, 0.98], [1.3, 0.93], [2.2, 0.78], [2.25, 0.56], [2.18, 0.36]],
    ruedas: [-1.38, 1.36], vidrio: [[1.25, 0.94], [0.45, 1.37], [-0.95, 1.37], [-1.62, 0.97]], techo: [[-0.98, 1.34], [0.44, 1.37], [0.5, 1.43], [-0.92, 1.44]], ancho: 1.76, largo: 2.25,
  },
  hatch: {
    cuerpo: [[-1.9, 0.38], [-1.95, 0.7], [-1.9, 0.96], [1.15, 0.93], [1.92, 0.78], [1.96, 0.56], [1.9, 0.38]],
    ruedas: [-1.22, 1.24], vidrio: [[1.1, 0.94], [0.35, 1.4], [-1.55, 1.42], [-1.88, 0.97]], techo: [[-1.6, 1.38], [0.36, 1.4], [0.42, 1.47], [-1.55, 1.48]], ancho: 1.68, largo: 1.96,
  },
  pickup: {
    cuerpo: [[-2.6, 0.48], [-2.62, 1.02], [-0.55, 1.02], [-0.55, 1.08], [1.45, 1.06], [2.5, 0.96], [2.6, 0.7], [2.52, 0.48]],
    ruedas: [-1.62, 1.62], vidrio: [[1.4, 1.07], [0.75, 1.68], [-0.42, 1.7], [-0.5, 1.07]], techo: [[-0.48, 1.66], [0.76, 1.66], [0.8, 1.74], [-0.46, 1.76]], ancho: 1.86, largo: 2.62, alto: 1.8,
  },
};
function geometriasAuto(m) {
  const carroceria = extruir(perfilConArcos(m.cuerpo, m.ruedas), m.ancho, 0.1);
  const techo = extruir(new THREE.Shape(m.techo.map(([a, b]) => new THREE.Vector2(a, b))), m.ancho - 0.3, 0.05);
  const cuerpo = mergeGeometries([carroceria, techo]);
  cuerpo.computeVertexNormals();
  const vidrio = extruir(new THREE.Shape(m.vidrio.map(([a, b]) => new THREE.Vector2(a, b))), m.ancho - 0.2, 0.06);
  const partes = [];
  const zr = m.ancho / 2 - 0.13;
  for (const x of m.ruedas) for (const z of [-zr, zr]) {
    const g = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10); g.rotateX(PI / 2); g.translate(x, 0.33, z);
    partes.push(conColor(g.toNonIndexed(), '#151515'));
    const llanta = new THREE.CylinderGeometry(0.2, 0.2, 0.25, 8); llanta.rotateX(PI / 2); llanta.translate(x, 0.33, z * 1.005);
    partes.push(conColor(llanta.toNonIndexed(), '#8d9095'));
  }
  const L = m.largo;
  const caja = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); partes.push(conColor(g, c)); };
  const yL = m.alto ? 0.85 : 0.68;
  for (const z of [-m.ancho / 2 + 0.25, m.ancho / 2 - 0.25]) {
    caja(0.06, 0.13, 0.34, L - 0.02, yL, z, '#f4f1e6');
    caja(0.06, 0.16, 0.3, -L - 0.01, yL + 0.06, z, '#8a0d0d');
    // espejos
    caja(0.12, 0.1, 0.16, m.vidrio[0][0] - 0.15, m.vidrio[0][1] + 0.08, z + Math.sign(z) * 0.2, '#202020');
  }
  caja(0.05, 0.12, 0.5, L + 0.02, 0.5, 0, '#e8e8e8');
  caja(0.05, 0.12, 0.5, -L - 0.03, 0.55, 0, '#e8e8e8');
  caja(0.12, 0.2, m.ancho - 0.06, L - 0.03, 0.42, 0, '#1a1a1a');
  caja(0.12, 0.2, m.ancho - 0.06, -L + 0.01, 0.44, 0, '#1a1a1a');
  const detalle = mergeGeometries(partes);
  return { cuerpo, vidrio, detalle };
}

export function autos(esc) {
  const m2 = esc.m2, mapa = esc.mapa;
  const r = rng(2024);
  const COLORES = ['#d2d3cf', '#d2d3cf', '#c4c6c8', '#9ea2a6', '#5d6166', '#1b1c1f', '#1b1c1f', '#7a1418', '#1d2f55', '#3c4f3a', '#b5a58a', '#c9c2b2', '#8e2d1c'];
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
        const modelo = tr < 0.45 ? 'sedan' : tr < 0.78 ? 'hatch' : 'pickup';
        const mm = MODELOS[modelo];
        let color = COLORES[(r() * COLORES.length) | 0];
        if (modelo === 'pickup' && r() < 0.4) color = ['#d2d3cf', '#9ea2a6', '#1b1c1f'][(r() * 3) | 0];
        lista.push({ x, y, h: 0, ang, color, modelo, sx: 0.96 + r() * 0.08, sy: 0.97 + r() * 0.06, sz: 0.98 + r() * 0.04 });
        m2.agregarBajo(x, y, ang, mm.largo, mm.ancho / 2, mm.alto ? 1.75 : 1.42);
      }
    }
  });
  const pintura = new THREE.MeshPhysicalMaterial({ roughness: 0.4, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.08 });
  const vidrio = new THREE.MeshStandardMaterial({ color: 0x1b2329, roughness: 0.02, metalness: 0.0, envMapIntensity: 2.2 });
  const detalle = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
  const sombra = esc.calidad.sombras > 0 && esc.calidad.detalle >= 2;
  for (const [k, m] of Object.entries(MODELOS)) {
    const sub = lista.filter((a) => a.modelo === k);
    if (!sub.length) continue;
    const g = geometriasAuto(m);
    instancias(esc, sub, g.cuerpo, pintura, { sombra, colores: true });
    instancias(esc, sub, g.vidrio, vidrio);
    instancias(esc, sub, g.detalle, detalle);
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
