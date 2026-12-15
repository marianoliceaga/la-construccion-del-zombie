import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as TX from './texturas.js';
import { T } from './colision.js';

const CH = 160; // tamaño de chunk (m)
const PI = Math.PI;

// Sol del atardecer: azimut desde el norte (horario), elevación en grados
export const SOL = { azimut: 246, elevacion: 13 };
export function dirSol() {
  const az = THREE.MathUtils.degToRad(SOL.azimut), el = THREE.MathUtils.degToRad(SOL.elevacion);
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
}

function pares(a) {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push(new THREE.Vector2(a[i], a[i + 1]));
  return out;
}
function areaFirmada(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; }
  return s / 2;
}
function forma(poly) {
  let ext = pares(poly.o);
  if (areaFirmada(ext) < 0) ext = ext.reverse();
  const s = new THREE.Shape(ext);
  for (const h of poly.h || []) {
    let hp = pares(h);
    if (areaFirmada(hp) > 0) hp = hp.reverse();
    s.holes.push(new THREE.Path(hp));
  }
  return s;
}
function centro(a) {
  let x = 0, y = 0;
  const n = a.length / 2;
  for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; }
  return [x / n, y / n];
}

// Separa una geometría no indexada con grupos en una geometría por grupo
function separarGrupos(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const res = [];
  const grupos = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
  for (const gr of grupos) {
    const ng = new THREE.BufferGeometry();
    for (const [nombre, attr] of Object.entries(g.attributes)) {
      const it = attr.itemSize;
      ng.setAttribute(nombre, new THREE.BufferAttribute(attr.array.slice(gr.start * it, (gr.start + gr.count) * it), it));
    }
    res[gr.materialIndex] = res[gr.materialIndex] ? mergeGeometries([res[gr.materialIndex], ng]) : ng;
  }
  return res;
}

// Plano XY (mapa) -> mundo XZ: (x, y, z) -> (x, z, -y)
function aMundo(geo, y0 = 0) {
  geo.rotateX(-PI / 2);
  if (y0) geo.translate(0, y0, 0);
  return geo;
}

export class Escenario {
  constructor(renderer, mapa, mundo2d, calidad) {
    this.renderer = renderer;
    this.mapa = mapa;
    this.m2 = mundo2d;
    this.calidad = calidad;
    this.scene = new THREE.Scene();
    this.chunks = new Map();
    this.animables = [];
    this.tiempo = 0;
    this.materiales();
    this.cielo();
    this.suelo();
    this.veredas();
    this.acequias();
    this.edificios();
    this.arboles();
    this.faroles();
    this.carteles();
    this.nombresDeCalles();
    this.bancos();
    this.vallas();
    this.escudo();
    this.cordillera();
    this.armarChunks();
  }

  chunk(x, y) {
    const i = Math.floor(x / CH), j = Math.floor(y / CH);
    const k = `${i},${j}`;
    let c = this.chunks.get(k);
    if (!c) {
      c = { i, j, grupo: new THREE.Group(), geos: new Map(), cx: (i + 0.5) * CH, cy: (j + 0.5) * CH };
      this.chunks.set(k, c);
      this.scene.add(c.grupo);
    }
    return c;
  }
  agregar(clave, geo, x, y) {
    const c = this.chunk(x, y);
    let a = c.geos.get(clave);
    if (!a) { a = []; c.geos.set(clave, a); }
    a.push(geo);
  }

  materiales() {
    const rep = (t, m) => { t.repeat.set(1 / m, 1 / m); return t; };
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    const M = {};
    const tA = rep(TX.texAsfalto(), 7); tA.anisotropy = aniso;
    M.asfalto = new THREE.MeshStandardMaterial({ map: tA, roughness: 0.93, color: 0xd8d2cc });
    const tV = rep(TX.texVereda(0), 2); tV.anisotropy = aniso;
    M.vereda = new THREE.MeshStandardMaterial({ map: tV, roughness: 0.88 });
    const tP = rep(TX.texVereda(1), 2.4); tP.anisotropy = aniso;
    M.plaza = new THREE.MeshStandardMaterial({ map: tP, roughness: 0.85, color: 0xf2e6d6 });
    M.peatonal = new THREE.MeshStandardMaterial({ map: tP, roughness: 0.8, color: 0xe9d4c0 });
    const tC = rep(TX.texConcreto('#9a958e'), 1.5);
    M.cordon = new THREE.MeshStandardMaterial({ map: tC, roughness: 0.9 });
    M.canal = new THREE.MeshStandardMaterial({ map: tC, roughness: 1, color: 0x6d675f });
    const tW = TX.texAgua(); tW.repeat.set(1, 0.4);
    M.agua = new THREE.MeshStandardMaterial({ map: tW, color: 0x8fa08a, roughness: 0.08, metalness: 0.2 });
    this.texAgua = tW;
    const tG = rep(TX.texPasto(), 4); tG.anisotropy = aniso;
    M.pasto = new THREE.MeshStandardMaterial({ map: tG, roughness: 1 });
    M.linea = new THREE.MeshStandardMaterial({ color: 0xe8e3d8, roughness: 0.7 });
    M.lineaAmarilla = new THREE.MeshStandardMaterial({ color: 0xe0b43a, roughness: 0.7 });
    M.corteza = new THREE.MeshStandardMaterial({ map: TX.texCorteza(), roughness: 0.95, color: 0x9a9284 });
    const tH = TX.texHojas(); tH.repeat.set(2, 2);
    M.hojas = new THREE.MeshStandardMaterial({ map: tH, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: 0xb8c890 });
    M.copa = new THREE.MeshStandardMaterial({ color: 0x3d5a22, roughness: 1 });
    M.metal = new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.45, metalness: 0.7 });
    M.foco = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 2.2 });
    M.madera = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 });
    M.edificio = this.materialFachada();
    this.M = M;
  }

  materialFachada() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFac;\nvarying vec4 vFac;\nvarying vec3 vPosW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = aFac;\nvPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vFac;
varying vec3 vPosW;
float h13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }`)
        .replace('#include <color_fragment>', FACHADA_GLSL)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fEmis;');
    };
    return m;
  }

  // ------------------------------------------------------------------ cielo y luces
  cielo() {
    const sc = this.scene;
    const sol = dirSol();
    this.dirSol = sol;
    const solCielo = new THREE.Vector3();
    {
      const az = THREE.MathUtils.degToRad(SOL.azimut), el = THREE.MathUtils.degToRad(2.2);
      solCielo.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    }
    const sky = new Sky();
    sky.scale.setScalar(8000);
    const u = sky.material.uniforms;
    u.turbidity.value = 9;
    u.rayleigh.value = 3.2;
    u.mieCoefficient.value = 0.008;
    u.mieDirectionalG.value = 0.9;
    u.sunPosition.value.copy(solCielo);
    this.sky = sky;
    sc.add(sky);

    // Mapa de entorno a partir del cielo (reflejos en vidrios y agua)
    const pm = new THREE.PMREMGenerator(this.renderer);
    const esc = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(1000);
    sky2.material.uniforms.turbidity.value = 9;
    sky2.material.uniforms.rayleigh.value = 3.2;
    sky2.material.uniforms.mieCoefficient.value = 0.008;
    sky2.material.uniforms.mieDirectionalG.value = 0.9;
    sky2.material.uniforms.sunPosition.value.copy(solCielo);
    esc.add(sky2);
    const rt = pm.fromScene(esc, 0, 0.1, 2000);
    sc.environment = rt.texture;
    sc.environmentIntensity = 0.7;
    pm.dispose();

    const lejos = this.calidad.lejos;
    sc.fog = new THREE.Fog(0xd39a86, lejos * 0.32, lejos);

    const hemi = new THREE.HemisphereLight(0xc3a6d8, 0x5e3f2e, 0.95);
    sc.add(hemi);
    const luz = new THREE.DirectionalLight(0xffb072, 3.4);
    luz.castShadow = this.calidad.sombras > 0;
    if (luz.castShadow) {
      luz.shadow.mapSize.set(this.calidad.sombras, this.calidad.sombras);
      const cam = luz.shadow.camera;
      cam.left = -75; cam.right = 75; cam.top = 48; cam.bottom = -48;
      cam.near = 10; cam.far = 900;
      luz.shadow.bias = -0.0006;
      luz.shadow.normalBias = 0.11;
      cam.updateProjectionMatrix();
    }
    sc.add(luz);
    sc.add(luz.target);
    this.luz = luz;
  }

  seguirSombra(x, z) {
    const l = this.luz;
    // anclado a texel para evitar parpadeo
    const paso = 150 / (this.calidad.sombras || 1024);
    const sx = Math.round(x / paso) * paso, sz = Math.round(z / paso) * paso;
    l.target.position.set(sx, 0, sz);
    l.position.set(sx + this.dirSol.x * 420, this.dirSol.y * 420, sz + this.dirSol.z * 420);
  }

  // ------------------------------------------------------------------ suelo
  suelo() {
    const sc = this.scene;
    // base lejana
    const base = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: 0x3a3634, roughness: 1 }));
    base.rotation.x = -PI / 2; base.position.y = -0.75;
    sc.add(base);
    // asfalto: un polígono grande con agujeros (las manzanas)
    const geos = [];
    for (const p of this.mapa.asphalt) geos.push(new THREE.ShapeGeometry(forma(p)));
    const ga = aMundo(mergeGeometries(geos));
    const asf = new THREE.Mesh(ga, this.M.asfalto);
    asf.receiveShadow = true;
    sc.add(asf);
    // calle peatonal
    for (const p of this.mapa.ped) {
      const g = aMundo(new THREE.ShapeGeometry(forma(p)), 0.03);
      const m = new THREE.Mesh(g, this.M.peatonal); m.receiveShadow = true; sc.add(m);
    }
    // líneas de calzada y sendas peatonales
    const inter = new Map();
    for (const it of this.mapa.inters) inter.set(`${it.x},${it.y}`, it);
    const quad = (cx, cy, ux, uy, largo, ancho, y) => {
      const g = new THREE.PlaneGeometry(largo, ancho);
      g.rotateX(-PI / 2);
      g.rotateY(Math.atan2(uy, ux));
      g.translate(cx, y, -cy);
      return g;
    };
    const cercaDeCruce = (x, y, r) => {
      for (const it of this.mapa.inters) if (Math.abs(it.x - x) < r && Math.abs(it.y - y) < r && Math.hypot(it.x - x, it.y - y) < r) return true;
      return false;
    };
    for (const s of this.mapa.streets) {
      if (s.t === 'ped') continue;
      const p = s.p;
      const avenida = s.w >= 13;
      // líneas discontinuas
      let acum = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 0.1) continue;
        const ux = (bx - ax) / L, uy = (by - ay) / L;
        for (let t = (3 - acum % 8 + 8) % 8; t < L; t += 8) {
          const cx = ax + ux * (t + 1.5), cy = ay + uy * (t + 1.5);
          if (cercaDeCruce(cx, cy, s.w / 2 + 9)) continue;
          if (this.m2.tipo(cx, cy) === T.FUERA) continue;
          if (avenida) {
            this.agregar('lineaA', quad(cx - uy * 0.12, cy + ux * 0.12, ux, uy, 3, 0.12, 0.012), cx, cy);
            this.agregar('lineaA', quad(cx + uy * 0.12, cy - ux * 0.12, ux, uy, 3, 0.12, 0.012), cx, cy);
          } else this.agregar('linea', quad(cx, cy, ux, uy, 3, 0.13, 0.012), cx, cy);
        }
        acum += L;
        // sendas peatonales a ambos lados de cada cruce
        for (const [qx, qy, sg] of [[ax, ay, 1], [bx, by, -1]]) {
          if (!inter.has(`${qx},${qy}`)) continue;
          const d = 9 + (avenida ? 1.5 : 0);
          if (L < d + 3) continue;
          const cx = qx + ux * d * sg, cy = qy + uy * d * sg;
          if (this.m2.tipo(cx, cy) === T.FUERA) continue;
          const n = Math.floor((s.w - 1) / 1.0);
          for (let k = 0; k < n; k += 2) {
            const off = -s.w / 2 + 0.75 + k * 1.0 + 0.25;
            const px = cx - uy * off, py = cy + ux * off;
            this.agregar('linea', quad(px, py, ux, uy, 3.0, 0.5, 0.013), px, py);
          }
        }
      }
    }
  }

  veredas() {
    const add = (poly, mTop, h = 0.9, top = 0.2) => {
      const g = new THREE.ExtrudeGeometry(forma(poly), { depth: h, bevelEnabled: false });
      aMundo(g, top - h);
      const [capas, lados] = separarGrupos(g);
      const [cx, cy] = centro(poly.o);
      this.agregar(mTop, capas, cx, cy);
      if (lados) this.agregar('cordon', lados, cx, cy);
    };
    for (const b of this.mapa.blocks) for (const s of b.side) add(s, 'vereda');
    for (const p of this.mapa.plazas) for (const s of p.side) add(s, 'plaza');
    for (const s of this.mapa.islands) add(s, 'plaza');
    for (const g of this.mapa.grass) add(g, 'pasto', 0.2, 0.3);
    // agua de fuentes
    for (const w of this.mapa.water) {
      const g = aMundo(new THREE.ShapeGeometry(forma(w)), 0.12);
      const [cx, cy] = centro(w.o);
      this.agregar('agua', g, cx, cy);
      // borde
      const borde = new THREE.ExtrudeGeometry(forma({ o: w.o }), { depth: 0.55, bevelEnabled: false });
      const [, lados] = separarGrupos(aMundo(borde, -0.05));
      this.agregar('cordon', lados, cx, cy);
    }
  }

  acequias() {
    const W = 0.8;
    for (const a of this.mapa.aceq) {
      const [ax, ay, bx, by] = a;
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      const cx = (ax + bx) / 2, cy = (ay + by) / 2;
      const mk = (y, ancho) => {
        const g = new THREE.PlaneGeometry(L + 0.4, ancho);
        // UV a lo largo del canal (para el agua que corre)
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (L + 0.4) / 3);
        g.rotateX(-PI / 2);
        g.rotateY(Math.atan2(uy, ux));
        g.translate(cx, y, -cy);
        return g;
      };
      this.agregar('canal', mk(-0.6, W + 0.1), cx, cy);
      this.agregar('agua', mk(-0.36, W + 0.05), cx, cy);
    }
  }

  // ------------------------------------------------------------------ edificios
  edificios() {
    const PALETA = {
      revoque: ['#e9dcc3', '#dcb991', '#d9a07f', '#efe7da', '#bdb6ab', '#c98763', '#e3cf94', '#b9c2a8', '#d7c7b0', '#c9b7a3'],
      torre: ['#a4a7a8', '#cdbfa8', '#8f9496', '#b7ab98', '#d6d0c4'],
      vidrio: ['#38444e', '#2f3b3a', '#46515c'],
      ladrillo: ['#9b5237', '#a4603f', '#8a4a33'],
      interior: ['#8a8178', '#77706a'],
    };
    const col = new THREE.Color();
    const porChunk = new Map();
    const buf = (c) => {
      let b = porChunk.get(c);
      if (!b) { b = { pos: [], nor: [], col: [], fac: [] }; porChunk.set(c, b); }
      return b;
    };

    const r = TX.rng(77);
    const lote = (pts2, h, estilo, color, seed, frente) => {
      // pts2: [[x,y],...] en el mapa, CCW
      let pts = pts2;
      let a2 = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
      if (a2 < 0) pts = pts.slice().reverse();
      let cx = 0, cy = 0;
      for (const p of pts) { cx += p[0]; cy += p[1]; }
      cx /= pts.length; cy /= pts.length;
      const c = this.chunk(cx, cy);
      const b = buf(c);
      col.set(color);
      const push = (x, y, z, nx, ny, nz, u, v, st) => {
        b.pos.push(x, y, z); b.nor.push(nx, ny, nz); b.col.push(col.r, col.g, col.b); b.fac.push(u, v, st, seed);
      };
      // paredes
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 0.05) continue;
        // normal hacia afuera (derecha en CCW)
        const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
        let st = estilo;
        if (frente && estilo >= 0) {
          const [fx, fy, fux, fuy] = frente;
          const mx = (p[0] + q[0]) / 2 - fx, my = (p[1] + q[1]) / 2 - fy;
          const distLinea = Math.abs(mx * fuy - my * fux);
          const paralelo = Math.abs(((q[0] - p[0]) / L) * fux + ((q[1] - p[1]) / L) * fuy) > 0.9;
          if (distLinea < 1.2 && paralelo) st = estilo + 8;
        }
        // mundo: (x, y, z) = (mx, alto, -my); normal (nx, 0, -ny)
        const A = [p[0], 0, -p[1]], B = [q[0], 0, -q[1]];
        const v0 = [A[0], 0, A[2], 0, 0], v1 = [B[0], 0, B[2], L, 0], v2 = [B[0], h, B[2], L, h], v3 = [A[0], h, A[2], 0, h];
        for (const v of [v0, v1, v2, v0, v2, v3]) push(v[0], v[1], v[2], nx, 0, -ny, v[3], v[4], st);
      }
      // techo
      const contorno = pts.map((p) => new THREE.Vector2(p[0], p[1]));
      const tris = THREE.ShapeUtils.triangulateShape(contorno, []);
      const ctecho = new THREE.Color(estilo === -2 ? '#7b746b' : ['#7d7a75', '#8c867c', '#6f6c68', '#9b8f80'][(seed * 7) % 4 | 0]);
      const cGuardada = col.clone();
      col.copy(ctecho);
      for (const t of tris) {
        // CCW en el mapa => normal hacia arriba en el mundo
        for (const k of [t[0], t[1], t[2]]) {
          const p = pts[k];
          push(p[0], h, -p[1], 0, 1, 0, p[0], p[1], -1);
        }
      }
      col.copy(cGuardada);
    };
    this.lote = lote;

    for (const l of this.mapa.lots) {
      const pts = [];
      for (let i = 0; i < l.p.length; i += 2) pts.push([l.p[i], l.p[i + 1]]);
      const seed = Math.floor(r() * 997) + 1;
      if (l.f === 0) {
        lote(pts, 3.2, -2, PALETA.interior[(r() * 2) | 0], seed, null);
        continue;
      }
      const f = l.f;
      let estilo, color;
      const s = l.s;
      if (f >= 10) {
        estilo = [1, 2, 4, 2, 1, 4, 0, 2][s];
        color = estilo === 1 ? PALETA.vidrio[s % 3] : PALETA.torre[(r() * 5) | 0];
      } else if (f <= 3) {
        estilo = [0, 3, 7, 0, 3, 0, 7, 3][s];
        color = estilo === 7 ? PALETA.ladrillo[s % 3] : PALETA.revoque[(r() * 10) | 0];
      } else {
        estilo = [0, 2, 4, 7, 2, 0, 4, 2][s];
        color = estilo === 7 ? PALETA.ladrillo[s % 3] : estilo === 4 ? PALETA.torre[(r() * 5) | 0] : PALETA.revoque[(r() * 10) | 0];
      }
      const h = 4.2 + (f - 1) * 3.1 + 0.8;
      lote(pts, h, estilo, color, seed, l.e);
    }

    // Edificios emblemáticos frente a la plaza
    for (const lm of this.mapa.landmarks) {
      const pts = [];
      for (let i = 0; i < lm.p.length; i += 2) pts.push([lm.p[i], lm.p[i + 1]]);
      if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      const h = lm.k === 'teatro' ? 15 : 13;
      lote(pts, h, 6, lm.k === 'teatro' ? '#efe4cc' : '#d9d2c2', lm.k === 'teatro' ? 11 : 13, null);
      this.columnas(pts, h);
    }

    for (const [c, b] of porChunk) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('aFac', new THREE.Float32BufferAttribute(b.fac, 4));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.M.edificio);
      m.castShadow = true; m.receiveShadow = true;
      c.grupo.add(m);
    }
  }

  // Pórtico de columnas en la fachada que mira a la plaza
  columnas(pts, h) {
    // lado más cercano al escudo
    let mejor = null, dmin = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 8) continue;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const d = Math.hypot(mx - 80, my + 30);
      if (d < dmin) { dmin = d; mejor = [p, q, L]; }
    }
    if (!mejor) return;
    const [p, q, L] = mejor;
    const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    let nx = uy, ny = -ux;
    // la normal debe apuntar hacia la plaza
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if ((80 - mx) * nx + (-30 - my) * ny < 0) { nx = -nx; ny = -ny; }
    const mat = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.7 });
    const geos = [];
    const n = 6, ancho = Math.min(L * 0.7, 20);
    for (let k = 0; k < n; k++) {
      const t = L / 2 - ancho / 2 + (k * ancho) / (n - 1);
      const cx = p[0] + ux * t + nx * 2.2, cy = p[1] + uy * t + ny * 2.2;
      const g = new THREE.CylinderGeometry(0.42, 0.5, h * 0.62, 14);
      g.translate(cx, 0.2 + h * 0.31, -cy);
      geos.push(g);
    }
    // frontón y entablamento
    const ent = new THREE.BoxGeometry(ancho + 2, 1.4, 4.8);
    ent.rotateY(Math.atan2(uy, ux));
    const ex = p[0] + ux * (L / 2) + nx * 1.6, ey = p[1] + uy * (L / 2) + ny * 1.6;
    ent.translate(ex, 0.2 + h * 0.62 + 0.7, -ey);
    geos.push(ent);
    const fr = new THREE.BufferGeometry();
    const ha = (ancho + 2) / 2, top = 0.2 + h * 0.62 + 1.4, alto = 3.2;
    const P1 = [ex - ux * ha + nx * 2.4, top, -(ey - uy * ha + ny * 2.4)];
    const P2 = [ex + ux * ha + nx * 2.4, top, -(ey + uy * ha + ny * 2.4)];
    const P3 = [ex + nx * 2.4, top + alto, -(ey + ny * 2.4)];
    fr.setAttribute('position', new THREE.Float32BufferAttribute([...P1, ...P2, ...P3, ...P1, ...P3, ...P2], 3));
    fr.computeVertexNormals();
    geos.push(fr);
    const escal = new THREE.BoxGeometry(ancho + 3, 0.6, 3);
    escal.rotateY(Math.atan2(uy, ux));
    escal.translate(ex + nx * 3.2, 0.3, -(ey + ny * 3.2));
    geos.push(escal);
    const g = mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => { x.deleteAttribute('uv'); return x; }));
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true;
    this.chunk(ex, ey).grupo.add(m);
    // colisión de las columnas y escalinata
    const ang = Math.atan2(uy, ux);
    this.m2.agregarBajo(ex + nx * 3.2, ey + ny * 3.2, ang, (ancho + 3) / 2, 1.5, 0.6);
  }

  // ------------------------------------------------------------------ plátanos
  arboles() {
    const r = TX.rng(99);
    const blob = (detalle) => {
      const g = new THREE.IcosahedronGeometry(1, detalle);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = 0.82 + 0.28 * Math.sin(x * 3.1 + y * 1.7) * Math.cos(z * 2.3 - y * 1.1) + 0.12 * Math.sin(x * 7 + z * 5);
        p.setXYZ(i, x * n, y * n, z * n);
      }
      g.computeVertexNormals();
      return g;
    };
    const partes = [
      [0, 9.2, 0, 4.4, 2.9, 4.4], [2.6, 8.4, 1.2, 2.8, 2.2, 2.8], [-2.4, 8.6, -1.4, 3.0, 2.3, 2.9], [0.6, 10.8, -1.8, 2.6, 2.0, 2.6], [-1.2, 8.0, 2.6, 2.6, 2.0, 2.4],
    ];
    const det = this.calidad.nivel === 'baja' ? 1 : 2;
    const copa = mergeGeometries(partes.map(([x, y, z, sx, sy, sz]) => { const g = blob(det); g.scale(sx, sy, sz); g.translate(x, y, z); return g; }));
    const nucleo = mergeGeometries(partes.slice(0, 3).map(([x, y, z, sx, sy, sz]) => { const g = blob(1); g.scale(sx * 0.8, sy * 0.78, sz * 0.8); g.translate(x, y, z); return g; }));
    nucleo.deleteAttribute('uv');
    const tronco = new THREE.CylinderGeometry(0.24, 0.36, 6.5, 8, 4);
    tronco.translate(0, 3.25, 0);
    const pt = tronco.attributes.position;
    for (let i = 0; i < pt.count; i++) { const y = pt.getY(i); pt.setX(i, pt.getX(i) + Math.sin(y * 0.6) * 0.12); }
    const ramas = [];
    for (let k = 0; k < 4; k++) {
      const rm = new THREE.CylinderGeometry(0.1, 0.18, 4.2, 6);
      rm.translate(0, 2.1, 0);
      rm.rotateZ(0.55 + k * 0.08);
      rm.rotateY((k * PI) / 2 + 0.4);
      rm.translate(0, 5.2, 0);
      ramas.push(rm);
    }
    const geoTronco = mergeGeometries([tronco, ...ramas]);
    geoTronco.computeVertexNormals();

    const porChunk = new Map();
    for (const t of this.mapa.trees) {
      const c = this.chunk(t[0], t[1]);
      let a = porChunk.get(c);
      if (!a) { a = []; porChunk.set(c, a); }
      a.push(t);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const cc = new THREE.Color();
    const sombraArboles = this.calidad.sombraArboles;
    for (const [c, lista] of porChunk) {
      const n = lista.length;
      const iC = new THREE.InstancedMesh(copa, this.M.hojas, n);
      const iN = new THREE.InstancedMesh(nucleo, this.M.copa, n);
      const iT = new THREE.InstancedMesh(geoTronco, this.M.corteza, n);
      lista.forEach((t, k) => {
        const sc = t[2];
        e.set(0, r() * PI * 2, 0); q.setFromEuler(e);
        p.set(t[0], 0.2, -t[1]);
        s.set(sc, sc * (0.9 + r() * 0.2), sc);
        m4.compose(p, q, s);
        iC.setMatrixAt(k, m4); iN.setMatrixAt(k, m4); iT.setMatrixAt(k, m4);
        cc.setHSL(0.21 + r() * 0.06, 0.45 + r() * 0.2, 0.55 + r() * 0.15);
        iC.setColorAt(k, cc);
      });
      for (const im of [iC, iN, iT]) { im.computeBoundingSphere(); im.receiveShadow = true; c.grupo.add(im); }
      iN.castShadow = sombraArboles; iT.castShadow = sombraArboles;
    }
  }

  // ------------------------------------------------------------------ faroles
  faroles() {
    const pos = [];
    for (const a of this.mapa.aceq) {
      const [ax, ay, bx, by] = a;
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      let nx = -uy, ny = ux;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (this.m2.tipo(mx + nx * 2.2, my + ny * 2.2) !== T.VEREDA) { nx = -nx; ny = -ny; }
      for (let t = 6; t < L; t += 34) {
        const x = ax + ux * t + nx * 1.6, y = ay + uy * t + ny * 1.6;
        if (this.m2.tipo(x, y) !== T.VEREDA) continue;
        pos.push([x, y, Math.atan2(-ny, -nx)]);
      }
    }
    const poste = new THREE.CylinderGeometry(0.07, 0.1, 6.2, 8);
    poste.translate(0, 3.1, 0);
    const brazo = new THREE.BoxGeometry(1.8, 0.07, 0.07);
    brazo.translate(0.85, 6.1, 0);
    const geoP = mergeGeometries([poste.toNonIndexed(), brazo.toNonIndexed()]);
    const cab = new THREE.BoxGeometry(0.6, 0.14, 0.3);
    cab.translate(1.7, 6.0, 0);
    this.instanciar(pos, geoP, this.M.metal, true);
    this.instanciar(pos, cab, this.M.foco, false);
  }

  instanciar(lista, geo, mat, sombra) {
    const porChunk = new Map();
    for (const it of lista) {
      const c = this.chunk(it[0], it[1]);
      let a = porChunk.get(c);
      if (!a) { a = []; porChunk.set(c, a); }
      a.push(it);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [c, a] of porChunk) {
      const im = new THREE.InstancedMesh(geo, mat, a.length);
      a.forEach((it, k) => {
        p.set(it[0], it[3] ?? 0.2, -it[1]);
        q.setFromAxisAngle(up, it[2]);
        m4.compose(p, q, s);
        im.setMatrixAt(k, m4);
      });
      im.computeBoundingSphere();
      im.castShadow = sombra && this.calidad.sombraArboles;
      im.receiveShadow = true;
      c.grupo.add(im);
    }
  }

  // ------------------------------------------------------------------ carteles de comercios
  carteles() {
    const { textura, uv } = TX.atlasCarteles();
    textura.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: textura, emissiveMap: textura, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.6 });
    const usados = [];
    this.puntosLibros = [];
    const m2 = this.m2;
    const tmp = [];
    for (const [cat, x, y] of this.mapa.shops) {
      if (!uv[cat]) continue;
      // pared más cercana que da a la vereda
      const ids = m2.hParedes.consultar(x, y, 22, m2.marcaP, tmp);
      let mejor = null, dmin = 22;
      for (const i of ids) {
        const o = i * 4, s = m2.paredes;
        const ax = s[o], ay = s[o + 1], bx = s[o + 2], by = s[o + 3];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 3.4) continue;
        const dx = bx - ax, dy = by - ay;
        let t = ((x - ax) * dx + (y - ay) * dy) / (L * L);
        t = Math.max(1.6 / L, Math.min(1 - 1.6 / L, t));
        const qx = ax + dx * t, qy = ay + dy * t;
        const d = Math.hypot(x - qx, y - qy);
        if (d >= dmin) continue;
        let nx = dy / L, ny = -dx / L;
        const t1 = m2.tipo(qx + nx * 1.5, qy + ny * 1.5);
        const t2 = m2.tipo(qx - nx * 1.5, qy - ny * 1.5);
        if (t1 !== T.VEREDA && t2 === T.VEREDA) { nx = -nx; ny = -ny; } else if (t1 !== T.VEREDA) continue;
        dmin = d; mejor = { qx, qy, nx, ny, ux: dx / L, uy: dy / L };
      }
      if (!mejor) continue;
      if (usados.some(([ux, uy]) => Math.hypot(ux - mejor.qx, uy - mejor.qy) < 4.5)) continue;
      usados.push([mejor.qx, mejor.qy]);
      const [u0, v0, du, dv] = uv[cat];
      const g = new THREE.PlaneGeometry(2.7, 0.66);
      const at = g.attributes.uv;
      for (let i = 0; i < at.count; i++) at.setXY(i, u0 + at.getX(i) * du, v0 + at.getY(i) * dv);
      // orientar: normal del plano (0,0,1) -> (nx, 0, -ny)
      g.rotateY(Math.atan2(mejor.nx, -mejor.ny));
      const px = mejor.qx + mejor.nx * 0.14, py = mejor.qy + mejor.ny * 0.14;
      g.translate(px, 3.55, -py);
      this.agregar('cartel', g, px, py);
      // marco
      const caja = new THREE.BoxGeometry(2.85, 0.8, 0.12);
      caja.rotateY(Math.atan2(mejor.nx, -mejor.ny));
      caja.translate(mejor.qx + mejor.nx * 0.07, 3.55, -(mejor.qy + mejor.ny * 0.07));
      caja.deleteAttribute('uv');
      this.agregar('metalOscuro', caja, px, py);
      if (cat === 'libreria' || cat === 'kiosco') {
        this.puntosLibros.push({ x: mejor.qx + mejor.nx * 1.9, y: mejor.qy + mejor.ny * 1.9, cat });
      }
    }
    this.M.cartel = mat;
    this.M.metalOscuro = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.5, metalness: 0.6 });
  }

  // Carteles con nombres de calles en las esquinas
  nombresDeCalles() {
    const nombres = this.mapa.names.filter((n) => n);
    const idx = new Map(nombres.map((n, i) => [n, i]));
    const { textura, uv } = TX.atlasCalles(nombres);
    textura.anisotropy = 4;
    this.M.calle = new THREE.MeshStandardMaterial({ map: textura, roughness: 0.5 });
    const m2 = this.m2;
    const tmp = [];
    const postes = [];
    for (const it of this.mapa.inters) {
      if (it.n.length < 2) continue;
      // esquina de vereda más cercana
      const esq = m2.cercanoDeTipo(it.x + 0.01, it.y + 0.01, T.VEREDA, 16);
      if (m2.tipo(esq.x, esq.y) !== T.VEREDA) continue;
      postes.push([esq.x, esq.y, 0]);
      it.n.slice(0, 2).forEach((ni, k) => {
        const nombre = this.mapa.names[ni];
        if (!idx.has(nombre)) return;
        // dirección de esa calle cerca del cruce
        const ids = m2.hCalles.consultar(it.x, it.y, 20, m2.marcaC, tmp);
        let dir = null;
        for (const i of ids) {
          const o = i * 5, s = m2.calles;
          if (s[o + 4] !== ni) continue;
          const L = Math.hypot(s[o + 2] - s[o], s[o + 3] - s[o + 1]);
          if (L < 1) continue;
          dir = [(s[o + 2] - s[o]) / L, (s[o + 3] - s[o + 1]) / L];
          break;
        }
        if (!dir) return;
        const [u0, v0, du, dv] = uv[idx.get(nombre)];
        for (const lado of [0, 1]) {
          const g = new THREE.PlaneGeometry(1.25, 0.2);
          const at = g.attributes.uv;
          for (let i = 0; i < at.count; i++) at.setXY(i, u0 + at.getX(i) * du, v0 + at.getY(i) * dv);
          g.rotateY(Math.atan2(dir[1], dir[0]) + lado * PI);
          const nx = -dir[1] * (lado ? -0.012 : 0.012), ny = dir[0] * (lado ? -0.012 : 0.012);
          g.translate(esq.x + dir[0] * 0.66 - nx, 2.75 + k * 0.26, -(esq.y + dir[1] * 0.66 - ny));
          this.agregar('calle', g, esq.x, esq.y);
        }
      });
    }
    const poste = new THREE.CylinderGeometry(0.04, 0.04, 3.1, 6);
    poste.translate(0, 1.55, 0);
    this.instanciar(postes, poste, this.M.metal, false);
  }

  // ------------------------------------------------------------------ bancos y canteros
  bancos() {
    const banco = mergeGeometries([
      (() => { const g = new THREE.BoxGeometry(1.8, 0.08, 0.5); g.translate(0, 0.45, 0); return g; })(),
      (() => { const g = new THREE.BoxGeometry(1.8, 0.45, 0.06); g.translate(0, 0.72, -0.24); return g; })(),
      (() => { const g = new THREE.BoxGeometry(0.08, 0.45, 0.45); g.translate(-0.8, 0.22, 0); return g; })(),
      (() => { const g = new THREE.BoxGeometry(0.08, 0.45, 0.45); g.translate(0.8, 0.22, 0); return g; })(),
    ]);
    const cantero = new THREE.BoxGeometry(1.7, 0.6, 1.7); cantero.translate(0, 0.3, 0);
    const planta = new THREE.IcosahedronGeometry(0.75, 1); planta.scale(1, 0.7, 1); planta.translate(0, 0.85, 0);
    const b0 = [], b1 = [], b2 = [];
    for (const [x, y, ang, tipo] of this.mapa.bancos) {
      const suelo = this.m2.tipo(x, y) === T.ASFALTO ? 0.03 : 0.2;
      const it = [x, y, ang, suelo];
      (tipo === 0 ? b0 : tipo === 1 ? b1 : b2).push(it);
    }
    const mCant = new THREE.MeshStandardMaterial({ color: 0xb8a48a, roughness: 0.9 });
    const mPlanta = new THREE.MeshStandardMaterial({ color: 0x4f7a2c, roughness: 1 });
    this.instanciar(b0, banco, this.M.madera, true);
    this.instanciar(b2, banco, this.M.madera, true);
    this.instanciar(b1, cantero, mCant, true);
    this.instanciar(b1, planta, mPlanta, false);
  }

  // ------------------------------------------------------------------ vallas en el borde
  vallas() {
    const [x0, y0, x1, y1] = this.mapa.play;
    const lista = [];
    const tramo = (ax, ay, bx, by, nx, ny) => {
      const L = Math.hypot(bx - ax, by - ay);
      for (let t = 1; t < L; t += 2.1) {
        const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L;
        const tt = this.m2.tipo(x + nx * 1.2, y + ny * 1.2);
        if (tt === T.ASFALTO || tt === T.VEREDA) lista.push([x, y, Math.atan2(by - ay, bx - ax), tt === T.VEREDA ? 0.2 : 0]);
      }
    };
    tramo(x0, y0, x1, y0, 0, 1); tramo(x0, y1, x1, y1, 0, -1);
    tramo(x0, y0, x0, y1, 1, 0); tramo(x1, y0, x1, y1, -1, 0);
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#1d1d1d' : '#f2c200'; x.beginPath(); x.moveTo(i * 40 - 20, 64); x.lineTo(i * 40 + 12, 0); x.lineTo(i * 40 + 44, 0); x.lineTo(i * 40 + 12, 64); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
    const g = mergeGeometries([
      (() => { const b = new THREE.BoxGeometry(2.0, 0.35, 0.08); b.translate(0, 0.95, 0); return b; })(),
      (() => { const b = new THREE.BoxGeometry(0.08, 1.1, 0.5); b.translate(-0.9, 0.55, 0); return b; })(),
      (() => { const b = new THREE.BoxGeometry(0.08, 1.1, 0.5); b.translate(0.9, 0.55, 0); return b; })(),
    ]);
    this.instanciar(lista, g, mat, false);
  }

  // ------------------------------------------------------------------ el escudo floral
  escudo() {
    const grupo = new THREE.Group();
    const tCeleste = TX.texFlores(['#6fb6ff', '#8cc8ff', '#4f9ee8', '#b5dcff'], '#2a4519', 62);
    const tBlanco = TX.texFlores(['#ffffff', '#f4f4ee', '#e8e8f2', '#fffbe8'], '#2a4519', 63);
    const tOro = TX.texFlores(['#ffd23f', '#ffb000', '#ffe27a', '#ff9f1c'], '#3a4a1a', 64);
    const tRojo = TX.texFlores(['#e0262c', '#c4161c', '#ff4a4a'], '#3a2a1a', 65);
    const tVerde = TX.texFlores(['#3d6b2a', '#2f5a20', '#4f7d34'], '#1f3514', 66);
    for (const t of [tCeleste, tBlanco, tOro, tRojo, tVerde]) t.repeat.set(0.5, 0.5);
    const mC = new THREE.MeshStandardMaterial({ map: tCeleste, roughness: 0.9 });
    const mB = new THREE.MeshStandardMaterial({ map: tBlanco, roughness: 0.9 });
    const mO = new THREE.MeshStandardMaterial({ map: tOro, roughness: 0.8 });
    const mR = new THREE.MeshStandardMaterial({ map: tRojo, roughness: 0.8 });
    const mV = new THREE.MeshStandardMaterial({ map: tVerde, roughness: 1 });
    const mPiedra = new THREE.MeshStandardMaterial({ color: 0xeee4d0, roughness: 0.8 });
    const mPiel = new THREE.MeshStandardMaterial({ color: 0xe8c9a5, roughness: 0.7 });
    const RX = 6.2, RY = 7.8; // semiejes (x = este, y = norte)
    const elipse = (rx, ry, a0, a1, n = 48) => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; s.lineTo(Math.cos(a) * rx, Math.sin(a) * ry); }
      s.lineTo(0, 0);
      return s;
    };
    const lecho = (shape, mat, alto, y0 = 0.2) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: alto, bevelEnabled: false, curveSegments: 24 });
      aMundo(g, y0);
      const m = new THREE.Mesh(g, [mat, mPiedra]);
      m.receiveShadow = true; m.castShadow = true;
      grupo.add(m);
      return m;
    };
    // borde de piedra
    const borde = elipse(RX + 0.6, RY + 0.6, 0, PI * 2, 64);
    borde.holes.push(new THREE.Path(elipse(RX, RY, 0, PI * 2, 64).getPoints().reverse()));
    lecho(borde, mPiedra, 0.42);
    // mitad superior (norte) celeste, inferior blanca
    lecho(elipse(RX, RY, 0, PI, 48), mC, 0.35);
    lecho(elipse(RX, RY, PI, PI * 2, 48), mB, 0.35);
    // sol naciente
    const sol = new THREE.Shape();
    const SY = RY + 1.4;
    sol.moveTo(-3, SY);
    for (let i = 0; i <= 18; i++) {
      const a = PI - (i / 18) * PI;
      const rr = i % 2 ? 2.4 : 3.4;
      sol.lineTo(Math.cos(a) * rr, SY + Math.sin(a) * rr);
    }
    sol.lineTo(3, SY);
    lecho(sol, mO, 0.45);
    const disco = elipse(1.6, 1.6, 0, PI, 24);
    const gd = new THREE.ExtrudeGeometry(disco, { depth: 0.55, bevelEnabled: false });
    gd.translate(0, SY, 0);
    aMundo(gd, 0.2);
    grupo.add(new THREE.Mesh(gd, [mO, mPiedra]));
    // laureles
    for (const lado of [-1, 1]) {
      const s = new THREE.Shape();
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = -PI / 2 + (i / 24) * (PI * 0.92);
        pts.push(new THREE.Vector2(lado * Math.cos(a) * (RX + 1.6), Math.sin(a) * (RY + 1.6)));
      }
      for (let i = 24; i >= 0; i--) {
        const a = -PI / 2 + (i / 24) * (PI * 0.92);
        pts.push(new THREE.Vector2(lado * Math.cos(a) * (RX + 0.9), Math.sin(a) * (RY + 0.9)));
      }
      s.setFromPoints(pts);
      lecho(s, mV, 0.7);
    }
    // cornucopias (cuernos de la abundancia)
    for (const lado of [-1, 1]) {
      const curva = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lado * 0.6, 0.6, RY + 0.4),
        new THREE.Vector3(lado * 3.2, 0.7, RY + 1.2),
        new THREE.Vector3(lado * 5.6, 0.9, RY - 0.4),
        new THREE.Vector3(lado * 6.4, 1.2, RY - 2.4),
      ]);
      const g = new THREE.TubeGeometry(curva, 24, 0.45, 10, false);
      const p = g.attributes.position;
      // ensanchar hacia la boca
      for (let i = 0; i < p.count; i++) {
        const seg = Math.floor(i / 11) / 24;
        const c = curva.getPoint(seg);
        const k = 0.4 + seg * 1.4;
        p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9a23a, roughness: 0.35, metalness: 0.6 }));
      m.castShadow = true;
      grupo.add(m);
    }
    // manos estrechadas y pica con gorro frigio
    for (const lado of [-1, 1]) {
      const brazo = new THREE.CapsuleGeometry(0.42, 3.4, 6, 12);
      brazo.rotateZ(PI / 2);
      brazo.translate(lado * 2.2, 0.85, -0.6);
      const m = new THREE.Mesh(brazo, mPiel); m.castShadow = true; grupo.add(m);
      const puno = new THREE.SphereGeometry(0.62, 14, 10);
      puno.scale(1, 0.8, 1.1);
      puno.translate(lado * 0.3, 0.9, -0.6);
      const mp = new THREE.Mesh(puno, mPiel); mp.castShadow = true; grupo.add(mp);
    }
    const pica = new THREE.CylinderGeometry(0.09, 0.09, 12.5, 8);
    pica.rotateX(PI / 2);
    pica.translate(0, 1.0, -0.4);
    grupo.add(new THREE.Mesh(pica, new THREE.MeshStandardMaterial({ color: 0x6b4b2a, roughness: 0.6 })));
    const gorro = new THREE.SphereGeometry(0.9, 16, 12);
    gorro.scale(1, 0.75, 1.2);
    gorro.translate(0, 1.2, -6.8);
    const mg = new THREE.Mesh(gorro, new THREE.MeshStandardMaterial({ map: tRojo, color: 0xff6666, roughness: 0.7 }));
    mg.castShadow = true;
    grupo.add(mg);
    const punta = new THREE.ConeGeometry(0.5, 1.2, 12);
    punta.rotateX(-PI / 2.6);
    punta.translate(0, 1.5, -7.6);
    grupo.add(new THREE.Mesh(punta, mg.material));
    // cinta celeste y blanca
    for (const [k, c] of [[0, 0x8cc8ff], [1, 0xffffff]]) {
      const cinta = new THREE.TorusGeometry(1.2 + k * 0.25, 0.12, 6, 24, PI);
      cinta.rotateX(PI / 2);
      cinta.translate(0, 0.75, RY + 0.5);
      grupo.add(new THREE.Mesh(cinta, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })));
    }

    // haz de luz para guiarte desde lejos
    const haz = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 6, 140, 32, 1, true),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { t: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float t; void main(){ float a = pow(1.0 - vUv.y, 1.6) * 0.16 * (0.75 + 0.25*sin(t*2.0 + vUv.x*40.0)); a *= smoothstep(0.0, 0.08, vUv.y); gl_FragColor = vec4(1.0, 0.62, 0.25, a); }',
      }),
    );
    haz.position.y = 70.2;
    grupo.add(haz);
    this.haz = haz;
    const anillo = new THREE.Mesh(
      new THREE.RingGeometry(9.2, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false, fog: false }),
    );
    anillo.rotation.x = -PI / 2; anillo.position.y = 0.24;
    grupo.add(anillo);
    this.anilloMeta = anillo;
    this.scene.add(grupo);
    this.grupoEscudo = grupo;
  }

  // ------------------------------------------------------------------ cordillera de los Andes
  cordillera() {
    const capas = [
      { dist: 3600, hmin: 0.045, hmax: 0.12, col: [0.32, 0.26, 0.42], nieve: 0.095, seed: 3 },
      { dist: 2600, hmin: 0.02, hmax: 0.06, col: [0.22, 0.16, 0.24], nieve: 9, seed: 7 },
    ];
    const grupo = new THREE.Group();
    const sol = dirSol();
    const azSol = Math.atan2(sol.x, -sol.z);
    for (const c of capas) {
      const N = 260;
      const pos = [], col = [], idx = [];
      const ruido = (a) => {
        let v = 0, amp = 1, f = 1;
        for (let o = 0; o < 5; o++) {
          v += amp * Math.abs(Math.sin(a * f * 9.1 + c.seed * 3.7 + o * 1.3) * Math.cos(a * f * 5.3 - c.seed + o));
          amp *= 0.5; f *= 2.13;
        }
        return v / 1.9;
      };
      for (let i = 0; i <= N; i++) {
        // arco hacia el oeste (±95°)
        const a = azSol - 0.25 + (-1.66 + (i / N) * 3.32);
        const x = Math.sin(a) * c.dist, z = -Math.cos(a) * c.dist;
        const wfac = Math.max(0, Math.cos((a - (-PI / 2)) * 0.9)); // más alto hacia el oeste
        const h = c.dist * (c.hmin + (c.hmax - c.hmin) * ruido(a) * (0.35 + 0.65 * wfac));
        pos.push(x, -60, z, x, h, z);
        const base = c.col;
        const top = h / c.dist > c.nieve ? [0.98, 0.78, 0.8] : [base[0] * 1.25, base[1] * 1.2, base[2] * 1.2];
        col.push(base[0] * 0.8, base[1] * 0.8, base[2] * 0.9, ...top);
        if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
      m.renderOrder = -1;
      grupo.add(m);
    }
    this.scene.add(grupo);
    this.cordilleraG = grupo;
  }

  // ------------------------------------------------------------------ armado final
  armarChunks() {
    const mapaMat = {
      vereda: [this.M.vereda, false, true], plaza: [this.M.plaza, false, true], cordon: [this.M.cordon, false, true],
      pasto: [this.M.pasto, false, true], canal: [this.M.canal, false, true], agua: [this.M.agua, false, true],
      linea: [this.M.linea, false, true], lineaA: [this.M.lineaAmarilla, false, true], cartel: [this.M.cartel, false, false],
      metalOscuro: [this.M.metalOscuro, true, true], calle: [this.M.calle, false, false],
    };
    for (const c of this.chunks.values()) {
      for (const [clave, geos] of c.geos) {
        const def = mapaMat[clave];
        if (!def) continue;
        const limpias = geos.map((g) => {
          const ng = g.index ? g.toNonIndexed() : g;
          if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
          for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
          if (!ng.attributes.normal) ng.computeVertexNormals();
          ng.clearGroups();
          return ng;
        });
        const g = mergeGeometries(limpias);
        if (!g) continue;
        const m = new THREE.Mesh(g, def[0]);
        m.castShadow = def[1] && this.calidad.sombras > 0;
        m.receiveShadow = def[2];
        c.grupo.add(m);
      }
      c.geos.clear();
    }
  }

  actualizar(dt, camara) {
    this.tiempo += dt;
    this.texAgua.offset.x -= dt * 0.35;
    this.haz.material.uniforms.t.value = this.tiempo;
    this.anilloMeta.material.opacity = 0.35 + 0.25 * Math.sin(this.tiempo * 3);
    this.sky.position.copy(camara.position);
    this.cordilleraG.position.set(camara.position.x, 0, camara.position.z);
    const lejos = this.calidad.lejos + CH;
    const cx = camara.position.x, cy = -camara.position.z;
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.cx - cx, c.cy - cy);
      c.grupo.visible = d < lejos;
    }
  }
}

const FACHADA_GLSL = `
#include <color_fragment>
float fRough = 0.9; float fMetal = 0.0; vec3 fEmis = vec3(0.0);
{
  float st = vFac.z;
  float u = vFac.x, v = vFac.y, seed = floor(vFac.w + 0.5);
  float du = max(fwidth(u), 1e-4), dv = max(fwidth(v), 1e-4);
  if (st > -0.5) {
    bool frente = st > 7.5;
    float sid = frente ? st - 8.0 : st;
    vec3 pared = diffuseColor.rgb;
    float n1 = h13(floor(vPosW * 1.5));
    pared *= 0.94 + 0.06 * n1;
    pared *= mix(0.72, 1.0, smoothstep(0.0, 1.6, v));
    if (sid > 6.5) { // ladrillo, con antialias por distancia
      float fila = floor(v * 13.0);
      float bu = fract(u * 4.2 + 0.5 * mod(fila, 2.0));
      float junta = step(fract(v * 13.0), 0.1) + step(bu, 0.06);
      float fade = clamp(1.0 - dv * 13.0 * 2.5, 0.0, 1.0);
      vec3 lad = mix(pared * (0.9 + 0.2 * h13(vec3(floor(u*4.2), fila, seed))), vec3(0.72, 0.68, 0.6), clamp(junta, 0.0, 1.0) * 0.8);
      pared = mix(mix(pared, vec3(0.72,0.68,0.6), 0.14), lad, fade);
    }
    vec3 col = pared;
    float gH = 4.2, fH = 3.1;
    float colW = 3.2, ww = 0.48, wy0 = 0.26, wy1 = 0.8;
    if (sid > 0.5 && sid < 1.5) { colW = 1.55; ww = 0.9; wy0 = 0.06; wy1 = 0.94; }
    else if (sid > 1.5 && sid < 2.5) { colW = 3.6; ww = 0.66; wy0 = 0.12; wy1 = 0.82; }
    else if (sid > 2.5 && sid < 3.5) { colW = 2.4; ww = 0.4; wy0 = 0.18; wy1 = 0.88; }
    else if (sid > 3.5 && sid < 4.5) { colW = 4.4; ww = 0.76; wy0 = 0.32; wy1 = 0.74; }
    else if (sid > 5.5 && sid < 6.5) { colW = 3.0; ww = 0.36; wy0 = 0.14; wy1 = 0.86; fH = 4.6; }
    if (v < gH && frente && sid < 5.5) {
      float su = u / 4.6; float cu = fract(su); float cid = floor(su);
      float h = h13(vec3(cid, 7.0, seed));
      float aw = du / 4.6 * 1.2;
      float gx = smoothstep(0.09 - aw, 0.09 + aw, cu) * (1.0 - smoothstep(0.91 - aw, 0.91 + aw, cu));
      float gy = smoothstep(0.22 - dv, 0.22 + dv, v) * (1.0 - smoothstep(3.1 - dv, 3.1 + dv, v));
      float vid = gx * gy;
      float persiana = step(h, 0.2);
      float lit = step(0.3, h);
      col = mix(col, col * 0.55, step(3.3, v) * step(v, 3.9));
      vec3 cv;
      if (persiana > 0.5) {
        cv = vec3(0.5, 0.51, 0.52) * (0.82 + 0.18 * step(0.5, fract(v * 7.0)));
      } else {
        float k = 0.45 + 0.35 * h13(vec3(cid, 3.0, seed));
        // interior: estanterías y mostrador
        float est = 0.75 + 0.25 * step(0.5, fract(v * 1.7 + 0.2)) * step(0.8, v);
        vec3 calida = vec3(1.0, 0.76, 0.48) * k * est;
        cv = mix(vec3(0.04, 0.035, 0.03), calida, lit);
        fEmis = cv * lit * 0.5 * vid;
      }
      col = mix(col, cv, vid);
      fRough = mix(fRough, persiana > 0.5 ? 0.45 : 0.06, vid);
      fMetal = mix(0.0, persiana > 0.5 ? 0.7 : 0.45 * (1.0 - lit * 0.6), vid);
    } else {
      float vv = v - ((frente && sid < 5.5) ? gH : 0.5);
      if (vv > 0.0) {
        float fl = floor(vv / fH); float fv = fract(vv / fH);
        float su = u / colW; float cu = fract(su); float cid = floor(su);
        float aw = du / colW * 1.2, av = dv / fH * 1.2;
        float lod = clamp(1.6 - max(du / colW, dv / fH) * 9.0, 0.0, 1.0);
        float x0 = 0.5 - ww * 0.5, x1 = 0.5 + ww * 0.5;
        float wx = smoothstep(x0 - aw, x0 + aw, cu) * (1.0 - smoothstep(x1 - aw, x1 + aw, cu));
        float wyy = smoothstep(wy0 - av, wy0 + av, fv) * (1.0 - smoothstep(wy1 - av, wy1 + av, fv));
        float ven = wx * wyy;
        float h = h13(vec3(cid, fl, seed));
        if (sid > 1.5 && sid < 2.5) col = mix(col, vec3(0.86, 0.84, 0.8), 1.0 - smoothstep(0.07 - av, 0.07 + av, fv));
        if (sid > 3.5 && sid < 4.5) col = mix(col, col * 0.72, smoothstep(0.84 - av, 0.84 + av, fv));
        if (sid > 5.5 && sid < 6.5) col = mix(col, col * 0.86, step(0.93, fv));
        float fx = min(cu - x0, x1 - cu) * colW;
        float fy = min(fv - wy0, wy1 - fv) * fH;
        float marco = (1.0 - smoothstep(0.03, 0.09, min(fx, fy))) * lod;
        float lit = step(0.8, h);
        vec3 refl = mix(vec3(0.14, 0.16, 0.22), vec3(0.45, 0.38, 0.4), fv);
        vec3 vidrio = mix(refl, vec3(0.03, 0.035, 0.04), step(0.5, h13(vec3(cid, fl, seed + 1.0))) * 0.55);
        vec3 calida = vec3(1.0, 0.74, 0.44) * (0.55 + 0.45 * h13(vec3(cid, fl, seed + 2.0)));
        vec3 c2 = mix(vidrio, calida, lit);
        if (h13(vec3(cid, fl, seed + 3.0)) < 0.3) c2 = mix(c2, vec3(0.6, 0.53, 0.43) * (0.6 + 0.6 * lit), step(1.0 - 0.6 * h13(vec3(cid, fl, seed + 4.0)), (fv - wy0) / (wy1 - wy0)));
        c2 = mix(c2, pared * 0.5, marco);
        // a lo lejos: promedio de vidrio y pared
        vec3 prom = mix(pared, vec3(0.2, 0.2, 0.24), ww * (wy1 - wy0) * 0.8);
        float k = ven * lod;
        col = mix(mix(prom, col, lod), c2, k);
        fRough = mix(0.9, mix(0.04, 0.6, marco), k);
        float met = (sid > 0.5 && sid < 1.5) ? 0.85 : 0.65;
        fMetal = mix(0.0, mix(met, 0.0, marco) * (1.0 - lit), k);
        fEmis = calida * lit * 0.9 * (1.0 - marco) * ven;
      }
    }
    diffuseColor.rgb = col;
  } else if (st > -1.5) {
    float n = h13(floor(vPosW * 0.7));
    diffuseColor.rgb *= 0.82 + 0.18 * n;
    fRough = 0.95;
  } else {
    diffuseColor.rgb *= 0.9 + 0.1 * h13(floor(vPosW * 1.3));
  }
}
`;
