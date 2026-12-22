import * as THREE from 'three';
import { T } from './colision.js';
import { crearLibro, geometriaPila, recursosLibro } from './personajes.js';
import { abreviar } from './texturas.js';
import { candidatosLargada } from './largadas.js';
import { calcularPuntaje } from './puntaje.js';
import { Objetivos, largoRecorrido } from './objetivos.js';

export const DIF = {
  facil: { nombre: 'Fácil', vel: 3.7, max: 12, inicial: 5, intervalo: 7, libros: 8, maxLibros: 15, recarga: 6, drenaje: 10, regen: 5 },
  normal: { nombre: 'Normal', vel: 4.5, max: 22, inicial: 9, intervalo: 4.5, libros: 6, maxLibros: 12, recarga: 5, drenaje: 14, regen: 4 },
  dificil: { nombre: 'Difícil', vel: 5.0, max: 32, inicial: 12, intervalo: 2.8, libros: 5, maxLibros: 10, recarga: 4, drenaje: 18, regen: 3 },
};

const VEL = 5.4, SPRINT = 8.0, ACC = 28, SALTO = 5.7, GRAV = 17;
const RADIO_META = 8.8;
const PI = Math.PI;

function angDif(a, b) { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; }
function lerpAng(a, b, t) { return a + angDif(a, b) * Math.min(1, t); }
function rotY(dx, dy) { return Math.atan2(dx, -dy); }

export class Juego {
  constructor({ esc, m2, mapa, camara, fabrica, sonido, ui }) {
    Object.assign(this, { esc, m2, mapa, camara, fabrica, sonido, ui });
    this.scene = esc.scene;
    this.prota = fabrica.protagonista();
    this.scene.add(this.prota.mesh);
    this.prota.mesh.visible = false;
    this.enemigos = [];
    this.pool = [];
    this.proyectiles = [];
    this.particulas = [];
    this.pilas = [];
    this.estado = 'inactivo';
    this.rand = Math.random;
    this.tmpDir = { x: 0, y: 0, d: 0 };
    this.camPos = new THREE.Vector3();
    this.camMira = new THREE.Vector3();
    this.frustum = new THREE.Frustum();
    this.pm = new THREE.Matrix4();
    this.crearPilas();
    this.crearParticulas();
    // edificios con fachada propia: hay que tocarlos todos antes de ir al escudo
    this.objetivos = new Objetivos(mapa, (x, y) => { const t = m2.tipo(x, y); return t === T.VEREDA || t === T.ASFALTO; });
    this.guia = { x: 0, y: 0, d: 0, nombre: '', escudo: false };
    this.tGuia = 0;
    this.tFalta = 0;
    this.crearBalizas();
    // candidatos de largada: 5 a 7 cuadras por calle
    this.largadas = candidatosLargada(mapa);
  }

  // ------------------------------------------------------------ preparación
  crearPilas() {
    const elegidos = [];
    const [x0, y0, x1, y1] = this.mapa.play;
    const pts = this.esc.puntosLibros.slice().sort((a, b) => (a.cat === 'libreria' ? -1 : 1) - (b.cat === 'libreria' ? -1 : 1));
    for (const p of pts) {
      if (p.x < x0 + 20 || p.x > x1 - 20 || p.y < y0 + 20 || p.y > y1 - 20) continue;
      if (Math.hypot(p.x, p.y) < 40) continue;
      if (this.m2.tipo(p.x, p.y) !== T.VEREDA) continue;
      if (elegidos.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 75)) continue;
      elegidos.push(p);
    }
    const anilloGeo = new THREE.RingGeometry(0.9, 1.25, 32);
    anilloGeo.rotateX(-PI / 2);
    const anilloMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.7, depthWrite: false, fog: false });
    const geoPila = geometriaPila(5, 1.4);
    for (const p of elegidos) {
      const g = new THREE.Group();
      g.position.set(p.x, 0.2, -p.y);
      const pila = new THREE.Mesh(geoPila, recursosLibro().mat);
      pila.castShadow = true;
      g.add(pila);
      const flota = crearLibro(1.8);
      flota.position.y = 1.35;
      g.add(flota);
      const an = new THREE.Mesh(anilloGeo, anilloMat);
      an.position.y = 0.03;
      g.add(an);
      g.visible = false;
      this.scene.add(g);
      this.pilas.push({ x: p.x, y: p.y, grupo: g, flota, activa: true, reaparece: 0 });
    }
  }

  // Columnas de luz sobre cada edificio por tocar (una sola llamada de dibujo para todas) y otra
  // sobre el escudo, que aparece cuando ya se tocaron todos.
  crearBalizas() {
    const geo = new THREE.CylinderGeometry(2.6, 2.6, 140, 12, 1, true);
    geo.translate(0, 70, 0);
    const mat = (color) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    });
    const L = this.objetivos.lista;
    const im = new THREE.InstancedMesh(geo, mat(0xffb347), L.length);
    im.frustumCulled = false;
    im.visible = false;
    const m = new THREE.Matrix4();
    L.forEach((o, i) => im.setMatrixAt(i, m.makeTranslation(o.cx, 0, -o.cy)));
    this.scene.add(im);
    const esc = new THREE.Mesh(geo, mat(0x7ec8ff));
    esc.frustumCulled = false;
    esc.visible = false;
    this.scene.add(esc);
    this.balizas = im;
    this.balizaEscudo = esc;
  }

  ocultarBaliza(o) {
    const i = this.objetivos.lista.indexOf(o);
    if (i < 0) return;
    this.balizas.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    this.balizas.instanceMatrix.needsUpdate = true;
  }

  crearParticulas() {
    const geo = new THREE.PlaneGeometry(0.13, 0.17);
    const mat = new THREE.MeshStandardMaterial({ color: 0xf6f1e4, side: THREE.DoubleSide, roughness: 0.9 });
    this.matParticula = mat;
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      this.scene.add(m);
      this.particulas.push({ m, v: new THREE.Vector3(), r: new THREE.Vector3(), vida: 0 });
    }
  }

  hojas(x, y, h, n = 12) {
    let k = 0;
    for (const p of this.particulas) {
      if (p.vida > 0) continue;
      p.vida = 1.1 + Math.random() * 0.6;
      p.m.visible = true;
      p.m.position.set(x, h, -y);
      p.v.set((Math.random() - 0.5) * 5, 2 + Math.random() * 3.5, (Math.random() - 0.5) * 5);
      p.r.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      if (++k >= n) break;
    }
  }

  // ------------------------------------------------------------ partida
  iniciar(difClave, k = null) {
    this.dif = DIF[difClave];
    this.difClave = difClave;
    for (const e of this.enemigos) this.liberar(e);
    this.enemigos = [];
    for (const pr of this.proyectiles) this.scene.remove(pr.mesh);
    this.proyectiles = [];
    for (const p of this.pilas) { p.activa = true; p.reaparece = 0; }

    if (k === null || !(k >= 0 && k < this.largadas.length)) k = (Math.random() * this.largadas.length) | 0;
    const it = this.largadas[k];
    const esquina = this.m2.cercanoDeTipo(it.x + 0.01, it.y + 0.01, T.VEREDA, 16);
    const nombres = it.n.slice(0, 2).map((n) => abreviar(this.mapa.names[n]));
    // distancia de referencia para el puntaje: el recorrido por todos los edificios hasta el escudo
    this.largada = {
      esquina: nombres.join(' y '), distancia: largoRecorrido(this.objetivos.referencia, it.x, it.y),
      edificios: this.objetivos.total,
    };
    this.objetivos.reiniciar();
    const mi = new THREE.Matrix4();
    this.objetivos.lista.forEach((o, i) => this.balizas.setMatrixAt(i, mi.makeTranslation(o.cx, 0, -o.cy)));
    this.balizas.instanceMatrix.needsUpdate = true;
    this.balizas.visible = true;
    this.balizaEscudo.visible = false;
    this.tGuia = 0;
    this.tFalta = 0;
    // arrancar unos metros adelante de la esquina, por la vereda que más acerca al escudo,
    // para que el poste del cartel no tape al personaje
    let pos = esquina, rumbo = Math.atan2(-esquina.y, -esquina.x), mejor = Infinity;
    for (let a = 0; a < 24; a++) {
      const an = (a / 24) * PI * 2, cx = esquina.x + Math.cos(an) * 7.5, cy = esquina.y + Math.sin(an) * 7.5;
      let ok = this.m2.visible(esquina.x, esquina.y, cx, cy);
      for (const r of [0, 0.7]) for (const [ox, oy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (this.m2.tipo(cx + ox, cy + oy) !== T.VEREDA) ok = false;
      if (!ok) continue;
      const d = Math.hypot(cx, cy);
      if (d < mejor) { mejor = d; pos = { x: cx, y: cy }; rumbo = an; }
    }
    this.p = {
      x: pos.x, y: pos.y, h: this.m2.suelo(pos.x, pos.y), vh: 0, vx: 0, vy: 0, rumbo, enSuelo: true,
      caido: 0, aceq: -1, hVis: this.m2.suelo(pos.x, pos.y),
    };
    this.camYaw = rumbo;
    this.tiempo = 0;
    this.convertidos = 0;
    this.energia = 100;
    this.aguante = 100;
    this.agotado = false;
    this.libros = this.dif.libros;
    this.cdTiro = 0;
    this.sinContacto = 10;
    this.cdAgarron = 0;
    this.cdLatido = 0;
    this.cdSpawn = 0;
    this.tFlujo = 0;
    this.tPaso = 0;
    this.tFin = 0;
    this.sprintando = false;
    this.estado = 'cuenta';
    this.prota.mesh.visible = true;
    this.prota.lanzar = 0;
    this.m2.calcularFlujo(this.p.x, this.p.y);
    this.actualizarGuia();
    if (this.transeuntes) this.transeuntes.reiniciar(this.p);
    for (let i = 0; i < this.dif.inicial; i++) this.spawn(28, 75, true);
    this.ubicarCamara(1);
    this.actualizarMallas(0.016);
    return this.largada;
  }

  arrancar() { this.estado = 'jugando'; }

  terminar() {
    this.estado = 'inactivo';
    for (const e of this.enemigos) this.liberar(e);
    this.enemigos = [];
    for (const pr of this.proyectiles) this.scene.remove(pr.mesh);
    this.proyectiles = [];
    this.prota.mesh.visible = false;
    this.balizas.visible = false;
    this.balizaEscudo.visible = false;
    if (this.transeuntes) this.transeuntes.ocultar();
    for (const p of this.pilas) p.grupo.visible = false;
    for (const q of this.particulas) { q.vida = 0; q.m.visible = false; }
  }

  liberar(e) {
    e.pj.mesh.visible = false;
    if (e.pj.libro) e.pj.libro.visible = false;
    this.pool.push(e.pj);
  }

  obtener() {
    let pj = this.pool.pop();
    if (pj) {
      this.fabrica.normalizar(pj);
      if (pj.libro) pj.libro.visible = false;
      pj.mesh.visible = true;
      return pj;
    }
    pj = this.fabrica.perseguidor((Math.random() * 1000) | 0);
    this.scene.add(pj.mesh);
    return pj;
  }

  activos() { let n = 0; for (const e of this.enemigos) if (e.estado === 'persigue') n++; return n; }

  enPantalla(x, y) {
    const v = new THREE.Vector3(x, 1, -y);
    return this.frustum.containsPoint(v);
  }

  spawn(rmin, rmax, inicial = false) {
    const p = this.p;
    for (let k = 0; k < 30; k++) {
      const q = this.m2.puntoAleatorio(p.x, p.y, rmin, rmax, this.rand);
      if (!q) continue;
      if (Math.hypot(q.x, q.y) < 75) continue;
      const d = this.m2.direccionFlujo(q.x, q.y, this.tmpDir);
      if (!d) continue;
      if (!inicial && this.enPantalla(q.x, q.y) && this.m2.visible(p.x, p.y, q.x, q.y)) continue;
      if (inicial) {
        // al principio, no delante entre vos y la plaza
        const ax = -p.x, ay = -p.y, bx = q.x - p.x, by = q.y - p.y;
        if ((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) > 0.55) continue;
      }
      const pj = this.obtener();
      const e = {
        pj, x: q.x, y: q.y, h: this.m2.suelo(q.x, q.y), vx: 0, vy: 0, rumbo: Math.atan2(p.y - q.y, p.x - q.x),
        estado: 'persigue', velBase: this.dif.vel * (0.92 + Math.random() * 0.16), contacto: false,
        tAtasco: 0, ax: q.x, ay: q.y, giro: 0, tGru: Math.random() * 5,
      };
      this.enemigos.push(e);
      return e;
    }
    return null;
  }

  // ------------------------------------------------------------ bucle
  actualizar(dt, ent) {
    if (this.estado === 'inactivo') return;
    dt = Math.min(dt, 0.05);
    this.camara.updateMatrixWorld();
    this.pm.multiplyMatrices(this.camara.projectionMatrix, this.camara.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    const jugando = this.estado === 'jugando';
    if (jugando) {
      this.tiempo += dt;
      this.moverProta(dt, ent);
      const tocado = this.objetivos.tocar(this.p.x, this.p.y);
      if (tocado) this.alTocar(tocado);
      if (this.esc.tranvia) this.esc.tranvia.empujar(this.p);
      this.tFlujo -= dt;
      if (this.tFlujo <= 0) { this.m2.calcularFlujo(this.p.x, this.p.y); this.tFlujo = 0.3; }
      this.generar(dt);
      this.tiros(dt, ent);
    } else if (this.estado === 'ganado' || this.estado === 'perdido') {
      this.tFin += dt;
    }
    this.moverEnemigos(dt, jugando);
    if (this.transeuntes) this.transeuntes.actualizar(dt, this.p, this.frustum);
    if (this.esc.tranvia) for (const e of this.enemigos) this.esc.tranvia.empujar(e);
    this.moverProyectiles(dt);
    this.moverPilas(dt);
    this.moverParticulas(dt);
    this.tGuia -= dt;
    if (this.tGuia <= 0) { this.actualizarGuia(); this.tGuia = 0.2; }
    const pulso = 0.2 + 0.07 * Math.sin(this.tiempo * 3.2);
    this.balizas.material.opacity = pulso;
    this.balizaEscudo.material.opacity = pulso + 0.06;
    if (jugando) this.chequear(dt);
    this.ubicarCamara(dt, ent);
    this.actualizarMallas(dt);
    // tensión musical según perseguidores cerca
    let cerca = 0;
    for (const e of this.enemigos) if (e.estado === 'persigue' && Math.hypot(e.x - this.p.x, e.y - this.p.y) < 30) cerca++;
    this.sonido.tension += ((Math.min(1, cerca / 6 + (100 - this.energia) / 200)) - this.sonido.tension) * Math.min(1, dt * 1.5);
  }

  moverProta(dt, ent) {
    const p = this.p, m2 = this.m2;
    const fx = Math.cos(this.camYaw), fy = Math.sin(this.camYaw);
    const rx = Math.sin(this.camYaw), ry = -Math.cos(this.camYaw);
    let dx = fx * ent.my + rx * ent.mx, dy = fy * ent.my + ry * ent.mx;
    const mag = Math.min(1, Math.hypot(dx, dy));
    if (mag > 0.01) { const n = Math.hypot(dx, dy); dx /= n; dy /= n; }
    // aguante
    const quiereSprint = (ent.sprint || ent.joySprint) && mag > 0.1;
    if (this.agotado && this.aguante > 25) this.agotado = false;
    this.sprintando = quiereSprint && !this.agotado && this.aguante > 0 && p.caido <= 0;
    if (this.sprintando) {
      this.aguante -= 21 * dt;
      this.tSprint = 0;
      if (this.aguante <= 0) { this.aguante = 0; this.agotado = true; }
    } else {
      this.tSprint = (this.tSprint || 0) + dt;
      if (this.tSprint > 0.6) this.aguante = Math.min(100, this.aguante + 15 * dt);
    }
    const agarrado = this.sinContacto < 0.05;

    if (p.caido > 0) {
      // dentro de la acequia: lento y mojado
      p.caido -= dt;
      const v = 1.0;
      p.x += dx * mag * v * dt; p.y += dy * mag * v * dt;
      p.h += (-0.45 - p.h) * Math.min(1, dt * 12);
      if (mag > 0.1) p.rumbo = lerpAng(p.rumbo, Math.atan2(dy, dx), dt * 8);
      if (p.caido <= 0) this.salirAcequia(dx * mag, dy * mag);
      return;
    }

    const vmax = mag * (this.sprintando ? SPRINT : VEL) * (agarrado ? 0.72 : 1);
    const tvx = dx * vmax, tvy = dy * vmax;
    const a = (mag > 0.05 ? ACC : 38) * dt;
    const ddx = tvx - p.vx, ddy = tvy - p.vy, dd = Math.hypot(ddx, ddy);
    if (dd <= a) { p.vx = tvx; p.vy = tvy; } else { p.vx += (ddx / dd) * a; p.vy += (ddy / dd) * a; }
    const ox = p.x, oy = p.y;
    p.x += p.vx * dt; p.y += p.vy * dt;
    m2.resolver(p, 0.32, { pies: p.h });
    // velocidad real tras colisión
    if (dt > 0) { p.vx = (p.x - ox) / dt; p.vy = (p.y - oy) / dt; }
    const suelo = m2.suelo(p.x, p.y) + m2.alturaBajo(p.x, p.y);
    if (ent.saltar && p.enSuelo) { p.vh = SALTO; p.enSuelo = false; this.sonido.salto(); }
    p.vh -= GRAV * dt;
    p.h += p.vh * dt;
    if (p.h <= suelo) {
      if (!p.enSuelo && p.vh < -4) this.sonido.aterrizar();
      p.h = suelo; p.vh = 0; p.enSuelo = true;
    } else if (p.h - suelo > 0.25) p.enSuelo = false;
    else if (p.vh <= 0) { p.h = suelo; p.vh = 0; p.enSuelo = true; }
    const vel = Math.hypot(p.vx, p.vy);
    if (vel > 0.4) p.rumbo = lerpAng(p.rumbo, Math.atan2(p.vy, p.vx), dt * 12);
    // acequias
    if (p.enSuelo && p.h < 0.3) {
      const ia = m2.enAcequia(p.x, p.y, -0.1);
      if (ia >= 0) this.caer(ia);
    }
    // pasos
    if (p.enSuelo && vel > 1) {
      this.tPaso -= dt * vel;
      if (this.tPaso <= 0) { this.sonido.pisada(this.sprintando); this.tPaso = this.sprintando ? 1.9 : 1.5; }
    }
  }

  caer(ia) {
    const p = this.p;
    p.caido = 1.15;
    p.aceq = ia;
    p.vx *= 0.1; p.vy *= 0.1;
    this.sonido.chapuzon();
    this.ui.aviso('¡A la acequia!', 'malo');
    // centrar en el cauce
    const s = this.m2.aceq, o = ia * 4;
    const ax = s[o], ay = s[o + 1], bx = s[o + 2], by = s[o + 3];
    const L = Math.hypot(bx - ax, by - ay);
    const t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / (L * L)));
    p.x = ax + (bx - ax) * t; p.y = ay + (by - ay) * t;
    this.hojas(p.x, p.y, 0, 6);
  }

  salirAcequia(ix, iy) {
    const p = this.p, s = this.m2.aceq, o = p.aceq * 4;
    const ax = s[o], ay = s[o + 1], bx = s[o + 2], by = s[o + 3];
    const L = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / L, uy = (by - ay) / L;
    let nx = -uy, ny = ux;
    let lado = Math.sign(ix * nx + iy * ny);
    if (!lado) lado = this.m2.tipo(p.x + nx * 1.5, p.y + ny * 1.5) === T.VEREDA ? 1 : -1;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * ux + (p.y - ay) * uy) / L));
    p.x = ax + ux * t * L + nx * lado * 0.95;
    p.y = ay + uy * t * L + ny * lado * 0.95;
    p.h = this.m2.suelo(p.x, p.y);
    p.vh = 2.5; p.enSuelo = false; p.caido = 0;
  }

  tiros(dt, ent) {
    this.cdTiro -= dt;
    if (!ent.tirar || this.cdTiro > 0) return;
    this.cdTiro = 0.42;
    if (this.libros <= 0) {
      this.sonido.sinLibros();
      this.ui.aviso('¡Sin libros! Buscá una pila', 'malo');
      return;
    }
    this.libros--;
    const p = this.p;
    this.prota.lanzar = 0.35;
    this.sonido.tirar();
    // objetivo: el perseguidor más conveniente adelante
    const mirar = Math.hypot(p.vx, p.vy) > 0.5 ? p.rumbo : this.camYaw;
    let mejor = null, ms = Infinity;
    for (const e of this.enemigos) {
      if (e.estado !== 'persigue') continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > 32) continue;
      const ang = Math.abs(angDif(mirar, Math.atan2(dy, dx)));
      if (ang > 1.3 && d > 7) continue;
      if (!this.m2.visible(p.x, p.y, e.x, e.y)) continue;
      const sc = d * (1 + ang * 1.5);
      if (sc < ms) { ms = sc; mejor = e; }
    }
    const h0 = p.h + 1.55;
    const sx = p.x + Math.sin(mirar) * 0.25, sy = p.y - Math.cos(mirar) * 0.25;
    const vH = 21;
    let vx, vy, vh;
    if (mejor) {
      let tx = mejor.x, ty = mejor.y, t = 0;
      for (let k = 0; k < 3; k++) {
        t = Math.hypot(tx - sx, ty - sy) / vH;
        tx = mejor.x + mejor.vx * t; ty = mejor.y + mejor.vy * t;
      }
      const d = Math.max(0.5, Math.hypot(tx - sx, ty - sy));
      t = d / vH;
      vx = ((tx - sx) / d) * vH; vy = ((ty - sy) / d) * vH;
      vh = (mejor.h + 1.25 - h0) / t + 0.5 * 9.8 * t;
    } else {
      vx = Math.cos(mirar) * vH; vy = Math.sin(mirar) * vH; vh = 3.2;
    }
    const mesh = crearLibro(1.25);
    this.scene.add(mesh);
    this.proyectiles.push({ mesh, x: sx, y: sy, h: h0, vx, vy, vh, vida: 3, quieto: false, giro: (Math.random() - 0.5) * 30 });
  }

  convertir(e) {
    e.estado = 'zombie';
    e.vx *= 0.2; e.vy *= 0.2;
    e.contacto = false;
    e.giro = 1 + Math.random() * 3;
    e.rumbo += (Math.random() - 0.5) * 2;
    this.fabrica.zombificar(e.pj);
    e.pj.libro.visible = true;
    this.convertidos++;
    this.sonido.golpe();
    setTimeout(() => this.sonido.gruñido(0.9), 180);
    this.hojas(e.x, e.y, e.h + 1.3, 14);
    if (this.convertidos === 1 || this.convertidos % 5 === 0) this.ui.aviso(this.convertidos === 1 ? '¡Zombie leyendo!' : `¡${this.convertidos} convertidos!`, 'bueno');
    // límite de zombies: sacar el más lejano
    let zs = this.enemigos.filter((x) => x.estado === 'zombie');
    if (zs.length > 45) {
      zs.sort((a, b) => Math.hypot(b.x - this.p.x, b.y - this.p.y) - Math.hypot(a.x - this.p.x, a.y - this.p.y));
      const z = zs[0];
      this.liberar(z);
      this.enemigos.splice(this.enemigos.indexOf(z), 1);
    }
  }

  generar(dt) {
    this.cdSpawn -= dt;
    const objetivo = Math.min(this.dif.max, this.dif.inicial + Math.floor(this.tiempo / this.dif.intervalo));
    if (this.cdSpawn <= 0 && this.activos() < objetivo) {
      this.spawn(40, 100);
      this.cdSpawn = 0.6;
    }
  }

  moverEnemigos(dt, jugando) {
    const p = this.p, m2 = this.m2;
    const lista = this.enemigos;
    let contactos = 0;
    for (let i = 0; i < lista.length; i++) {
      const e = lista[i];
      if (e.estado === 'persigue') {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
        let ux = 0, uy = 0;
        if (!jugando) {
          // quietos al terminar (o rodeando si te agarraron)
          if (this.estado === 'perdido' && d > 1.3 && d < 25) { ux = dx / d; uy = dy / d; }
        } else if (d < 14 && m2.visible(e.x, e.y, p.x, p.y, true)) { ux = dx / d; uy = dy / d; }
        else {
          const f = m2.direccionFlujo(e.x, e.y, this.tmpDir);
          if (f) { ux = f.x; uy = f.y; } else if (d > 0.01) { ux = dx / d; uy = dy / d; }
        }
        // separación
        for (let j = 0; j < lista.length; j++) {
          if (j === i) continue;
          const o = lista[j];
          const sx = e.x - o.x, sy = e.y - o.y, sd = sx * sx + sy * sy;
          if (sd < 1.0 && sd > 1e-4) { const k = (1 - Math.sqrt(sd)) * 1.6 / Math.sqrt(sd); ux += sx * k; uy += sy * k; }
        }
        const un = Math.hypot(ux, uy);
        if (un > 1e-3) { ux /= un; uy /= un; }
        e.contacto = jugando && d < 0.95 && Math.abs(e.h - p.h) < 1.3 && p.caido <= 0;
        if (e.contacto || (jugando && d < 0.95 && p.caido > 0)) contactos++;
        let v = e.velBase * (d > 70 ? 1.35 : 1);
        if (e.contacto || (!jugando && d < 1.4) || (!jugando && this.estado !== 'perdido')) v = 0;
        const k = Math.min(1, dt * 7);
        e.vx += (ux * v - e.vx) * k; e.vy += (uy * v - e.vy) * k;
        e.x += e.vx * dt; e.y += e.vy * dt;
        m2.resolver(e, 0.3, { acequias: true });
        const mv = Math.hypot(e.vx, e.vy);
        if (e.contacto || d < 3) e.rumbo = lerpAng(e.rumbo, Math.atan2(dy, dx), dt * 10);
        else if (mv > 0.3) e.rumbo = lerpAng(e.rumbo, Math.atan2(e.vy, e.vx), dt * 8);
        // atascos y lejanía
        if (jugando) {
          e.tAtasco += dt;
          if (e.tAtasco > 3) {
            if (Math.hypot(e.x - e.ax, e.y - e.ay) < 1.5 && d > 6) this.reubicar(e);
            e.tAtasco = 0; e.ax = e.x; e.ay = e.y;
          }
          if (d > 170) this.reubicar(e);
        }
      } else if (e.estado === 'zombie') {
        e.giro -= dt;
        if (e.giro <= 0) { e.rumbo += (Math.random() - 0.5) * 2.2; e.giro = 2 + Math.random() * 4; }
        const v = 0.65;
        e.vx += (Math.cos(e.rumbo) * v - e.vx) * Math.min(1, dt * 3);
        e.vy += (Math.sin(e.rumbo) * v - e.vy) * Math.min(1, dt * 3);
        const ox = e.x, oy = e.y;
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (m2.resolver(e, 0.3, { acequias: true })) { e.rumbo += PI * (0.6 + Math.random() * 0.8); e.x = ox; e.y = oy; }
        e.tGru -= dt;
        if (e.tGru <= 0) {
          e.tGru = 4 + Math.random() * 8;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < 28) this.sonido.gruñido(0.5 * (1 - d / 28), 1);
        }
      }
      e.h += (m2.suelo(e.x, e.y) - e.h) * Math.min(1, dt * 14);
    }
    // energía
    if (jugando) {
      if (contactos > 0) {
        this.sinContacto = 0;
        this.energia -= this.dif.drenaje * Math.min(3, contactos) * dt;
        this.cdAgarron -= dt;
        if (this.cdAgarron <= 0) { this.sonido.agarron(); this.cdAgarron = 0.55; this.ui.golpe(); }
      } else {
        this.sinContacto += dt;
        if (this.sinContacto > 2.5) this.energia = Math.min(100, this.energia + this.dif.regen * dt);
      }
      if (this.energia < 30) {
        this.cdLatido -= dt;
        if (this.cdLatido <= 0) { this.sonido.latido(); this.cdLatido = 0.9; }
      }
    }
  }

  reubicar(e) {
    const p = this.p;
    for (let k = 0; k < 20; k++) {
      const q = this.m2.puntoAleatorio(p.x, p.y, 45, 95, this.rand);
      if (!q || Math.hypot(q.x, q.y) < 75) continue;
      if (!this.m2.direccionFlujo(q.x, q.y, this.tmpDir)) continue;
      if (this.enPantalla(q.x, q.y) && this.m2.visible(p.x, p.y, q.x, q.y)) continue;
      e.x = q.x; e.y = q.y; e.ax = q.x; e.ay = q.y; e.vx = 0; e.vy = 0; e.h = this.m2.suelo(q.x, q.y);
      return;
    }
  }

  moverProyectiles(dt) {
    const m2 = this.m2;
    for (let i = this.proyectiles.length - 1; i >= 0; i--) {
      const b = this.proyectiles[i];
      b.vida -= dt;
      if (!b.quieto) {
        b.vh -= 9.8 * dt;
        const ox = b.x, oy = b.y;
        b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt;
        b.mesh.rotation.x += b.giro * dt; b.mesh.rotation.y += b.giro * 0.7 * dt;
        // impacto con perseguidores
        for (const e of this.enemigos) {
          if (e.estado !== 'persigue') continue;
          const dh = b.h - e.h;
          if (dh < 0.3 || dh > 2.0) continue;
          if (Math.hypot(e.x - b.x, e.y - b.y) < 0.62) { this.convertir(e); b.vida = 0; break; }
        }
        if (b.vida <= 0) { this.scene.remove(b.mesh); this.proyectiles.splice(i, 1); continue; }
        const pos = { x: b.x, y: b.y };
        if (m2.resolver(pos, 0.1, { troncos: false, pies: b.h }) && b.h < 30) { b.x = ox; b.y = oy; b.vx *= -0.2; b.vy *= -0.2; }
        const s = m2.suelo(b.x, b.y);
        if (b.h <= s + 0.02) { b.h = s + 0.02; b.quieto = true; b.vida = Math.min(b.vida, 2.5); b.mesh.rotation.set(-PI / 2, 0, Math.random() * 6); }
      }
      if (b.vida <= 0) { this.scene.remove(b.mesh); this.proyectiles.splice(i, 1); continue; }
      b.mesh.position.set(b.x, b.h, -b.y);
    }
  }

  moverPilas(dt) {
    const p = this.p;
    const t = performance.now() / 1000;
    const lejos = this.esc.calidad.lejos * 0.85;
    for (const pi of this.pilas) {
      if (!pi.activa) {
        pi.reaparece -= dt;
        if (pi.reaparece <= 0) pi.activa = true;
        pi.grupo.visible = false;
        continue;
      }
      pi.grupo.visible = Math.hypot(pi.x - this.camara.position.x, pi.y + this.camara.position.z) < lejos;
      if (!pi.grupo.visible) continue;
      pi.flota.rotation.y = t * 2;
      pi.flota.position.y = 1.35 + Math.sin(t * 3) * 0.12;
      if (this.estado === 'jugando' && p && Math.hypot(pi.x - p.x, pi.y - p.y) < 1.7 && p.h < 1.2) {
        if (this.libros >= this.dif.maxLibros) continue;
        const antes = this.libros;
        this.libros = Math.min(this.dif.maxLibros, this.libros + this.dif.recarga);
        pi.activa = false; pi.grupo.visible = false; pi.reaparece = 30;
        this.sonido.recarga();
        this.ui.aviso(`+${this.libros - antes} libros`, 'bueno');
      }
    }
  }

  moverParticulas(dt) {
    for (const q of this.particulas) {
      if (q.vida <= 0) continue;
      q.vida -= dt;
      q.v.y -= 6 * dt;
      q.v.multiplyScalar(1 - dt * 1.5);
      q.m.position.addScaledVector(q.v, dt);
      q.m.rotation.x += q.r.x * dt; q.m.rotation.y += q.r.y * dt;
      if (q.vida <= 0 || q.m.position.y < 0) { q.vida = 0; q.m.visible = false; }
    }
  }

  alTocar(o) {
    const ob = this.objetivos;
    this.ocultarBaliza(o);
    // cada edificio da un respiro: la partida es larga y los de traje no aflojan
    this.energia = Math.min(100, this.energia + 20);
    this.sonido.toque(ob.completos);
    if (ob.completos) {
      this.ui.aviso('¡Tocaste todos! Ahora al escudo', 'bueno');
      this.balizaEscudo.visible = true;
    } else {
      this.ui.aviso(`${o.nombre} · ${ob.tocados}/${ob.total}`, 'bueno');
    }
    this.tGuia = 0;
  }

  // a dónde apunta la flecha: el edificio sin tocar más cercano o, si ya están todos, el escudo
  actualizarGuia() {
    const g = this.guia, p = this.p;
    const pr = this.objetivos.proximo(p.x, p.y);
    if (pr) { g.x = pr.x; g.y = pr.y; g.d = pr.d; g.nombre = pr.o.nombre; g.escudo = false; g.o = pr.o; }
    else { g.x = 0; g.y = 0; g.d = Math.max(0, Math.hypot(p.x, p.y) - 6); g.nombre = 'Escudo de la Plaza Independencia'; g.escudo = true; g.o = null; }
  }

  chequear(dt) {
    const p = this.p;
    this.tFalta -= dt;
    if (Math.hypot(p.x, p.y) < RADIO_META && !this.objetivos.completos) {
      if (this.tFalta <= 0) {
        const n = this.objetivos.total - this.objetivos.tocados;
        this.ui.aviso(n === 1 ? 'Te falta 1 edificio' : `Te faltan ${n} edificios`, 'malo');
        this.tFalta = 4;
      }
    } else if (Math.hypot(p.x, p.y) < RADIO_META) {
      this.estado = 'ganado';
      this.tFin = 0;
      this.sonido.victoria();
      this.ui.fin(true, this.resumen());
      return;
    }
    if (this.energia <= 0) {
      this.energia = 0;
      this.estado = 'perdido';
      this.tFin = 0;
      this.sonido.derrota();
      this.ui.fin(false, this.resumen());
    }
  }

  resumen() {
    const t = this.tiempo;
    return {
      ganado: this.estado === 'ganado', tiempo: t, convertidos: this.convertidos, dif: this.difClave,
      distancia: this.largada.distancia, puntaje: this.estado === 'ganado' ? calcularPuntaje(this.largada.distancia, t, this.convertidos) : 0,
      restante: Math.round(Math.hypot(this.p.x, this.p.y)),
      tocados: this.objetivos.tocados, edificios: this.objetivos.total,
    };
  }

  // ------------------------------------------------------------ cámara y mallas
  ubicarCamara(dt, ent = {}) {
    const p = this.p;
    const vel = Math.hypot(p.vx, p.vy);
    const fin = this.estado === 'ganado' || this.estado === 'perdido';
    let objetivo = this.camYaw;
    if (fin) objetivo = this.camYaw + dt * 0.35;
    else if (vel > 0.6 && p.caido <= 0) {
      const dif = Math.abs(angDif(this.camYaw, p.rumbo));
      const rate = dif < 2.1 ? 2.6 : 0.5;
      objetivo = lerpAng(this.camYaw, p.rumbo, rate * dt);
    }
    this.camYaw = objetivo;
    const yaw = ent.atras ? this.camYaw + PI : this.camYaw;
    const fx = Math.cos(yaw), fy = Math.sin(yaw);
    const dist = fin ? 7.5 : 5.0 + (this.sprintando ? 0.9 : 0);
    const alto = fin ? 3.2 : 2.25;
    let cx = p.x - fx * dist, cy = p.y - fy * dist;
    const frac = this.m2.recorte(p.x, p.y, cx, cy);
    if (frac < 1) {
      const dd = Math.max(1.0, frac * dist - 0.45);
      cx = p.x - fx * dd; cy = p.y - fy * dd;
    }
    const hv = p.hVis ?? p.h;
    const objPos = new THREE.Vector3(cx, Math.max(hv, 0) + alto, -cy);
    const objMira = new THREE.Vector3(p.x + fx * 2.6, Math.max(hv, 0) + 1.35, -(p.y + fy * 2.6));
    if (dt >= 1) { this.camPos.copy(objPos); this.camMira.copy(objMira); }
    else {
      this.camPos.lerp(objPos, Math.min(1, dt * 10));
      this.camMira.lerp(objMira, Math.min(1, dt * 12));
    }
    this.camara.position.copy(this.camPos);
    this.camara.lookAt(this.camMira);
  }

  actualizarMallas(dt) {
    const p = this.p;
    if (!p) return;
    p.hVis = (p.hVis ?? p.h) + (p.h - (p.hVis ?? p.h)) * Math.min(1, dt * (p.enSuelo ? 16 : 60));
    const pm = this.prota.mesh;
    pm.position.set(p.x, p.hVis, -p.y);
    pm.rotation.y = rotY(Math.cos(p.rumbo), Math.sin(p.rumbo));
    const vel = Math.hypot(p.vx, p.vy);
    this.prota.animar({
      dt, vel: p.caido > 0 ? 0.6 : vel, aire: !p.enSuelo && p.h > 0.5 + this.m2.suelo(p.x, p.y), caido: p.caido > 0,
      festejo: this.estado === 'ganado', rendido: this.estado === 'perdido',
    });
    for (const e of this.enemigos) {
      const m = e.pj.mesh;
      m.position.set(e.x, e.h, -e.y);
      m.rotation.y = rotY(Math.cos(e.rumbo), Math.sin(e.rumbo));
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      m.visible = d < this.esc.calidad.lejos * 0.8;
      if (!m.visible) continue;
      e.pj.animar({ dt, vel: Math.hypot(e.vx, e.vy), zombie: e.estado === 'zombie', agarrar: e.estado === 'persigue' && d < 2.4, lejos: d > 30 });
    }
  }

  // info para HUD/minimapa
  info() {
    return {
      energia: this.energia, aguante: this.aguante, agotado: this.agotado, libros: this.libros, maxLibros: this.dif.maxLibros,
      tiempo: this.tiempo, convertidos: this.convertidos, p: this.p, camYaw: this.camYaw,
      guia: this.guia, tocados: this.objetivos.tocados, edificios: this.objetivos.total,
    };
  }
}
