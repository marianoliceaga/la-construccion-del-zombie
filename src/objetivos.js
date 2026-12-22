// Objetivo de la partida: tocar todos los edificios con fachada propia (en cualquier orden) y recién
// después llegar al escudo de la Plaza Independencia. Las funciones de arriba no dependen del navegador:
// tools/largadas.mjs las usa para calcular en el servidor el largo del recorrido de cada largada.
import { claseLoteEmblematico } from './lotesEmblematicos.js';

export const NOMBRES = {
  hotel: 'Park Hyatt',
  teatro: 'Teatro Independencia',
  agustinalvarez: 'Colegio Agustín Álvarez',
  legislatura: 'Legislatura',
  pasadocuyano: 'Museo del Pasado Cuyano',
  bolsa2: 'Bolsa de Comercio (anexo)',
  bolsa: 'Bolsa de Comercio',
  hipotecario: 'Ex Banco Hipotecario',
  buci: 'Torre BUCI',
  sanfrancisco: 'Basílica de San Francisco',
  pasaje: 'Pasaje San Martín',
  eca: 'Espacio Contemporáneo de Arte',
  banco: 'Banco Nación',
  gomez: 'Edificio Gómez',
  jesuitas: 'Iglesia de los Jesuitas',
  correo: 'Correo Argentino',
  teatromendoza: 'Teatro Mendoza',
  loreto: 'Catedral de Loreto',
};

const pares = (a) => {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push([a[i], a[i + 1]]);
  if (out.length > 2 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out;
};

// Polígono en sentido antihorario: el exterior de cada muro queda a la derecha
function antihorario(pts) {
  let a2 = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
  return a2 < 0 ? pts.slice().reverse() : pts;
}

// Edificios a tocar: [{ k, nombre, polys, cx, cy }] en un orden fijo
export function edificiosObjetivo(mapa) {
  const lotes = { hotel: [], banco: [] };
  for (const l of mapa.lots) {
    const pts = pares(l.p);
    const c = claseLoteEmblematico(pts);
    if (c === 'hotel' || c === 'banco') lotes[c].push(pts);
  }
  const porClave = new Map();
  if (lotes.hotel.length) porClave.set('hotel', lotes.hotel);
  if (lotes.banco.length) porClave.set('banco', lotes.banco);
  for (const lm of mapa.landmarks) if (NOMBRES[lm.k]) porClave.set(lm.k, [...(porClave.get(lm.k) || []), pares(lm.p)]);
  const out = [];
  for (const k of Object.keys(NOMBRES)) {
    const polys = porClave.get(k);
    if (!polys) continue;
    let cx = 0, cy = 0, n = 0;
    for (const pl of polys) for (const p of pl) { cx += p[0]; cy += p[1]; n++; }
    out.push({ k, nombre: NOMBRES[k], polys: polys.map(antihorario), cx: cx / n, cy: cy / n });
  }
  return out;
}

// Largo del recorrido de referencia: de la largada por todos los edificios y al escudo (0, 0), en línea
// recta. Vecino más cercano y después 2-opt: determinístico, igual en el cliente y en el servidor.
export function largoRecorrido(objs, x, y) {
  const P = objs.map((o) => [o.cx, o.cy]);
  const orden = [];
  const usado = new Array(P.length).fill(false);
  let cx = x, cy = y;
  for (let k = 0; k < P.length; k++) {
    let mejor = -1, dm = Infinity;
    for (let i = 0; i < P.length; i++) {
      if (usado[i]) continue;
      const d = Math.hypot(P[i][0] - cx, P[i][1] - cy);
      if (d < dm) { dm = d; mejor = i; }
    }
    usado[mejor] = true; orden.push(mejor); [cx, cy] = P[mejor];
  }
  // camino abierto: largada → orden → escudo
  const pts = [[x, y], ...orden.map((i) => P[i]), [0, 0]];
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let mejoro = true;
  for (let vuelta = 0; mejoro && vuelta < 50; vuelta++) {
    mejoro = false;
    for (let i = 1; i < pts.length - 2; i++) {
      for (let j = i + 1; j < pts.length - 1; j++) {
        const antes = d(pts[i - 1], pts[i]) + d(pts[j], pts[j + 1]);
        const despues = d(pts[i - 1], pts[j]) + d(pts[i], pts[j + 1]);
        if (despues < antes - 1e-6) {
          for (let a = i, b = j; a < b; a++, b--) [pts[a], pts[b]] = [pts[b], pts[a]];
          mejoro = true;
        }
      }
    }
  }
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d(pts[i - 1], pts[i]);
  return Math.round(L);
}

// ------------------------------------------------------------------ en el juego
const TOQUE = 1.0; // metros del centro del jugador al muro (el radio del jugador es 0,32)

export class Objetivos {
  // transitable(x, y): si el punto es vereda, calle u otro lugar donde se puede parar el jugador
  constructor(mapa, transitable) {
    // el recorrido de referencia (puntaje) usa la lista completa, igual que el servidor
    this.referencia = edificiosObjetivo(mapa);
    this.lista = this.referencia.map((o) => ({ ...o, tocado: false, muro: [] }));
    // puntos del muro que dan a un lugar transitable, cada ~0,5 m (los muros medianeros no cuentan)
    for (const o of this.lista) {
      for (const pl of o.polys) {
        for (let i = 0; i < pl.length; i++) {
          const p = pl[i], q = pl[(i + 1) % pl.length];
          const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (L < 0.3) continue;
          const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = uy, ny = -ux;
          const n = Math.max(1, Math.round(L / 0.5));
          for (let s = 0; s < n; s++) {
            const t = (s + 0.5) * (L / n), wx = p[0] + ux * t, wy = p[1] + uy * t;
            if (transitable(wx + nx * 0.8, wy + ny * 0.8)) o.muro.push(wx, wy);
          }
        }
      }
    }
    this.lista = this.lista.filter((o) => o.muro.length > 0);
    this.total = this.lista.length;
    this.tocados = 0;
  }

  reiniciar() {
    for (const o of this.lista) o.tocado = false;
    this.tocados = 0;
  }

  get completos() { return this.tocados >= this.total; }

  // punto del muro de o más cercano a (x, y)
  cercano(o, x, y, sal) {
    const m = o.muro;
    let dm = Infinity, bx = 0, by = 0;
    for (let i = 0; i < m.length; i += 2) {
      const d = (m[i] - x) ** 2 + (m[i + 1] - y) ** 2;
      if (d < dm) { dm = d; bx = m[i]; by = m[i + 1]; }
    }
    sal.x = bx; sal.y = by; sal.d = Math.sqrt(dm);
    return sal;
  }

  // Devuelve el edificio que se acaba de tocar, o null. Los muros se muestrean cada ~0,5 m: el punto
  // más cercano queda a lo sumo a 25 cm del real, así que el margen es TOQUE + 0,25.
  tocar(x, y) {
    const s = this._s || (this._s = {});
    for (const o of this.lista) {
      if (o.tocado) continue;
      if (Math.abs(o.cx - x) > 160 || Math.abs(o.cy - y) > 160) continue;
      if (this.cercano(o, x, y, s).d < TOQUE + 0.25) {
        o.tocado = true;
        this.tocados++;
        return o;
      }
    }
    return null;
  }

  // El edificio sin tocar más cercano, con su punto de muro: { o, x, y, d } o null si no queda ninguno
  proximo(x, y) {
    const s = {}, r = this._p || (this._p = {});
    let mejor = null;
    for (const o of this.lista) {
      if (o.tocado) continue;
      this.cercano(o, x, y, s);
      if (!mejor || s.d < r.d) { mejor = o; r.x = s.x; r.y = s.y; r.d = s.d; }
    }
    if (!mejor) return null;
    r.o = mejor;
    return r;
  }
}
