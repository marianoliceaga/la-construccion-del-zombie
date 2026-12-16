import * as THREE from 'three';

// Generador pseudoaleatorio determinístico
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function lienzo(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(canvas, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// copia reducida de un lienzo (atlas de carteles en calidades bajas: un cuarto de memoria de video)
function reducir(c, f) {
  if (f >= 1) return c;
  const [d, x] = lienzo(Math.round(c.width * f), Math.round(c.height * f));
  x.imageSmoothingQuality = 'high';
  x.drawImage(c, 0, 0, d.width, d.height);
  return d;
}

function ruido(ctx, w, h, n, colores, rmin, rmax, alpha, r) {
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alpha * (0.4 + r() * 0.6);
    ctx.fillStyle = colores[(r() * colores.length) | 0];
    const s = rmin + r() * (rmax - rmin);
    ctx.fillRect(r() * w, r() * h, s, s);
  }
  ctx.globalAlpha = 1;
}

export function texAsfalto() {
  const r = rng(11);
  const [c, x] = lienzo(512);
  x.fillStyle = '#3b3a3c'; x.fillRect(0, 0, 512, 512);
  ruido(x, 512, 512, 26000, ['#2c2b2d', '#4a4849', '#555', '#323033', '#5d5a58'], 1, 3, 0.5, r);
  // parches y manchas
  for (let i = 0; i < 18; i++) {
    x.globalAlpha = 0.08 + r() * 0.1;
    x.fillStyle = r() > 0.5 ? '#222' : '#5a5755';
    x.beginPath();
    x.ellipse(r() * 512, r() * 512, 20 + r() * 70, 14 + r() * 40, r() * 3, 0, 7);
    x.fill();
  }
  // grietas
  x.globalAlpha = 0.35; x.strokeStyle = '#1c1b1c'; x.lineWidth = 1;
  for (let i = 0; i < 10; i++) {
    let px = r() * 512, py = r() * 512;
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 8; k++) { px += (r() - 0.5) * 40; py += (r() - 0.5) * 40; x.lineTo(px, py); }
    x.stroke();
  }
  x.globalAlpha = 1;
  return tex(c);
}

// Baldosas de vereda mendocina (cuadradas, 40 cm), 1 textura = 2 m
export function texVereda(variante = 0) {
  const r = rng(21 + variante);
  const [c, x] = lienzo(512);
  const base = variante === 0 ? [176, 160, 146] : [196, 170, 140];
  const n = variante === 0 ? 5 : 8;
  const s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = (r() - 0.5) * 26;
    x.fillStyle = `rgb(${base[0] + v},${base[1] + v},${base[2] + v * 0.9})`;
    x.fillRect(i * s, j * s, s, s);
    if (variante === 0) {
      // vainillas: líneas en relieve típicas
      x.strokeStyle = 'rgba(255,255,255,0.10)'; x.lineWidth = 3;
      for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(i * s + 6, j * s + (k * s) / 4); x.lineTo(i * s + s - 6, j * s + (k * s) / 4); x.stroke(); }
    }
  }
  ruido(x, 512, 512, 9000, ['#7d7066', '#d8cdbd', '#998c80'], 1, 2.5, 0.35, r);
  x.strokeStyle = 'rgba(60,50,45,0.6)'; x.lineWidth = 2.5;
  for (let i = 0; i <= n; i++) {
    x.beginPath(); x.moveTo(i * s, 0); x.lineTo(i * s, 512); x.stroke();
    x.beginPath(); x.moveTo(0, i * s); x.lineTo(512, i * s); x.stroke();
  }
  // manchas de hojas secas de plátano
  for (let i = 0; i < 14; i++) {
    x.globalAlpha = 0.25 + r() * 0.3;
    x.fillStyle = ['#8a5a2b', '#a87838', '#6d4a24'][(r() * 3) | 0];
    x.beginPath(); x.ellipse(r() * 512, r() * 512, 5 + r() * 8, 3 + r() * 5, r() * 3, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  return tex(c);
}

export function texPasto() {
  const r = rng(31);
  const [c, x] = lienzo(512);
  x.fillStyle = '#4d6b2c'; x.fillRect(0, 0, 512, 512);
  ruido(x, 512, 512, 40000, ['#3d5a22', '#5f7f35', '#6b8a3a', '#455f26', '#7a8f3f', '#3a4f1f'], 1, 3, 0.6, r);
  for (let i = 0; i < 30; i++) {
    x.globalAlpha = 0.12; x.fillStyle = r() > 0.5 ? '#2f4419' : '#8fa04a';
    x.beginPath(); x.ellipse(r() * 512, r() * 512, 20 + r() * 50, 15 + r() * 35, r() * 3, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  return tex(c);
}

export function texDeCanvas(c) { return tex(c); }
export function texCorteza() { return tex(lienzoCorteza()); }
export function lienzoCorteza() {
  // corteza: placas verticales separadas por grietas sinuosas (morera, fresno) con algunas
  // manchas lisas de plátano; el color de cada especie lo pone el tinte de la instancia
  const r = rng(41);
  const N = 512;
  const [c, x] = lienzo(N);
  x.fillStyle = '#a39a86'; x.fillRect(0, 0, N, N);
  // variación de tono en placas grandes
  for (let i = 0; i < 90; i++) {
    x.globalAlpha = 0.18 + r() * 0.2;
    x.fillStyle = ['#b8b09a', '#8e8573', '#9d9a80', '#c4bba2', '#857b69'][(r() * 5) | 0];
    const cx = r() * N, cy = r() * N, w = 14 + r() * 40, h = 40 + r() * 120;
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      x.beginPath(); x.ellipse(cx + dx, cy + dy, w, h, (r() - 0.5) * 0.2, 0, 7); x.fill();
    }
  }
  // grietas: líneas verticales sinuosas que se bifurcan, oscuras con un borde claro
  const grieta = (x0, ancho) => {
    let px = x0, py = -20;
    const puntos = [[px, py]];
    while (py < N + 20) { py += 10 + r() * 16; px += (r() - 0.5) * 9; puntos.push([px, py]); }
    for (const dx of [-N, 0, N]) {
      x.globalAlpha = 0.35; x.strokeStyle = '#d6ceb6'; x.lineWidth = ancho + 2.5;
      x.beginPath(); puntos.forEach(([u, v], k) => (k ? x.lineTo(u + dx + 1.5, v) : x.moveTo(u + dx + 1.5, v))); x.stroke();
      x.globalAlpha = 0.85; x.strokeStyle = '#3a3329'; x.lineWidth = ancho;
      x.beginPath(); puntos.forEach(([u, v], k) => (k ? x.lineTo(u + dx, v) : x.moveTo(u + dx, v))); x.stroke();
    }
  };
  x.lineJoin = 'round'; x.lineCap = 'round';
  for (let i = 0; i < 34; i++) grieta(r() * N, 1.5 + r() * 3.5);
  // fisuras horizontales cortas entre placas
  x.strokeStyle = '#4a4134';
  for (let i = 0; i < 160; i++) {
    x.globalAlpha = 0.5; x.lineWidth = 1 + r() * 1.5;
    const px = r() * N, py = r() * N, l = 4 + r() * 12;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + l, py + (r() - 0.5) * 4); x.stroke();
  }
  // manchas lisas (plátano) y líquenes
  for (let i = 0; i < 18; i++) {
    x.globalAlpha = 0.25 + r() * 0.2;
    x.fillStyle = ['#dcd6bc', '#b9b48e', '#cfc8a8'][(r() * 3) | 0];
    x.beginPath(); x.ellipse(r() * N, r() * N, 10 + r() * 26, 14 + r() * 34, r() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 260; i++) {
    x.globalAlpha = 0.4 + r() * 0.4;
    x.fillStyle = ['#a8ad7a', '#c9c7a0', '#7d8a5a'][(r() * 3) | 0];
    x.beginPath(); x.arc(r() * N, r() * N, 0.8 + r() * 2.2, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  return c;
}

// Hojas de plátano (palmadas) con transparencia
export function texHojas() {
  const r = rng(51);
  const [c, x] = lienzo(512);
  x.clearRect(0, 0, 512, 512);
  const cols = ['#3f6a22', '#4f7d2a', '#5d8a30', '#36591c', '#6f9638', '#7e9c3c', '#2f4d18'];
  const hoja = (cx, cy, s, a) => {
    x.save(); x.translate(cx, cy); x.rotate(a); x.scale(s, s);
    x.beginPath();
    // 5 lóbulos
    for (let k = 0; k < 5; k++) {
      const ang = -Math.PI / 2 + (k - 2) * 0.62;
      const len = k === 2 ? 1 : k === 1 || k === 3 ? 0.85 : 0.55;
      x.moveTo(0, 0);
      x.quadraticCurveTo(Math.cos(ang - 0.25) * 0.55 * len, Math.sin(ang - 0.25) * 0.55 * len, Math.cos(ang) * len, Math.sin(ang) * len);
      x.quadraticCurveTo(Math.cos(ang + 0.25) * 0.55 * len, Math.sin(ang + 0.25) * 0.55 * len, 0, 0);
    }
    x.fill();
    x.restore();
  };
  for (let i = 0; i < 900; i++) {
    x.fillStyle = cols[(r() * cols.length) | 0];
    hoja(r() * 512, r() * 512, 16 + r() * 20, r() * 6.28);
  }
  return tex(c);
}

// Ramillete de hojas para las copas: ramitas que salen de abajo al centro, hojas ovadas con nervadura y luz,
// recortado con transparencia (cada racimo de la copa son 3 planos cruzados con esta textura)
export function texRamillete() {
  const r = rng(77);
  const N = 512;
  const [c, x] = lienzo(N);
  x.clearRect(0, 0, N, N);
  const base = [N / 2, N - 8];
  // ramitas
  x.lineCap = 'round';
  const ramas = [];
  for (let k = 0; k < 9; k++) {
    let a = -Math.PI / 2 + (k - 4) * 0.27 + (r() - 0.5) * 0.18;
    let px = base[0], py = base[1];
    const L = N * (0.62 + r() * 0.3), pasos = 14;
    x.strokeStyle = '#4b3b2a';
    for (let i = 0; i < pasos; i++) {
      const nx = px + Math.cos(a) * L / pasos, ny = py + Math.sin(a) * L / pasos;
      x.lineWidth = 5 * (1 - i / pasos) + 1;
      x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
      px = nx; py = ny; a += (r() - 0.5) * 0.16;
      if (i > 2) ramas.push([px, py, a]);
    }
  }
  const tonos = [[82, 118, 40], [96, 132, 46], [70, 104, 34], [110, 142, 52], [88, 124, 38], [62, 92, 30], [120, 148, 58]];
  const hoja = (cx, cy, ang, lar) => {
    const t = tonos[(r() * tonos.length) | 0];
    const k = 0.8 + r() * 0.35;
    const an = lar * (0.45 + r() * 0.15);
    x.save(); x.translate(cx, cy); x.rotate(ang);
    const g = x.createLinearGradient(0, -an, 0, an);
    g.addColorStop(0, `rgb(${t[0] * k * 1.18 | 0},${t[1] * k * 1.15 | 0},${t[2] * k | 0})`);
    g.addColorStop(1, `rgb(${t[0] * k * 0.72 | 0},${t[1] * k * 0.75 | 0},${t[2] * k * 0.7 | 0})`);
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(lar * 0.3, -an, lar * 0.8, -an * 0.6, lar, 0);
    x.bezierCurveTo(lar * 0.8, an * 0.6, lar * 0.3, an, 0, 0);
    x.fill();
    // nervadura central
    x.strokeStyle = `rgba(${Math.min(255, t[0] * 1.6) | 0},${Math.min(255, t[1] * 1.45) | 0},${t[2] * 1.2 | 0},0.55)`;
    x.lineWidth = 1;
    x.beginPath(); x.moveTo(lar * 0.05, 0); x.lineTo(lar * 0.85, 0); x.stroke();
    x.restore();
  };
  // hojas a lo largo de las ramitas, alternadas
  for (const [px, py, a] of ramas) {
    for (const lado of [-1, 1]) {
      if (r() < 0.15) continue;
      hoja(px, py, a + lado * (0.6 + r() * 0.5), 22 + r() * 18);
    }
  }
  // relleno: hojas sueltas dentro del óvalo, más ralas en el borde
  for (let i = 0; i < 520; i++) {
    const u = r() * 2 - 1, v = r() * 2 - 1;
    const d = u * u + v * v;
    if (d > 1 || r() < d * 0.75) continue;
    const px = N / 2 + u * N * 0.43, py = N * 0.47 + v * N * 0.43;
    const a = Math.atan2(py - base[1], px - base[0]) + (r() - 0.5) * 1.6;
    hoja(px, py, a, 20 + r() * 18);
  }
  const t = tex(c, { repeat: false });
  return t;
}

export function texFlores(colores, fondo = '#2f4a1c', seed = 61) {
  const r = rng(seed);
  const [c, x] = lienzo(256);
  x.fillStyle = fondo; x.fillRect(0, 0, 256, 256);
  ruido(x, 256, 256, 3000, ['#24391a', '#3b5a22', '#2a4418'], 1, 3, 0.7, r);
  for (let i = 0; i < 1500; i++) {
    x.fillStyle = colores[(r() * colores.length) | 0];
    const px = r() * 256, py = r() * 256, s = 1.5 + r() * 2.8;
    x.beginPath(); x.arc(px, py, s, 0, 7); x.fill();
    if (r() > 0.7) { x.fillStyle = 'rgba(255,240,150,0.9)'; x.beginPath(); x.arc(px, py, s * 0.35, 0, 7); x.fill(); }
  }
  return tex(c);
}

export function texConcreto(tono = '#8d8a86', seed = 71) {
  const r = rng(seed);
  const [c, x] = lienzo(256);
  x.fillStyle = tono; x.fillRect(0, 0, 256, 256);
  ruido(x, 256, 256, 8000, ['#6d6a66', '#a9a6a1', '#7b7873', '#5f5c58'], 1, 2.5, 0.4, r);
  return tex(c);
}

export function texAgua() {
  const r = rng(81);
  const [c, x] = lienzo(256);
  x.fillStyle = '#3a4a3c'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    x.strokeStyle = `rgba(${150 + r() * 80},${160 + r() * 70},${140 + r() * 60},${0.12 + r() * 0.2})`;
    x.lineWidth = 1 + r() * 2;
    const y = r() * 256;
    x.beginPath(); x.moveTo(0, y);
    for (let k = 0; k <= 8; k++) x.lineTo(k * 32, y + Math.sin(k + r()) * 4);
    x.stroke();
  }
  return tex(c);
}

// Tapa del libro: "La construcción del milagro" — Javier Milei
export function texTapaLibro() {
  const [c, x] = lienzo(256, 384);
  const g = x.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#0f1c33'); g.addColorStop(1, '#070d1a');
  x.fillStyle = g; x.fillRect(0, 0, 256, 384);
  // franja dorada
  x.fillStyle = '#d6a93c'; x.fillRect(0, 300, 256, 6);
  x.fillStyle = '#e8eef8';
  x.textAlign = 'center';
  x.font = '700 22px Inter, Arial, sans-serif';
  x.fillText('JAVIER MILEI', 128, 52);
  x.fillStyle = '#d6a93c';
  x.font = '400 40px Anton, Impact, sans-serif';
  x.fillText('LA', 128, 150);
  x.fillText('CONSTRUCCIÓN', 128, 196);
  x.fillText('DEL MILAGRO', 128, 242);
  // destello
  const rg = x.createRadialGradient(128, 340, 2, 128, 340, 60);
  rg.addColorStop(0, 'rgba(255,220,140,0.9)'); rg.addColorStop(1, 'rgba(255,220,140,0)');
  x.fillStyle = rg; x.fillRect(60, 300, 136, 84);
  const t = tex(c, { repeat: false });
  return t;
}

export function texLomoLibro() {
  const [c, x] = lienzo(64, 384);
  x.fillStyle = '#0b1528'; x.fillRect(0, 0, 64, 384);
  x.save(); x.translate(32, 192); x.rotate(Math.PI / 2);
  x.fillStyle = '#d6a93c'; x.font = '400 26px Anton, Impact, sans-serif'; x.textAlign = 'center';
  x.fillText('LA CONSTRUCCIÓN DEL MILAGRO', 0, 9);
  x.restore();
  return tex(c, { repeat: false });
}

export const RUBROS = {
  farmacia: ['FARMACIA', '#0f8a4a', '#ffffff', '✚'],
  kiosco: ['KIOSCO', '#d32f2f', '#ffffff', ''],
  almacen: ['ALMACÉN', '#f2a900', '#3a1d00', ''],
  libreria: ['LIBRERÍA', '#1f3c88', '#ffffff', ''],
  cafe: ['CAFÉ', '#4a2c1d', '#f5deb3', '☕'],
  resto: ['RESTAURANTE', '#7a1f3d', '#ffe8c2', ''],
  rapida: ['COMIDAS', '#e65100', '#ffffff', ''],
  helados: ['HELADOS', '#f48fb1', '#5a1030', ''],
  panaderia: ['PANADERÍA', '#c98d3a', '#3b1f00', ''],
  banco: ['BANCO', '#0d3b66', '#ffffff', ''],
  ropa: ['MODA', '#222222', '#ffffff', ''],
  calzado: ['CALZADOS', '#5d4037', '#ffffff', ''],
  optica: ['ÓPTICA', '#00838f', '#ffffff', ''],
  bar: ['BAR', '#311b92', '#ffd54f', ''],
  hotel: ['HOTEL', '#1a1a2e', '#e0c068', '★'],
  hostel: ['HOSTEL', '#2e7d32', '#ffffff', ''],
  celulares: ['CELULARES', '#1565c0', '#ffffff', ''],
  electro: ['ELECTRO', '#263238', '#4fc3f7', ''],
  peluqueria: ['PELUQUERÍA', '#6a1b9a', '#ffffff', '✂'],
  fotocopias: ['FOTOCOPIAS', '#455a64', '#ffffff', ''],
  ferreteria: ['FERRETERÍA', '#bf360c', '#ffffff', ''],
  super: ['SUPERMERCADO', '#c62828', '#ffffff', ''],
  joyeria: ['JOYERÍA', '#3e2723', '#ffd700', ''],
  pagos: ['PAGOS', '#fbc02d', '#1a237e', ''],
  turismo: ['TURISMO', '#0277bd', '#ffffff', '✈'],
  vinoteca: ['VINOTECA', '#5b0e2d', '#f3d9a4', '🍷'],
};

// Estilo del cartel de un comercio real: las marcas conocidas con sus colores; el resto, según el rubro,
// con variantes (fondo, letra y tipografía) elegidas por el nombre para que la cuadra no se repita.
const MARCAS = {
  'Banco Santander': ['#ec0000', '#ffffff', 'sans'], 'Personal': ['#00a3e0', '#ffffff', 'sans'],
  'Havanna': ['#13294b', '#f1e4c6', 'cursiva'], 'Banco Hipotecario': ['#f26a21', '#ffffff', 'sans'],
  'Pago Fácil · Western Union': ['#ffdd00', '#111111', 'sans'], 'Pago Fácil': ['#ffdd00', '#111111', 'sans'],
  'Aerolíneas Argentinas': ['#0b2a5b', '#ffffff', 'sans'], 'Banco Nación': ['#0b4ea2', '#ffffff', 'serif'],
  'Banco Galicia': ['#f26b1d', '#ffffff', 'sans'], 'Banco Supervielle': ['#d6001c', '#ffffff', 'sans'],
  'BBVA': ['#004481', '#ffffff', 'sans'], 'Banco Macro': ['#003f7f', '#ffffff', 'sans'], 'ICBC': ['#c4161c', '#ffffff', 'sans'],
  'Subway': ['#008c15', '#ffc600', 'sans'], "McDonald's": ['#da291c', '#ffc72c', 'sans'], 'Starbucks': ['#00704a', '#ffffff', 'sans'],
  'Claro': ['#da291c', '#ffffff', 'sans'], 'Movistar': ['#019df4', '#ffffff', 'sans'], 'Grido': ['#0055a5', '#ffffff', 'sans'],
  'Carrefour Express': ['#ffffff', '#1e4fa1', 'sans'],
};
const ESTILOS = {
  cafe: [['#3a2a20', '#f2e3c6', 'serif'], ['#111111', '#d8b56a', 'cursiva'], ['#f3efe6', '#3a2a20', 'serif']],
  resto: [['#141414', '#f4f1ea', 'serif'], ['#5a1424', '#f3dcaa', 'serif'], ['#20352a', '#eae3cf', 'cursiva']],
  rapida: [['#c62828', '#ffffff', 'sans'], ['#f6c400', '#7a1010', 'sans']],
  bar: [['#101010', '#ff5fa2', 'cursiva'], ['#101820', '#7fe3ff', 'sans']],
  ropa: [['#f5f5f2', '#111111', 'fina'], ['#111111', '#f5f5f2', 'fina'], ['#2b2b2b', '#e8d9b8', 'serif']],
  turismo: [['#ffffff', '#0b4f9c', 'sans'], ['#0b4f9c', '#ffffff', 'sans']],
  banco: [['#0d3b66', '#ffffff', 'serif']], pagos: [['#fbc02d', '#1a237e', 'sans']],
  vinoteca: [['#4a0f1f', '#e9cf94', 'serif'], ['#1b1b1b', '#c9a25a', 'serif']],
  libreria: [['#1f3b2d', '#efe6cf', 'serif'], ['#1f3c88', '#ffffff', 'sans']], farmacia: [['#ffffff', '#0f8a4a', 'sans'], ['#0f8a4a', '#ffffff', 'sans']],
  celulares: [['#ffffff', '#222222', 'sans'], ['#1565c0', '#ffffff', 'sans']], electro: [['#263238', '#4fc3f7', 'sans'], ['#f2f2f2', '#c62828', 'sans']],
  hostel: [['#2e6f6a', '#ffffff', 'sans']], hotel: [['#1a1a2e', '#e0c068', 'serif'], ['#f4f1ea', '#1a1a2e', 'serif']],
  peluqueria: [['#111111', '#f0d6e8', 'cursiva'], ['#f6eef2', '#6a1b9a', 'fina']],
  galeria: [['#2b2b2b', '#f0e6cf', 'serif'], ['#e9e4da', '#2b2b2b', 'fina']],
  otro: [['#f2efe8', '#1d1d1d', 'sans'], ['#1d1d1d', '#f2efe8', 'sans'], ['#7a1f1f', '#ffffff', 'sans'],
    ['#123a5a', '#ffffff', 'sans'], ['#2f4f2f', '#f2efe8', 'serif'], ['#ffffff', '#b71c1c', 'sans']],
};
function estiloCartel(n, rubro) {
  if (MARCAS[n]) return MARCAS[n];
  const v = ESTILOS[rubro] || [[RUBROS[rubro]?.[1] || '#222', RUBROS[rubro]?.[2] || '#fff', 'sans']];
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return v[h % v.length];
}
const FUENTES = {
  sans: (fs) => `700 ${fs}px "Trebuchet MS", Arial, Helvetica, sans-serif`,
  serif: (fs) => `600 ${fs}px Georgia, "Times New Roman", serif`,
  cursiva: (fs) => `italic 600 ${fs}px Georgia, "Times New Roman", serif`,
  fina: (fs) => `300 ${fs}px "Helvetica Neue", Helvetica, Arial, sans-serif`,
  impacto: (fs) => `400 ${fs}px Anton, Impact, sans-serif`,
};

// Atlas de carteles de comercios: los genéricos por rubro y los de cada comercio real con nombre (claves r0, r1, ...;
// los nombres repetidos comparten celda). Es una máscara de un solo canal (la letra); el fondo y el color de la
// letra van por vértice, así entran los ~1000 carteles del mapa en una textura chica y son una llamada por chunk.
export function atlasCarteles(escala = 1, reales = [], maxTex = 4096) {
  const celdas = [];
  const uv = {}, colores = {};
  for (const k of Object.keys(RUBROS)) {
    const [txt, fondo, letra, icono] = RUBROS[k];
    const ic = icono === '✚' || icono === '★' ? icono + ' ' : '';
    celdas.push({ txt: ic + txt, fuente: 'impacto', claves: [k] });
    colores[k] = [fondo, letra];
  }
  const porNombre = new Map();
  reales.forEach((r, k) => {
    const [fondo, letra, fuente] = estiloCartel(r.n, r.c);
    const id = `${r.n}|${fondo}|${letra}|${fuente}`;
    let cel = porNombre.get(id);
    if (!cel) { cel = { txt: r.n, fuente, claves: [] }; porNombre.set(id, cel); celdas.push(cel); }
    cel.claves.push('r' + k);
    colores['r' + k] = [fondo, letra];
  });
  // celda de 4:1; la más grande que entre en la textura
  let CW = Math.round(320 * escala), CH = CW / 4, W = 0, filas = 0;
  for (;;) {
    W = Math.min(maxTex, 4096);
    const cols = Math.floor(W / CW);
    filas = Math.ceil(celdas.length / cols);
    if (filas * CH <= Math.min(maxTex, 8192) || CW <= 64) { W = cols * CW; break; }
    CW -= 32; CH = CW / 4;
  }
  const cols = W / CW, H = filas * CH;
  const datos = new Uint8Array(W * H);
  // se dibuja fila por fila en un lienzo chico y se copia el canal rojo
  const [c, x] = lienzo(W, CH);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let f = 0; f < filas; f++) {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, CH);
    for (let col = 0; col < cols; col++) {
      const i = f * cols + col;
      if (i >= celdas.length) break;
      const cel = celdas[i], cx = col * CW;
      // filete interior tenue, como los carteles de chapa pintada
      x.strokeStyle = 'rgba(255,255,255,0.25)'; x.lineWidth = Math.max(1, CH * 0.03);
      x.strokeRect(cx + CH * 0.08, CH * 0.08, CW - CH * 0.16, CH * 0.84);
      x.fillStyle = '#fff';
      let fs = Math.round(CH * 0.6);
      x.font = FUENTES[cel.fuente](fs);
      while (x.measureText(cel.txt).width > CW - CH * 0.45 && fs > CH * 0.2) { fs -= 1; x.font = FUENTES[cel.fuente](fs); }
      x.fillText(cel.txt, cx + CW / 2, CH / 2 + CH * 0.03);
      const v0 = (filas - 1 - f) * CH / H;
      for (const k of cel.claves) uv[k] = [cx / W, v0, CW / W, CH / H];
    }
    const img = x.getImageData(0, 0, W, CH).data;
    for (let yy = 0; yy < CH; yy++) {
      const fila = (filas - 1 - f) * CH + (CH - 1 - yy);
      const o = fila * W, oi = yy * W * 4;
      for (let xx = 0; xx < W; xx++) datos[o + xx] = img[oi + xx * 4];
    }
  }
  const t = new THREE.DataTexture(datos, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return { textura: t, uv, colores };
}

export function abreviar(n) {
  return n
    .replace(/^Avenida General /, 'Av. ')
    .replace(/^Avenida /, 'Av. ')
    .replace(/^General /, 'Gral. ')
    .replace(/^Gobernador /, 'Gdor. ')
    .replace(/^Coronel /, 'Cnel. ')
    .replace(/^Ingeniero /, 'Ing. ')
    .replace(/^Sargento /, 'Sgto. ');
}

// Atlas de nombres de calles (carteles de esquina)
export function atlasCalles(nombres, escala = 1) {
  const W = 512, H = 80, COLS = 4;
  const filas = Math.ceil(nombres.length / COLS);
  const [c, x] = lienzo(W * COLS, Math.max(H, H * filas));
  const uv = [];
  nombres.forEach((n, i) => {
    const cx = (i % COLS) * W, cy = Math.floor(i / COLS) * H;
    x.fillStyle = '#123a6b'; x.fillRect(cx, cy, W, H);
    x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.strokeRect(cx + 5, cy + 5, W - 10, H - 10);
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const t = abreviar(n).toUpperCase();
    let fs = 44;
    x.font = `700 ${fs}px Inter, Arial, sans-serif`;
    while (x.measureText(t).width > W - 36 && fs > 16) { fs -= 2; x.font = `700 ${fs}px Inter, Arial, sans-serif`; }
    x.fillText(t, cx + W / 2, cy + H / 2 + 2);
    uv.push([(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / filas, 1 / COLS, 1 / filas]);
  });
  return { textura: tex(reducir(c, escala), { repeat: false }), uv };
}

// Trencadís de los maceteros de la peatonal Sarmiento: venecitas y azulejos partidos de colores con pastina blanca.
export function lienzoMosaico() {
  const r = rng(77);
  const W = 1024, H = 256;
  const [c, x] = lienzo(W, H);
  x.fillStyle = '#d9d4c8'; x.fillRect(0, 0, W, H);
  const pal = ['#1f4fa3', '#2c8fc1', '#33a99a', '#e8c23a', '#e2782c', '#c8362d', '#f2efe6', '#5aa03c', '#7a3f8e', '#f0a6b4', '#163a6b'];
  // franjas de color dominantes (guardas) + teselas sueltas
  const banda = (y0, y1, cols) => {
    for (let k = 0; k < (W * (y1 - y0)) / 70; k++) {
      const cx = r() * W, cy = y0 + r() * (y1 - y0), s = 6 + r() * 10;
      x.fillStyle = cols[(r() * cols.length) | 0];
      x.beginPath();
      const lados = 3 + ((r() * 3) | 0), a0 = r() * 6.28;
      for (let j = 0; j < lados; j++) {
        const a = a0 + (j / lados) * 6.28 + (r() - 0.5) * 0.5, rr = s * (0.6 + r() * 0.5);
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        j ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.closePath(); x.fill();
    }
  };
  banda(0, 40, ['#163a6b', '#1f4fa3', '#2c8fc1']);
  banda(40, 210, pal);
  banda(210, 256, ['#c8362d', '#e2782c', '#e8c23a']);
  // flores grandes en el medio
  for (let k = 0; k < 9; k++) {
    const cx = (k + 0.5) * (W / 9) + (r() - 0.5) * 30, cy = 125 + (r() - 0.5) * 30;
    const col = pal[(r() * 6) | 0];
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * 6.28;
      x.fillStyle = p % 2 ? col : '#f2efe6';
      x.beginPath(); x.ellipse(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 16, 9, a, 0, 6.28); x.fill();
    }
    x.fillStyle = '#e8c23a'; x.beginPath(); x.arc(cx, cy, 13, 0, 6.28); x.fill();
  }
  // juntas: grilla irregular de pastina encima
  x.strokeStyle = 'rgba(225,220,208,0.9)'; x.lineWidth = 2;
  for (let k = 0; k < 900; k++) {
    const cx = r() * W, cy = r() * H, a = r() * 6.28, l = 6 + r() * 12;
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke();
  }
  // suciedad abajo
  const g = x.createLinearGradient(0, H * 0.7, 0, H);
  g.addColorStop(0, 'rgba(60,50,40,0)'); g.addColorStop(1, 'rgba(60,50,40,0.45)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  return c;
}

// Fachada de la Legislatura de Mendoza (Peatonal Sarmiento y Patricias Mendocinas): un módulo de
// 3,6 m de ancho por 12 m de alto con revestimiento símil piedra, zócalo alto de granito, ventanas
// altas separadas por machones, imposta entre pisos, frontis sobre las ventanas altas y cornisa.
// Devuelve color, relieve (bump) y rugosidad.
export function texLegislatura() {
  const W = 256, H = 768, BW = 3.6, BH = 12;
  const kx = W / BW, ky = H / BH;
  const X = (m) => m * kx, Y = (m) => (BH - m) * ky;
  const capas = ['c', 'a', 'r'].map(() => lienzo(W, H));
  const [[cC, xc], [cA, xa], [cR, xr]] = capas;
  const r = rng(1896);
  // rect en metros sobre las tres capas: color, altura (0..255) y rugosidad (0..255)
  const rect = (x0, y0, x1, y1, col, alt, rug) => {
    const px = X(x0), py = Y(y1), pw = X(x1) - X(x0), ph = Y(y0) - Y(y1);
    if (col) { xc.fillStyle = col; xc.fillRect(px, py, pw, ph); }
    if (alt != null) { xa.fillStyle = `rgb(${alt},${alt},${alt})`; xa.fillRect(px, py, pw, ph); }
    if (rug != null) { xr.fillStyle = `rgb(0,${rug},0)`; xr.fillRect(px, py, pw, ph); }
  };
  const PIEDRA = '#d9d0bd', CLARA = '#e6dfcf', SOMBRA = 'rgba(70,60,45,0.35)';
  // muro símil piedra con sillares
  rect(0, 0, BW, BH, PIEDRA, 150, 225);
  ruido(xc, W, H, 2600, ['#cfc5b1', '#e3dbca', '#c9bfaa', '#ddd5c4'], 1, 3, 0.22, r);
  for (let y = 1.5; y < 11; y += 0.6) {
    xc.fillStyle = 'rgba(90,80,64,0.28)'; xc.fillRect(0, Y(y) - 1, W, 1.5);
    xa.fillStyle = 'rgb(110,110,110)'; xa.fillRect(0, Y(y) - 1, W, 1.5);
    const off = Math.round((y - 1.5) / 0.6) % 2 ? 0.6 : 0;
    for (let x = off; x < BW; x += 1.2) {
      xc.fillRect(X(x), Y(y + 0.6), 1.5, 0.6 * ky); xa.fillRect(X(x), Y(y + 0.6), 1.5, 0.6 * ky);
    }
  }
  // machones: fajas verticales en los bordes del módulo, apenas salientes
  for (const [a, b] of [[0, 0.32], [BW - 0.32, BW]]) {
    rect(a, 1.5, b, 10.7, CLARA, 185, null);
    xc.fillStyle = SOMBRA; xc.fillRect(a < 1 ? X(b) : X(a) - 3, Y(10.7), 3, (10.7 - 1.5) * ky);
  }
  // zócalo de granito con buñas
  rect(0, 0, BW, 1.5, '#8e8880', 175, 150);
  ruido(xc, W, H, 900, ['#77726b', '#a39d94', '#6a655f'], 1, 2, 0.5, r);
  xc.globalAlpha = 1;
  for (const y of [0.5, 1.0]) { xc.fillStyle = 'rgba(30,28,25,0.55)'; xc.fillRect(0, Y(y) - 1, W, 2); xa.fillStyle = 'rgb(90,90,90)'; xa.fillRect(0, Y(y) - 1, W, 2); }
  rect(0, 1.4, BW, 1.58, '#b7b0a5', 215, 170);
  // ventana con marco de piedra, carpintería blanca y vidrio
  const ventana = (x0, x1, y0, y1) => {
    rect(x0 - 0.2, y0 - 0.12, x1 + 0.2, y1 + 0.2, CLARA, 200, 200);
    rect(x0, y0, x1, y1, '#3b3a36', 40, 120);
    // vidrio con reflejo del cielo
    const g = xc.createLinearGradient(0, Y(y1), 0, Y(y0));
    g.addColorStop(0, '#5d6f80'); g.addColorStop(0.45, '#2c3640'); g.addColorStop(1, '#1d2329');
    xc.fillStyle = g; xc.fillRect(X(x0 + 0.08), Y(y1 - 0.08), X(x1 - 0.08) - X(x0 + 0.08), Y(y0 + 0.08) - Y(y1 - 0.08));
    xr.fillStyle = 'rgb(0,30,0)'; xr.fillRect(X(x0 + 0.08), Y(y1 - 0.08), X(x1 - 0.08) - X(x0 + 0.08), Y(y0 + 0.08) - Y(y1 - 0.08));
    // carpintería: parante central, travesaño y banderola
    const xm = (x0 + x1) / 2, yt = y0 + (y1 - y0) * 0.76;
    rect(xm - 0.04, y0, xm + 0.04, y1, '#ece8df', 70, 140);
    rect(x0, yt - 0.04, x1, yt + 0.04, '#ece8df', 70, 140);
    for (const xx of [x0 + 0.04, x1 - 0.04]) rect(xx - 0.04, y0, xx + 0.04, y1, '#ece8df', 70, 140);
    rect(x0, y0, x1, y0 + 0.07, '#ece8df', 70, 140);
    rect(x0, y1 - 0.07, x1, y1, '#ece8df', 70, 140);
    // sombra del marco en el vidrio (luz de arriba)
    xc.fillStyle = 'rgba(0,0,0,0.35)'; xc.fillRect(X(x0), Y(y1 - 0.08), X(x1) - X(x0), 0.25 * ky);
  };
  const vx0 = 1.12, vx1 = 2.48;
  // planta baja: ventana alta con dintel y clave
  ventana(vx0, vx1, 2.0, 4.9);
  rect(vx0 - 0.35, 5.1, vx1 + 0.35, 5.42, '#eae3d4', 235, 200);
  xc.fillStyle = SOMBRA; xc.fillRect(X(vx0 - 0.35), Y(5.1), X(vx1 + 0.35) - X(vx0 - 0.35), 4);
  rect(1.68, 4.85, 1.92, 5.3, '#eee8da', 240, 200);
  rect(vx0 - 0.3, 1.85, vx1 + 0.3, 2.0, '#e8e1d2', 220, 200); // alféizar
  // imposta entre pisos
  rect(0, 6.0, BW, 6.36, '#e9e2d2', 235, 200);
  xc.fillStyle = 'rgba(50,42,32,0.45)'; xc.fillRect(0, Y(6.0), W, 5);
  // planta alta: ventana con balconcito y frontis triangular
  ventana(vx0, vx1, 6.95, 9.85);
  rect(vx0 - 0.3, 6.7, vx1 + 0.3, 6.95, '#e8e1d2', 225, 200);
  for (const x of [vx0 - 0.2, vx1 + 0.05]) rect(x, 6.42, x + 0.15, 6.7, '#e3dccc', 210, 200); // ménsulas
  xc.fillStyle = '#ebe4d5'; xa.fillStyle = 'rgb(235,235,235)';
  for (const c of [xc, xa]) {
    c.beginPath(); c.moveTo(X(vx0 - 0.32), Y(10.05)); c.lineTo(X(1.8), Y(10.55)); c.lineTo(X(vx1 + 0.32), Y(10.05)); c.closePath(); c.fill();
  }
  rect(vx0 - 0.32, 9.95, vx1 + 0.32, 10.08, '#ebe4d5', 235, 200);
  xc.fillStyle = SOMBRA; xc.fillRect(X(vx0 - 0.32), Y(9.95), X(vx1 + 0.32) - X(vx0 - 0.32), 4);
  // friso, cornisa y parapeto
  rect(0, 10.7, BW, 11.1, '#ddd5c3', 170, 220);
  for (let x = 0.15; x < BW; x += 0.45) rect(x, 10.78, x + 0.14, 11.02, '#e7e0d0', 205, 210); // dentículos
  rect(0, 11.1, BW, 11.5, '#ece5d6', 250, 200);
  xc.fillStyle = 'rgba(40,34,26,0.55)'; xc.fillRect(0, Y(11.1), W, 7);
  rect(0, 11.5, BW, BH, '#d6cdb9', 160, 225);
  // pátina: suciedad bajo cornisa y alféizares, pie del muro
  const g = xc.createLinearGradient(0, Y(11.1), 0, Y(9.6));
  g.addColorStop(0, 'rgba(60,52,40,0.25)'); g.addColorStop(1, 'rgba(60,52,40,0)');
  xc.fillStyle = g; xc.fillRect(0, Y(11.1), W, 1.5 * ky);
  for (let i = 0; i < 14; i++) {
    const x = r() * BW, y0 = 2 + r() * 8, L = 0.6 + r() * 1.6;
    const gg = xc.createLinearGradient(0, Y(y0), 0, Y(y0 - L));
    gg.addColorStop(0, 'rgba(80,70,55,0.12)'); gg.addColorStop(1, 'rgba(80,70,55,0)');
    xc.fillStyle = gg; xc.fillRect(X(x), Y(y0), 2 + r() * 4, L * ky);
  }
  // bow window: tres paños vidriados con carpintería blanca (se mapea sobre medio hexágono)
  const [cB, xb] = lienzo(384, 256);
  xb.fillStyle = '#ece8df'; xb.fillRect(0, 0, 384, 256);
  for (let k = 0; k < 3; k++) {
    const x0 = k * 128 + 12, w = 104;
    const gb = xb.createLinearGradient(0, 14, 0, 242);
    gb.addColorStop(0, '#6a7c8c'); gb.addColorStop(0.5, '#2c3640'); gb.addColorStop(1, '#1d2329');
    xb.fillStyle = gb; xb.fillRect(x0, 14, w, 228);
    xb.fillStyle = '#ece8df';
    xb.fillRect(x0 + w / 2 - 3, 14, 6, 228);
    xb.fillRect(x0, 68, w, 6);
  }
  const bow = tex(cB, { repeat: false, aniso: 4 });
  const color = tex(cC, { aniso: 8 });
  const alto = tex(cA, { srgb: false, aniso: 4 });
  const rug = tex(cR, { srgb: false, aniso: 4 });
  for (const t of [color, alto, rug]) t.wrapT = THREE.ClampToEdgeWrapping;
  return { color, alto, rug, bow };
}

// Pintor de módulos de fachada clásica: dibuja en metros sobre tres lienzos a la vez
// (color, relieve para bumpMap y rugosidad en el canal verde).
function pintorFachada(W, H, BW, BH, semilla) {
  const kx = W / BW, ky = H / BH;
  const X = (m) => m * kx, Y = (m) => (BH - m) * ky;
  const [cC, xc] = lienzo(W, H), [cA, xa] = lienzo(W, H), [cR, xr] = lienzo(W, H);
  const r = rng(semilla);
  const rect = (x0, y0, x1, y1, col, alt, rug) => {
    const px = X(x0), py = Y(y1), pw = X(x1) - X(x0), ph = Y(y0) - Y(y1);
    if (col) { xc.fillStyle = col; xc.fillRect(px, py, pw, ph); }
    if (alt != null) { xa.fillStyle = `rgb(${alt},${alt},${alt})`; xa.fillRect(px, py, pw, ph); }
    if (rug != null) { xr.fillStyle = `rgb(0,${rug},0)`; xr.fillRect(px, py, pw, ph); }
  };
  // sombra difusa bajo una moldura (y = borde inferior de la moldura, h = largo de la sombra en m)
  const sombra = (x0, x1, y, h, a = 0.4) => {
    const g = xc.createLinearGradient(0, Y(y), 0, Y(y - h));
    g.addColorStop(0, `rgba(45,40,34,${a})`); g.addColorStop(1, 'rgba(45,40,34,0)');
    xc.fillStyle = g; xc.fillRect(X(x0), Y(y), X(x1) - X(x0), h * ky);
  };
  // ventana de vidrio repartido con carpintería, marco de piedra opcional
  const ventana = (x0, x1, y0, y1, { cols = 2, filas = 3, travesano = 0.78, marco = '#ffffff', piedra = null, madera = false } = {}) => {
    if (piedra) rect(x0 - 0.18, y0 - 0.1, x1 + 0.18, y1 + 0.16, piedra, 205, 200);
    rect(x0, y0, x1, y1, '#3a3935', 40, 120);
    const g = xc.createLinearGradient(0, Y(y1), 0, Y(y0));
    g.addColorStop(0, '#7d8e9c'); g.addColorStop(0.4, '#33404b'); g.addColorStop(1, '#1b2127');
    xc.fillStyle = g; xc.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1));
    xr.fillStyle = 'rgb(0,28,0)'; xr.fillRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1));
    // reflejos suaves
    xc.globalAlpha = 0.12; xc.fillStyle = '#dfe8ef';
    xc.beginPath(); xc.moveTo(X(x0), Y(y0 + (y1 - y0) * 0.3)); xc.lineTo(X(x0 + (x1 - x0) * 0.5), Y(y1)); xc.lineTo(X(x0 + (x1 - x0) * 0.75), Y(y1)); xc.lineTo(X(x0), Y(y0 + (y1 - y0) * 0.05)); xc.fill();
    xc.globalAlpha = 1;
    const c = madera ? '#4a3626' : marco, t = 0.045;
    const yt = y0 + (y1 - y0) * travesano;
    rect(x0, y0, x0 + 0.07, y1, c, 75, 150); rect(x1 - 0.07, y0, x1, y1, c, 75, 150);
    rect(x0, y0, x1, y0 + 0.08, c, 75, 150); rect(x0, y1 - 0.07, x1, y1, c, 75, 150);
    rect(x0, yt - t, x1, yt + t, c, 75, 150);
    for (let i = 1; i < cols; i++) { const xx = x0 + ((x1 - x0) * i) / cols; rect(xx - t, y0, xx + t, y1, c, 75, 150); }
    for (let j = 1; j < filas; j++) { const yy = y0 + ((yt - y0) * j) / filas; rect(x0, yy - t * 0.7, x1, yy + t * 0.7, c, 75, 150); }
    sombra(x0, x1, y1 - 0.07, 0.22, 0.45);
  };
  // tablero rehundido (paños bajo las ventanas)
  const tablero = (x0, x1, y0, y1, base) => {
    rect(x0, y0, x1, y1, base, 120, null);
    xc.strokeStyle = 'rgba(60,55,48,0.35)'; xc.lineWidth = 1.5;
    xc.strokeRect(X(x0) + 1, Y(y1) + 1, X(x1) - X(x0) - 2, Y(y0) - Y(y1) - 2);
    xc.strokeStyle = 'rgba(255,255,255,0.35)';
    xc.strokeRect(X(x0) + 3, Y(y1) + 3, X(x1) - X(x0) - 6, Y(y0) - Y(y1) - 6);
  };
  const fin = (aniso = 8) => {
    const color = tex(cC, { aniso });
    const alto = tex(cA, { srgb: false, aniso: 4 });
    const rug = tex(cR, { srgb: false, aniso: 4 });
    for (const t of [color, alto, rug]) t.wrapT = THREE.ClampToEdgeWrapping;
    return { color, alto, rug };
  };
  return { W, H, X, Y, kx, ky, xc, xa, xr, r, rect, sombra, ventana, tablero, fin };
}

// Plaza Hotel (hoy Park Hyatt) sobre calle Chile: fachada blanca académica francesa de 1922.
// Módulo de 3,8 m x 12 m: pilastras con tablero, ventanas altas de vidrio repartido con
// guardapolvos sobre ménsulas, imposta, arquitrabe y friso; arriba va la balaustrada (geometría).
export function texPlazaHotel() {
  const P = pintorFachada(256, 768, 3.8, 12, 1922);
  const { rect, sombra, ventana, tablero, xc } = P;
  const BLANCO = '#ebe9e4', CLARO = '#f5f4f0';
  rect(0, 0, 3.8, 12, BLANCO, 150, 215);
  ruido(xc, P.W, P.H, 1800, ['#e2e0da', '#f2f1ed', '#dcdad4'], 1, 3, 0.18, P.r);
  // pilastras en los bordes del módulo
  for (const [a, b] of [[0, 0.4], [3.4, 3.8]]) {
    rect(a, 0.6, b, 9.9, CLARO, 185, null);
    tablero(a + 0.08, b - 0.08, 1.4, 9.2, '#efede9');
    sombra(a, b, 0.6, 0.0);
  }
  rect(0, 0, 3.8, 0.6, '#d6d4ce', 175, 170);
  // planta baja
  tablero(1.2, 2.6, 0.75, 1.4, '#e6e4df');
  rect(1.0, 1.45, 2.8, 1.6, CLARO, 220, 200);
  ventana(1.18, 2.62, 1.6, 4.7, { cols: 2, filas: 3, piedra: CLARO });
  rect(0.95, 4.9, 2.85, 5.12, CLARO, 235, 200); sombra(0.95, 2.85, 4.9, 0.18);
  for (const x of [0.98, 2.67]) rect(x, 4.6, x + 0.15, 4.9, '#f1efea', 220, 200);
  // imposta
  rect(0, 5.5, 3.8, 5.85, CLARO, 235, 200); sombra(0, 3.8, 5.5, 0.25);
  // planta alta
  tablero(1.25, 2.55, 5.95, 6.3, '#e6e4df');
  rect(1.05, 6.32, 2.75, 6.45, CLARO, 220, 200);
  ventana(1.22, 2.58, 6.45, 9.15, { cols: 2, filas: 2, piedra: CLARO });
  rect(1.0, 9.3, 2.8, 9.52, CLARO, 235, 200); sombra(1.0, 2.8, 9.3, 0.16);
  // arquitrabe, friso y cornisa
  rect(0, 9.9, 3.8, 10.3, '#f1f0ec', 200, 205); sombra(0, 3.8, 9.9, 0.15, 0.25);
  rect(0, 10.3, 3.8, 10.95, BLANCO, 170, 215);
  rect(0, 10.95, 3.8, 11.4, CLARO, 250, 200); sombra(0, 3.8, 10.95, 0.35, 0.5);
  rect(0, 11.4, 3.8, 12, '#e4e2dc', 160, 215);
  return P.fin();
}

// Teatro Independencia: piedra rosada con almohadillado horizontal, zócalo de granito gris verdoso,
// vidrieras abajo y ventanales altos con ménsulas. Módulo de 3,6 m x 15 m.
export function texTeatroIndependencia() {
  const P = pintorFachada(256, 1024, 3.6, 15, 1925);
  const { rect, sombra, ventana, xc, xa } = P;
  const PIEDRA = '#d0b8a6';
  rect(0, 0, 3.6, 15, PIEDRA, 150, 220);
  ruido(xc, P.W, P.H, 2400, ['#c6ad9b', '#d9c3b2', '#bfa593', '#d4bcaa'], 1, 3, 0.25, P.r);
  // almohadillado: buñas horizontales cada 0,6 m
  for (let y = 1.5; y < 13; y += 0.6) {
    xc.fillStyle = 'rgba(70,55,45,0.45)'; xc.fillRect(0, P.Y(y) - 1.5, P.W, 2.5);
    xc.fillStyle = 'rgba(255,245,235,0.25)'; xc.fillRect(0, P.Y(y) + 1, P.W, 1);
    xa.fillStyle = 'rgb(95,95,95)'; xa.fillRect(0, P.Y(y) - 1.5, P.W, 2.5);
  }
  // zócalo de granito
  rect(0, 0, 3.6, 0.9, '#7f8985', 175, 130);
  ruido(xc, P.W, P.H, 500, ['#6c7672', '#909a96'], 1, 2, 0.5, P.r);
  rect(0, 0.9, 3.6, 1.05, '#d8c8ba', 215, 200);
  // vidriera de planta baja con marco de madera oscura
  ventana(1.05, 2.55, 1.15, 3.7, { cols: 1, filas: 1, travesano: 0.85, madera: true });
  rect(0.9, 3.75, 2.7, 3.95, '#d6c6b7', 225, 200); sombra(0.9, 2.7, 3.75, 0.15);
  // ventanal alto con alféizar sobre ménsulas y guardapolvo
  rect(0.95, 8.25, 2.65, 8.45, '#d9c9bb', 225, 200);
  for (const x of [1.0, 2.45]) rect(x, 7.8, x + 0.15, 8.25, '#d4c4b5', 215, 200);
  ventana(1.12, 2.48, 8.45, 11.0, { cols: 2, filas: 2, piedra: '#d6c6b8' });
  rect(0.95, 11.25, 2.65, 11.5, '#dacbbd', 235, 200); sombra(0.95, 2.65, 11.25, 0.18);
  // cornisa y parapeto
  rect(0, 13.0, 3.6, 13.6, '#d2c1b2', 190, 210);
  rect(0, 13.6, 3.6, 14.1, '#dccdbf', 250, 200); sombra(0, 3.6, 13.6, 0.35, 0.5);
  rect(0, 14.1, 3.6, 15, '#c6b4a4', 160, 220);
  return P.fin();
}

// Inscripción tallada en un friso (texto oscuro con sombra de bajorrelieve)
export function texInscripcion(texto, fondo, ancho = 1024, alto = 96) {
  const [c, x] = lienzo(ancho, alto);
  x.fillStyle = fondo; x.fillRect(0, 0, ancho, alto);
  x.font = `600 ${Math.round(alto * 0.62)}px Georgia, 'Times New Roman', serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const sp = Math.round(alto * 0.14);
  x.letterSpacing = `${sp}px`;
  x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillText(texto, ancho / 2 + 2, alto / 2 + 3);
  x.fillStyle = 'rgba(60,50,40,0.7)'; x.fillText(texto, ancho / 2, alto / 2);
  return tex(c, { repeat: false, aniso: 8 });
}

// Banco de la Nación, sucursal Mendoza (Necochea y 9 de Julio): piedra gris clara sobre un alto
// zócalo de granito rojo oscuro. Módulo de 4 m x 13,2 m: ventanal en arco de medio punto con reja
// baja y clave, arquitrabe y friso lisos, y ático macizo con un tablero rehundido. Las columnas
// adosadas que separan los módulos, la cornisa con dentículos y las balaustradas van en geometría.
export function texBancoNacion() {
  const PI = Math.PI;
  const P = pintorFachada(256, 1024, 4.0, 13.2, 1941);
  const { rect, sombra, xc, xa, xr, X, Y, kx, ky } = P;
  const PIEDRA = '#cfccc4';
  rect(0, 0, 4.0, 13.2, PIEDRA, 150, 215);
  ruido(xc, P.W, P.H, 2600, ['#c6c3bb', '#d8d5ce', '#bfbcb4', '#d3d0c8'], 1, 3, 0.22, P.r);
  // sillería fina: hiladas cada 0,55 m y juntas verticales alternadas
  for (let y = 1.6, k = 0; y < 10; y += 0.55, k++) {
    xc.fillStyle = 'rgba(80,78,72,0.32)'; xc.fillRect(0, Y(y) - 1, P.W, 1.6);
    xa.fillStyle = 'rgb(118,118,118)'; xa.fillRect(0, Y(y) - 1, P.W, 1.6);
    for (let x = (k % 2) * 0.6; x < 4; x += 1.2) { xc.fillRect(X(x), Y(y + 0.55), 1.2, 0.55 * ky); }
  }
  // franjas de las columnas adosadas (un poco más claras, sin juntas)
  for (const [a, b] of [[0, 0.55], [3.45, 4.0]]) rect(a, 1.6, b, 10.0, '#d6d3cc', 165, 205);
  // zócalo de granito rojo pulido con juntas
  rect(0, 0, 4.0, 1.6, '#764a40', 175, 70);
  const r = P.r;
  for (let i = 0; i < 700; i++) {
    xc.fillStyle = ['#5e3a33', '#8a5a4e', '#4f302a', '#9a6a5c'][(r() * 4) | 0];
    xc.globalAlpha = 0.5; xc.fillRect(r() * P.W, Y(r() * 1.6), 1 + r() * 2, 1 + r() * 2);
  }
  xc.globalAlpha = 1;
  xc.fillStyle = 'rgba(30,18,15,0.6)'; xc.fillRect(0, Y(0.8) - 1, P.W, 1.5); xc.fillRect(X(2.0) - 0.5, Y(1.6), 1.5, 1.6 * ky);
  rect(0, 1.5, 4.0, 1.62, '#84574c', 200, 60); sombra(0, 4, 1.5, 0.1, 0.3);
  // ventanal en arco: antepecho, vano con carpintería oscura, reja baja y clave
  const x0 = 1.0, x1 = 3.0, yA = 2.15, yR = 7.7, rad = (x1 - x0) / 2, xm = (x0 + x1) / 2;
  rect(x0 - 0.2, 1.95, x1 + 0.2, 2.15, '#dbd8d1', 215, 200); sombra(x0 - 0.2, x1 + 0.2, 1.95, 0.15);
  // moldura del arco (archivolta)
  const arco = (ctx, ext, y0) => {
    ctx.beginPath();
    ctx.moveTo(X(x0 - ext), Y(y0)); ctx.lineTo(X(x0 - ext), Y(yR));
    ctx.ellipse(X(xm), Y(yR), (rad + ext) * kx, (rad + ext) * ky, 0, PI, 0);
    ctx.lineTo(X(x1 + ext), Y(y0)); ctx.closePath();
  };
  xc.fillStyle = '#dcd9d2'; arco(xc, 0.22, yA); xc.fill();
  xa.fillStyle = 'rgb(200,200,200)'; arco(xa, 0.22, yA); xa.fill();
  const g = xc.createLinearGradient(0, Y(yR + rad), 0, Y(yA));
  g.addColorStop(0, '#7f909d'); g.addColorStop(0.35, '#3a4652'); g.addColorStop(1, '#1a1f25');
  xc.fillStyle = g; arco(xc, 0, yA); xc.fill();
  xa.fillStyle = 'rgb(40,40,40)'; arco(xa, 0, yA); xa.fill();
  xr.fillStyle = 'rgb(0,30,0)'; arco(xr, 0, yA); xr.fill();
  // carpintería: parteluz, travesaños y abanico
  const C = '#2b2a28', t = 0.05;
  rect(xm - t, yA, xm + t, yR + rad, C, 70, 150);
  for (const y of [4.0, 6.0, yR]) rect(x0, y - t, x1, y + t, C, 70, 150);
  xc.strokeStyle = C; xc.lineWidth = 0.09 * kx;
  for (let k = 1; k < 4; k++) {
    const a = PI + (k * PI) / 4;
    xc.beginPath(); xc.moveTo(X(xm), Y(yR)); xc.lineTo(X(xm + Math.cos(a) * rad), Y(yR - Math.sin(a) * rad)); xc.stroke();
  }
  xc.globalAlpha = 0.12; xc.fillStyle = '#e4ecf2';
  xc.fillRect(X(x0 + 0.1), Y(yR), X(xm - 0.15) - X(x0 + 0.1), (yR - 4.2) * ky);
  xc.globalAlpha = 1;
  // reja baja de hierro
  rect(x0, 3.4, x1, 3.48, '#1d1d1c', 90, 120);
  for (let x = x0 + 0.1; x < x1; x += 0.13) rect(x - 0.016, yA, x + 0.016, 3.45, '#1d1d1c', 90, 120);
  // clave y ménsula sobre el arco
  rect(xm - 0.2, yR + rad - 0.05, xm + 0.2, yR + rad + 0.55, '#e0ddd6', 235, 200);
  sombra(xm - 0.2, xm + 0.2, yR + rad - 0.05, 0.2, 0.35);
  // arquitrabe con dos fajas y friso liso
  rect(0, 10.0, 4.0, 10.25, '#d4d1ca', 190, 205);
  rect(0, 10.25, 4.0, 10.55, '#dad7d0', 205, 205); sombra(0, 4, 10.0, 0.18, 0.3);
  rect(0, 10.55, 4.0, 11.15, '#d2cfc8', 170, 215);
  // ático macizo con tablero rehundido y albardilla
  rect(0, 11.7, 4.0, 13.2, '#cbc8c0', 160, 220);
  P.tablero(0.5, 3.5, 12.0, 12.85, '#c6c3bb');
  rect(0, 12.95, 4.0, 13.2, '#d8d5ce', 220, 200);
  return P.fin();
}

// ------------------------------------------------------------------ más edificios emblemáticos
// Arco de medio punto u ojival (punta) en los tres lienzos del pintor de fachadas
function arcoPintor(P, x0, x1, y0, yR, ext, { punta = false, col, alt, rug }) {
  const { xc, xa, xr, X, Y, kx, ky } = P;
  const rad = (x1 - x0) / 2, xm = (x0 + x1) / 2;
  const camino = (ctx) => {
    ctx.beginPath();
    ctx.moveTo(X(x0 - ext), Y(y0)); ctx.lineTo(X(x0 - ext), Y(yR));
    if (punta) {
      const h = (rad + ext) * 1.5;
      ctx.quadraticCurveTo(X(x0 - ext), Y(yR + h * 0.65), X(xm), Y(yR + h));
      ctx.quadraticCurveTo(X(x1 + ext), Y(yR + h * 0.65), X(x1 + ext), Y(yR));
    } else {
      ctx.ellipse(X(xm), Y(yR), (rad + ext) * kx, (rad + ext) * ky, 0, Math.PI, 0);
    }
    ctx.lineTo(X(x1 + ext), Y(y0)); ctx.closePath();
  };
  if (col) { if (typeof col === 'string') xc.fillStyle = col; else xc.fillStyle = col(xc); camino(xc); xc.fill(); }
  if (alt != null) { xa.fillStyle = `rgb(${alt},${alt},${alt})`; camino(xa); xa.fill(); }
  if (rug != null) { xr.fillStyle = `rgb(0,${rug},0)`; camino(xr); xr.fill(); }
}
const vidrioArco = (P, yA, yB) => (x) => {
  const g = x.createLinearGradient(0, P.Y(yB), 0, P.Y(yA));
  g.addColorStop(0, '#7f909d'); g.addColorStop(0.35, '#3a4652'); g.addColorStop(1, '#1a1f25');
  return g;
};

// Basílica de San Francisco (España y Necochea, 1875): neorrománica, revoque color piedra clara, con
// lesenas, ventanales de medio punto con archivolta, friso de arquillos ciegos y cornisa. Módulo 5 x 15 m.
export function texSanFrancisco() {
  const P = pintorFachada(256, 768, 5, 15, 1875);
  const { rect, sombra, xc } = P;
  const BASE = '#d9c6a0', CLARO = '#e3d3b2';
  rect(0, 0, 5, 15, BASE, 150, 215);
  ruido(xc, P.W, P.H, 2200, ['#cfbb94', '#e0cfac', '#c8b48c', '#d4c19b'], 1, 3, 0.22, P.r);
  // zócalo almohadillado
  rect(0, 0, 5, 1.4, '#bba985', 170, 190);
  for (let y = 0.45; y < 1.4; y += 0.45) { xc.fillStyle = 'rgba(70,58,40,0.4)'; xc.fillRect(0, P.Y(y) - 1, P.W, 2); }
  rect(0, 1.4, 5, 1.6, CLARO, 220, 200); sombra(0, 5, 1.4, 0.15);
  // lesenas en los bordes
  for (const [a, b] of [[0, 0.6], [4.4, 5]]) rect(a, 1.6, b, 12.4, CLARO, 185, 205);
  // ventanal de medio punto con archivolta escalonada y alféizar
  const x0 = 1.65, x1 = 3.35, yA = 4.2, yR = 9.6;
  rect(x0 - 0.3, yA - 0.25, x1 + 0.3, yA, CLARO, 220, 200); sombra(x0 - 0.3, x1 + 0.3, yA - 0.25, 0.15);
  arcoPintor(P, x0, x1, yA, yR, 0.38, { col: CLARO, alt: 215, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0.18, { col: '#cdb990', alt: 180, rug: 205 });
  arcoPintor(P, x0, x1, yA, yR, 0, { col: vidrioArco(P, yA, yR + 0.85), alt: 40, rug: 30 });
  rect(2.47, yA, 2.53, yR + 0.85, '#2b2a28', 70, 150);
  for (const y of [6.0, 7.8, yR]) rect(x0, y - 0.03, x1, y + 0.03, '#2b2a28', 70, 150);
  // friso de arquillos ciegos (lombardos) bajo la cornisa
  rect(0, 12.4, 5, 13.3, CLARO, 175, 205);
  for (let x = 0.1; x < 4.95; x += 0.62) {
    arcoPintor(P, x + 0.06, x + 0.56, 12.5, 12.9, 0, { col: '#c4b089', alt: 120, rug: 210 });
  }
  rect(0, 13.3, 5, 13.9, '#e6d7b8', 250, 200); sombra(0, 5, 13.3, 0.35, 0.45);
  rect(0, 13.9, 5, 15, BASE, 160, 215);
  return P.fin();
}

// Iglesia del Sagrado Corazón (Jesuitas, San Martín y Colón): neogótica de inspiración inglesa,
// piedra gris cálida, ventanales ojivales con parteluz y rosetón chico, contrafuertes (en geometría).
export function texJesuitas() {
  const P = pintorFachada(256, 768, 4.5, 15, 1920);
  const { rect, sombra, xc } = P;
  const PIEDRA = '#c8bfae', CLARA = '#d6cebf';
  rect(0, 0, 4.5, 15, PIEDRA, 150, 220);
  ruido(xc, P.W, P.H, 2600, ['#bdb3a1', '#d1c9b9', '#b5ab99', '#c3baa8'], 1, 3, 0.25, P.r);
  // sillares
  for (let y = 1.2, k = 0; y < 13; y += 0.5, k++) {
    xc.fillStyle = 'rgba(70,64,54,0.25)'; xc.fillRect(0, P.Y(y) - 1, P.W, 1.5);
    for (let x = (k % 2) * 0.45; x < 4.5; x += 0.9) xc.fillRect(P.X(x), P.Y(y + 0.5), 1.2, 0.5 * P.ky);
  }
  rect(0, 0, 4.5, 1.2, '#9e9688', 170, 180);
  rect(0, 1.2, 4.5, 1.35, CLARA, 220, 200); sombra(0, 4.5, 1.2, 0.12);
  // ventanal ojival con doble lanceta y óculo
  const x0 = 1.35, x1 = 3.15, yA = 3.8, yR = 9.4;
  rect(x0 - 0.25, yA - 0.2, x1 + 0.25, yA, CLARA, 220, 200);
  arcoPintor(P, x0, x1, yA, yR, 0.22, { punta: true, col: CLARA, alt: 215, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0, { punta: true, col: vidrioArco(P, yA, yR + 1.4), alt: 40, rug: 30 });
  const xm = (x0 + x1) / 2;
  rect(xm - 0.06, yA, xm + 0.06, yR + 0.2, '#b5ab99', 150, 200);
  for (const [a, b] of [[x0 + 0.05, xm - 0.06], [xm + 0.06, x1 - 0.05]]) {
    arcoPintor(P, a, b, yR - 0.6, yR - 0.2, 0.0, { punta: true, col: null });
    rect(a, yR - 0.35, b, yR - 0.25, '#b5ab99', 150, 200);
  }
  xc.strokeStyle = '#b5ab99'; xc.lineWidth = 0.08 * P.kx;
  xc.beginPath(); xc.arc(P.X(xm), P.Y(yR + 0.75), 0.38 * P.kx, 0, Math.PI * 2); xc.stroke();
  // goterón sobre el arco y cornisa con canecillos
  rect(0, 12.6, 4.5, 13.1, CLARA, 235, 200); sombra(0, 4.5, 12.6, 0.3, 0.45);
  for (let x = 0.15; x < 4.4; x += 0.5) rect(x, 12.35, x + 0.18, 12.6, CLARA, 220, 200);
  rect(0, 13.1, 4.5, 15, PIEDRA, 160, 220);
  return P.fin();
}

// Catedral de Loreto: neoclásica, revoque blanco cálido con pilastras, ventanales de medio punto
// con guardapolvo, entablamento y ático. Módulo 4,5 x 15 m.
export function texLoreto() {
  const P = pintorFachada(256, 768, 4.5, 15, 1886);
  const { rect, sombra, tablero, xc } = P;
  const BASE = '#e8dfcb', CLARO = '#f1eadb';
  rect(0, 0, 4.5, 15, BASE, 150, 215);
  ruido(xc, P.W, P.H, 1800, ['#ddd3be', '#efe7d6', '#d8ceb8'], 1, 3, 0.18, P.r);
  rect(0, 0, 4.5, 1.1, '#bdb5a5', 170, 180);
  rect(0, 1.1, 4.5, 1.3, CLARO, 220, 200); sombra(0, 4.5, 1.1, 0.12);
  for (const [a, b] of [[0, 0.55], [3.95, 4.5]]) { rect(a, 1.3, b, 11.4, CLARO, 185, 205); tablero(a + 0.08, b - 0.08, 2.0, 10.8, '#ece4d3'); }
  const x0 = 1.45, x1 = 3.05, yA = 4.6, yR = 9.2;
  tablero(x0, x1, 3.4, 4.3, '#e2d9c5');
  rect(x0 - 0.25, yA - 0.2, x1 + 0.25, yA, CLARO, 220, 200); sombra(x0 - 0.25, x1 + 0.25, yA - 0.2, 0.15);
  arcoPintor(P, x0, x1, yA, yR, 0.2, { col: CLARO, alt: 215, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0, { col: vidrioArco(P, yA, yR + 0.8), alt: 40, rug: 30 });
  rect(2.22, yA, 2.28, yR + 0.8, '#2b2a28', 70, 150);
  rect(x0, yR - 0.03, x1, yR + 0.03, '#2b2a28', 70, 150);
  rect(2.05, yR + 0.7, 2.45, yR + 1.2, CLARO, 235, 200);
  rect(0, 11.4, 4.5, 11.8, CLARO, 200, 205); sombra(0, 4.5, 11.4, 0.15, 0.25);
  rect(0, 11.8, 4.5, 12.5, BASE, 170, 215);
  rect(0, 12.5, 4.5, 13.0, CLARO, 250, 200); sombra(0, 4.5, 12.5, 0.35, 0.5);
  rect(0, 13.0, 4.5, 15, '#e2d8c3', 160, 215);
  tablero(0.6, 3.9, 13.3, 14.6, '#ddd3be');
  return P.fin();
}

// Pasaje San Martín (1926): ecléctico afrancesado. Planta baja de doble altura con vidrieras en
// arco, tres pisos con ventanas balconeras y herrería, pilastras y cornisa. Módulo 4 x 17 m;
// la franja 13,2–17 m es un piso tipo que se repite en la torre de la esquina.
export function texPasaje() {
  const P = pintorFachada(256, 1024, 4, 17, 1926);
  const { rect, sombra, ventana, tablero, xc } = P;
  const BASE = '#e5d9c0', CLARO = '#efe6d2';
  rect(0, 0, 4, 17, BASE, 150, 215);
  ruido(xc, P.W, P.H, 2000, ['#dccfb4', '#ece2cc', '#d6c8ac'], 1, 3, 0.2, P.r);
  // planta baja: buñas, vidriera en arco rebajado y cartela
  for (let y = 0.6; y < 5.4; y += 0.6) { xc.fillStyle = 'rgba(80,66,46,0.35)'; xc.fillRect(0, P.Y(y) - 1, P.W, 2); }
  rect(0, 0, 4, 0.5, '#9d968a', 170, 170);
  arcoPintor(P, 0.55, 3.45, 0.5, 4.2, 0.2, { col: CLARO, alt: 215, rug: 200 });
  arcoPintor(P, 0.55, 3.45, 0.5, 4.2, 0, { col: vidrioArco(P, 0.5, 5.65), alt: 40, rug: 30 });
  rect(0.55, 3.3, 3.45, 3.38, '#3a2c20', 70, 150);
  rect(1.97, 0.5, 2.03, 5.6, '#3a2c20', 70, 150);
  rect(1.8, 5.45, 2.2, 5.85, CLARO, 235, 200);
  rect(0, 5.85, 4, 6.2, CLARO, 235, 200); sombra(0, 4, 5.85, 0.25, 0.4);
  // pilastras de los pisos
  for (const [a, b] of [[0, 0.45], [3.55, 4]]) rect(a, 6.2, b, 15.6, CLARO, 185, 205);
  // pisos 1 a 3 (3,7 m): balconera con dintel ornamentado, la baranda la pone la geometría
  for (const y0 of [6.2, 9.7, 13.2]) {
    ventana(1.25, 2.75, y0 + 0.25, y0 + 2.75, { cols: 2, filas: 2, travesano: 0.8, madera: true, piedra: CLARO });
    rect(1.0, y0 + 2.9, 3.0, y0 + 3.1, CLARO, 235, 200); sombra(1.0, 3.0, y0 + 2.9, 0.15);
    xc.fillStyle = 'rgba(150,120,80,0.35)';
    xc.beginPath(); xc.ellipse(P.X(2), P.Y(y0 + 3.25), 0.35 * P.kx, 0.14 * P.ky, 0, 0, Math.PI * 2); xc.fill();
    tablero(0.6, 1.05, y0 + 0.4, y0 + 2.6, '#e8dcc4'); tablero(2.95, 3.4, y0 + 0.4, y0 + 2.6, '#e8dcc4');
  }
  rect(0, 15.6, 4, 16.0, CLARO, 220, 205);
  rect(0, 16.0, 4, 16.5, '#f2eadb', 250, 200); sombra(0, 4, 16.0, 0.3, 0.45);
  rect(0, 16.5, 4, 17, BASE, 160, 215);
  return P.fin();
}

// Edificio Gómez (1954): cuerpo racionalista blanco con contrafuertes verticales (en geometría),
// bandas de ventanas con antepechos grises y planta baja vidriada. Módulo 3 x 34 m.
export function texGomez() {
  const P = pintorFachada(128, 1024, 3, 34, 1954);
  const { rect, sombra, xc } = P;
  const BLANCO = '#e8e5dd';
  rect(0, 0, 3, 34, BLANCO, 160, 210);
  ruido(xc, P.W, P.H, 1500, ['#dedbd2', '#efece6', '#d6d2c8'], 1, 2, 0.2, P.r);
  // planta baja vidriada
  rect(0.3, 0.3, 2.7, 4.0, '#2c3540', 40, 40);
  const g = xc.createLinearGradient(0, P.Y(4), 0, P.Y(0.3));
  g.addColorStop(0, '#73828f'); g.addColorStop(1, '#1d242b'); xc.fillStyle = g; xc.fillRect(P.X(0.3), P.Y(4), P.X(2.7) - P.X(0.3), 3.7 * P.ky);
  rect(1.47, 0.3, 1.53, 4.0, '#20252a', 70, 150);
  rect(0, 4.0, 3, 4.6, '#d8d4ca', 230, 200); sombra(0, 3, 4.0, 0.2, 0.4);
  // once pisos de oficinas
  const hp = (33.2 - 4.6) / 11;
  for (let k = 0; k < 11; k++) {
    const y0 = 4.6 + k * hp;
    rect(0.45, y0, 2.55, y0 + 0.85, '#bfbab0', 130, 200);
    const yv = y0 + 0.85, yv1 = y0 + hp - 0.15;
    const gv = xc.createLinearGradient(0, P.Y(yv1), 0, P.Y(yv));
    gv.addColorStop(0, '#8395a3'); gv.addColorStop(0.5, '#3b4753'); gv.addColorStop(1, '#232a31');
    xc.fillStyle = gv; xc.fillRect(P.X(0.45), P.Y(yv1), P.X(2.55) - P.X(0.45), (yv1 - yv) * P.ky);
    rect(0.45, yv, 0.5, yv1, '#e9e6df', 80, 150); rect(2.5, yv, 2.55, yv1, '#e9e6df', 80, 150);
    rect(1.47, yv, 1.53, yv1, '#e9e6df', 80, 150);
    P.xr.fillStyle = 'rgb(0,30,0)'; P.xr.fillRect(P.X(0.5), P.Y(yv1), P.X(2.5) - P.X(0.5), (yv1 - yv) * P.ky);
    sombra(0.45, 2.55, yv1, 0.12, 0.3);
  }
  rect(0, 33.2, 3, 34, '#f0ede6', 240, 200);
  return P.fin();
}

// Correo Argentino (San Martín y Colón, 1951): monumental moderno, revestido de mármol gris claro,
// grandes ventanales verticales de varios pisos y planta baja vidriada. Módulo 4,2 x 21 m.
export function texCorreo() {
  const P = pintorFachada(256, 1024, 4.2, 21, 1951);
  const { rect, sombra, xc } = P;
  const MARMOL = '#dcd9d1';
  rect(0, 0, 4.2, 21, MARMOL, 160, 190);
  ruido(xc, P.W, P.H, 2600, ['#d2cfc6', '#e6e3dc', '#c9c6bd', '#ecebe6'], 1, 4, 0.25, P.r);
  // vetas del mármol y juntas de placas
  xc.strokeStyle = 'rgba(150,146,138,0.25)'; xc.lineWidth = 1;
  for (let k = 0; k < 40; k++) {
    const x = P.r() * P.W, y = P.r() * P.H;
    xc.beginPath(); xc.moveTo(x, y); xc.bezierCurveTo(x + 20, y + 10, x - 10, y + 30, x + 15, y + 50); xc.stroke();
  }
  for (let y = 1.2; y < 21; y += 1.2) { xc.fillStyle = 'rgba(120,116,108,0.3)'; xc.fillRect(0, P.Y(y), P.W, 1); }
  rect(0, 0, 4.2, 0.8, '#8e8a84', 170, 120);
  // planta baja vidriada
  rect(0.6, 0.8, 3.6, 5.2, '#2a333c', 40, 40);
  const g = xc.createLinearGradient(0, P.Y(5.2), 0, P.Y(0.8));
  g.addColorStop(0, '#71808d'); g.addColorStop(1, '#1d242b'); xc.fillStyle = g; xc.fillRect(P.X(0.6), P.Y(5.2), P.X(3.6) - P.X(0.6), 4.4 * P.ky);
  for (const x of [1.6, 2.6]) rect(x - 0.03, 0.8, x + 0.03, 5.2, '#30343a', 70, 150);
  rect(0, 5.2, 4.2, 5.8, '#e4e1da', 230, 190); sombra(0, 4.2, 5.2, 0.2, 0.35);
  // ventanal vertical de cuatro pisos con montantes de bronce oscuro
  const x0 = 1.0, x1 = 3.2, y0 = 6.6, y1 = 18.6;
  const gv = xc.createLinearGradient(0, P.Y(y1), 0, P.Y(y0));
  gv.addColorStop(0, '#8496a4'); gv.addColorStop(0.4, '#3b4855'); gv.addColorStop(1, '#222930');
  xc.fillStyle = gv; xc.fillRect(P.X(x0), P.Y(y1), P.X(x1) - P.X(x0), (y1 - y0) * P.ky);
  P.xa.fillStyle = 'rgb(50,50,50)'; P.xa.fillRect(P.X(x0), P.Y(y1), P.X(x1) - P.X(x0), (y1 - y0) * P.ky);
  P.xr.fillStyle = 'rgb(0,30,0)'; P.xr.fillRect(P.X(x0), P.Y(y1), P.X(x1) - P.X(x0), (y1 - y0) * P.ky);
  for (let y = y0; y <= y1 + 0.01; y += 3) rect(x0, y - 0.12, x1, y + 0.12, '#4a4036', 90, 120);
  for (const x of [x0, 2.1, x1]) rect(x - 0.05, y0, x + 0.05, y1, '#4a4036', 90, 120);
  sombra(x0, x1, y1, 0.3, 0.4);
  rect(0, 19.6, 4.2, 20.2, '#e8e6e0', 240, 190); sombra(0, 4.2, 19.6, 0.25, 0.4);
  return P.fin();
}

// Colegio Nacional Agustín Álvarez (calle Chile, frente a la Plaza Independencia): edificio escolar
// académico de dos plantas, revoque color crema con buñas en la planta baja, ventanas de medio punto
// abajo y rectangulares con frontis curvo arriba, pilastras, entablamento y parapeto. Módulo 4 x 11 m.
export function texAgustinAlvarez() {
  const P = pintorFachada(256, 704, 4, 11, 1864);
  const { rect, sombra, ventana, tablero, xc, xa, X, Y } = P;
  const BASE = '#e0cdb0', CLARO = '#efe4cf';
  rect(0, 0, 4, 11, BASE, 150, 215);
  ruido(xc, P.W, P.H, 1800, ['#d6c2a4', '#e8d7bc', '#d0bb9c'], 1, 3, 0.2, P.r);
  // zócalo y planta baja almohadillada
  rect(0, 0, 4, 0.8, '#a59a8a', 170, 180);
  for (let y = 1.3; y < 5.3; y += 0.5) {
    xc.fillStyle = 'rgba(85,68,46,0.38)'; xc.fillRect(0, Y(y) - 1, P.W, 2);
    xa.fillStyle = 'rgb(100,100,100)'; xa.fillRect(0, Y(y) - 1, P.W, 2);
  }
  rect(0, 0.8, 4, 0.95, CLARO, 215, 200); sombra(0, 4, 0.8, 0.12);
  const x0 = 1.3, x1 = 2.7, yA = 1.35, yR = 3.9;
  rect(x0 - 0.2, yA - 0.18, x1 + 0.2, yA, CLARO, 220, 200);
  arcoPintor(P, x0, x1, yA, yR, 0.22, { col: CLARO, alt: 215, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0, { col: vidrioArco(P, yA, yR + 0.7), alt: 40, rug: 30 });
  rect(1.97, yA, 2.03, yR + 0.7, '#f1ece2', 70, 150);
  for (const y of [2.4, yR]) rect(x0, y - 0.03, x1, y + 0.03, '#f1ece2', 70, 150);
  rect(1.86, yR + 0.5, 2.14, yR + 0.95, CLARO, 235, 200);
  // imposta
  rect(0, 5.3, 4, 5.75, CLARO, 235, 200); sombra(0, 4, 5.3, 0.25, 0.4);
  // planta alta: pilastras con tablero y ventana con frontis curvo
  for (const [a, b] of [[0, 0.45], [3.55, 4]]) { rect(a, 5.75, b, 9.3, CLARO, 185, 205); tablero(a + 0.07, b - 0.07, 6.1, 9.0, '#ebdfc8'); }
  tablero(1.25, 2.75, 6.0, 6.45, '#d8c5a8');
  rect(1.1, 6.45, 2.9, 6.6, CLARO, 220, 200);
  ventana(1.3, 2.7, 6.6, 8.6, { cols: 2, filas: 2, piedra: CLARO, marco: '#f3efe7' });
  rect(1.1, 8.75, 2.9, 8.95, CLARO, 235, 200);
  xc.fillStyle = CLARO; xc.beginPath(); xc.ellipse(X(2), Y(8.95), 0.95 * P.kx, 0.4 * P.ky, 0, Math.PI, 0); xc.fill();
  xa.fillStyle = 'rgb(230,230,230)'; xa.beginPath(); xa.ellipse(X(2), Y(8.95), 0.95 * P.kx, 0.4 * P.ky, 0, Math.PI, 0); xa.fill();
  sombra(1.1, 2.9, 8.75, 0.15);
  // arquitrabe, friso, cornisa y parapeto
  rect(0, 9.3, 4, 9.6, CLARO, 200, 205); sombra(0, 4, 9.3, 0.12, 0.25);
  rect(0, 9.6, 4, 10.05, BASE, 170, 215);
  rect(0, 10.05, 4, 10.45, '#f3ead8', 250, 200); sombra(0, 4, 10.05, 0.3, 0.45);
  rect(0, 10.45, 4, 11, '#dccaae', 160, 215);
  return P.fin();
}

// Museo del Pasado Cuyano (Montevideo 544): casona de una planta de 1873, la casa más antigua del
// centro, de estilo italianizante: revoque ocre con pilastras blancas, ventanas altas con postigos de
// madera y rejas de hierro, guardapolvo sobre ménsulas y cornisa (la balaustrada va en geometría).
// Módulo 3,6 x 6,8 m.
export function texPasadoCuyano() {
  const P = pintorFachada(256, 512, 3.6, 6.8, 1873);
  const { rect, sombra, ventana, tablero, xc } = P;
  const BASE = '#d9b78c', CLARO = '#f1e8d8';
  rect(0, 0, 3.6, 6.8, BASE, 150, 220);
  ruido(xc, P.W, P.H, 1800, ['#cfac80', '#e0c198', '#c9a577', '#d5b285'], 1, 3, 0.25, P.r);
  rect(0, 0, 3.6, 0.6, '#9b8f80', 170, 180);
  rect(0, 0.6, 3.6, 0.72, CLARO, 215, 200); sombra(0, 3.6, 0.6, 0.1);
  for (const [a, b] of [[0, 0.4], [3.2, 3.6]]) { rect(a, 0.72, b, 5.2, CLARO, 185, 205); tablero(a + 0.07, b - 0.07, 1.0, 4.9, '#ebe1cf'); }
  // ventana alta con postigos abiertos y reja
  const x0 = 1.15, x1 = 2.45, y0 = 0.95, y1 = 4.1;
  rect(x0 - 0.5, y0, x0 - 0.06, y1, '#5b4632', 110, 170);
  rect(x1 + 0.06, y0, x1 + 0.5, y1, '#5b4632', 110, 170);
  for (const xa of [x0 - 0.5, x1 + 0.06]) for (let y = y0 + 0.15; y < y1; y += 0.22) rect(xa + 0.03, y, xa + 0.41, y + 0.07, '#4a3828', 90, 170);
  ventana(x0, x1, y0, y1, { cols: 2, filas: 3, travesano: 0.8, madera: true, piedra: CLARO });
  for (let x = x0 + 0.1; x < x1; x += 0.16) rect(x - 0.02, y0, x + 0.02, y1, '#1e1d1b', 200, 120);
  for (const y of [y0 + 0.25, (y0 + y1) / 2, y1 - 0.2]) rect(x0, y - 0.025, x1, y + 0.025, '#1e1d1b', 200, 120);
  // guardapolvo sobre ménsulas
  for (const x of [x0 - 0.15, x1]) rect(x, y1 + 0.15, x + 0.15, y1 + 0.5, CLARO, 220, 200);
  rect(x0 - 0.3, y1 + 0.5, x1 + 0.3, y1 + 0.72, CLARO, 240, 200); sombra(x0 - 0.3, x1 + 0.3, y1 + 0.5, 0.15);
  // cornisa y friso
  rect(0, 5.2, 3.6, 5.45, CLARO, 205, 205);
  rect(0, 5.45, 3.6, 5.85, BASE, 165, 220);
  rect(0, 5.85, 3.6, 6.25, '#f4ecdf', 250, 200); sombra(0, 3.6, 5.85, 0.3, 0.45);
  rect(0, 6.25, 3.6, 6.8, '#d4b183', 160, 220);
  return P.fin();
}

// Teatro Mendoza (ex Cine Center, 1949, calle San Juan): frente de reminiscencias art decó, revoque
// crema con estrías verticales, ventanas altas y angostas en bandas, puertas vidriadas con marcos de
// bronce. Módulo 4,5 x 15,5 m (la marquesina, las aletas escalonadas y el letrero van en geometría).
export function texTeatroMendoza() {
  const P = pintorFachada(256, 896, 4.5, 15.5, 1949);
  const { rect, sombra, xc, xa, xr, X, Y, ky } = P;
  const BASE = '#e6dcc8', CLARO = '#f2ebdd';
  rect(0, 0, 4.5, 15.5, BASE, 155, 210);
  ruido(xc, P.W, P.H, 1600, ['#ddd2bd', '#eee6d6', '#d6cbb5'], 1, 3, 0.18, P.r);
  // zócalo de granito y puertas vidriadas con marco de bronce
  rect(0, 0, 4.5, 0.45, '#4c4744', 175, 110);
  rect(0.35, 0.45, 4.15, 3.7, '#6d5a3b', 80, 90);
  const g = xc.createLinearGradient(0, Y(3.6), 0, Y(0.5));
  g.addColorStop(0, '#7a8894'); g.addColorStop(1, '#1b2128'); xc.fillStyle = g;
  xc.fillRect(X(0.45), Y(3.6), X(4.05) - X(0.45), 3.1 * ky);
  xr.fillStyle = 'rgb(0,30,0)'; xr.fillRect(X(0.45), Y(3.6), X(4.05) - X(0.45), 3.1 * ky);
  for (const x of [1.35, 2.25, 3.15]) rect(x - 0.05, 0.45, x + 0.05, 3.7, '#8a7146', 90, 90);
  rect(0.35, 2.75, 4.15, 2.83, '#8a7146', 90, 90);
  rect(0, 3.7, 4.5, 4.0, CLARO, 220, 200);
  // estrías verticales (acanaladuras) en los costados del módulo
  for (const xs of [0.15, 0.45, 0.75, 3.75, 4.05, 4.35]) {
    xc.fillStyle = 'rgba(90,80,62,0.35)'; xc.fillRect(X(xs) - 1.5, Y(14.2), 3, (14.2 - 4.6) * ky);
    xa.fillStyle = 'rgb(105,105,105)'; xa.fillRect(X(xs) - 1.5, Y(14.2), 3, (14.2 - 4.6) * ky);
  }
  // ventanas altas y angostas, divididas en paños horizontales
  for (const [a, b] of [[1.35, 2.05], [2.45, 3.15]]) {
    const y0 = 5.4, y1 = 12.6;
    rect(a - 0.1, y0 - 0.1, b + 0.1, y1 + 0.1, CLARO, 205, 200);
    const gv = xc.createLinearGradient(0, Y(y1), 0, Y(y0));
    gv.addColorStop(0, '#8194a2'); gv.addColorStop(0.5, '#3b4752'); gv.addColorStop(1, '#232a31');
    xc.fillStyle = gv; xc.fillRect(X(a), Y(y1), X(b) - X(a), (y1 - y0) * ky);
    xa.fillStyle = 'rgb(45,45,45)'; xa.fillRect(X(a), Y(y1), X(b) - X(a), (y1 - y0) * ky);
    xr.fillStyle = 'rgb(0,30,0)'; xr.fillRect(X(a), Y(y1), X(b) - X(a), (y1 - y0) * ky);
    for (let y = y0 + 0.6; y < y1; y += 0.6) rect(a, y - 0.03, b, y + 0.03, '#d8cfbf', 80, 150);
    sombra(a - 0.1, b + 0.1, y1 + 0.1, 0.2, 0.3);
  }
  // remate escalonado con bandas horizontales
  for (const [y, d] of [[13.4, 0], [13.9, 0.25], [14.4, 0.5]]) { rect(d, y, 4.5 - d, y + 0.22, CLARO, 235, 200); sombra(d, 4.5 - d, y, 0.12, 0.3); }
  rect(0, 15.1, 4.5, 15.5, CLARO, 240, 200);
  return P.fin();
}

// Espacio Contemporáneo de Arte (ex Banco de Mendoza, Carlos Agote, 1918; 9 de Julio y Gutiérrez):
// clasicismo francés en piedra gris cálida. Basamento almohadillado con ventanales en arco y clave,
// dos pisos altos con pilastras de orden gigante, ventana con balcón y frontis abajo y ventana
// cuadrada arriba, entablamento con friso y ático. Módulo 4,2 x 17 m.
export function texECA() {
  const P = pintorFachada(256, 1024, 4.2, 17, 1918);
  const { rect, sombra, ventana, tablero, xc, xa, X, Y, ky } = P;
  const PIEDRA = '#d6cfc2', CLARA = '#e3ddd2';
  rect(0, 0, 4.2, 17, PIEDRA, 150, 215);
  ruido(xc, P.W, P.H, 2600, ['#cdc6b8', '#ddd7cb', '#c6bfb1', '#d9d2c6'], 1, 3, 0.22, P.r);
  // basamento almohadillado: hiladas de 0,55 m con buñas profundas y juntas alternadas
  rect(0, 0, 4.2, 0.7, '#8e8b86', 175, 160);
  for (let y = 0.7, k = 0; y < 6.0; y += 0.55, k++) {
    xc.fillStyle = 'rgba(70,64,55,0.5)'; xc.fillRect(0, Y(y) - 2, P.W, 3);
    xa.fillStyle = 'rgb(80,80,80)'; xa.fillRect(0, Y(y) - 2, P.W, 3);
    for (let x = (k % 2) * 0.7; x < 4.2; x += 1.4) { xc.fillRect(X(x) - 1, Y(y + 0.55), 2.5, 0.55 * ky); xa.fillRect(X(x) - 1, Y(y + 0.55), 2.5, 0.55 * ky); }
  }
  const x0 = 1.3, x1 = 2.9, yA = 1.0, yR = 4.1;
  arcoPintor(P, x0, x1, yA, yR, 0.15, { col: CLARA, alt: 200, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0, { col: vidrioArco(P, yA, yR + 0.8), alt: 40, rug: 30 });
  for (let x = x0 + 0.13; x < x1; x += 0.2) rect(x - 0.02, yA, x + 0.02, 2.6, '#1f1f1d', 200, 120);
  rect(x0, 2.58, x1, 2.64, '#1f1f1d', 200, 120);
  rect(2.0, yR + 0.55, 2.2, yR + 1.05, CLARA, 240, 200);
  xc.fillStyle = CLARA; xc.beginPath(); xc.moveTo(X(1.88), Y(yR + 1.1)); xc.lineTo(X(2.32), Y(yR + 1.1)); xc.lineTo(X(2.2), Y(yR + 0.55)); xc.lineTo(X(2.0), Y(yR + 0.55)); xc.fill();
  // cordón sobre el basamento
  rect(0, 6.0, 4.2, 6.45, CLARA, 235, 200); sombra(0, 4.2, 6.0, 0.25, 0.45);
  // pilastras de orden gigante en los bordes, con capitel
  for (const [a, b] of [[0, 0.5], [3.7, 4.2]]) {
    rect(a, 6.45, b, 13.7, CLARA, 190, 205);
    tablero(a + 0.08, b - 0.08, 6.8, 13.0, '#ddd6ca');
    rect(a - 0.05, 13.2, b + 0.05, 13.7, '#e8e3d9', 225, 200);
  }
  // piso 1: ventana balconera con frontis triangular sobre ménsulas
  ventana(1.4, 2.8, 6.9, 9.7, { cols: 2, filas: 3, travesano: 0.78, piedra: CLARA, marco: '#efece6' });
  rect(1.15, 9.9, 3.05, 10.1, CLARA, 235, 200);
  xc.fillStyle = CLARA; xc.beginPath(); xc.moveTo(X(1.1), Y(10.1)); xc.lineTo(X(3.1), Y(10.1)); xc.lineTo(X(2.1), Y(10.65)); xc.fill();
  xa.fillStyle = 'rgb(235,235,235)'; xa.beginPath(); xa.moveTo(X(1.1), Y(10.1)); xa.lineTo(X(3.1), Y(10.1)); xa.lineTo(X(2.1), Y(10.65)); xa.fill();
  sombra(1.15, 3.05, 9.9, 0.15);
  // piso 2: ventana cuadrada con marco y guirnalda
  ventana(1.5, 2.7, 11.2, 12.8, { cols: 2, filas: 1, travesano: 0.99, piedra: CLARA, marco: '#efece6' });
  tablero(1.5, 2.7, 10.85, 11.1, '#d1cabd');
  // entablamento: arquitrabe, friso con triglifos sencillos y cornisa
  rect(0, 13.7, 4.2, 14.1, CLARA, 205, 205); sombra(0, 4.2, 13.7, 0.15, 0.3);
  rect(0, 14.1, 4.2, 14.8, PIEDRA, 170, 215);
  for (let x = 0.3; x < 4.1; x += 0.7) rect(x, 14.15, x + 0.22, 14.75, '#cfc8ba', 140, 210);
  rect(0, 14.8, 4.2, 15.35, '#ebe6dd', 250, 200); sombra(0, 4.2, 14.8, 0.35, 0.5);
  // ático
  rect(0, 15.35, 4.2, 17, '#d2cbbd', 160, 215);
  tablero(0.6, 3.6, 15.6, 16.6, '#cdc6b8');
  return P.fin();
}

// Reja de hierro forjado (barrotes con lanzas), con transparencia
let _reja = null;
export function texReja() {
  if (_reja) return _reja;
  const [c, x] = lienzo(128, 128);
  x.clearRect(0, 0, 128, 128);
  x.fillStyle = '#1d1e1c';
  for (let i = 0; i < 8; i++) {
    const cx = i * 16 + 8;
    x.fillRect(cx - 1.5, 8, 3, 120);
    x.beginPath(); x.moveTo(cx - 4, 10); x.lineTo(cx, 0); x.lineTo(cx + 4, 10); x.fill();
  }
  x.fillRect(0, 18, 128, 4); x.fillRect(0, 112, 128, 5);
  _reja = tex(c, { aniso: 4 });
  return _reja;
}

// Esfera de reloj monumental (números romanos, agujas marcando las seis menos diez)
export function texReloj() {
  const [c, x] = lienzo(256, 256);
  x.fillStyle = '#efe9dc'; x.beginPath(); x.arc(128, 128, 126, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#2a2622'; x.lineWidth = 6; x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#2a2622'; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const R = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    x.fillText(R[i], 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
  }
  const aguja = (a, l, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); x.stroke(); };
  aguja((-10 / 60) * Math.PI * 2 - Math.PI / 2, 95, 5);
  aguja(((5 + 50 / 60) / 12) * Math.PI * 2 - Math.PI / 2, 62, 8);
  x.beginPath(); x.arc(128, 128, 8, 0, Math.PI * 2); x.fill();
  return tex(c, { repeat: false, aniso: 4 });
}

// Letrero de letras corpóreas sobre fondo (para marquesinas)
export function texLetrero(texto, fondo, tinta, ancho = 1024, alto = 128) {
  const [c, x] = lienzo(ancho, alto);
  x.fillStyle = fondo; x.fillRect(0, 0, ancho, alto);
  x.font = `800 ${Math.round(alto * 0.62)}px 'Arial Narrow', Arial, Helvetica, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.letterSpacing = `${Math.round(alto * 0.12)}px`;
  x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillText(texto, ancho / 2 + 3, alto / 2 + 4);
  x.fillStyle = tinta; x.fillText(texto, ancho / 2, alto / 2);
  return tex(c, { repeat: false, aniso: 8 });
}

// Ex Banco Hipotecario Nacional (España y Gutiérrez, frente a la plaza San Martín; Estanislao Pirovano,
// 1934; hoy Secretaría de Cultura): neoplateresco en piedra dorada. Basamento almohadillado con
// ventanales en arco y rejas, ventanas de los pisos altos con marcos labrados de columnillas y
// cresterías, friso de medallones y cornisa (la crestería del remate va en geometría). Módulo 4 x 16 m.
export function texHipotecario() {
  const P = pintorFachada(256, 1024, 4, 16, 1934);
  const { rect, sombra, ventana, xc, xa, X, Y, kx, ky } = P;
  const PIEDRA = '#d2b98f', LABRA = '#e0caa2', OSCURA = '#b39a70';
  rect(0, 0, 4, 16, PIEDRA, 150, 215);
  ruido(xc, P.W, P.H, 3000, ['#c9ae83', '#dcc49b', '#c2a77c', '#d6bd93'], 1, 3, 0.25, P.r);
  // labrado menudo: puntos y hojas en relieve dentro de un rectángulo
  const labrado = (x0, y0, x1, y1, n = 60) => {
    rect(x0, y0, x1, y1, LABRA, 200, 205);
    for (let i = 0; i < n; i++) {
      const x = x0 + P.r() * (x1 - x0), y = y0 + P.r() * (y1 - y0), r = 0.03 + P.r() * 0.05;
      xc.fillStyle = P.r() < 0.5 ? 'rgba(110,85,50,0.45)' : 'rgba(255,240,210,0.5)';
      xc.beginPath(); xc.ellipse(X(x), Y(y), r * kx, r * ky * 1.6, P.r() * 3, 0, Math.PI * 2); xc.fill();
      const v = (150 + P.r() * 90) | 0; xa.fillStyle = `rgb(${v},${v},${v})`;
      xa.beginPath(); xa.ellipse(X(x), Y(y), r * kx, r * ky * 1.6, 0, 0, Math.PI * 2); xa.fill();
    }
  };
  // zócalo y basamento almohadillado
  rect(0, 0, 4, 1.0, '#7d746a', 175, 150);
  for (let y = 1.0, k = 0; y < 6.0; y += 0.5, k++) {
    xc.fillStyle = 'rgba(80,62,38,0.45)'; xc.fillRect(0, Y(y) - 1.5, P.W, 2.5);
    xa.fillStyle = 'rgb(95,95,95)'; xa.fillRect(0, Y(y) - 1.5, P.W, 2.5);
    for (let x = (k % 2) * 0.5; x < 4; x += 1.0) xc.fillRect(X(x) - 1, Y(y + 0.5), 2, 0.5 * ky);
  }
  const x0 = 1.25, x1 = 2.75, yA = 1.4, yR = 4.3;
  arcoPintor(P, x0, x1, yA, yR, 0.3, { col: LABRA, alt: 215, rug: 200 });
  arcoPintor(P, x0, x1, yA, yR, 0.12, { col: OSCURA, alt: 170, rug: 205 });
  arcoPintor(P, x0, x1, yA, yR, 0, { col: vidrioArco(P, yA, yR + 0.75), alt: 40, rug: 30 });
  for (let x = x0 + 0.12; x < x1; x += 0.17) rect(x - 0.02, yA, x + 0.02, yR + 0.4, '#1d1c1a', 200, 120);
  rect(x0, 3.0, x1, 3.06, '#1d1c1a', 200, 120);
  labrado(1.85, yR + 0.8, 2.15, yR + 1.3, 10);
  // imposta labrada
  labrado(0, 6.0, 4, 6.45, 70); sombra(0, 4, 6.0, 0.25, 0.45);
  // piso 1: ventana con marco de columnillas abalaustradas, entablamento y crestería con medallón
  ventana(1.35, 2.65, 7.0, 9.9, { cols: 2, filas: 3, travesano: 0.78, madera: true });
  for (const x of [1.0, 2.75]) { labrado(x, 6.8, x + 0.25, 10.2, 24); rect(x - 0.03, 6.8, x + 0.28, 6.95, LABRA, 220, 200); }
  labrado(0.95, 10.2, 3.05, 10.6, 30); sombra(0.95, 3.05, 10.2, 0.15);
  xc.fillStyle = LABRA; xc.beginPath(); xc.moveTo(X(1.2), Y(10.6)); xc.quadraticCurveTo(X(2), Y(11.6), X(2.8), Y(10.6)); xc.fill();
  xa.fillStyle = 'rgb(225,225,225)'; xa.beginPath(); xa.moveTo(X(1.2), Y(10.6)); xa.quadraticCurveTo(X(2), Y(11.6), X(2.8), Y(10.6)); xa.fill();
  xc.fillStyle = OSCURA; xc.beginPath(); xc.arc(X(2), Y(10.95), 0.18 * kx, 0, Math.PI * 2); xc.fill();
  // piso 2: ventana menor con marco labrado
  ventana(1.45, 2.55, 11.9, 13.6, { cols: 2, filas: 2, travesano: 0.99, madera: true });
  labrado(1.25, 11.75, 2.75, 11.9, 14); labrado(1.25, 13.6, 2.75, 13.8, 14);
  for (const x of [1.25, 2.55]) labrado(x, 11.9, x + 0.2, 13.6, 10);
  // friso de medallones, cornisa y antepecho
  rect(0, 14.1, 4, 14.95, OSCURA, 170, 215);
  for (const x of [1.0, 3.0]) { xc.fillStyle = LABRA; xc.beginPath(); xc.arc(X(x), Y(14.52), 0.3 * kx, 0, Math.PI * 2); xc.fill(); labrado(x - 0.18, 14.35, x + 0.18, 14.7, 8); }
  labrado(1.6, 14.3, 2.4, 14.75, 16);
  rect(0, 14.95, 4, 15.4, '#e6d2ae', 250, 200); sombra(0, 4, 14.95, 0.35, 0.5);
  rect(0, 15.4, 4, 16, PIEDRA, 160, 215);
  return P.fin();
}

// Bolsa de Comercio de Mendoza (Peatonal Sarmiento y España): edificio moderno de oficinas con planta
// baja vidriada entre pilares de granito y pisos con ventanas corridas, parasoles verticales de aluminio
// y antepechos de travertino. Módulo 3,6 x 22 m.
export function texBolsa() {
  const P = pintorFachada(256, 1024, 3.6, 22, 1942);
  const { rect, sombra, xc, xa, xr, X, Y, ky } = P;
  const TRAV = '#d9d2c3';
  rect(0, 0, 3.6, 22, TRAV, 150, 200);
  ruido(xc, P.W, P.H, 2200, ['#d0c8b8', '#e2dccf', '#cbc2b0'], 1, 3, 0.2, P.r);
  // planta baja: pilares de granito oscuro y vidrio
  rect(0, 0, 0.5, 5.0, '#3e3b39', 190, 110); rect(3.1, 0, 3.6, 5.0, '#3e3b39', 190, 110);
  const g = xc.createLinearGradient(0, Y(4.6), 0, Y(0.2));
  g.addColorStop(0, '#7b8a97'); g.addColorStop(1, '#1b2128'); xc.fillStyle = g;
  xc.fillRect(X(0.5), Y(4.6), X(3.1) - X(0.5), 4.4 * ky);
  xr.fillStyle = 'rgb(0,30,0)'; xr.fillRect(X(0.5), Y(4.6), X(3.1) - X(0.5), 4.4 * ky);
  for (const x of [1.36, 2.24]) rect(x - 0.03, 0.2, x + 0.03, 4.6, '#9aa0a4', 90, 90);
  rect(0.5, 4.6, 3.1, 5.0, '#6f7478', 120, 100);
  rect(0, 5.0, 3.6, 5.6, '#e4ded2', 230, 190); sombra(0, 3.6, 5.0, 0.2, 0.4);
  // cinco pisos de oficinas
  for (let k = 0; k < 5; k++) {
    const y0 = 5.6 + k * 3.2, yv = y0 + 0.9, yv1 = y0 + 3.0;
    const gv = xc.createLinearGradient(0, Y(yv1), 0, Y(yv));
    gv.addColorStop(0, '#8698a6'); gv.addColorStop(0.5, '#3c4955'); gv.addColorStop(1, '#232a31');
    xc.fillStyle = gv; xc.fillRect(X(0), Y(yv1), P.W, (yv1 - yv) * ky);
    xa.fillStyle = 'rgb(50,50,50)'; xa.fillRect(X(0), Y(yv1), P.W, (yv1 - yv) * ky);
    xr.fillStyle = 'rgb(0,30,0)'; xr.fillRect(X(0), Y(yv1), P.W, (yv1 - yv) * ky);
    for (const x of [0.6, 1.8, 3.0]) rect(x - 0.03, yv, x + 0.03, yv1, '#a7adb1', 90, 90);
    sombra(0, 3.6, yv1, 0.15, 0.3);
  }
  // parasoles verticales en el borde del módulo
  for (const x of [0, 3.6]) { rect(x - 0.12, 5.6, x + 0.12, 21.6, '#b9bec1', 235, 80); }
  rect(0, 21.6, 3.6, 22, '#e8e3d8', 240, 190);
  return P.fin();
}

// Torre BUCI (España 1340, hoy BBVA; 1979–1990): dieciséis pisos de bandas horizontales de vidrio
// bronce y antepechos de hormigón claro. Módulo de un piso, 3 x 3,4 m, que se repite en altura.
export function texTorreBuci() {
  const P = pintorFachada(128, 128, 3, 3.4, 1979);
  const { rect, xc, xa, xr, X, Y, ky } = P;
  rect(0, 0, 3, 3.4, '#bdb5a6', 165, 200);
  ruido(xc, P.W, P.H, 300, ['#b3ab9c', '#c7c0b2'], 1, 2, 0.2, P.r);
  const y0 = 1.05, y1 = 3.15;
  const g = xc.createLinearGradient(0, Y(y1), 0, Y(y0));
  g.addColorStop(0, '#9a8466'); g.addColorStop(0.5, '#5f4f3d'); g.addColorStop(1, '#3a3027');
  xc.fillStyle = g; xc.fillRect(0, Y(y1), P.W, (y1 - y0) * ky);
  xa.fillStyle = 'rgb(55,55,55)'; xa.fillRect(0, Y(y1), P.W, (y1 - y0) * ky);
  xr.fillStyle = 'rgb(0,25,0)'; xr.fillRect(0, Y(y1), P.W, (y1 - y0) * ky);
  for (const x of [0.04, 1.5]) rect(x - 0.04, y0, x + 0.04, y1, '#2a2622', 80, 80);
  rect(0, y0 - 0.05, 3, y0 + 0.02, '#a8a296', 200, 150);
  const t = P.fin(4);
  for (const k of ['color', 'alto', 'rug']) t[k].wrapT = THREE.RepeatWrapping;
  return t;
}

// ------------------------------------------------------------------ plazas
// Azulejo sevillano (Plaza España): módulo de 4×2 azulejos de 15 cm con estrella, cenefa amarilla y fondo blanco esmaltado.
let _azulejo = null;
export function texAzulejoSevillano() {
  if (_azulejo) return _azulejo;
  const S = 64, [c, x] = lienzo(S * 4, S * 2);
  const r = rng(41);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const ox = i * S, oy = j * S;
    x.fillStyle = (i + j) % 2 ? '#f4eedc' : '#e8b62c'; x.fillRect(ox, oy, S, S);
    // estrella de ocho puntas azul cobalto con centro amarillo
    x.save(); x.translate(ox + S / 2, oy + S / 2);
    x.fillStyle = '#183f95';
    for (const a of [0, Math.PI / 4]) { x.save(); x.rotate(a); x.fillRect(-S * 0.27, -S * 0.27, S * 0.54, S * 0.54); x.restore(); }
    x.fillStyle = (i + j) % 2 ? '#e8b62c' : '#f4eedc'; x.beginPath(); x.arc(0, 0, S * 0.17, 0, 6.29); x.fill();
    x.fillStyle = '#c8541f'; x.beginPath(); x.arc(0, 0, S * 0.07, 0, 6.29); x.fill();
    x.restore();
    // cuartos de flor en las esquinas (al juntarse forman otra flor)
    x.fillStyle = '#2f8a4a';
    for (const [qx, qy] of [[0, 0], [S, 0], [0, S], [S, S]]) { x.beginPath(); x.arc(ox + qx, oy + qy, S * 0.16, 0, 6.29); x.fill(); }
    x.fillStyle = '#e9b430';
    for (const [qx, qy] of [[0, 0], [S, 0], [0, S], [S, S]]) { x.beginPath(); x.arc(ox + qx, oy + qy, S * 0.07, 0, 6.29); x.fill(); }
    // junta
    x.strokeStyle = 'rgba(120,110,95,0.7)'; x.lineWidth = 2; x.strokeRect(ox + 1, oy + 1, S - 2, S - 2);
  }
  _azulejo = tex(c);
  return _azulejo;
}

// Venecitas de la fuente de Plaza Chile: franjas azul, blanca y roja (los colores de la bandera chilena).
let _venecitas = null;
export function texVenecitasChile() {
  if (_venecitas) return _venecitas;
  const W = 256, H = 64, [c, x] = lienzo(W, H);
  const r = rng(53), t = 8;
  for (let j = 0; j < H / t; j++) for (let i = 0; i < W / t; i++) {
    const banda = j < 3 ? ['#1d3f9a', '#2450b0', '#17357f'] : j < 5 ? ['#f4f3ee', '#e6e6e0', '#fbfbf7'] : ['#c8202b', '#b2161f', '#d83a3a'];
    x.fillStyle = banda[(r() * 3) | 0]; x.fillRect(i * t + 0.6, j * t + 0.6, t - 1.2, t - 1.2);
  }
  // estrella blanca cada tanto sobre lo azul
  x.fillStyle = '#ffffff';
  for (let k = 0; k < 4; k++) {
    const cx = 32 + k * 64, cy = 12;
    x.beginPath();
    for (let p = 0; p < 10; p++) { const a = -Math.PI / 2 + (p * Math.PI) / 5, rr = p % 2 ? 4 : 10; p ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    x.fill();
  }
  _venecitas = tex(c);
  return _venecitas;
}

// Hoja de palmera (fénix): raquis central con folíolos en V, transparente alrededor.
export function texFronda() {
  const W = 64, H = 256, [c, x] = lienzo(W, H);
  const r = rng(23);
  x.clearRect(0, 0, W, H);
  for (let y = 6; y < H - 4; y += 3) {
    const t = y / H, L = (W / 2 - 3) * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.6;
    const g = 70 + r() * 40;
    x.strokeStyle = `rgb(${(g * 0.55) | 0},${(g + 25) | 0},${(g * 0.35) | 0})`;
    x.lineWidth = 2;
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(W / 2, y); x.lineTo(W / 2 + s * L, y + L * 0.55); x.stroke(); }
  }
  x.strokeStyle = '#6d6a3a'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, H); x.stroke();
  const t = tex(c, { repeat: false });
  return t;
}
