// Más edificios emblemáticos del centro, sobre la planta de OpenStreetMap:
// Basílica de San Francisco (España y Necochea), Sagrado Corazón de los Jesuitas y Correo Argentino
// (San Martín y Colón), Pasaje San Martín y Edificio Gómez (kilómetro cero, San Martín y
// Sarmiento/Garibaldi) y la Catedral de Loreto.
// Cada uno: el volumen del lote con su textura de fachada en los muros que dan a la calle y la
// geometría que lo hace reconocible (frontis, torres, cúpulas, mansardas, contrafuertes), fundida en
// pocas mallas (una por material).
import * as THREE from 'three';
import * as TX from './texturas.js';
import { T } from './colision.js';
import { antihorario, muro, marco, caja, fronton, revestir, juntar, MAT_COLOR, matFachada } from './emblematicos.js';

const PI = Math.PI;
const calle = (t) => t === T.VEREDA || t === T.ASFALTO || t === T.ACEQUIA;

// Polígonos donde no se cuelgan carteles de comercios (iglesias, correo)
const sinCarteles = [];
export function dentroSinCarteles(x, y) {
  for (const P of sinCarteles) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i], [xj, yj] = P[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    if (c) return true;
  }
  return false;
}

// Volumen del lote y datos comunes
function base(mundo, pts0, H, color, seed) {
  const pts = antihorario(pts0);
  const muros = [];
  for (let i = 0; i < pts.length; i++) { const m = muro(pts[i], pts[(i + 1) % pts.length]); if (m.L > 0.3) muros.push(m); }
  const aCalle = (m) => calle(mundo.m2.tipo(m.mx + m.nx * 3, m.my + m.ny * 3));
  mundo.lote(pts, H, 6, color, seed, null);
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  return { pts, muros, aCalle, cx, cy, grupo: mundo.chunk(cx, cy).grupo };
}

// Pasa una lista de piezas armadas en el marco local M al mundo
const aMundo = (lista, M) => { for (const g of lista) g.applyMatrix4(M); return lista; };

// Marco de la fachada de un edificio de planta alargada: Z = dirección hacia la fachada (en el mapa),
// origen en el medio del frente. Devuelve también el ancho y el largo de la planta en ese marco.
function marcoFachada(pts, ax, ay) {
  const bx = -ay, by = ax;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const [x, y] of pts) {
    const s = x * ax + y * ay, t = x * bx + y * by;
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  const tm = (t0 + t1) / 2;
  const m = { ux: bx, uy: by, nx: ax, ny: ay, mx: ax * s1 + bx * tm, my: ay * s1 + by * tm, L: t1 - t0 };
  return { M: marco(m), W: t1 - t0, D: s1 - s0, m };
}

// Contorno de una abertura: rectángulo con arco de medio punto o apuntado
function forma(w, h, punta = false) {
  const s = new THREE.Shape(), r = w / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r);
  if (punta) {
    const hp = r * 1.6;
    s.quadraticCurveTo(r, h - r + hp * 0.65, 0, h - r + hp);
    s.quadraticCurveTo(-r, h - r + hp * 0.65, -r, h - r);
  } else {
    s.absarc(0, h - r, r, 0, PI, false);
  }
  s.closePath();
  return s;
}

// Abertura (portal o ventana): marco saliente claro y vano oscuro, de frente a +Z
function abertura(P, w, h, x, y0, z, punta = false, marcoAncho = 0.35) {
  const fr = new THREE.ExtrudeGeometry(forma(w + 2 * marcoAncho, h + marcoAncho, punta), { depth: 0.18, bevelEnabled: false, curveSegments: 8 });
  fr.translate(x, y0, z); P.clara.push(fr);
  const v = new THREE.ShapeGeometry(forma(w, h, punta), 8);
  v.translate(x, y0, z + 0.2); P.oscuro.push(v);
}

// Rosetón: vano oscuro, aro y radios
function roseton(P, r, x, y, z) {
  const v = new THREE.CircleGeometry(r, 24); v.translate(x, y, z + 0.05); P.oscuro.push(v);
  const aro = new THREE.TorusGeometry(r + 0.12, 0.16, 6, 24); aro.translate(x, y, z + 0.1); P.clara.push(aro);
  const ojo = new THREE.TorusGeometry(r * 0.3, 0.08, 5, 16); ojo.translate(x, y, z + 0.1); P.clara.push(ojo);
  for (let k = 0; k < 8; k++) {
    const b = new THREE.BoxGeometry(0.08, r * 0.7, 0.08); b.translate(0, r * 0.65, 0); b.rotateZ((k * PI) / 4); b.translate(x, y, z + 0.1);
    P.clara.push(b);
  }
}

// Techo a dos aguas a lo largo de -Z, sobre H, de ancho W y largo D
function dosAguas(arr, W, D, H, alto, z0 = 0) {
  const s = new THREE.Shape();
  s.moveTo(-W / 2 - 0.3, 0); s.lineTo(W / 2 + 0.3, 0); s.lineTo(0, alto); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false });
  g.translate(0, H, z0 - D);
  arr.push(g);
}

// Cruz de hierro
function cruz(arr, x, y, z, h = 2.2) {
  caja(arr, 0.16, h, 0.16, x, y, z);
  caja(arr, h * 0.5, 0.16, 0.16, x, y + h * 0.66, z);
}

// Cúpula sobre tambor: tambor con ventanas, casquete, linterna y cruz
function cupula(P, r, x, y, z, { tambor = 3, colorCasquete = 'cupula' } = {}) {
  const t = new THREE.CylinderGeometry(r, r, tambor, 16); t.translate(x, y + tambor / 2, z); P.clara.push(t);
  caja(P.piedra, r * 2 + 0.6, 0.4, r * 2 + 0.6, x, y + tambor, z);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2;
    const v = new THREE.PlaneGeometry(0.8, tambor * 0.55); v.rotateY(PI / 2 - a);
    v.translate(x + Math.cos(a) * (r + 0.02), y + tambor * 0.45, z - Math.sin(a) * (r + 0.02)); P.oscuro.push(v);
  }
  const c = new THREE.SphereGeometry(r, 18, 9, 0, PI * 2, 0, PI / 2); c.translate(x, y + tambor + 0.4, z); P[colorCasquete].push(c);
  const l = new THREE.CylinderGeometry(r * 0.18, r * 0.2, r * 0.45, 8); l.translate(x, y + tambor + 0.4 + r + r * 0.18, z); P.clara.push(l);
  const lc = new THREE.ConeGeometry(r * 0.24, r * 0.3, 8); lc.translate(x, y + tambor + 0.4 + r + r * 0.55, z); P[colorCasquete].push(lc);
  cruz(P.hierro, x, y + tambor + 0.4 + r + r * 0.7, z, 1.6);
}

function piezas() { return { piedra: [], clara: [], oscuro: [], techo: [], hierro: [], cupula: [], pizarra: [], vidrio: [], base: [] }; }

function cerrar(grupo, P, colores) {
  const local = new THREE.Group();
  juntar(local, Object.keys(P).filter((k) => P[k].length).map((k) => [P[k], MAT_COLOR, false, colores[k]]));
  grupo.add(local);
}

// ------------------------------------------------------------------ iglesias
// cfg: dirección de la fachada en el mapa, alto de la nave, textura, torres y cúpula
function iglesia(mundo, pts0, cfg) {
  const { H, color, tex, MOD, punta } = cfg;
  const b = base(mundo, pts0, H, color, cfg.seed);
  sinCarteles.push(b.pts);
  // la fachada es la que más mira hacia cfg.dir; la textura va en los muros laterales a la calle
  const [ax, ay] = cfg.dir;
  const mFach = matFachada(tex);
  b.grupo.add(revestir(mundo, b.pts, H, mFach, MOD, 15, 0.04, (m) => b.aCalle(m) && m.nx * ax + m.ny * ay < 0.7));
  const { M, W, D } = marcoFachada(b.pts, ax, ay);
  const P = piezas();
  const Hf = H + 1.2;
  const torre = cfg.torres ? Math.min(7, W * 0.26) : 0;
  // cuerpo del frontis, apenas saliente, con zócalo, cornisa y lesenas
  caja(P.piedra, W, Hf, 3.2, 0, 0, -1.2);
  caja(P.base, W + 0.4, 1.3, 3.5, 0, 0, -1.15);
  caja(P.clara, W + 0.5, 0.55, 3.7, 0, Hf - 0.55, -1.1);
  const xs = torre ? [-(W / 2 - torre), W / 2 - torre] : [-W / 2 + 0.5, -W / 6, W / 6, W / 2 - 0.5];
  for (const x of xs) caja(P.clara, 1.0, Hf - 1.85, 0.35, x, 1.3, 0.55);
  // portales: el central más alto
  const ancho = W - 2 * torre;
  abertura(P, 3.2, 6.4, 0, 0.3, 0.4, punta, 0.45);
  for (const s of [-1, 1]) {
    const x = torre ? s * (W / 2 - torre / 2) : s * ancho / 3;
    abertura(P, 2.0, 4.6, x, 0.3, 0.4, punta);
    if (!torre) abertura(P, 1.4, 3.0, x, 6.6, 0.4, punta, 0.25);
  }
  // rosetón y frontón (el tímpano cubre el techo de la nave)
  roseton(P, Math.min(2.2, ancho * 0.16), 0, Math.min(Hf - 2.6, 9.6), 0.4);
  const hG = ancho * 0.32;
  fronton(P.piedra, ancho - 0.2, hG, Hf + 0.3, -2.8, 3.2);
  cruz(P.hierro, 0, Hf + 0.3 + hG, -1.0, 2.6);
  // nave a dos aguas
  dosAguas(P.techo, W - 1.2, Math.max(4, D - 3.2), H, (W - 1.2) * 0.3, -2.6);
  // torres
  if (torre) {
    const Ht = cfg.altoTorre;
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - torre / 2), z = 0.45 - torre / 2;
      caja(P.piedra, torre, Ht, torre, x, 0, z);
      caja(P.base, torre + 0.35, 1.3, torre + 0.35, x, 0, z);
      for (const y of [Hf, Ht - 6.5]) caja(P.clara, torre + 0.5, 0.45, torre + 0.5, x, y, z);
      caja(P.clara, torre + 0.6, 0.5, torre + 0.6, x, Ht - 0.5, z);
      // campanario: un vano por cara
      for (let k = 0; k < 4; k++) {
        const g = [];
        abertura({ clara: g, oscuro: g }, torre * 0.42, 4.2, 0, Ht - 5.8, torre / 2, punta, 0.25);
        const R = new THREE.Matrix4().makeRotationY((k * PI) / 2).setPosition(x, 0, z);
        for (let i = 0; i < g.length; i++) { g[i].applyMatrix4(R); (i % 2 ? P.oscuro : P.clara).push(g[i]); }
      }
      // ventana en el cuerpo de la torre
      abertura(P, 1.1, 2.8, x, Hf + 1.4, 0.47, punta, 0.2);
      if (cfg.remate === 'pináculos') {
        for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const p = new THREE.ConeGeometry(0.42, 3.0, 4); p.rotateY(PI / 4);
          p.translate(x + px * (torre / 2 - 0.35), Ht + 1.5, z + pz * (torre / 2 - 0.35)); P.clara.push(p);
        }
        caja(P.clara, torre - 0.4, 0.9, torre - 0.4, x, Ht, z);
      } else {
        cupula(P, torre * 0.36, x, Ht, z, { tambor: 2.2 });
      }
    }
  }
  if (cfg.cupula) cupula(P, Math.min(6.5, W * 0.27), 0, H + (W - 1.2) * 0.3 * 0.7, -D * 0.62, { tambor: 4 });
  // contrafuertes en los muros laterales a la calle
  if (cfg.contrafuertes) {
    for (const m of b.muros) {
      if (!b.aCalle(m) || m.nx * ax + m.ny * ay > 0.3 || m.L < 6) continue;
      const loc = [], n = Math.max(1, Math.round(m.L / MOD));
      for (let k = 0; k <= n; k++) {
        const x = -m.L / 2 + (k * m.L) / n;
        caja(loc, 0.75, H - 1.6, 1.0, x, 0, 0.5);
        const t = new THREE.BoxGeometry(0.75, 1.9, 1.0); t.translate(0, 0.95, 0); t.rotateX(-0.45); t.translate(x, H - 1.75, 0.35); loc.push(t);
      }
      P.piedra.push(...aMundo(loc, marco(m)));
    }
  }
  for (const k of Object.keys(P)) aMundo(P[k], M);
  cerrar(b.grupo, P, cfg.colores);
}

export function sanFrancisco(mundo, pts) {
  iglesia(mundo, pts, {
    dir: [0.9769, -0.2138], H: 14, color: '#d9c6a0', tex: TX.texSanFrancisco(), MOD: 5, seed: 1875, punta: false,
    colores: { piedra: 0xd9c6a0, clara: 0xe5d6b5, oscuro: 0x1d2024, techo: 0x6e6a63, hierro: 0x2a2a29, base: 0xb3a27f },
  });
}

export function jesuitas(mundo, pts) {
  iglesia(mundo, pts, {
    dir: [0.9767, -0.2158], H: 15, color: '#c8bfae', tex: TX.texJesuitas(), MOD: 4.5, seed: 1920, punta: true,
    torres: true, altoTorre: 27, remate: 'pináculos', contrafuertes: true,
    colores: { piedra: 0xc8bfae, clara: 0xd8d0c1, oscuro: 0x1b1e22, techo: 0x5f5d59, hierro: 0x2a2a29, base: 0x9e9688 },
  });
}

export function loreto(mundo, pts) {
  // la fachada da a José Federico Moreno (extremo este de la nave), frente al Parque Sarmiento
  const dir = [0.9993, -0.0383];
  iglesia(mundo, pts, {
    dir, H: 14, color: '#e8dfcb', tex: TX.texLoreto(), MOD: 4.5, seed: 1886, punta: false,
    torres: true, altoTorre: 25, remate: 'cúpula', cupula: true,
    colores: { piedra: 0xe8dfcb, clara: 0xf1eadb, oscuro: 0x1d2024, techo: 0x8a8378, hierro: 0x2a2a29, base: 0xbdb5a5, cupula: 0xcfc9bc },
  });
}

// ------------------------------------------------------------------ Pasaje San Martín
// Cuatro plantas con mansarda de pizarra y lucarnas sobre San Martín, la peatonal y 9 de Julio, y la
// torre de la esquina (siete pisos) con su cúpula en mansarda y linterna.
const KM0 = [557.4, -121.3];
export function pasajeSanMartin(mundo, pts0) {
  const H = 17;
  const b = base(mundo, pts0, H, '#e5d9c0', 1926);
  const tx = TX.texPasaje();
  const mFach = matFachada(tx);
  b.grupo.add(revestir(mundo, b.pts, H, mFach, 4, 17, 0.03, b.aCalle));
  const P = piezas();
  for (const m of b.muros) {
    if (!b.aCalle(m)) continue;
    const loc = { clara: [], hierro: [], pizarra: [], oscuro: [] };
    const n = Math.max(1, Math.round(m.L / 4)), paso = m.L / n;
    caja(loc.clara, m.L + 0.4, 0.35, 0.6, 0, H - 0.5, 0.3);
    // mansarda inclinada con lucarnas
    const man = new THREE.BoxGeometry(m.L, 3.4, 0.3); man.rotateX(-0.5); man.translate(0, H + 1.45, -0.75); loc.pizarra.push(man);
    for (let k = 0; k < n; k++) {
      const x = -m.L / 2 + (k + 0.5) * paso;
      // balcones de los tres pisos: losa y baranda de hierro
      for (const y0 of [6.2, 9.7, 13.2]) {
        caja(loc.clara, 2.1, 0.16, 0.75, x, y0, 0.37);
        caja(loc.hierro, 2.0, 0.05, 0.05, x, y0 + 1.05, 0.72);
        for (const dx of [-0.98, -0.33, 0.33, 0.98]) caja(loc.hierro, 0.04, 0.9, 0.04, x + dx, y0 + 0.16, 0.72);
      }
      // lucarna
      caja(loc.clara, 1.3, 1.7, 1.1, x, H + 0.4, -0.75);
      const v = new THREE.PlaneGeometry(0.75, 1.1); v.translate(x, H + 1.15, -0.19); loc.oscuro.push(v);
      const t = new THREE.ConeGeometry(1.0, 0.7, 4, 1); t.rotateY(PI / 4); t.scale(1, 1, 0.8); t.translate(x, H + 2.45, -0.75); loc.pizarra.push(t);
    }
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  // torre de la esquina del kilómetro cero
  let iv = 0, dv = Infinity;
  b.pts.forEach((p, i) => { const d = Math.hypot(p[0] - KM0[0], p[1] - KM0[1]); if (d < dv) { dv = d; iv = i; } });
  const n = b.pts.length, v = b.pts[iv], pa = b.pts[(iv + n - 1) % n], pb = b.pts[(iv + 1) % n];
  const la = Math.hypot(pa[0] - v[0], pa[1] - v[1]), lb = Math.hypot(pb[0] - v[0], pb[1] - v[1]);
  const da = [(pa[0] - v[0]) / la, (pa[1] - v[1]) / la], db = [(pb[0] - v[0]) / lb, (pb[1] - v[1]) / lb];
  const s = 10, PISO = 3.75, NP = 4, Ht = H + PISO * NP;
  const c = [v, [v[0] + db[0] * s, v[1] + db[1] * s], [v[0] + (da[0] + db[0]) * s, v[1] + (da[1] + db[1]) * s], [v[0] + da[0] * s, v[1] + da[1] * s]];
  const cT = antihorario(c);
  // muros de la torre: pisos tipo de la textura (franja 13,2–16,95 m) repetidos
  const pos = [], uv = [], nor = [];
  for (let i = 0; i < 4; i++) {
    const m = muro(cT[i], cT[(i + 1) % 4]);
    const nb = Math.max(1, Math.round(m.L / 4)), e = 0.03;
    const A = [m.p[0] + m.nx * e, -(m.p[1] + m.ny * e)], B = [m.q[0] + m.nx * e, -(m.q[1] + m.ny * e)];
    for (let k = 0; k < NP; k++) {
      const y0 = H + k * PISO, y1 = y0 + PISO, v0 = 13.2 / 17, v1 = 16.95 / 17;
      for (const [Q, y, u, vv] of [[A, y0, 0, v0], [B, y0, nb, v0], [B, y1, nb, v1], [A, y0, 0, v0], [B, y1, nb, v1], [A, y1, 0, v1]]) {
        pos.push(Q[0], y, Q[1]); uv.push(u, vv); nor.push(m.nx, 0, -m.ny);
      }
    }
    // cornisa en cada piso y balcones corridos
    const loc = { clara: [], hierro: [] };
    for (let k = 0; k <= NP; k++) caja(loc.clara, m.L + 0.5, 0.3, 0.5, 0, H + k * PISO - 0.15, 0.2);
    for (let k = 0; k < NP; k++) caja(loc.hierro, m.L - 1, 0.05, 0.05, 0, H + k * PISO + 1.05, 0.5);
    caja(loc.clara, m.L + 0.9, 0.5, 0.9, 0, Ht, 0.3);
    for (const kk of Object.keys(loc)) P[kk].push(...aMundo(loc[kk], marco(m)));
  }
  const gT = new THREE.BufferGeometry();
  gT.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gT.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  gT.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mT = new THREE.Mesh(gT, mFach); mT.castShadow = true; mT.receiveShadow = true;
  b.grupo.add(mT);
  // cúpula en mansarda: dos troncos de pirámide de pizarra, ojos de buey y linterna
  const tcx = (c[0][0] + c[2][0]) / 2, tcy = (c[0][1] + c[2][1]) / 2;
  const ang = Math.atan2(db[1], db[0]);
  const piram = (r0, r1, h, y) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, 4, 1); g.rotateY(PI / 4 + ang); g.translate(tcx, y + h / 2, -tcy); return g;
  };
  const R = (s / 2) * Math.SQRT2;
  P.pizarra.push(piram(R * 0.98, R * 0.78, 3.2, Ht + 0.5), piram(R * 0.78, R * 0.35, 2.6, Ht + 3.7));
  for (let k = 0; k < 4; k++) {
    const a = ang + (k * PI) / 2, ox = Math.cos(a), oy = Math.sin(a);
    const nx = oy, ny = -ox;
    const o = new THREE.TorusGeometry(0.6, 0.12, 5, 14); o.rotateY(Math.atan2(nx, -ny));
    o.translate(tcx + nx * (s / 2 - 0.6), Ht + 2.1, -(tcy + ny * (s / 2 - 0.6))); P.clara.push(o);
  }
  const lin = new THREE.CylinderGeometry(1.0, 1.1, 2.0, 8); lin.translate(tcx, Ht + 7.3, -tcy); P.clara.push(lin);
  const lc = new THREE.ConeGeometry(1.25, 1.6, 8); lc.translate(tcx, Ht + 9.1, -tcy); P.pizarra.push(lc);
  const ag = new THREE.CylinderGeometry(0.05, 0.08, 2.4, 6); ag.translate(tcx, Ht + 11.1, -tcy); P.hierro.push(ag);
  cerrar(b.grupo, P, { clara: 0xefe6d2, hierro: 0x22231f, pizarra: 0x56636a, oscuro: 0x1d2228 });
}

// ------------------------------------------------------------------ Edificio Gómez
// Doce pisos blancos con contrafuertes que rematan en punta, coronamiento escalonado de acero y vidrio
// y la antena que lo lleva a unos 55 m.
export function edificioGomez(mundo, pts0) {
  const H = 34;
  const b = base(mundo, pts0, H, '#e8e5dd', 1954);
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(TX.texGomez()), 3, 34, 0.02, b.aCalle));
  const P = piezas();
  let largo = null;
  for (const m of b.muros) {
    if (!largo || m.L > largo.L) largo = m;
    if (!b.aCalle(m)) continue;
    const loc = [], n = Math.max(1, Math.round(m.L / 3));
    for (let k = 0; k <= n; k++) {
      const x = -m.L / 2 + (k * m.L) / n;
      caja(loc, 0.5, H + 1.2, 0.6, x, 0, 0.3);
      const p = new THREE.ConeGeometry(0.4, 1.6, 4); p.rotateY(PI / 4); p.translate(x, H + 2.0, 0.3); loc.push(p);
    }
    caja(loc, m.L + 0.3, 0.5, 0.5, 0, 4.0, 0.25);
    P.clara.push(...aMundo(loc, marco(m)));
  }
  // coronamiento escalonado sobre el centro de la planta, alineado con el muro más largo
  const Mc = new THREE.Matrix4().makeRotationY(Math.atan2(largo.uy, largo.ux)).setPosition(b.cx, 0, -b.cy);
  const loc = { clara: [], vidrio: [], hierro: [] };
  caja(loc.clara, 11, 0.5, 9, 0, H, 0);
  caja(loc.vidrio, 9, 4.5, 7, 0, H + 0.5, 0);
  for (let x = -4.5; x <= 4.5; x += 1.5) { caja(loc.hierro, 0.12, 4.5, 7.1, x, H + 0.5, 0); }
  for (let z = -3.5; z <= 3.5; z += 1.75) caja(loc.hierro, 9.1, 4.5, 0.12, 0, H + 0.5, z);
  caja(loc.clara, 9.6, 0.4, 7.6, 0, H + 5.0, 0);
  caja(loc.vidrio, 5.5, 3.2, 4.5, 0, H + 5.4, 0);
  for (let x = -2.75; x <= 2.75; x += 1.375) caja(loc.hierro, 0.1, 3.2, 4.6, x, H + 5.4, 0);
  caja(loc.clara, 6, 0.35, 5, 0, H + 8.6, 0);
  const ant = new THREE.CylinderGeometry(0.12, 0.35, 18, 6); ant.translate(0, H + 8.95 + 9, 0); loc.hierro.push(ant);
  for (let k = 0; k < 4; k++) caja(loc.hierro, 1.2 - k * 0.25, 0.08, 1.2 - k * 0.25, 0, H + 11 + k * 3.5, 0);
  for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], Mc));
  cerrar(b.grupo, P, { clara: 0xf0ede6, vidrio: 0x34414c, hierro: 0x3c3f42 });
}

// ------------------------------------------------------------------ Correo Argentino
// Volumen monumental moderno revestido en mármol, pilares verticales entre los ventanales, gran
// alero de remate y el ingreso sobre San Martín con su letrero.
export function correo(mundo, pts0) {
  const H = 21;
  const b = base(mundo, pts0, H, '#dcd9d1', 1951);
  sinCarteles.push(b.pts);
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(TX.texCorreo()), 4.2, 21, 0.03, b.aCalle));
  const P = piezas();
  let frente = null;
  for (const m of b.muros) {
    if (!b.aCalle(m)) continue;
    if (m.L > 8 && (!frente || m.nx > frente.nx)) frente = m;
    const loc = { clara: [], base: [] }, n = Math.max(1, Math.round(m.L / 4.2));
    for (let k = 0; k <= n; k++) caja(loc.clara, 0.7, H - 2.2, 0.5, -m.L / 2 + (k * m.L) / n, 0.8, 0.25);
    caja(loc.base, m.L + 0.2, 0.8, 0.4, 0, 0, 0.2);
    caja(loc.clara, m.L + 1.6, 0.7, 1.8, 0, H - 0.7, 0.6);
    caja(loc.clara, m.L + 0.4, 0.3, 0.9, 0, 5.2, 0.45);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  if (frente) {
    // marquesina del ingreso principal sobre la vereda
    const loc = [];
    caja(loc, Math.min(18, frente.L - 4), 0.45, 3.2, 0, 5.2, 1.6);
    P.clara.push(...aMundo(loc, marco(frente)));
    const g = new THREE.PlaneGeometry(9, 0.75); g.translate(0, 6.6, 0.52); g.applyMatrix4(marco(frente));
    const ins = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.texInscripcion('CORREO ARGENTINO', '#d8d5cd', 1024, 96), roughness: 0.6 }));
    b.grupo.add(ins);
  }
  cerrar(b.grupo, P, { clara: 0xe4e1da, base: 0x8e8a84 });
}
