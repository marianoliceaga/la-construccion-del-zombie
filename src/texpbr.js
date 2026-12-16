import * as THREE from 'three';
import { rng } from './texturas.js';

// Texturas PBR procedurales (color + normal + rugosidad), todas repetibles sin costura.
// Se generan una vez al cargar, en arreglos, y se suben como DataTexture con mipmaps.

// ---------------------------------------------------------------- ruido periódico
function crearRuido(seed) {
  const r = rng(seed);
  const p = new Uint16Array(512);
  const v = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; v[i] = r(); }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  // ruido de valor con período entero (per) en las dos direcciones
  const ruido = (x, y, per) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
    const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const a = v[p[(p[x0 & 255] + y0) & 511] & 255], b = v[p[(p[x1 & 255] + y0) & 511] & 255];
    const c = v[p[(p[x0 & 255] + y1) & 511] & 255], d = v[p[(p[x1 & 255] + y1) & 511] & 255];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  // fbm: u, v en [0,1)
  const fbm = (u, w, per, oct = 4, gan = 0.5) => {
    let s = 0, amp = 1, tot = 0, f = per;
    for (let o = 0; o < oct; o++) { s += amp * ruido(u * f, w * f, f); tot += amp; amp *= gan; f *= 2; }
    return s / tot;
  };
  return { ruido, fbm };
}

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
// colores en sRGB 0..1 (se guardan como sRGB)
const mezclar = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class Capa {
  constructor(n) {
    this.n = n;
    this.col = new Float32Array(n * n * 3);
    this.alt = new Float32Array(n * n);
    this.rug = new Float32Array(n * n).fill(0.9);
  }
  // pinta un disco suave (con envoltura) usando una función
  disco(cx, cy, rad, fn) {
    const n = this.n, R = Math.ceil(rad + 1);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy) / rad;
      if (d >= 1) continue;
      const x = ((Math.round(cx) + dx) % n + n) % n, y = ((Math.round(cy) + dy) % n + n) % n;
      fn(y * n + x, 1 - d);
    }
  }
  // traza una línea gruesa (con envoltura)
  linea(ax, ay, bx, by, ancho, fn) {
    const L = Math.hypot(bx - ax, by - ay), pasos = Math.max(1, Math.ceil(L));
    for (let i = 0; i <= pasos; i++) {
      const t = i / pasos;
      this.disco(ax + (bx - ax) * t, ay + (by - ay) * t, ancho, fn);
    }
  }
  grieta(r, x, y, largo, ancho, fn) {
    let ang = r() * Math.PI * 2;
    for (let k = 0; k < largo; k++) {
      const nx = x + Math.cos(ang) * 6, ny = y + Math.sin(ang) * 6;
      this.linea(x, y, nx, ny, ancho * (0.6 + r() * 0.6), fn);
      x = nx; y = ny; ang += (r() - 0.5) * 0.9;
      if (r() < 0.06) this.grieta(r, x, y, (largo - k) * 0.5, ancho * 0.7, fn);
    }
  }
  texturas({ fuerza = 2, rugosidad = true } = {}) {
    const n = this.n;
    const c = new Uint8Array(n * n * 4), nm = new Uint8Array(n * n * 4), rg = rugosidad ? new Uint8Array(n * n * 4) : null;
    const a = this.alt;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      c[i * 4] = clamp(this.col[i * 3]) * 255; c[i * 4 + 1] = clamp(this.col[i * 3 + 1]) * 255; c[i * 4 + 2] = clamp(this.col[i * 3 + 2]) * 255; c[i * 4 + 3] = 255;
      const xl = (x - 1 + n) % n, xr = (x + 1) % n, yu = (y - 1 + n) % n, yd = (y + 1) % n;
      const dx = (a[y * n + xr] - a[y * n + xl]) * fuerza, dy = (a[yd * n + x] - a[yu * n + x]) * fuerza;
      const l = Math.hypot(dx, dy, 1);
      nm[i * 4] = (-dx / l * 0.5 + 0.5) * 255; nm[i * 4 + 1] = (dy / l * 0.5 + 0.5) * 255; nm[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; nm[i * 4 + 3] = 255;
      if (rg) { const v = clamp(this.rug[i]) * 255; rg[i * 4] = v; rg[i * 4 + 1] = v; rg[i * 4 + 2] = v; rg[i * 4 + 3] = 255; }
    }
    const mk = (d, srgb) => {
      const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.flipY = false;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    return { map: mk(c, true), normalMap: mk(nm, false), roughnessMap: rg ? mk(rg, false) : null };
  }
}

// ---------------------------------------------------------------- asfalto mendocino (gastado por el sol, con bacheo)
export function asfalto(n = 1024) {
  const r = rng(101), { ruido, fbm } = crearRuido(5);
  const L = new Capa(n);
  const base = hex('#575553'), oscuro = hex('#3b3a3b'), claro = hex('#77736e');
  const parche = new Uint8Array(n * n);
  // parches de bacheo (rectángulos de asfalto más nuevo)
  for (let k = 0; k < 3; k++) {
    const w = (0.12 + r() * 0.22) * n, h = (0.08 + r() * 0.18) * n, x0 = r() * n, y0 = r() * n;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) parche[(((y0 + y) | 0) % n) * n + (((x0 + x) | 0) % n)] = k + 1;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const macro = fbm(u, v, 3, 3);
    const grano = ruido(u * 520, v * 520, 520);
    const grano2 = ruido(u * 260 + 7, v * 260 + 3, 260);
    const piedra = sstep(0.68, 0.8, grano * 0.6 + grano2 * 0.4);
    let c = mezclar(base, oscuro, sstep(0.35, 0.75, macro) * 0.55);
    if (parche[i]) c = mezclar(c, hex('#3a393a'), 0.3 + 0.05 * parche[i] / 4);
    c = mezclar(c, claro, piedra * (parche[i] ? 0.12 : 0.24));
    const g = (grano - 0.5) * 0.06;
    L.col[i * 3] = c[0] + g; L.col[i * 3 + 1] = c[1] + g; L.col[i * 3 + 2] = c[2] + g;
    L.alt[i] = piedra * 0.35 + grano * 0.3 + grano2 * 0.15 + macro * 0.2 - (parche[i] ? 0.15 : 0);
    L.rug[i] = 0.9 - piedra * 0.08 + (parche[i] ? -0.05 : 0);
  }
  // borde de los parches: junta de brea
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, p = parche[i];
    if (p !== parche[y * n + (x + 1) % n] || p !== parche[((y + 1) % n) * n + x]) {
      L.disco(x, y, 2.2, (j, t) => { L.col[j * 3] *= 0.6; L.col[j * 3 + 1] *= 0.6; L.col[j * 3 + 2] *= 0.6; L.rug[j] = 0.5; L.alt[j] -= 0.2 * t; });
    }
  }
  // grietas selladas con brea
  for (let k = 0; k < 7; k++) {
    L.grieta(r, r() * n, r() * n, 18 + r() * 40, 1.6 * n / 1024, (j, t) => {
      L.col[j * 3] = L.col[j * 3] * 0.4 + 0.035; L.col[j * 3 + 1] = L.col[j * 3 + 1] * 0.4 + 0.035; L.col[j * 3 + 2] = L.col[j * 3 + 2] * 0.4 + 0.04;
      L.rug[j] = 0.72; L.alt[j] -= 0.35 * t;
    });
  }
  // manchas de aceite
  for (let k = 0; k < 12; k++) {
    const rad = (10 + r() * 40) * n / 1024;
    L.disco(r() * n, r() * n, rad, (j, t) => {
      const a = sstep(0, 0.6, t) * 0.35;
      L.col[j * 3] *= 1 - a; L.col[j * 3 + 1] *= 1 - a; L.col[j * 3 + 2] *= 1 - a * 0.9;
      L.rug[j] -= a * 0.9;
    });
  }
  return L.texturas({ fuerza: 2 });
}

// ---------------------------------------------------------------- losetas graníticas 40x40 (microcentro, Ord. 3939/2017)
// tamaño de la textura: 2 m => 5 x 5 losetas
export function granitico(n = 1024, { seed = 7, tonos = ['#aeaba6', '#a6a29d', '#b4b0a9', '#9f9c98'], chips = ['#efedea', '#2e2d2c', '#9c8670', '#86817c'], lado = 5, hojas = true } = {}) {
  const r = rng(seed), { ruido, fbm } = crearRuido(seed + 3);
  const L = new Capa(n);
  const s = n / lado, junta = Math.max(1.5, n / 400);
  const T = [];
  for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) T.push({ c: hex(tonos[(r() * tonos.length) | 0]), v: (r() - 0.5) * 0.07, ax: (r() - 0.5) * 0.5, ay: (r() - 0.5) * 0.5, rota: r() < 0.06 });
  const ch = chips.map(hex);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const ti = Math.floor(x / s), tj = Math.floor(y / s);
    const t = T[tj * lado + ti];
    const lx = x - ti * s, ly = y - tj * s;
    const borde = Math.min(lx, ly, s - lx, s - ly);
    const enJunta = borde < junta;
    const bisel = sstep(junta, junta + 3, borde);
    let c = [t.c[0] + t.v, t.c[1] + t.v, t.c[2] + t.v];
    // gránulos de piedra
    const f = 150 * (n / 1024) | 0 || 1;
    const n1 = ruido(u * f * 2, v * f * 2, f * 2), n2 = ruido(u * f * 2 + 31, v * f * 2 + 17, f * 2), n3 = ruido(u * f + 11, v * f + 5, f);
    if (n1 > 0.72) c = mezclar(c, ch[0], sstep(0.72, 0.8, n1) * 0.85);
    if (n2 > 0.74) c = mezclar(c, ch[1], sstep(0.74, 0.82, n2) * 0.8);
    if (n3 > 0.8) c = mezclar(c, ch[2], sstep(0.8, 0.88, n3) * 0.35);
    if (n1 < 0.2) c = mezclar(c, ch[3], 0.35);
    // suciedad y desgaste
    const mug = fbm(u, v, 6, 4);
    const sucio = sstep(0.55, 0.85, mug) * 0.1 + (1 - bisel) * 0.18;
    c = mezclar(c, hex('#5d544b'), sucio);
    if (enJunta) c = mezclar(c, hex('#4d463f'), 0.8);
    L.col[i * 3] = c[0]; L.col[i * 3 + 1] = c[1]; L.col[i * 3 + 2] = c[2];
    L.alt[i] = enJunta ? -0.6 : bisel * 0.25 + ((lx / s - 0.5) * t.ax + (ly / s - 0.5) * t.ay) * 0.9 + (n1 - 0.5) * 0.06;
    L.rug[i] = enJunta ? 0.98 : 0.62 + sucio * 0.8 + (mug - 0.5) * 0.12;
  }
  // losetas rotas, chicles y hojas secas de plátano
  for (const t of T) if (t.rota) {
    const idx = T.indexOf(t), ti = idx % lado, tj = Math.floor(idx / lado);
    L.grieta(r, ti * s + s * (0.2 + r() * 0.6), tj * s + s * (0.2 + r() * 0.6), 10, 1.0 * n / 1024, (j, k) => { L.col[j * 3] *= 0.55; L.col[j * 3 + 1] *= 0.55; L.col[j * 3 + 2] *= 0.55; L.alt[j] -= 0.4 * k; L.rug[j] = 0.95; });
  }
  for (let k = 0; k < 40; k++) {
    L.disco(r() * n, r() * n, (2 + r() * 3) * n / 1024, (j) => { L.col[j * 3] = L.col[j * 3] * 0.55 + 0.03; L.col[j * 3 + 1] = L.col[j * 3 + 1] * 0.55 + 0.03; L.col[j * 3 + 2] = L.col[j * 3 + 2] * 0.55 + 0.035; L.rug[j] = 0.5; L.alt[j] += 0.05; });
  }
  if (hojas) {
    const ch2 = ['#8a5a2b', '#a87838', '#6d4a24', '#b38b46'].map(hex);
    for (let k = 0; k < 12; k++) {
      const cx = r() * n, cy = r() * n, rad = (6 + r() * 9) * n / 1024, cc = ch2[(r() * 4) | 0];
      const ang = r() * 6.28;
      L.disco(cx, cy, rad, (j, t) => {
        const x = j % n, y = (j / n) | 0;
        const dx = x - cx, dy = y - cy;
        const lobulo = 0.6 + 0.4 * Math.cos(5 * (Math.atan2(dy, dx) + ang));
        if (1 - t > lobulo) return;
        L.col[j * 3] = cc[0]; L.col[j * 3 + 1] = cc[1]; L.col[j * 3 + 2] = cc[2]; L.rug[j] = 0.85; L.alt[j] += 0.15;
      });
    }
  }
  return L.texturas({ fuerza: 3 });
}

// ---------------------------------------------------------------- adoquines de piedra de la plaza (aparejo corrido)
// granito: los adoquines grises de los callejones (Vicente López y Planes, junto a la plazoleta Pellegrini)
const TONOS_GRANITO = ['#8e8b87', '#7f7c79', '#9a9692', '#86817c', '#93908d', '#77736f'];
export function adoquinPlaza(n = 1024, granito = false) {
  const r = rng(303), { ruido, fbm } = crearRuido(9);
  const L = new Capa(n);
  const filas = 8, cols = 4; // textura = 2,4 m => 30 x 60 cm
  const hF = n / filas, wC = n / cols;
  const tonos = (granito ? TONOS_GRANITO : ['#c9a98a', '#c29c80', '#d1b496', '#b9917a', '#cdb39b', '#bf9a7c']).map(hex);
  const piezas = new Map();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const f = Math.floor(y / hF);
    const off = (f % 2) * wC * 0.5;
    const xx = (x + off) % n;
    const c0 = Math.floor(xx / wC);
    const k = f * 16 + c0;
    let p = piezas.get(k);
    if (!p) { p = { c: tonos[(r() * tonos.length) | 0], v: (r() - 0.5) * 0.08, ax: (r() - 0.5) * 0.6, ay: (r() - 0.5) * 0.6 }; piezas.set(k, p); }
    const lx = xx - c0 * wC, ly = y - f * hF;
    const borde = Math.min(lx, ly, wC - lx, hF - ly);
    const junta = borde < 3 * n / 1024;
    const bisel = sstep(2, 9 * n / 1024, borde);
    const gr = ruido(u * 260, v * 260, 260);
    const mug = fbm(u, v, 5, 4);
    let c = [p.c[0] + p.v + (gr - 0.5) * 0.07, p.c[1] + p.v + (gr - 0.5) * 0.07, p.c[2] + p.v + (gr - 0.5) * 0.06];
    c = mezclar(c, hex(granito ? '#4f4d4b' : '#6e5a4a'), sstep(0.5, 0.85, mug) * 0.22 + (1 - bisel) * 0.25);
    if (junta) c = mezclar(c, hex(granito ? '#5c5853' : '#8a7a66'), 0.85);
    L.col[i * 3] = c[0]; L.col[i * 3 + 1] = c[1]; L.col[i * 3 + 2] = c[2];
    L.alt[i] = junta ? -0.5 : bisel * 0.35 + ((lx / wC - 0.5) * p.ax + (ly / hF - 0.5) * p.ay) * 0.6 + gr * 0.12;
    L.rug[i] = junta ? 1 : 0.8 + (mug - 0.5) * 0.15;
  }
  return L.texturas({ fuerza: 3 });
}

// ---------------------------------------------------------------- peatonal Sarmiento: adoquines de hormigón en espina de pez
// textura = 2,4 m; adoquín de 20 x 10 cm. Grises con alguna pieza rojiza/ocre y el desgaste del tránsito peatonal.
export function peatonal(n = 1024) {
  const r = rng(41), { ruido, fbm } = crearRuido(43);
  const L = new Capa(n);
  const U = 24, px = n / U; // unidades de 10 cm
  // gris oscuro como en la peatonal renovada (foto 2015), con alguna pieza más clara o terrosa
  const tonos = ['#6f6d6a', '#77746f', '#686663', '#7d7a74', '#72706b'].map(hex);
  const rojos = ['#7a6458', '#8a8378', '#6b5f55'].map(hex);
  const piezas = new Map();
  const pieza = (id) => {
    let p = piezas.get(id);
    if (!p) {
      const esp = r();
      p = { c: esp < 0.05 ? rojos[(r() * rojos.length) | 0] : tonos[(r() * tonos.length) | 0], v: (r() - 0.5) * 0.06, ax: (r() - 0.5) * 0.6, ay: (r() - 0.5) * 0.6, rota: r() < 0.025 };
      piezas.set(id, p);
    }
    return p;
  };
  const OPC = [[0, 0, 0], [1, 0, 0], [0, 1, 1], [0, 2, 1]]; // (a, c, vertical)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const fx = x / px, fy = y / px;
    const ci = Math.floor(fx), cj = Math.floor(fy);
    const d = ci - cj;
    let t = 0, sId = 0, vert = 0, a0 = 0, c0 = 0;
    for (const [a, c, ve] of OPC) {
      if ((((d - a + c) % 4) + 4) % 4 === 0) { sId = (d - a + c) / 4; t = ci - 2 * sId - a; vert = ve; a0 = a; c0 = c; break; }
    }
    // coordenadas locales dentro del adoquín
    const ox = t + 2 * sId, oy = t - 2 * sId;
    const lx = fx - ox, ly = fy - oy - (vert ? 1 : 0);
    const W = vert ? 1 : 2, H = vert ? 2 : 1;
    const mm = Math.floor(t / 12), id = ((t - 12 * mm) * 12 + ((((sId - 6 * mm) % 12) + 12) % 12)) * 2 + vert; // periódico con la textura
    const p = pieza(id);
    const borde = Math.min(lx, ly, W - lx, H - ly) * px;
    const junta = borde < 1.6 * n / 1024;
    const bisel = sstep(1.5, 6 * n / 1024, borde);
    const gr = ruido(u * 300, v * 300, 300);
    const mug = fbm(u, v, 5, 4);
    const paso = fbm(u + 0.37, v, 3, 3); // zonas pulidas por el paso
    let c = [p.c[0] + p.v + (gr - 0.5) * 0.08, p.c[1] + p.v + (gr - 0.5) * 0.08, p.c[2] + p.v + (gr - 0.5) * 0.07];
    c = mezclar(c, hex('#5d5750'), sstep(0.5, 0.85, mug) * 0.25 + (1 - bisel) * 0.3);
    if (p.rota) c = mezclar(c, hex('#4d4943'), 0.25);
    if (junta) c = mezclar(c, hex('#77705f'), 0.85);
    L.col[i * 3] = c[0]; L.col[i * 3 + 1] = c[1]; L.col[i * 3 + 2] = c[2];
    L.alt[i] = junta ? -0.6 : bisel * 0.35 + ((lx / W - 0.5) * p.ax + (ly / H - 0.5) * p.ay) * 0.5 + gr * 0.15 + (p.rota ? -0.3 : 0);
    L.rug[i] = junta ? 1 : 0.86 - sstep(0.45, 0.75, paso) * 0.18 + (mug - 0.5) * 0.1;
  }
  // chicles y manchas
  for (let k = 0; k < 140; k++) {
    const tono = 0.45 + r() * 0.25;
    L.disco(r() * n, r() * n, 2 + r() * 4, (j, w) => { const f = Math.min(1, w * 2.5) * 0.6; for (let q = 0; q < 3; q++) L.col[j * 3 + q] = L.col[j * 3 + q] * (1 - f) + tono * 0.55 * f; L.alt[j] += 0.15 * w; });
  }
  for (let k = 0; k < 10; k++) L.disco(r() * n, r() * n, 25 + r() * 45, (j, w) => { for (let q = 0; q < 3; q++) L.col[j * 3 + q] *= 1 - w * 0.12; L.rug[j] -= w * 0.15; });
  return L.texturas({ fuerza: 3 });
}

// ---------------------------------------------------------------- hormigón (cordones, acequias, pilares)
export function hormigon(n = 512, { seed = 17, tono = '#a29d95', humedad = 0, musgo = 0 } = {}) {
  const r = rng(seed), { ruido, fbm } = crearRuido(seed);
  const L = new Capa(n);
  const b = hex(tono);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const m = fbm(u, v, 4, 5);
    const gr = ruido(u * 200, v * 200, 200);
    let c = [b[0] + (m - 0.5) * 0.14 + (gr - 0.5) * 0.06, b[1] + (m - 0.5) * 0.14 + (gr - 0.5) * 0.06, b[2] + (m - 0.5) * 0.12 + (gr - 0.5) * 0.05];
    // humedad en la parte baja (v cerca de 1)
    const hum = humedad * sstep(0.35, 1.0, v + (m - 0.5) * 0.3);
    c = mezclar(c, hex('#4a463c'), hum * 0.6);
    if (musgo) c = mezclar(c, hex('#4c5a2e'), musgo * sstep(0.55, 0.8, fbm(u + 0.3, v, 6, 3)) * hum);
    L.col[i * 3] = c[0]; L.col[i * 3 + 1] = c[1]; L.col[i * 3 + 2] = c[2];
    L.alt[i] = m * 0.5 + gr * 0.2;
    L.rug[i] = 0.92 - hum * 0.4;
  }
  // poros
  for (let k = 0; k < n * 1.2; k++) L.disco(r() * n, r() * n, 0.8 + r() * 1.6, (j, t) => { L.col[j * 3] *= 0.75; L.col[j * 3 + 1] *= 0.75; L.col[j * 3 + 2] *= 0.75; L.alt[j] -= 0.5 * t; });
  return L.texturas({ fuerza: 2.5 });
}

// ---------------------------------------------------------------- pasto de plaza (con manchones secos)
export function pasto(n = 1024) {
  const { ruido, fbm } = crearRuido(23);
  const L = new Capa(n);
  const verde = hex('#4f6d2e'), oscuro = hex('#2f4419'), seco = hex('#9a8f55'), tierra = hex('#6b5a43');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const m = fbm(u, v, 3, 4);
    const h1 = ruido(u * 300, v * 90, 300 > 0 ? 300 : 1); // hojas estiradas
    const h2 = ruido(u * 120 + 5, v * 380 + 9, 120);
    const hoja = Math.max(h1, h2);
    let c = mezclar(oscuro, verde, hoja);
    c = mezclar(c, seco, sstep(0.55, 0.78, m) * 0.7);
    c = mezclar(c, tierra, sstep(0.72, 0.86, m) * (1 - hoja) * 0.8);
    L.col[i * 3] = c[0]; L.col[i * 3 + 1] = c[1]; L.col[i * 3 + 2] = c[2];
    L.alt[i] = hoja * 0.8 + m * 0.3;
    L.rug[i] = 0.95 - hoja * 0.12;
  }
  return L.texturas({ fuerza: 2.5 });
}

// ---------------------------------------------------------------- agua de acequia (normal de ondas)
export function aguaNormal(n = 256) {
  const { fbm } = crearRuido(61);
  const L = new Capa(n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    L.alt[i] = fbm(x / n, y / n, 4, 4);
    L.col[i * 3] = L.col[i * 3 + 1] = L.col[i * 3 + 2] = 1;
  }
  return L.texturas({ fuerza: 6, rugosidad: false }).normalMap;
}

// ---------------------------------------------------------------- normal a partir del brillo de un canvas
export function normalDeCanvas(canvas, fuerza = 2) {
  const n = canvas.width, h = canvas.height;
  const d = canvas.getContext('2d').getImageData(0, 0, n, h).data;
  const out = new Uint8Array(n * h * 4);
  const lum = (x, y) => { const k = ((((y % h) + h) % h) * n + (((x % n) + n) % n)) * 4; return (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11) / 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < n; x++) {
    const dx = (lum(x + 1, y) - lum(x - 1, y)) * fuerza, dy = (lum(x, y + 1) - lum(x, y - 1)) * fuerza;
    const l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4;
    out[k] = (-dx / l * 0.5 + 0.5) * 255; out[k + 1] = (dy / l * 0.5 + 0.5) * 255; out[k + 2] = (1 / l * 0.5 + 0.5) * 255; out[k + 3] = 255;
  }
  const t = new THREE.DataTexture(out, n, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- pintura vial gastada
export function pinturaGastada(n = 256) {
  const { ruido, fbm } = crearRuido(77);
  const L = new Capa(n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, u = x / n, v = y / n;
    const m = fbm(u, v, 4, 4), g = ruido(u * 90, v * 90, 90);
    const gasto = sstep(0.42, 0.62, m * 0.75 + g * 0.25);
    const k = 0.95 - gasto * 0.55;
    L.col[i * 3] = k; L.col[i * 3 + 1] = k; L.col[i * 3 + 2] = k * 0.98;
    L.alt[i] = 1 - gasto;
    L.rug[i] = 0.55 + gasto * 0.35;
  }
  return L.texturas({ fuerza: 1.5 });
}

// ---------------------------------------------------------------- variación a gran escala (rompe la repetición)
// Agrega a un MeshStandardMaterial con map una modulación de color de baja frecuencia en coordenadas de mundo.
export function variacionMacro(mat, { escala = 0.012, fuerza = 0.22, tinte = [0.92, 0.9, 0.95] } = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMacroW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMacroW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vMacroW;
float mh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mh(i), mh(i+vec2(1,0)), f.x), mix(mh(i+vec2(0,1)), mh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 mp = vMacroW.xz * ${escala.toFixed(4)};
  float mv = mn(mp) * 0.6 + mn(mp * 2.7 + 13.0) * 0.4;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(${tinte.map((t) => t.toFixed(3)).join(',')}), smoothstep(0.3, 0.8, mv));
  diffuseColor.rgb *= 1.0 - ${fuerza.toFixed(3)} * 0.5 + ${fuerza.toFixed(3)} * mv;
}`);
  };
  mat.customProgramCacheKey = () => 'macro' + escala + fuerza + tinte.join();
  return mat;
}
