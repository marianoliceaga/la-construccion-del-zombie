import './style.css';
import * as THREE from 'three';
import { Mundo2D } from './colision.js';
import { Escenario } from './mundo.js';
import { Fabrica } from './personajes.js';
import { cargarReales } from './personajesReales.js';
import { cargarTranseuntes, Transeuntes } from './transeuntes.js';
import { Sonido } from './audio.js';
import { Entrada } from './entrada.js';
import { Juego, DIF } from './juego.js';
import { abreviar } from './texturas.js';
import { Post } from './post.js';
import { diag, diagEstado, diagActivo } from './diag.js';

const $ = (id) => document.getElementById(id);
const esperarCuadro = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const fmtTiempo = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------------ calidad
const tactil = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && 'ontouchstart' in window);
if (tactil) document.body.classList.add('es-tactil');
const PRESETS = {
  alta: { nivel: 'alta', lejos: 480, sombras: 4096, sombraArboles: true, ratio: 1.5, aa: true, post: 'alta', detalle: 2 },
  media: { nivel: 'media', lejos: 340, sombras: 2048, sombraArboles: true, ratio: 1.25, aa: true, post: 'media', detalle: 1 },
  baja: { nivel: 'baja', lejos: 230, sombras: 1024, sombraArboles: false, ratio: 1, aa: false, post: 'baja', detalle: 0 },
};
const eleccion = localStorage.getItem('lcdz-calidad') || 'auto';
function calidadAuto() {
  const nucleos = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (tactil) return nucleos >= 8 && mem >= 6 ? 'media' : 'baja';
  return nucleos >= 4 ? 'alta' : 'media';
}
const nivel = eleccion === 'auto' ? calidadAuto() : eleccion;
const Q = { ...PRESETS[nivel], movil: tactil };
$('sel-calidad').value = eleccion;
$('sel-calidad').addEventListener('change', (e) => {
  localStorage.setItem('lcdz-calidad', e.target.value);
  location.reload();
});

// ------------------------------------------------------------------ pantallas
const pantalla = $('pantalla');
let actual = 'p-carga';
let previo = 'p-menu';
function mostrar(id, transparente = false) {
  for (const p of pantalla.querySelectorAll('.panel')) p.hidden = p.id !== id;
  if (id !== actual && id === 'p-ranking') previo = actual;
  actual = id;
  pantalla.hidden = !id;
  pantalla.classList.toggle('transparente', transparente);
}

function barraCarga(f) { $('b-carga').style.width = `${Math.round(f * 100)}%`; }

async function cargarMapa() {
  const r = await fetch('/mapa.json');
  if (!r.ok) throw new Error('No se pudo bajar el mapa');
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !r.body.getReader) return r.json();
  const lector = r.body.getReader();
  const partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    partes.push(value);
    n += value.length;
    const est = total > n ? total : 960000;
    barraCarga(0.05 + 0.5 * Math.min(1, n / est));
  }
  const buf = new Uint8Array(n);
  let o = 0;
  for (const p of partes) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

// ------------------------------------------------------------------ arranque
let renderer, post, camara, esc, m2, mapa, juego, sonido, entrada, minimapa;
const reloj = { t: performance.now(), start() { this.t = performance.now(); }, getDelta() { const n = performance.now(), d = (n - this.t) / 1000; this.t = n; return d; } };

async function arrancar() {
  barraCarga(0.02);
  await Promise.all([
    document.fonts.load('400 40px Anton'),
    document.fonts.load('700 16px Inter'),
  ]).catch(() => {});
  // avatares realistas en paralelo con el mapa; si fallan, quedan los personajes simples
  const simples = new URLSearchParams(location.search).get('personajes') === 'simples';
  const promReales = simples ? Promise.resolve(null)
    : cargarReales(null, Q.nivel !== 'alta').catch((e) => { console.warn('Personajes realistas no disponibles:', e); return null; });
  mapa = await cargarMapa();
  barraCarga(0.58);
  await esperarCuadro();

  renderer = new THREE.WebGLRenderer({ canvas: $('escena'), antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.ratio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.shadowMap.enabled = Q.sombras > 0;
  // en celulares el mapa de sombras se recalcula un cuadro sí y uno no (la mitad de llamadas de sombra)
  if (Q.movil) renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  camara = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.25, 12000);

  m2 = new Mundo2D(mapa);
  barraCarga(0.66);
  await esperarCuadro();
  esc = new Escenario(renderer, mapa, m2, { nivel: Q.nivel, lejos: Q.lejos, sombras: Q.sombras, sombraArboles: Q.sombraArboles, detalle: Q.detalle });
  post = new Post(renderer, esc.scene, camara, Q);
  post.ocultarEnAO(...esc.sinAO);
  barraCarga(0.86);
  await esperarCuadro();
  if (diagActivo) {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    diagEstado('GPU', `${ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)} · calidad ${Q.nivel}${Q.movil ? ' (táctil)' : ''}`);
  }
  // si los avatares realistas no llegan a dibujarse en este navegador, quedan los personajes simples
  let reales = await promReales;
  if (reales) {
    const ok = seVe(renderer, esc.scene, reales.protagonista(false).mesh);
    if (!ok) { console.warn('Los personajes realistas no se dibujan en este navegador: se usan los simples'); reales = null; }
  }
  const fabrica = new Fabrica(Q.sombras > 0, reales);
  if (diagActivo) diagEstado('personajes', reales ? 'realistas (prueba de dibujo bien)' : `simples · prueba de dibujo: ${seVe(renderer, esc.scene, fabrica.protagonista().mesh) ? 'bien' : 'FALLA'}`);
  sonido = new Sonido();
  entrada = new Entrada();
  juego = new Juego({ esc, m2, mapa, camara, fabrica, sonido, ui: UI });
  post.ocultarEnAO(juego.balizas, juego.balizaEscudo);
  minimapa = new Minimapa(mapa, $('minimapa'));
  if (import.meta.env.DEV) window.__lcdz = { juego, esc, m2, camara, renderer, entrada, post };
  barraCarga(0.94);
  await esperarCuadro();

  // precalentar shaders de personajes
  const p1 = fabrica.perseguidor(0), p2 = fabrica.perseguidor(1);
  fabrica.zombificar(p2);
  p1.mesh.position.set(3, 0.2, -6); p2.mesh.position.set(-3, 0.2, -6);
  esc.scene.add(p1.mesh, p2.mesh);
  juego.prota.mesh.visible = true;
  juego.prota.mesh.position.set(0, 0.2, -8);
  ubicarCamaraMenu(0);
  renderer.compile(esc.scene, camara);
  renderer.shadowMap.needsUpdate = true;
  post.render(0);
  esc.scene.remove(p1.mesh, p2.mesh);
  juego.prota.mesh.visible = false;
  if (diagActivo) {
    const rotos = renderer.info.programs.filter((pr) => pr.diagnostics && !pr.diagnostics.runnable);
    diagEstado('shaders', `${renderer.info.programs.length} programas, ${rotos.length} con error`);
    for (const pr of rotos) {
      const d = pr.diagnostics;
      diag('SHADER', pr.name, d.programLog, d.vertexShader.log, d.fragmentShader.log);
    }
    setInterval(() => {
      const c = sonido.ctx;
      diagEstado('audio', `${c ? c.state + ' ' + c.sampleRate + ' Hz' : 'sin contexto'} · sesión ${navigator.audioSession ? navigator.audioSession.type : 'no disponible'} · sonido ${sonido.activo ? 'sí' : 'no'} · música ${sonido.modo}`);
      const m = juego.prota.mesh;
      diagEstado('protagonista', `visible ${m.visible} · en escena ${!!m.parent} · pos ${m.position.toArray().map((v) => v.toFixed(1)).join(', ')} · cuadros ${renderer.info.render.frame}`);
    }, 1000);
  }
  barraCarga(1);

  conectarUI();
  ajustar();
  mostrar('p-menu');
  reloj.start();
  renderer.setAnimationLoop(bucle);

  // transeúntes: se bajan después de abrir el menú, sin demorar la carga (?transeuntes=no los apaga)
  if (reales && new URLSearchParams(location.search).get('transeuntes') !== 'no') {
    cargarTranseuntes(reales).then((datos) => {
      const t = new Transeuntes({ scene: esc.scene, m2, datos, nivel: Q.nivel, sombras: Q.sombras > 0 && Q.nivel !== 'baja' });
      juego.transeuntes = t;
      if (juego.estado !== 'inactivo') t.reiniciar(juego.p);
      if (diagActivo) diagEstado('transeúntes', `${t.gente.length} personas`);
    }).catch((e) => console.warn('Transeúntes no disponibles:', e));
  }
}

// ------------------------------------------------------------------ prueba de dibujo
// Dibuja un personaje solo, dentro de la escena real (mismas luces y entorno, así compila el mismo shader
// que en el juego) pero en una capa propia, en un cuadro chico con fondo transparente, y cuenta los píxeles
// que tapa. Detecta navegadores donde el shader, la textura o el esqueleto fallan sin dar error.
const CAPA_PRUEBA = 7;
function seVe(renderer, escena, obj) {
  obj.position.set(0, 0, 0);
  obj.traverse((o) => o.layers.set(CAPA_PRUEBA));
  escena.add(obj);
  obj.updateMatrixWorld(true);
  const luces = [];
  escena.traverse((o) => { if (o.isLight && !o.layers.isEnabled(CAPA_PRUEBA)) { o.layers.enable(CAPA_PRUEBA); luces.push(o); } });
  const fondo = escena.background;
  escena.background = null;
  const cam = new THREE.PerspectiveCamera(30, 0.5, 0.1, 20);
  cam.layers.set(CAPA_PRUEBA);
  cam.position.set(0, 0.9, 4.5);
  cam.lookAt(0, 0.9, 0);
  const W = 16, H = 32;
  const rt = new THREE.WebGLRenderTarget(W, H);
  const previo = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alfa = renderer.getClearAlpha();
  const auto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(escena, cam);
  const px = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  renderer.setRenderTarget(previo);
  renderer.setClearColor(color, alfa);
  renderer.shadowMap.autoUpdate = auto;
  escena.background = fondo;
  for (const l of luces) l.layers.disable(CAPA_PRUEBA);
  escena.remove(obj);
  rt.dispose();
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 0) n++;
  diag('prueba de dibujo:', n, 'píxeles de', W * H);
  return n >= 12;
}

// ------------------------------------------------------------------ cámara de menú
let tMenu = 0;
function ubicarCamaraMenu(dt) {
  tMenu += dt;
  const a = 3.6 + tMenu * 0.045;
  camara.position.set(Math.cos(a) * 62, 21 + Math.sin(tMenu * 0.2) * 3, Math.sin(a) * 62);
  camara.lookAt(0, 5, 0);
  esc.seguirSombra(0, 0);
}

// ------------------------------------------------------------------ resolución dinámica
// En modo automático, si la GPU no llega, primero se apagan los efectos más caros
// (oclusión ambiental, después bloom) y recién después se baja la resolución.
let acum = 0, cuadros = 0, ventanas = 0, ratio = Math.min(devicePixelRatio, Q.ratio);
function resolucionDinamica(dt) {
  if (eleccion !== 'auto') return;
  acum += dt; cuadros++;
  if (acum < 2.5) return;
  const ms = (acum / cuadros) * 1000;
  acum = 0; cuadros = 0;
  if (++ventanas <= 2) return; // ignora los primeros segundos (compilación de shaders)
  const max = Math.min(devicePixelRatio, Q.ratio);
  let nuevo = ratio;
  if (ms > 40 && post.degradar()) return;
  if (ms > 26 && ratio <= Math.min(max, 1) && post.degradar()) return;
  if (ms > 26) nuevo = Math.max(0.6, ratio - 0.2);
  else if (ms < 14 && ratio < max) nuevo = Math.min(max, ratio + 0.1);
  if (Math.abs(nuevo - ratio) > 0.01) {
    ratio = nuevo;
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    post.ajustar();
  }
}

// ------------------------------------------------------------------ bucle
let pausado = false;
let tHud = 0;
// En celulares con pantalla de 90/120 Hz se dibuja a 60 cuadros por segundo como máximo:
// menos calor y batería, y el celular no baja la frecuencia del procesador a mitad de la partida
const INTERVALO = 1000 / 60;
let siguiente = 0, nCuadro = 0;
function bucle(t) {
  if (Q.movil && t) {
    if (t < siguiente - 1) return;
    siguiente = Math.max(siguiente + INTERVALO, t);
  }
  if (Q.movil && renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = (nCuadro++ & 1) === 0;
  const dt = Math.min(0.1, reloj.getDelta());
  if (juego.estado === 'inactivo') {
    ubicarCamaraMenu(dt);
  } else if (!pausado) {
    const ent = entrada.leer();
    juego.actualizar(dt, ent);
    const p = juego.p;
    esc.seguirSombra(p.x, -p.y);
    tHud -= dt;
    actualizarHud(tHud <= 0);
    if (tHud <= 0) tHud = 0.25;
    minimapa.dibujar(juego);
  }
  esc.actualizar(dt, camara);
  post.render(dt);
  resolucionDinamica(dt);
}

// ------------------------------------------------------------------ HUD
const hud = {
  energia: $('b-energia'), aguante: $('b-aguante'), calle: $('h-calle'), flecha: $('h-flecha'), dist: $('h-dist'),
  tiempo: $('h-tiempo'), conv: $('h-conv'), libros: $('h-libros'), cajaLibros: $('h-libros').parentElement,
  meta: $('h-meta'), edif: $('h-edif'), cajaMeta: $('h-meta').parentElement,
};
let ultimaMeta = '';
let ultimaCalle = '';
function actualizarHud(lento) {
  const i = juego.info();
  hud.energia.style.width = `${i.energia}%`;
  hud.energia.style.backgroundPosition = `${-(100 - i.energia) * 1.2}px 0`;
  hud.aguante.style.width = `${i.aguante}%`;
  hud.aguante.style.opacity = i.agotado ? 0.45 : 1;
  const g = i.guia;
  const a = Math.atan2(g.y - i.p.y, g.x - i.p.x) - i.camYaw;
  hud.flecha.style.transform = `rotate(${-a}rad)`;
  if (!lento) return;
  hud.dist.textContent = `${Math.round(g.d)} m`;
  const meta = g.escudo ? 'Volvé al escudo' : `Tocá: ${g.nombre}`;
  if (meta + i.tocados !== ultimaMeta) {
    hud.meta.textContent = meta;
    hud.edif.textContent = `${i.tocados}/${i.edificios}`;
    hud.cajaMeta.classList.toggle('escudo', g.escudo);
    ultimaMeta = meta + i.tocados;
  }
  hud.tiempo.textContent = fmtTiempo(i.tiempo);
  hud.conv.textContent = i.convertidos;
  hud.libros.textContent = `${i.libros}/${i.maxLibros}`;
  hud.cajaLibros.classList.toggle('vacio', i.libros === 0);
  const c = m2.calleCercana(i.p.x, i.p.y);
  let txt = Math.hypot(i.p.x, i.p.y) < 140 ? 'Plaza Independencia' : c.calle ? abreviar(c.calle) + (c.cruce ? ` y ${abreviar(c.cruce)}` : '') : '';
  if (txt !== ultimaCalle) { hud.calle.textContent = txt; ultimaCalle = txt; }
}

const UI = {
  aviso(texto, clase = '') {
    const caja = $('avisos');
    while (caja.children.length > 2) caja.firstChild.remove();
    const d = document.createElement('div');
    d.className = `aviso ${clase}`;
    d.textContent = texto;
    caja.appendChild(d);
    setTimeout(() => d.remove(), 1500);
  },
  golpe() {
    const h = $('hud');
    h.classList.add('golpe');
    clearTimeout(UI._g);
    UI._g = setTimeout(() => h.classList.remove('golpe'), 260);
    if (navigator.vibrate && tactil) navigator.vibrate(40);
  },
  fin(ganado, r) {
    sonido.musica(null);
    setTimeout(() => pantallaFin(ganado, r), ganado ? 2200 : 1800);
  },
};

// ------------------------------------------------------------------ minimapa
class Minimapa {
  constructor(mapa, canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const [x0, y0, x1, y1] = mapa.play;
    this.M = 1.5; // metros por píxel del mapa pre-dibujado
    this.X0 = x0 - 60; this.Y1 = y1 + 60;
    const w = Math.ceil((x1 - x0 + 120) / this.M), h = Math.ceil((y1 - y0 + 120) / this.M);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#1d1418'; g.fillRect(0, 0, w, h);
    const tx = (x) => (x - this.X0) / this.M, ty = (y) => (this.Y1 - y) / this.M;
    const camino = (poly) => {
      const anillo = (a) => {
        for (let i = 0; i < a.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, tx(a[i]), ty(a[i + 1]));
        g.closePath();
      };
      anillo(poly.o);
      for (const h of poly.h || []) anillo(h);
    };
    const pintar = (lista, color) => {
      g.fillStyle = color;
      for (const p of lista) { g.beginPath(); camino(p); g.fill('evenodd'); }
    };
    pintar(mapa.asphalt, '#4a4045');
    pintar(mapa.ped, '#8b7b70');
    for (const b of mapa.blocks) pintar(b.side, '#7d6f68');
    for (const p of mapa.plazas) pintar(p.side, '#7d6f68');
    pintar(mapa.grass, '#4f7a3f');
    pintar(mapa.water, '#3f7fa8');
    g.fillStyle = '#3a2c33';
    for (const l of mapa.lots) {
      if (!l.f) continue;
      const a = l.p;
      g.beginPath();
      for (let i = 0; i < a.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, tx(a[i]), ty(a[i + 1]));
      g.closePath();
      g.fill();
    }
    for (const lm of mapa.landmarks) {
      g.fillStyle = '#5a3d46';
      const a = lm.p;
      g.beginPath();
      for (let i = 0; i < a.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, tx(a[i]), ty(a[i + 1]));
      g.closePath(); g.fill();
    }
    this.fondo = c;
    this.tx = tx; this.ty = ty;
    this.escala = 0.8; // píxeles del minimapa por metro
  }

  dibujar(juego) {
    const ctx = this.ctx, W = this.canvas.width, Hh = this.canvas.height;
    const p = juego.p, yaw = juego.camYaw;
    ctx.save();
    ctx.clearRect(0, 0, W, Hh);
    ctx.beginPath(); ctx.arc(W / 2, Hh / 2, W / 2, 0, Math.PI * 2); ctx.clip();
    ctx.translate(W / 2, Hh / 2);
    ctx.rotate(yaw - Math.PI / 2);
    const k = this.escala * this.M;
    ctx.scale(k, k);
    ctx.drawImage(this.fondo, -this.tx(p.x), -this.ty(p.y));
    ctx.restore();
    // a coordenadas del minimapa
    const c = Math.cos(yaw - Math.PI / 2), s = Math.sin(yaw - Math.PI / 2);
    const aPant = (x, y) => {
      const dx = (x - p.x) * this.escala, dy = -(y - p.y) * this.escala;
      return [W / 2 + dx * c - dy * s, Hh / 2 + dx * s + dy * c];
    };
    const R = W / 2 - 6;
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, Hh / 2, W / 2, 0, Math.PI * 2); ctx.clip();
    for (const pi of juego.pilas) {
      if (!pi.activa) continue;
      const [x, y] = aPant(pi.x, pi.y);
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
    }
    for (const e of juego.enemigos) {
      const [x, y] = aPant(e.x, e.y);
      if (Math.hypot(x - W / 2, y - Hh / 2) > R) continue;
      ctx.fillStyle = e.estado === 'zombie' ? '#7fe39a' : '#ff4a4a';
      ctx.beginPath(); ctx.arc(x, y, e.estado === 'zombie' ? 2.6 : 3.6, 0, Math.PI * 2); ctx.fill();
    }
    const alBorde = (x, y) => {
      const d = Math.hypot(x - W / 2, y - Hh / 2);
      return d > R ? [W / 2 + ((x - W / 2) / d) * R, Hh / 2 + ((y - Hh / 2) / d) * R] : [x, y];
    };
    // edificios por tocar: los que están en el mapa y, en el borde, el que marca la flecha
    const g = juego.guia;
    ctx.strokeStyle = '#2a1420'; ctx.lineWidth = 1.5;
    for (const o of juego.objetivos.lista) {
      if (o.tocado) continue;
      let [x, y] = aPant(o.cx, o.cy);
      const fuera = Math.hypot(x - W / 2, y - Hh / 2) > R;
      if (fuera && o !== g.o) continue;
      [x, y] = alBorde(x, y);
      const t = o === g.o ? 6 : 4.5;
      ctx.fillStyle = o === g.o ? '#ffb347' : '#e8a24a';
      ctx.beginPath(); ctx.moveTo(x, y - t); ctx.lineTo(x + t, y); ctx.lineTo(x, y + t); ctx.lineTo(x - t, y); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    // escudo: apagado hasta que se tocan todos los edificios
    const [mx, my] = alBorde(...aPant(0, 0));
    const listo = juego.objetivos.completos;
    if (listo || Math.hypot(mx - W / 2, my - Hh / 2) < R - 0.5) {
      ctx.fillStyle = listo ? '#7ec8ff' : '#5d6b78'; ctx.strokeStyle = listo ? '#fff' : '#9aa6b0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx, my, listo ? 6.5 : 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    // jugador
    ctx.save();
    ctx.translate(W / 2, Hh / 2);
    ctx.rotate(yaw - p.rumbo);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2a1420'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ partida
let difElegida = 'normal';
let sesion = null; // {id, k} del servidor
let ultimo = null;

async function pedirPartida(dif) {
  try {
    const r = await fetch('/api/partida', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dif }) });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.id === 'string' && Number.isInteger(j.k) ? j : null;
  } catch { return null; }
}

let cuentaTimer = null;
async function empezar(dif) {
  difElegida = dif;
  sonido.iniciar();
  if (tactil) {
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch {}
    try { await screen.orientation?.lock?.('landscape'); } catch {}
  }
  mostrar('p-intro', true);
  $('intro-esquina').textContent = '…';
  $('intro-dist').textContent = '';
  $('intro-cuenta').textContent = '';
  sesion = await Promise.race([pedirPartida(dif), new Promise((r) => setTimeout(() => r(null), 3500))]);
  const l = juego.iniciar(dif, sesion ? sesion.k : null);
  pausado = false;
  entrada.reiniciar();
  entrada.habilitado = true;
  $('intro-esquina').textContent = l.esquina;
  $('intro-dist').textContent = `Tocá los ${l.edificios} edificios emblemáticos y después llegá al escudo. Dificultad: ${DIF[dif].nombre}.`;
  $('hud').hidden = false;
  $('tactil').hidden = !tactil;
  chequearOrientacion();
  sonido.musica(null);
  let n = 3;
  const paso = () => {
    if (n > 0) {
      $('intro-cuenta').textContent = n;
      sonido.cuenta(false);
      n--;
      cuentaTimer = setTimeout(paso, 850);
    } else {
      $('intro-cuenta').textContent = '¡Corré!';
      sonido.cuenta(true);
      juego.arrancar();
      sonido.musica('juego');
      cuentaTimer = setTimeout(() => { if (actual === 'p-intro') mostrar(null); }, 650);
    }
  };
  cuentaTimer = setTimeout(paso, 1100);
}

function pausar(si) {
  if (juego.estado !== 'jugando' && juego.estado !== 'cuenta') return;
  if (si === pausado) return;
  pausado = si;
  if (si) {
    clearTimeout(cuentaTimer);
    mostrar('p-pausa', true);
    sonido.musica(null);
  } else {
    reloj.getDelta();
    if (juego.estado === 'cuenta') { empezarCuentaDeNuevo(); return; }
    mostrar(null);
    sonido.musica('juego');
  }
}
function empezarCuentaDeNuevo() {
  mostrar('p-intro', true);
  let n = 3;
  const paso = () => {
    if (n > 0) { $('intro-cuenta').textContent = n; sonido.cuenta(false); n--; cuentaTimer = setTimeout(paso, 850); }
    else { $('intro-cuenta').textContent = '¡Corré!'; sonido.cuenta(true); juego.arrancar(); sonido.musica('juego'); cuentaTimer = setTimeout(() => { if (actual === 'p-intro') mostrar(null); }, 650); }
  };
  paso();
}

function salirAlMenu() {
  clearTimeout(cuentaTimer);
  juego.terminar();
  pausado = false;
  entrada.habilitado = false;
  $('hud').hidden = true;
  $('tactil').hidden = true;
  $('rotar').hidden = true;
  sonido.musica('menu');
  tMenu = 0;
  mostrar('p-menu');
}

function pantallaFin(ganado, r) {
  if (juego.estado !== 'ganado' && juego.estado !== 'perdido') return;
  ultimo = { ...r, sesion };
  entrada.habilitado = false;
  $('tactil').hidden = true;
  $('fin-titulo').textContent = ganado ? '¡Llegaste al escudo!' : 'Te alcanzaron';
  $('fin-sub').textContent = ganado
    ? `Dificultad ${DIF[r.dif].nombre}. Los de traje se quedaron con las ganas.`
    : r.tocados < r.edificios
      ? `Tocaste ${r.tocados} de ${r.edificios} edificios. La próxima, más libros y menos acequias.`
      : `Ya tenías los ${r.edificios} edificios y te faltaron ${r.restante} metros hasta el escudo.`;
  const st = $('fin-stats');
  st.replaceChildren();
  const dato = (etq, val) => {
    const d = document.createElement('div');
    const s = document.createElement('span'); s.textContent = etq;
    const b = document.createElement('b'); b.textContent = val;
    d.append(s, b); st.appendChild(d);
  };
  dato('Tiempo', fmtTiempo(r.tiempo));
  dato('Edificios', `${r.tocados}/${r.edificios}`);
  dato('Convertidos', r.convertidos);
  if (ganado) dato('Puntaje', r.puntaje);
  const form = $('fin-form');
  form.hidden = !ganado;
  $('fin-msj').textContent = '';
  form.querySelector('button').disabled = false;
  if (ganado) {
    $('fin-apodo').value = localStorage.getItem('lcdz-apodo') || '';
    if (!sesion) $('fin-msj').textContent = 'El ranking no está disponible ahora (sin conexión con el servidor).';
  }
  mostrar('p-fin', true);
  sonido.musica('menu');
}

async function subirPuntaje(e) {
  e.preventDefault();
  const apodo = $('fin-apodo').value.replace(/\s+/g, ' ').trim().slice(0, 16);
  const msj = $('fin-msj');
  if (!apodo) { msj.textContent = 'Poné un apodo.'; return; }
  if (!ultimo || !ultimo.sesion) { msj.textContent = 'El ranking no está disponible para esta partida.'; return; }
  localStorage.setItem('lcdz-apodo', apodo);
  const boton = $('fin-form').querySelector('button');
  boton.disabled = true;
  msj.textContent = 'Subiendo…';
  try {
    const r = await fetch('/api/ranking', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: ultimo.sesion.id, apodo, tiempo: Math.round(ultimo.tiempo * 100) / 100, convertidos: ultimo.convertidos }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { msj.textContent = j.error || 'No se pudo subir el puntaje.'; boton.disabled = false; return; }
    ultimo.sesion = null;
    ultimo.subido = { pos: j.posicion, pts: j.puntaje, apodo };
    msj.textContent = j.posicion ? `¡Listo! Quedaste en el puesto ${j.posicion} con ${j.puntaje} puntos.` : `Subido: ${j.puntaje} puntos (fuera del top 100).`;
  } catch {
    msj.textContent = 'Sin conexión. Probá de nuevo.';
    boton.disabled = false;
  }
}

// ------------------------------------------------------------------ ranking
let rkDif = 'normal';
async function cargarRanking(dif) {
  rkDif = dif;
  for (const b of document.querySelectorAll('[data-rk]')) b.classList.toggle('activa', b.dataset.rk === dif);
  const lista = $('rk-lista');
  lista.replaceChildren();
  const vacio = (t) => { const d = document.createElement('div'); d.className = 'rk-vacio'; d.textContent = t; lista.replaceChildren(d); };
  vacio('Cargando…');
  try {
    const r = await fetch(`/api/ranking?dif=${encodeURIComponent(dif)}`);
    if (!r.ok) throw new Error();
    const j = await r.json();
    if (rkDif !== dif) return;
    if (!j.top || !j.top.length) { vacio('Todavía no hay nadie. ¡Sé el primero!'); return; }
    const fila = (cls, celdas) => {
      const d = document.createElement('div');
      d.className = `rk-fila ${cls}`;
      celdas.forEach(([c, t]) => { const s = document.createElement('span'); s.className = c; s.textContent = t; d.appendChild(s); });
      return d;
    };
    lista.replaceChildren(fila('cab', [['pos', '#'], ['nick', 'Apodo'], ['num', 'Puntos'], ['num', 'Conv.'], ['num', 'Tiempo']]));
    j.top.forEach((e, i) => {
      const yo = ultimo && ultimo.subido && ultimo.dif === dif && ultimo.subido.pos === i + 1;
      lista.appendChild(fila(yo ? 'yo' : '', [['pos', String(i + 1)], ['nick', e.apodo], ['num', String(e.puntaje)], ['num', String(e.convertidos)], ['num', fmtTiempo(e.tiempo)]]));
    });
  } catch {
    if (rkDif === dif) vacio('No se pudo cargar el ranking.');
  }
}

// ------------------------------------------------------------------ UI
function conectarUI() {
  const sonBtn = $('btn-sonido');
  const pintarSonido = () => { sonBtn.textContent = `Sonido: ${sonido.activo ? 'sí' : 'no'}`; };
  pintarSonido();
  sonBtn.addEventListener('click', () => { sonido.iniciar(); sonido.alternar(); pintarSonido(); if (sonido.activo && juego.estado === 'inactivo') sonido.musica('menu'); });
  entrada.alSonido = () => { sonido.iniciar(); sonido.alternar(); pintarSonido(); };
  entrada.alPausa = () => {
    if (juego.estado === 'jugando' || juego.estado === 'cuenta') pausar(!pausado);
  };
  // gestos: arrancar el audio y la música de menú. En iOS solo un toque completo (touchend/click) habilita
  // el audio, pointerdown no alcanza; y el contexto puede quedar suspendido o interrumpido más tarde,
  // así que cada gesto lo despierta si hace falta.
  let musicaMenu = false;
  const gesto = () => {
    if (!sonido.ctx || sonido.ctx.state !== 'running') sonido.iniciar();
    if (!musicaMenu) { musicaMenu = true; if (juego.estado === 'inactivo') sonido.musica('menu'); }
  };
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(ev, gesto, { passive: true });

  pantalla.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ir) {
      const ir = b.dataset.ir;
      if (ir === 'ranking') { mostrar('p-ranking', juego.estado !== 'inactivo'); cargarRanking(ultimo ? ultimo.dif : rkDif); }
      else if (ir === 'volver-ranking') mostrar(previo === 'p-fin' ? 'p-fin' : 'p-menu', previo === 'p-fin');
      else mostrar(`p-${ir}`);
    }
    if (b.dataset.dif) empezar(b.dataset.dif);
    if (b.dataset.rk) cargarRanking(b.dataset.rk);
    const acc = b.dataset.accion;
    if (acc === 'seguir') pausar(false);
    if (acc === 'reiniciar') { clearTimeout(cuentaTimer); juego.terminar(); empezar(difElegida); }
    if (acc === 'salir') salirAlMenu();
    if (acc === 'otra') { juego.terminar(); empezar(difElegida); }
  });
  $('fin-form').addEventListener('submit', subirPuntaje);
  $('btn-pausa').addEventListener('click', () => pausar(true));
  $('rotar-igual').addEventListener('click', () => { rotarIgual = true; chequearOrientacion(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(true); });
  addEventListener('blur', () => pausar(true));
  addEventListener('resize', ajustar);
  screen.orientation?.addEventListener?.('change', ajustar);
}

let rotarIgual = false;
function chequearOrientacion() {
  const vertical = innerHeight > innerWidth;
  $('rotar').hidden = !(tactil && vertical && juego.estado !== 'inactivo' && !rotarIgual);
}

function ajustar() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  post.ajustar();
  camara.aspect = w / h;
  camara.fov = w < h ? 80 : 62;
  camara.updateProjectionMatrix();
  chequearOrientacion();
}

arrancar().catch((err) => {
  console.error(err);
  const p = document.querySelector('#p-carga .bajada');
  p.textContent = 'No se pudo cargar el juego. Probá recargar la página o usar otro navegador (necesita WebGL).';
});
