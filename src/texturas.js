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

export function atlasCarteles(escala = 1) {
  const claves = Object.keys(RUBROS);
  const W = 512, H = 128, COLS = 4;
  const filas = Math.ceil(claves.length / COLS);
  const [c, x] = lienzo(W * COLS, H * filas);
  const uv = {};
  claves.forEach((k, i) => {
    const [txt, fondo, letra, icono] = RUBROS[k];
    const cx = (i % COLS) * W, cy = Math.floor(i / COLS) * H;
    x.fillStyle = fondo; x.fillRect(cx, cy, W, H);
    x.strokeStyle = 'rgba(255,255,255,0.35)'; x.lineWidth = 6; x.strokeRect(cx + 6, cy + 6, W - 12, H - 12);
    x.fillStyle = letra; x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = 72;
    x.font = `400 ${fs}px Anton, Impact, sans-serif`;
    const full = icono ? `${icono} ${txt}` : txt;
    while (x.measureText(full).width > W - 50 && fs > 30) { fs -= 4; x.font = `400 ${fs}px Anton, Impact, sans-serif`; }
    x.fillText(full, cx + W / 2, cy + H / 2 + 4);
    uv[k] = [(i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / filas, 1 / COLS, 1 / filas];
  });
  const t = tex(reducir(c, escala), { repeat: false });
  return { textura: t, uv };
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
