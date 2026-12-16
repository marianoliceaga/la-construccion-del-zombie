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
import { antihorario, muro, marco, caja, panel, columna, fronton, revestir, juntar, MAT_COLOR, matFachada } from './emblematicos.js';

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

function piezas() { return { piedra: [], clara: [], oscuro: [], techo: [], hierro: [], cupula: [], pizarra: [], vidrio: [], base: [], bronce: [], madera: [] }; }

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

// ------------------------------------------------------------------ piezas comunes de los nuevos
// Balaustrada liviana (balaustres prismáticos) a lo largo de X, centrada en x0
function balaustres(arr, largo, x0, y0, z, h = 0.9, paso = 0.34) {
  const n = Math.max(2, Math.floor(largo / paso));
  for (let i = 0; i < n; i++) caja(arr, 0.13, h - 0.24, 0.13, x0 - largo / 2 + (i + 0.5) * (largo / n), y0 + 0.12, z);
  caja(arr, largo, 0.12, 0.32, x0, y0, z);
  caja(arr, largo + 0.06, 0.13, 0.36, x0, y0 + h - 0.13, z);
  const np = Math.max(1, Math.round(largo / 3.2));
  for (let i = 0; i <= np; i++) caja(arr, 0.36, h + 0.05, 0.4, x0 - largo / 2 + (i * largo) / np, y0, z);
}

// Reja de hierro entre dos puntos del mapa (un plano con transparencia recortada)
let _matReja = null;
function reja(pos, uv, a, b, h = 2.1, y0 = 0.2) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = L / 1.6;
  for (const [P, y, uu, vv] of [[a, y0, 0, 0], [b, y0, u, 0], [b, y0 + h, u, 1], [a, y0, 0, 0], [b, y0 + h, u, 1], [a, y0 + h, 0, 1]]) {
    pos.push(P[0], y, -P[1]); uv.push(uu, vv);
  }
}
function mallaReja(grupo, pos, uv) {
  if (!pos.length) return;
  if (!_matReja) _matReja = new THREE.MeshStandardMaterial({ map: TX.texReja(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.3 });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, _matReja); m.castShadow = true;
  grupo.add(m);
}

// Letrero plano sobre un muro (marco local del muro: x a lo largo, y alto, z afuera)
function letrero(grupo, M, textura, w, h, x, y, z) {
  const g = new THREE.PlaneGeometry(w, h); g.translate(x, y, z); g.applyMatrix4(M);
  grupo.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: textura, roughness: 0.6 })));
}

// Envolvente convexa (cadena monótona)
function envolvente(pts) {
  const p = pts.map((q, i) => [q[0], q[1], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// Distancia desde un muro hasta la acequia o su lugar (para ubicar la reja sobre la línea municipal)
function hastaLaAcequia(mundo, m, max = 25) {
  for (let d = 0.5; d < max; d += 0.25) {
    const t = mundo.m2.tipo(m.mx + m.nx * d, m.my + m.ny * d);
    if (t === T.ACEQUIA) return d;
    if (t === T.ASFALTO) return d - 1.0; // tramo sin acequia: el cordón está un metro más afuera
  }
  return null;
}

// ------------------------------------------------------------------ Colegio Nacional Agustín Álvarez
// Planta de OSM (cuerpo al frente sobre Chile y pabellones con patios hacia el fondo). Dos plantas
// académicas, cuerpo central saliente con pilastras, portal, frontis e inscripción, cuerpos extremos
// y la reja del jardín sobre la línea municipal.
export function agustinAlvarez(mundo, pts0) {
  const H = 11;
  const b = base(mundo, pts0, H, '#e0cdb0', 1864);
  sinCarteles.push(b.pts);
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(TX.texAgustinAlvarez()), 4, 11, 0.04, b.aCalle));
  // el frente: el muro más largo que mira a la calle Chile (hacia el este)
  const dir = [0.9759, -0.2183];
  let fr = null;
  for (const m of b.muros) if (m.nx * dir[0] + m.ny * dir[1] > 0.9 && (!fr || m.L > fr.L)) fr = m;
  const P = piezas();
  for (const m of b.muros) {
    if (!b.aCalle(m)) continue;
    const loc = { clara: [], base: [] };
    caja(loc.clara, m.L + 0.3, 0.45, 0.55, 0, 10.0, 0.25);
    caja(loc.clara, m.L + 0.1, 0.3, 0.35, 0, 5.3, 0.17);
    caja(loc.base, m.L + 0.05, 0.8, 0.2, 0, 0, 0.1);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  if (fr) {
    const M = marco(fr), loc = { piedra: [], clara: [], oscuro: [], base: [], hierro: [] };
    const L = fr.L, Wc = Math.min(16, L * 0.28), sal = 0.9;
    // cuerpo central: volumen saliente revestido, pilastras gigantes, portal, frontis
    caja(loc.piedra, Wc, H + 1.2, sal, 0, 0, sal / 2);
    const mPan = panel(Wc, H + 1.2, 4, 11, 0, 0, sal + 0.02);
    const pf = new THREE.Mesh(mPan.applyMatrix4(M), matFachada(TX.texAgustinAlvarez())); b.grupo.add(pf);
    for (const s of [-1, 1]) {
      caja(loc.piedra, 0.8, H + 1.2, sal + 0.2, s * (Wc / 2 - 0.4), 0, sal / 2 + 0.1);
      for (const x of [s * 2.2, s * (Wc / 2 - 2.0)]) caja(loc.clara, 0.75, H - 1.8, 0.3, x, 0.8, sal + 0.15);
    }
    caja(loc.clara, Wc + 0.6, 0.6, sal + 0.7, 0, H + 0.6, sal / 2 + 0.2);
    abertura(loc, 3.0, 5.0, 0, 0.6, sal + 0.05, false, 0.45);
    for (let k = 0; k < 3; k++) caja(loc.base, 6 - k * 0.6, 0.2, 1.2 - k * 0.35, 0, k * 0.2, sal + 0.6 - k * 0.17);
    fronton(loc.piedra, Wc - 1.0, 2.6, H + 1.5, -0.2, sal + 0.4);
    letrero(b.grupo, M, TX.texInscripcion('COLEGIO NACIONAL AGUSTÍN ÁLVAREZ', '#e7dcc6', 1024, 64), Wc - 2.4, 0.62, 0, H - 0.35, sal + 0.04);
    const asta = new THREE.CylinderGeometry(0.05, 0.07, 5, 6); asta.translate(0, H + 4.1 + 2.5, sal / 2); loc.hierro.push(asta);
    // parapeto con balaustres sobre el cuerpo central y macizo en el resto
    balaustres(loc.clara, Wc - 1, 0, H + 1.2, sal / 2, 0.95);
    caja(loc.clara, L - Wc, 0.9, 0.35, 0, H, 0.15);
    // cuerpos extremos levemente salientes
    for (const s of [-1, 1]) {
      const x = s * (L / 2 - 3.5);
      caja(loc.piedra, 7, H + 0.5, 0.45, x, 0, 0.22);
      const pe = panel(7, H + 0.5, 3.5, 11, x, 0, 0.47); pe.applyMatrix4(M);
      b.grupo.add(new THREE.Mesh(pe, matFachada(TX.texAgustinAlvarez())));
      caja(loc.clara, 7.4, 0.5, 0.9, x, H + 0.5, 0.25);
    }
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], M));
    // reja del jardín sobre la línea municipal, a lo largo de todo el predio
    const d = hastaLaAcequia(mundo, fr);
    if (d && d > 6) {
      const off = d - 3.6, ext = L / 2 + 1;
      const A = [fr.mx + fr.nx * off - fr.ux * ext, fr.my + fr.ny * off - fr.uy * ext];
      const B = [fr.mx + fr.nx * off + fr.ux * ext, fr.my + fr.ny * off + fr.uy * ext];
      const pos = [], uv = [];
      const corte = [-6, 6]; // portón frente al cuerpo central
      const pt = (t) => [fr.mx + fr.nx * off + fr.ux * t, fr.my + fr.ny * off + fr.uy * t];
      reja(pos, uv, A, pt(corte[0])); reja(pos, uv, pt(corte[1]), B);
      mallaReja(b.grupo, pos, uv);
      const Mr = marco({ ...fr, mx: fr.mx + fr.nx * off, my: fr.my + fr.ny * off });
      const lr = { base: [], clara: [] };
      caja(lr.base, 2 * ext, 0.25, 0.45, 0, 0, 0);
      for (let t = -ext; t <= ext + 0.01; t += (2 * ext) / Math.round((2 * ext) / 4)) caja(lr.clara, 0.5, 2.5, 0.5, t, 0, 0);
      for (const t of corte) caja(lr.clara, 0.8, 3.2, 0.8, t, 0, 0);
      for (const k of Object.keys(lr)) P[k].push(...aMundo(lr[k], Mr));
    }
  }
  cerrar(b.grupo, P, { piedra: 0xe0cdb0, clara: 0xefe4cf, oscuro: 0x1e2227, base: 0x9f978a, hierro: 0x2a2a29 });
}

// ------------------------------------------------------------------ Museo del Pasado Cuyano
// Casona en U de una planta (1873) sobre Montevideo: patio delantero cerrado por una reja con pilares
// y portón, parapeto con balaustres y la placa del museo sobre el ingreso.
export function pasadoCuyano(mundo, pts0) {
  const H = 6.8;
  const b = base(mundo, pts0, H, '#d9b78c', 1873);
  sinCarteles.push(b.pts);
  const tx = TX.texPasadoCuyano();
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(tx), 3.6, 6.8, 0.04, b.aCalle));
  const dir = [0.2125, 0.977];
  const P = piezas();
  let fondo = null;
  for (const m of b.muros) {
    if (!b.aCalle(m)) continue;
    const loc = { clara: [] };
    caja(loc.clara, m.L + 0.3, 0.4, 0.5, 0, 5.85, 0.2);
    if (m.nx * dir[0] + m.ny * dir[1] > 0.9 && m.L > 6) {
      balaustres(loc.clara, m.L, 0, H, 0.15, 0.85);
      if (!fondo || (m.mx * dir[0] + m.my * dir[1]) < (fondo.mx * dir[0] + fondo.my * dir[1])) fondo = m;
    } else caja(loc.clara, m.L, 0.8, 0.3, 0, H, 0.15);
    P.clara.push(...aMundo(loc.clara, marco(m)));
  }
  // ingreso en el muro del fondo del patio: portal con marco y placa
  if (fondo) {
    const M = marco(fondo), loc = { clara: [], oscuro: [], madera: [], base: [] };
    caja(loc.clara, 3.6, 4.6, 0.25, 0, 0, 0.12);
    caja(loc.madera, 2.2, 3.6, 0.1, 0, 0.3, 0.3);
    caja(loc.base, 4.4, 0.3, 1.4, 0, 0, 0.7);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], M));
    letrero(b.grupo, M, TX.texInscripcion('MUSEO DEL PASADO CUYANO', '#f1e8d8', 1024, 80), 5.2, 0.42, 0, 5.15, 0.32);
  }
  // reja sobre la línea municipal, cerrando la U
  const h = envolvente(b.pts), n = b.pts.length, pos = [], uv = [];
  for (let i = 0; i < h.length; i++) {
    const ia = h[i][2], ic = h[(i + 1) % h.length][2];
    if (Math.abs(ia - ic) === 1 || Math.abs(ia - ic) === n - 1) continue;
    // la reja cierra solo el tramo donde la planta se aparta de la envolvente (la boca del patio)
    const ida = (ic - ia + n) % n, vuelta = (ia - ic + n) % n, paso = ida <= vuelta ? 1 : -1;
    const cad = [];
    for (let k = ia; ; k = (k + paso + n) % n) { cad.push(b.pts[k]); if (k === ic) break; }
    const A0 = b.pts[ia], C0 = b.pts[ic], LL = Math.hypot(C0[0] - A0[0], C0[1] - A0[1]);
    const dist = (q) => Math.abs((q[0] - A0[0]) * (C0[1] - A0[1]) - (q[1] - A0[1]) * (C0[0] - A0[0])) / LL;
    let s0 = 0, s1 = cad.length - 1;
    while (s0 < cad.length - 2 && dist(cad[s0 + 1]) < 1) s0++;
    while (s1 > s0 + 1 && dist(cad[s1 - 1]) < 1) s1--;
    if (s1 - s0 < 2) continue;
    const a = cad[s0], c = cad[s1];
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 3) continue;
    const ux = (c[0] - a[0]) / L, uy = (c[1] - a[1]) / L;
    const pt = (t) => [a[0] + ux * t, a[1] + uy * t];
    reja(pos, uv, pt(0.4), pt(L / 2 - 1.6), 1.9, 0.6); reja(pos, uv, pt(L / 2 + 1.6), pt(L - 0.4), 1.9, 0.6);
    reja(pos, uv, pt(L / 2 - 1.6), pt(L / 2 + 1.6), 2.4, 0.1);
    const Mr = marco({ ux, uy, nx: uy, ny: -ux, mx: (a[0] + c[0]) / 2, my: (a[1] + c[1]) / 2 });
    const lr = [];
    caja(lr, L, 0.6, 0.4, 0, 0, 0);
    for (const t of [-L / 2 + 0.3, -1.75, 1.75, L / 2 - 0.3]) caja(lr, 0.6, 2.9, 0.6, t, 0, 0);
    P.clara.push(...aMundo(lr, Mr));
  }
  mallaReja(b.grupo, pos, uv);
  cerrar(b.grupo, P, { clara: 0xf1e8d8, oscuro: 0x1e2227, madera: 0x5b4632, base: 0x9b8f80 });
}

// ------------------------------------------------------------------ Teatro Mendoza
// Sala a la italiana detrás de un frente art decó más alto: aletas verticales escalonadas, torre
// central con remate, marquesina con el letrero y la sala con techo a dos aguas.
export function teatroMendoza(mundo, pts0) {
  const H = 12, Hf = 15.5;
  const b = base(mundo, pts0, H, '#e6dcc8', 1949);
  sinCarteles.push(b.pts);
  // el frente: el muro corto que tiene el asfalto de San Juan delante
  let fr = null;
  for (const m of b.muros) if (m.L < 25 && mundo.m2.tipo(m.mx + m.nx * 12, m.my + m.ny * 12) === T.ASFALTO) fr = m;
  if (!fr) fr = b.muros.reduce((a, c) => (c.L < a.L ? c : a));
  const D = marcoFachada(b.pts, fr.nx, fr.ny).D;
  const M = marco(fr), L = fr.L, P = piezas();
  const loc = { clara: [], oscuro: [], bronce: [], techo: [], base: [] };
  // cuerpo del frente, más alto que la sala, revestido con la textura
  caja(loc.clara, L, Hf, 3.0, 0, 0, -1.5);
  const pf = panel(L, Hf, L / Math.max(1, Math.round(L / 4.5)), 15.5, 0, 0, 0.03);
  b.grupo.add(new THREE.Mesh(pf.applyMatrix4(M), matFachada(TX.texTeatroMendoza())));
  // aletas verticales con remate escalonado y torre central
  for (const x of [-L / 2 + 0.3, -L / 6, L / 6, L / 2 - 0.3]) {
    caja(loc.clara, 0.6, Hf - 4.2, 0.5, x, 4.2, 0.25);
    for (let k = 0; k < 3; k++) caja(loc.clara, 0.6 - k * 0.12, 0.7, 0.5 - k * 0.1, x, Hf + k * 0.7, 0.25 - k * 0.05);
  }
  caja(loc.clara, 3.2, Hf + 3.0, 1.2, 0, 4.2, 0.6);
  for (let k = 0; k < 3; k++) caja(loc.clara, 2.6 - k * 0.7, 0.9, 1.0 - k * 0.2, 0, Hf + 7.2 - 4.2 + k * 0.9, 0.5);
  for (const dx of [-0.8, 0, 0.8]) caja(loc.oscuro, 0.3, Hf - 6.5, 0.05, dx, 5.8, 1.22);
  const asta = new THREE.CylinderGeometry(0.04, 0.06, 3, 6); asta.translate(0, Hf + 5.7 + 1.5, 0.5); loc.bronce.push(asta);
  // marquesina sobre la vereda con frentín luminoso
  caja(loc.clara, L - 2, 0.35, 3.4, 0, 3.9, 1.7);
  caja(loc.bronce, L - 1.8, 0.9, 0.12, 0, 4.25, 3.42);
  // sala: techo a dos aguas detrás del frente
  dosAguas(loc.techo, L - 0.6, Math.max(4, D - 3.5), H, 2.6, -3.0);
  for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], M));
  letrero(b.grupo, M, TX.texLetrero('TEATRO MENDOZA', '#7d1f1f', '#f6e7c0', 1024, 96), L - 2.2, 0.78, 0, 4.7, 3.5);
  letrero(b.grupo, M, TX.texLetrero('TEATRO', '#e6dcc8', '#7a2020', 512, 128), 2.6, 0.65, 0, Hf + 1.2, 1.23);
  cerrar(b.grupo, P, { clara: 0xeee6d6, oscuro: 0x2a3138, bronce: 0x8a7146, techo: 0x7a7570, base: 0x4c4744 });
}

// ------------------------------------------------------------------ Espacio Contemporáneo de Arte
// Ex Banco de Mendoza: basamento almohadillado, pilastras de orden gigante, cornisa y balaustrada en
// los muros a 9 de Julio y Gutiérrez; en la esquina redondeada, el ingreso con columnas, el ático con
// el reloj y el grupo escultórico; atrás asoma la cúpula vidriada del gran salón octogonal.
export function eca(mundo, pts0) {
  const H = 17;
  const b = base(mundo, pts0, H, '#d6cfc2', 1918);
  sinCarteles.push(b.pts);
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(TX.texECA()), 4.2, 17, 0.04, b.aCalle));
  const P = piezas();
  const calles = b.muros.filter((m) => b.aCalle(m));
  const largos = calles.slice().sort((a, c) => c.L - a.L).slice(0, 2);
  let bx = 0, by = 0;
  for (const m of largos) { bx += m.nx; by += m.ny; }
  const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
  let esq = null;
  for (const m of calles) if (m.L > 3 && m.L < 12 && (!esq || m.nx * bx + m.ny * by > esq.nx * bx + esq.ny * by)) esq = m;
  for (const m of calles) {
    const loc = { clara: [], base: [] }, n = Math.max(1, Math.round(m.L / 4.2));
    caja(loc.base, m.L + 0.1, 0.7, 0.25, 0, 0, 0.12);
    caja(loc.clara, m.L + 0.3, 0.45, 0.45, 0, 6.0, 0.22);
    if (m.L > 6) for (let k = 0; k <= n; k++) caja(loc.clara, 0.55, 7.25, 0.22, -m.L / 2 + (k * m.L) / n, 6.45, 0.11);
    caja(loc.clara, m.L + 1.0, 0.6, 1.1, 0, 14.8, 0.45);
    if (m !== esq) balaustres(loc.clara, m.L, 0, H, 0.2, 1.0);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  if (esq) {
    const M = marco(esq), loc = { clara: [], oscuro: [], bronce: [], base: [] };
    const w = Math.max(5, esq.L);
    // portal en arco, dos columnas jónicas y escalinata
    abertura(loc, 2.8, 5.0, 0, 0.7, 0.3, false, 0.5);
    for (const s of [-1, 1]) columna(loc.clara, s * 1.95, 0.75, 1.0, 13.0, 0.42, 'jonico');
    caja(loc.clara, w + 0.8, 1.2, 1.9, 0, 13.75, 0.5);
    for (let k = 0; k < 3; k++) caja(loc.base, w + 0.6 - k * 0.4, 0.25, 2.2 - k * 0.45, 0, k * 0.25, 1.0 - k * 0.22);
    // ático con el reloj y el grupo escultórico
    caja(loc.clara, w, 4.2, 1.4, 0, H, 0.0);
    caja(loc.clara, w + 0.5, 0.45, 1.8, 0, H + 4.2, 0.0);
    const s0 = new THREE.CylinderGeometry(1.55, 1.55, 0.2, 24); s0.rotateX(PI / 2); s0.translate(0, H + 2.1, 0.75); loc.bronce.push(s0);
    caja(loc.clara, 2.6, 1.4, 1.6, 0, H + 4.65, 0.0);
    const yF = H + 6.05;
    const figura = (x, z, alto, ang) => {
      const t = new THREE.CylinderGeometry(alto * 0.11, alto * 0.17, alto * 0.62, 7); t.translate(0, alto * 0.31, 0);
      const c = new THREE.SphereGeometry(alto * 0.085, 8, 6); c.translate(0, alto * 0.72, 0);
      const br = new THREE.CylinderGeometry(alto * 0.04, alto * 0.04, alto * 0.42, 5); br.rotateZ(0.9); br.translate(alto * 0.13, alto * 0.62, 0);
      for (const g of [t, c, br]) { g.rotateY(ang); g.translate(x, yF, z); loc.bronce.push(g); }
    };
    figura(0, 0, 3.4, 0); figura(-1.0, 0.2, 2.2, 0.6); figura(1.0, 0.2, 2.2, -0.6 + PI);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], M));
    const g = new THREE.CircleGeometry(1.4, 32); g.translate(0, H + 2.1, 0.87); g.applyMatrix4(M);
    b.grupo.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.texReloj(), roughness: 0.5 })));
  }
  // cúpula vidriada del salón octogonal sobre un tambor, con nervios y linterna
  let r = Infinity;
  for (const m of b.muros) {
    const d = Math.abs((b.cx - m.mx) * m.nx + (b.cy - m.my) * m.ny);
    if (m.L > 8) r = Math.min(r, d);
  }
  r = Math.min(10, r * 0.55);
  const t = new THREE.CylinderGeometry(r, r, 2.4, 8); t.translate(b.cx, H + 1.2, -b.cy); P.piedra.push(t);
  caja(P.clara, r * 2.1, 0.4, r * 2.1, b.cx, H + 2.4, -b.cy).rotateY(0);
  const c = new THREE.SphereGeometry(r * 0.98, 16, 6, 0, PI * 2, 0, PI / 2); c.scale(1, 0.5, 1); c.translate(b.cx, H + 2.8, -b.cy); P.vidrio.push(c);
  for (let k = 0; k < 4; k++) {
    const n = new THREE.TorusGeometry(r, 0.14, 4, 12, PI); n.scale(1, 0.5, 1); n.rotateY((k * PI) / 4); n.translate(b.cx, H + 2.8, -b.cy); P.hierro.push(n);
  }
  const lin = new THREE.CylinderGeometry(1.0, 1.1, 1.6, 8); lin.translate(b.cx, H + 2.8 + r * 0.5 + 0.7, -b.cy); P.clara.push(lin);
  const lc = new THREE.ConeGeometry(1.3, 1.1, 8); lc.translate(b.cx, H + 2.8 + r * 0.5 + 2.0, -b.cy); P.hierro.push(lc);
  cerrar(b.grupo, P, { piedra: 0xd6cfc2, clara: 0xe3ddd2, oscuro: 0x1e2227, bronce: 0x4f5a4c, base: 0x8e8b86, vidrio: 0x55707e, hierro: 0x3a3d3e });
}

// ------------------------------------------------------------------ ex Banco Hipotecario Nacional
// Neoplateresco de piedra dorada: cornisa y crestería de pináculos en los muros a la calle y, en la
// esquina retirada frente a la plaza San Martín, un frontispicio labrado más alto que el edificio, con
// portal en arco, columnas, escudo y remate.
export function hipotecario(mundo, pts0) {
  const H = 16;
  const b = base(mundo, pts0, H, '#d2b98f', 1934);
  sinCarteles.push(b.pts);
  const tx = TX.texHipotecario();
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(tx), 4, 16, 0.04, b.aCalle));
  const P = piezas();
  const calles = b.muros.filter((m) => b.aCalle(m));
  for (const m of calles) {
    const loc = { clara: [], base: [] };
    caja(loc.clara, m.L + 0.6, 0.5, 0.8, 0, 14.95, 0.3);
    caja(loc.base, m.L + 0.05, 1.0, 0.2, 0, 0, 0.1);
    caja(loc.clara, m.L, 0.7, 0.35, 0, H, 0.12);
    // crestería: pináculos sobre el antepecho
    const n = Math.max(1, Math.round(m.L / 2));
    for (let k = 0; k <= n; k++) {
      const x = -m.L / 2 + (k * m.L) / n;
      caja(loc.clara, 0.3, 0.5, 0.3, x, H + 0.7, 0.12);
      const c = new THREE.ConeGeometry(0.16, 0.9, 4); c.rotateY(PI / 4); c.translate(x, H + 1.65, 0.12); loc.clara.push(c);
    }
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  // esquina: el muro corto mejor orientado hacia la bisectriz de los dos frentes largos
  const largos = calles.slice().sort((a, c) => c.L - a.L).slice(0, 2);
  let bx = 0, by = 0;
  for (const m of largos) { bx += m.nx; by += m.ny; }
  const bl = Math.hypot(bx, by) || 1; bx /= bl; by /= bl;
  let esq = null;
  for (const m of calles) if (m.L > 3 && m.L < 10 && (!esq || m.nx * bx + m.ny * by > esq.nx * bx + esq.ny * by)) esq = m;
  if (esq) {
    const M = marco({ ...esq, nx: bx, ny: by, ux: -by, uy: bx });
    const loc = { clara: [], piedra: [], oscuro: [], madera: [], base: [] };
    const w = 6.5, Ht = H + 4.5;
    caja(loc.piedra, w, Ht, 1.2, 0, 0, 0.1);
    const pf = panel(w, H, 4, 16, 0, 0, 0.72); pf.applyMatrix4(M); b.grupo.add(new THREE.Mesh(pf, matFachada(tx)));
    // portal en arco de doble altura con puerta de madera
    abertura(loc, 2.6, 5.2, 0, 1.0, 0.75, false, 0.45);
    caja(loc.madera, 2.4, 3.6, 0.08, 0, 1.0, 0.85);
    for (let k = 0; k < 4; k++) caja(loc.base, w + 1.2 - k * 0.3, 0.25, 1.8 - k * 0.35, 0, k * 0.25, 1.4 - k * 0.17);
    // columnas pareadas en dos cuerpos y entablamentos
    for (const s of [-1, 1]) for (const [y0, h] of [[1.0, 6.2], [7.6, 5.4], [13.4, 4.4]]) {
      const c = new THREE.CylinderGeometry(0.2, 0.24, h - 0.5, 10); c.translate(s * 2.6, y0 + 0.25 + (h - 0.5) / 2, 0.95); loc.clara.push(c);
      caja(loc.clara, 0.6, 0.25, 0.6, s * 2.6, y0, 0.95); caja(loc.clara, 0.62, 0.25, 0.62, s * 2.6, y0 + h - 0.25, 0.95);
    }
    for (const y of [7.2, 12.95, 17.75]) caja(loc.clara, w + 0.5, 0.45, 1.7, 0, y, 0.55);
    // escudo con orla, ventana del segundo cuerpo y remate curvo con pináculos
    abertura(loc, 1.6, 3.2, 0, 8.4, 0.75, false, 0.3);
    const e = new THREE.CylinderGeometry(0.85, 0.85, 0.25, 16); e.rotateX(PI / 2); e.translate(0, 15.6, 0.85); loc.clara.push(e);
    const o = new THREE.TorusGeometry(1.0, 0.12, 5, 18); o.translate(0, 15.6, 0.9); loc.clara.push(o);
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.quadraticCurveTo(w / 2, 2.2, 0, 2.6); s.quadraticCurveTo(-w / 2, 2.2, -w / 2, 0);
    const rem = new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false, curveSegments: 6 }); rem.translate(0, Ht - 0.3, 0.15); loc.piedra.push(rem);
    for (const x of [-w / 2, 0, w / 2]) {
      const c = new THREE.ConeGeometry(0.22, 1.4, 4); c.rotateY(PI / 4); c.translate(x, Ht + (x ? 0.4 : 2.9), 0.6); loc.clara.push(c);
    }
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], M));
  }
  cerrar(b.grupo, P, { clara: 0xe0caa2, piedra: 0xd2b98f, oscuro: 0x1e2227, madera: 0x4a3524, base: 0x7d746a });
}

// ------------------------------------------------------------------ Bolsa de Comercio de Mendoza
// Las dos sedes en la esquina de la Peatonal Sarmiento y España: oficinas modernas con planta baja
// vidriada, cornisa delgada y el nombre en letras de acero sobre el ingreso.
function bolsaComun(mundo, pts0, H, seed, texto) {
  const b = base(mundo, pts0, H, '#d9d2c3', seed);
  sinCarteles.push(b.pts);
  b.grupo.add(revestir(mundo, b.pts, H, matFachada(TX.texBolsa()), 3.6, 22, 0.04, b.aCalle));
  const P = piezas();
  let fr = null;
  for (const m of b.muros) {
    if (!b.aCalle(m)) continue;
    if (!fr || m.L > fr.L) fr = m;
    const loc = { clara: [], base: [] };
    caja(loc.clara, m.L + 0.8, 0.35, 1.2, 0, H - 0.35, 0.5);
    caja(loc.clara, m.L + 0.4, 0.3, 1.6, 0, 5.0, 0.8);
    for (const k of Object.keys(loc)) P[k].push(...aMundo(loc[k], marco(m)));
  }
  if (fr) letrero(b.grupo, marco(fr), TX.texLetrero(texto, '#2b2f33', '#e8e4da', 1024, 64), Math.min(fr.L - 1, 14), 0.75, 0, 5.75, 0.08);
  cerrar(b.grupo, P, { clara: 0xe8e3d8, base: 0x3e3b39 });
}
export function bolsa(mundo, pts) { bolsaComun(mundo, pts, 22, 1942, 'BOLSA DE COMERCIO DE MENDOZA'); }
export function bolsa2(mundo, pts) { bolsaComun(mundo, pts, 15.6, 1943, 'BOLSA DE COMERCIO'); }

// ------------------------------------------------------------------ Torre BUCI (BBVA)
// Dieciséis pisos de bandas de vidrio bronce sobre un hall vidriado de doble altura, sala de máquinas
// retirada en la azotea y el letrero del banco.
export function torreBuci(mundo, pts0) {
  const PB = 6, NP = 15, PISO = 3.4, H = PB + NP * PISO;
  const b = base(mundo, pts0, H, '#cfcac0', 1979);
  const t = TX.texTorreBuci(), mat = matFachada(t);
  const pos = [], uv = [], nor = [];
  for (const m of b.muros) {
    const nb = Math.max(1, Math.round(m.L / 3)), e = 0.03;
    const A = [m.p[0] + m.nx * e, -(m.p[1] + m.ny * e)], B = [m.q[0] + m.nx * e, -(m.q[1] + m.ny * e)];
    for (const [y0, y1, v0, v1] of [[0, PB, 0, 1], [PB, H, 0, NP]]) {
      for (const [Q, y, u, v] of [[A, y0, 0, v0], [B, y0, nb, v0], [B, y1, nb, v1], [A, y0, 0, v0], [B, y1, nb, v1], [A, y1, 0, v1]]) {
        pos.push(Q[0], y, Q[1]); uv.push(u, v); nor.push(m.nx, 0, -m.ny);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const malla = new THREE.Mesh(g, mat); malla.receiveShadow = true; b.grupo.add(malla);
  const P = piezas();
  let fr = null;
  for (const m of b.muros) {
    if (b.aCalle(m) && (!fr || m.L > fr.L)) fr = m;
    const loc = [];
    caja(loc, m.L + 0.3, 0.5, 0.4, 0, PB - 0.5, 0.18);
    caja(loc, m.L + 0.2, 0.9, 0.3, 0, H, 0.12);
    P.clara.push(...aMundo(loc, marco(m)));
  }
  // sala de máquinas retirada
  let largo = b.muros[0];
  for (const m of b.muros) if (m.L > largo.L) largo = m;
  const Mc = new THREE.Matrix4().makeRotationY(Math.atan2(largo.uy, largo.ux)).setPosition(b.cx, 0, -b.cy);
  const lc = [];
  caja(lc, 14, 4.5, 9, 0, H, 0);
  P.clara.push(...aMundo(lc, Mc));
  if (fr) letrero(b.grupo, marco(fr), TX.texLetrero('BBVA', '#004481', '#ffffff', 512, 160), 6, 1.9, 0, H - 2.6, 0.09);
  cerrar(b.grupo, P, { clara: 0xd8d3ca });
}
