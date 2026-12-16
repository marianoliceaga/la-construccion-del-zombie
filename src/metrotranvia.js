// Metrotranvía de Mendoza sobre calle Belgrano: doble vía embutida en adoquines intertrabados en el
// cantero central, postes de catenaria con ménsulas a ambos lados, hilo de contacto, el parador
// Belgrano con andenes laterales y refugios, y duplas Siemens-Duewag U2 rojas (las ex San Diego)
// que van y vienen deteniéndose en el parador. La traza sale de OpenStreetMap (tools/tranvia.py).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './colision.js';

const PI = Math.PI;
const ENTREVIA = 3.6;          // distancia entre ejes de las dos vías (m)
const TROCHA = 1.435;          // trocha estándar
const MEDIO_ANCHO_CAJA = 3.7;  // media anchura de la caja de vía con adoquines
const SECCION = 11.6;          // largo de cada cuerpo de la U2 (dos cuerpos por unidad, dos unidades por dupla)
const ARTIC = 0.35, ACOPLE = 0.7;
const ANCHO_COCHE = 2.65;
const VEL = 11, ACEL = 1.1, ESPERA = 14;
const ANDEN = 34, ANDEN_IN = ENTREVIA / 2 + 1.38, ANDEN_ANCHO = 2.1, ANDEN_ALTO = 0.34;

export class Metrotranvia {
  constructor(esc, datos) {
    this.esc = esc;
    const e = datos.eje;
    this.P = [];
    for (let i = 0; i < e.length; i += 2) this.P.push([e[i], e[i + 1]]);
    this.S = [0];
    for (let i = 1; i < this.P.length; i++) this.S.push(this.S[i - 1] + Math.hypot(this.P[i][0] - this.P[i - 1][0], this.P[i][1] - this.P[i - 1][1]));
    this.L = this.S[this.S.length - 1];
    // nivel de la caja de vía: sobre el cantero (vereda, 0,2 m) o a ras del asfalto en los cruces
    this.H = this.P.map(([x, y]) => (esc.m2.tipo(x, y) === T.ASFALTO ? 0.0 : 0.2));
    for (let k = 0; k < 2; k++) this.H = this.H.map((h, i, a) => (a[i - 1] === 0.2 && a[i + 1] === 0.2 ? 0.2 : h));
    this.paradas = datos.paradas || [];
    this.materiales();
    this.via();
    this.catenaria();
    for (const p of this.paradas) this.parador(p);
    this.duplas();
  }

  materiales() {
    const M = this.esc.M;
    if (!M.riel) M.riel = new THREE.MeshStandardMaterial({ color: 0x9a9c9e, roughness: 0.3, metalness: 0.9, side: THREE.DoubleSide });
  }

  // punto del eje a la distancia s: posición, tangente, normal izquierda y altura de la caja
  en(s) {
    const S = this.S, n = S.length;
    if (s <= 0 || s >= this.L) {
      const [i0, i1] = s <= 0 ? [0, 1] : [n - 2, n - 1];
      const a = this.P[i0], b = this.P[i1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L;
      const base = s <= 0 ? a : b, d = s <= 0 ? s : s - this.L;
      return { x: base[0] + tx * d, y: base[1] + ty * d, tx, ty, nx: -ty, ny: tx, h: this.H[s <= 0 ? 0 : n - 1] };
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const f = (s - S[lo]) / (S[hi] - S[lo]);
    const a = this.P[lo], b = this.P[hi];
    // tangente suavizada con los vecinos para que los coches no cabeceen en cada vértice
    const a0 = this.P[Math.max(0, lo - 1)], b1 = this.P[Math.min(n - 1, hi + 1)];
    let tx = (b[0] - a[0]) * 2 + (b1[0] - a0[0]), ty = (b[1] - a[1]) * 2 + (b1[1] - a0[1]);
    const L = Math.hypot(tx, ty); tx /= L; ty /= L;
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, tx, ty, nx: -ty, ny: tx, h: this.H[lo] + (this.H[hi] - this.H[lo]) * f };
  }

  // Tiras a lo largo del eje entre los desplazamientos laterales o0 y o1, a una altura dy sobre la caja.
  // Se cortan por chunk para que el juego las junte con el resto del suelo (sin llamadas de dibujo nuevas).
  tira(clave, o0, o1, dy, costados = 0) {
    const esc = this.esc;
    let pos = [], nor = [], uv = [], cx = null;
    const cerrar = (x, y) => {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      esc.agregar(clave, g, x, y);
      pos = []; nor = []; uv = [];
    };
    const vert = (p, o, y, nx, ny, nz, u, v) => { pos.push(p.x + p.nx * o, y, -(p.y + p.ny * o)); nor.push(nx, ny, nz); uv.push(u, v); };
    const PASO = 2;
    const n = Math.ceil(this.L / PASO);
    let prev = this.en(0);
    for (let i = 1; i <= n; i++) {
      const s0 = (i - 1) * PASO, s1 = Math.min(this.L, i * PASO);
      const p = this.en(s1);
      const ch = `${Math.floor(prev.x / 160)},${Math.floor(prev.y / 160)}`;
      if (cx !== null && ch !== cx) cerrar(prev.x, prev.y);
      cx = ch;
      const a = prev, b = p;
      const ya = a.h + dy, yb = b.h + dy;
      // cara superior
      for (const [q, o, y, u, v] of [[a, o0, ya, o0, s0], [b, o0, yb, o0, s1], [b, o1, yb, o1, s1], [a, o0, ya, o0, s0], [b, o1, yb, o1, s1], [a, o1, ya, o1, s0]]) vert(q, o, y, 0, 1, 0, u, v);
      // costados (rieles): bajan 'costados' metros
      if (costados > 0) {
        for (const [o, sg] of [[o0, -1], [o1, 1]]) {
          const nx = a.nx * sg, nz = -a.ny * sg;
          const quad = sg < 0
            ? [[a, ya], [b, yb - costados], [b, yb], [a, ya], [a, ya - costados], [b, yb - costados]]
            : [[a, ya], [b, yb], [b, yb - costados], [a, ya], [b, yb - costados], [a, ya - costados]];
          for (const [q, y] of quad) vert(q, o, y, nx, 0, nz, 0, 0);
        }
      }
      prev = p;
    }
    cerrar(prev.x, prev.y);
  }

  via() {
    // caja de vía con adoquines intertrabados (en Ciudad el balasto y los durmientes van cubiertos)
    this.tira('peatonal', -MEDIO_ANCHO_CAJA, MEDIO_ANCHO_CAJA, 0.03);
    for (const c of [-ENTREVIA / 2, ENTREVIA / 2]) {
      // faja de hormigón donde van embutidos los rieles
      this.tira('cordon', c - 1.0, c + 1.0, 0.04);
      for (const s of [-1, 1]) {
        const r = c + (s * TROCHA) / 2;
        this.tira('riel', r - 0.036, r + 0.036, 0.075, 0.035);
        // garganta del riel (el surco por donde pasa la pestaña de la rueda)
        this.tira('metalOscuro', r - s * 0.036 - s * 0.05 - 0.025, r - s * 0.036 - s * 0.05 + 0.025, 0.042);
      }
    }
  }

  catenaria() {
    const esc = this.esc;
    const lineas = new Map();
    const linea = (x, y, a, b) => {
      const k = `${Math.floor(x / 160)},${Math.floor(y / 160)}`;
      if (!lineas.has(k)) lineas.set(k, { x, y, v: [] });
      lineas.get(k).v.push(...a, ...b);
    };
    const PASO = 32, HC = 5.6;
    let s = 6, zig = 1, ant = null;
    const poste = (p) => {
      const g = [];
      const fuste = new THREE.CylinderGeometry(0.1, 0.14, 7.0, 10); fuste.translate(0, 3.5, 0); g.push(fuste);
      for (const sg of [-1, 1]) {
        const brazo = new THREE.BoxGeometry(ENTREVIA / 2 + 0.3, 0.07, 0.07); brazo.translate((sg * (ENTREVIA / 2 + 0.3)) / 2, 6.3, 0); g.push(brazo);
        const tensor = new THREE.CylinderGeometry(0.02, 0.02, 2.2, 4); tensor.rotateZ(sg * 1.05); tensor.translate(sg * 0.95, 6.85, 0); g.push(tensor);
        const pend = new THREE.BoxGeometry(0.05, 0.75, 0.05); pend.translate(sg * ENTREVIA / 2, 5.95, 0); g.push(pend);
      }
      const geo = mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)));
      geo.rotateY(Math.atan2(p.ny, p.nx)); // los brazos cruzan las dos vías
      geo.translate(p.x, p.h, -p.y);
      esc.agregar('metalOscuro', geo, p.x, p.y);
      const base = new THREE.CylinderGeometry(0.28, 0.32, 0.25, 10); base.translate(p.x, p.h + 0.12, -p.y);
      esc.agregar('cordon', base, p.x, p.y);
      esc.m2.agregarBajo(p.x, p.y, 0, 0.2, 0.2, 7);
    };
    while (s < this.L - 6) {
      const p = this.en(s);
      const sobreCantero = esc.m2.tipo(p.x, p.y) !== T.ASFALTO && esc.m2.tipo(p.x + p.tx * 3, p.y + p.ty * 3) !== T.ASFALTO
        && esc.m2.tipo(p.x - p.tx * 3, p.y - p.ty * 3) !== T.ASFALTO;
      if (!sobreCantero) { s += 4; continue; }
      poste(p);
      if (ant) {
        // hilo de contacto en zigzag de poste a poste, sobre cada vía
        for (const c of [-ENTREVIA / 2, ENTREVIA / 2]) {
          const tramos = Math.max(1, Math.round((s - ant.s) / 8));
          let q0 = null;
          for (let k = 0; k <= tramos; k++) {
            const ss = ant.s + ((s - ant.s) * k) / tramos;
            const q = this.en(ss);
            const z = (ant.zig + ((-ant.zig - ant.zig) * k) / tramos) * 0.2;
            const P = [q.x + q.nx * (c + z), q.h + HC, -(q.y + q.ny * (c + z))];
            if (q0) linea(q.x, q.y, q0, P);
            q0 = P;
          }
        }
      }
      ant = { s, zig };
      zig = -zig;
      s += PASO;
    }
    // todos los hilos en una sola llamada de dibujo
    const v = [];
    for (const l of lineas.values()) v.push(...l.v);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeBoundingSphere();
    esc.scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2826 })));
  }

  parador(par) {
    const esc = this.esc;
    const p = this.en(par.s);
    // marco local: X a lo ancho (hacia la izquierda de la traza), Z a lo largo
    const M = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(p.nx, 0, -p.ny), new THREE.Vector3(0, 1, 0), new THREE.Vector3(p.tx, 0, -p.ty),
    ).setPosition(p.x, p.h, -p.y);
    const piezas = { vereda: [], cordon: [], podo: [], metalOscuro: [] };
    const caja = (clave, w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y + h / 2, z); piezas[clave].push(b); };
    for (const sg of [-1, 1]) {
      const xc = sg * (ANDEN_IN + ANDEN_ANCHO / 2);
      caja('cordon', ANDEN_ANCHO, ANDEN_ALTO, ANDEN, xc, 0, 0);
      caja('vereda', ANDEN_ANCHO - 0.1, 0.02, ANDEN - 0.1, xc, ANDEN_ALTO, 0);
      caja('podo', 0.4, 0.025, ANDEN - 0.6, sg * (ANDEN_IN + 0.45), ANDEN_ALTO, 0);
      // baranda del lado de la calle
      const xb = sg * (ANDEN_IN + ANDEN_ANCHO - 0.1);
      caja('metalOscuro', 0.05, 0.05, ANDEN - 1, xb, ANDEN_ALTO + 1.0, 0);
      for (let z = -ANDEN / 2 + 0.5; z <= ANDEN / 2 - 0.5; z += 2.75) caja('metalOscuro', 0.05, 1.0, 0.05, xb, ANDEN_ALTO, z);
      // dos refugios con techo y columnas
      for (const z of [-7, 7]) {
        caja('metalOscuro', 2.0, 0.12, 5.5, xc, ANDEN_ALTO + 2.75, z);
        for (const dz of [-2.5, 2.5]) caja('metalOscuro', 0.1, 2.75, 0.1, xc + sg * 0.75, ANDEN_ALTO, z + dz);
        caja('metalOscuro', 0.05, 1.9, 1.3, xc + sg * 0.8, ANDEN_ALTO + 0.4, z - sg * 1.8); // panel de publicidad
        caja('metalOscuro', 0.45, 0.06, 2.2, xc + sg * 0.45, ANDEN_ALTO + 0.45, z);
      }
      esc.m2.agregarBajo(...this.aMapa(M, xc, 0), Math.atan2(p.ty, p.tx), ANDEN / 2, ANDEN_ANCHO / 2, ANDEN_ALTO);
    }
    for (const [clave, arr] of Object.entries(piezas)) {
      if (!arr.length) continue;
      const g = mergeGeometries(arr.map((x) => (x.index ? x.toNonIndexed() : x)));
      g.applyMatrix4(M);
      esc.agregar(clave, g, p.x, p.y);
    }
    // cartel con el nombre del parador sobre cada andén (caja junto con los metales, caras en una sola malla)
    const caras = [];
    for (const sg of [-1, 1]) {
      const xc = sg * (ANDEN_IN + ANDEN_ANCHO / 2), y = ANDEN_ALTO + 2.45;
      const b = new THREE.BoxGeometry(0.08, 0.7, 2.6); b.translate(xc, y, 0); b.applyMatrix4(M);
      esc.agregar('metalOscuro', b, p.x, p.y);
      for (const lado of [-1, 1]) {
        const c = new THREE.PlaneGeometry(2.5, 0.62);
        c.rotateY(lado * PI / 2); c.translate(xc + lado * 0.045, y, 0);
        caras.push(c);
      }
    }
    const g = mergeGeometries(caras); g.applyMatrix4(M);
    esc.chunk(p.x, p.y).grupo.add(new THREE.Mesh(g, this.cartel(par.n)));
    for (const sg of [-1, 1]) {
      const poste = new THREE.CylinderGeometry(0.05, 0.05, 2.1, 8); poste.translate(sg * (ANDEN_IN + ANDEN_ANCHO / 2), ANDEN_ALTO + 1.05, 0);
      poste.applyMatrix4(M); esc.agregar('metalOscuro', poste, p.x, p.y);
    }
  }

  aMapa(M, x, z) {
    const v = new THREE.Vector3(x, 0, z).applyMatrix4(M);
    return [v.x, -v.z];
  }

  cartel(nombre) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#1e2a33'; x.fillRect(0, 0, 512, 128);
    x.fillStyle = '#3aa655'; x.fillRect(0, 104, 512, 24);
    x.fillStyle = '#ffffff'; x.font = '700 58px Arial, Helvetica, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(nombre.toUpperCase(), 256, 50);
    x.font = '600 20px Arial, Helvetica, sans-serif'; x.fillText('METROTRANVÍA · PARADOR', 256, 116);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 });
  }

  // ---------------------------------------------------------------- duplas U2
  coche() {
    const partes = [];
    const caja = (col, w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y + h / 2, z); partes.push([b, col]); return b; };
    const L = SECCION, W = ANCHO_COCHE;
    const ROJO = 0xc3161c, VIDRIO = 0x13181d, GRIS = 0x3b3d40, TECHO = 0xc9cbcd, BLANCO = 0xeeeeea;
    // faldón, caja y techo (frente de cabina hacia +X)
    caja(GRIS, L - 0.6, 0.55, W - 0.1, -0.1, 0.42, 0);
    caja(ROJO, L - 1.1, 2.4, W, -0.35, 0.95, 0);
    caja(BLANCO, L - 1.1, 0.1, W + 0.01, -0.35, 1.0, 0);
    caja(TECHO, L - 1.4, 0.14, W - 0.3, -0.4, 3.35, 0);
    // cabina: frente inclinado con parabrisas
    const frente = new THREE.BoxGeometry(0.9, 2.4, W - 0.06); frente.translate(L / 2 - 0.45 - 0.35 + 0.35, 0.95 + 1.2, 0);
    const pf = frente.attributes.position;
    for (let i = 0; i < pf.count; i++) if (pf.getX(i) > L / 2 - 0.4 && pf.getY(i) > 2.0) pf.setX(i, pf.getX(i) - 0.35);
    frente.computeVertexNormals(); partes.push([frente, ROJO]);
    const para = new THREE.BoxGeometry(0.05, 1.15, W - 0.35); para.rotateZ(0.29); para.translate(L / 2 - 0.13, 2.35, 0); partes.push([para, VIDRIO]);
    caja(0xffb000, 0.06, 0.22, 1.3, L / 2 - 0.27, 3.05, 0); // cartel de destino
    for (const s of [-1, 1]) caja(0xfff6dc, 0.06, 0.16, 0.3, L / 2 - 0.05, 1.15, s * 0.95); // faros
    caja(GRIS, 0.3, 0.3, W - 0.4, L / 2 - 0.1, 0.5, 0); // paragolpes
    // ventanillas y puertas a ambos lados
    for (const s of [-1, 1]) {
      const z = s * (W / 2 + 0.005);
      for (const [x0, x1] of [[-L / 2 + 0.5, -3.4], [-1.8, 1.6], [3.2, L / 2 - 1.1]]) caja(VIDRIO, x1 - x0, 1.05, 0.02, (x0 + x1) / 2, 1.85, z);
      for (const xd of [-2.6, 2.4]) {
        caja(0x8f1014, 1.3, 2.25, 0.03, xd, 0.98, z);
        caja(VIDRIO, 0.5, 1.2, 0.04, xd - 0.32, 1.75, z);
        caja(VIDRIO, 0.5, 1.2, 0.04, xd + 0.32, 1.75, z);
      }
    }
    // fuelle de la articulación (extremo -X)
    const fuelle = new THREE.BoxGeometry(0.5, 2.6, W - 0.35); fuelle.translate(-L / 2 + 0.05, 0.85 + 1.3, 0); partes.push([fuelle, 0x1a1a1a]);
    // bogies con ruedas
    for (const xb of [-L / 2 + 2.4, L / 2 - 2.6]) {
      caja(0x202224, 2.2, 0.38, W - 0.5, xb, 0.22, 0);
      for (const dx of [-0.85, 0.85]) for (const s of [-1, 1]) {
        const r = new THREE.CylinderGeometry(0.33, 0.33, 0.12, 12); r.rotateX(PI / 2); r.translate(xb + dx, 0.33, s * TROCHA / 2); partes.push([r, 0x2c2c2c]);
      }
    }
    // equipos de techo y pantógrafo (sobre la articulación)
    caja(0x9a9c9f, 3.2, 0.4, 1.6, 0.8, 3.45, 0);
    const xp = -L / 2 + 1.6;
    caja(0x2a2a2a, 0.8, 0.2, 0.8, xp, 3.45, 0);
    const b1 = new THREE.BoxGeometry(1.6, 0.05, 0.05); b1.rotateZ(0.55); b1.translate(xp + 0.65, 4.05, 0); partes.push([b1, 0x2a2a2a]);
    const b2 = new THREE.BoxGeometry(1.5, 0.05, 0.05); b2.rotateZ(-0.6); b2.translate(xp + 0.65, 4.95, 0); partes.push([b2, 0x2a2a2a]);
    caja(0x2a2a2a, 0.08, 0.06, 1.6, xp + 0.05, 5.33, 0);
    const c = new THREE.Color();
    const geos = partes.map(([g, col]) => {
      const ng = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
      c.set(col).convertSRGBToLinear();
      const n = ng.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      ng.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return ng;
    });
    return mergeGeometries(geos);
  }

  duplas() {
    const geo = this.coche();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15 });
    this.trenes = [
      { s: this.L * 0.25, v: VEL, dir: 1, espera: 0, parado: null },
      { s: this.L * 0.8, v: VEL, dir: -1, espera: 0, parado: null },
    ];
    this.im = new THREE.InstancedMesh(geo, mat, this.trenes.length * 4);
    this.im.castShadow = this.esc.calidad.sombras > 0;
    this.im.receiveShadow = true;
    this.im.frustumCulled = false;
    this.esc.scene.add(this.im);
    this.cuerpos = [];
    this.actualizar(0);
  }

  // posición de los cuatro cuerpos de una dupla cuyo frente está en s (andando en el sentido dir)
  ubicar(tr) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), uno = new THREE.Vector3(1, 1, 1);
    const off = tr.dir > 0 ? -ENTREVIA / 2 : ENTREVIA / 2; // se circula por la derecha
    const res = [];
    for (let k = 0; k < 4; k++) {
      const atras = (k + 0.5) * SECCION + k * ARTIC + (k >= 2 ? ACOPLE : 0);
      const sc = tr.s - tr.dir * atras;
      const p = this.en(sc);
      const x = p.x + p.nx * off, y = p.y + p.ny * off;
      // los cuerpos 0 y 2 miran hacia adelante; 1 y 3 tienen la cabina atrás
      const adelante = k % 2 === 0;
      const dx = p.tx * tr.dir * (adelante ? 1 : -1), dy = p.ty * tr.dir * (adelante ? 1 : -1);
      e.set(0, Math.atan2(dy, dx), 0);
      q.setFromEuler(e);
      v.set(x, p.h + 0.08, -y);
      m4.compose(v, q, uno);
      res.push({ m: m4.clone(), x, y, tx: p.tx, ty: p.ty });
    }
    return res;
  }

  actualizar(dt) {
    if (!this.trenes) return;
    const SALIDA = 80; // los trenes entran y salen del área de juego por la niebla
    this.cuerpos.length = 0;
    this.trenes.forEach((tr, i) => {
      if (dt > 0) {
        if (tr.espera > 0) {
          tr.espera -= dt;
        } else {
          // parada siguiente: el tren queda centrado en el andén
          let dist = Infinity, cual = null;
          for (const p of this.paradas) {
            const sFrente = p.s + tr.dir * (2 * SECCION + 1.5 * ARTIC + ACOPLE / 2);
            const d = (sFrente - tr.s) * tr.dir;
            if (d > -0.5 && d < dist && tr.parado !== p) { dist = d; cual = p; }
          }
          const frenar = cual && dist < (tr.v * tr.v) / (2 * ACEL) + 0.6;
          tr.v = frenar ? Math.max(0.6, tr.v - ACEL * dt) : Math.min(VEL, tr.v + ACEL * dt);
          tr.s += tr.dir * tr.v * dt;
          if (cual && dist < 0.4) { tr.v = 0; tr.espera = ESPERA; tr.parado = cual; }
          // al salir del área vuelve por la otra vía
          if (tr.dir > 0 && tr.s > this.L + SALIDA + 4 * SECCION) { tr.dir = -1; tr.s = this.L + SALIDA; tr.parado = null; }
          if (tr.dir < 0 && tr.s < -SALIDA - 4 * SECCION) { tr.dir = 1; tr.s = -SALIDA; tr.parado = null; }
        }
      }
      this.ubicar(tr).forEach((c, k) => { this.im.setMatrixAt(i * 4 + k, c.m); this.cuerpos.push(c); });
    });
    this.im.instanceMatrix.needsUpdate = true;
  }

  // Corre hacia el costado a quien quede dentro de un coche (personajes, zombis)
  empujar(o) {
    for (const c of this.cuerpos) {
      const dx = o.x - c.x, dy = o.y - c.y;
      if (dx * dx + dy * dy > 64) continue;
      const a = dx * c.tx + dy * c.ty, l = -dx * c.ty + dy * c.tx;
      const MH = ANCHO_COCHE / 2 + 0.35;
      if (Math.abs(a) < SECCION / 2 + 0.2 && Math.abs(l) < MH) {
        const nl = l < 0 ? -MH : MH;
        o.x += (nl - l) * -c.ty;
        o.y += (nl - l) * c.tx;
        return true;
      }
    }
    return false;
  }
}
