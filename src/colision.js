// Colisiones, suelo y navegación. Coordenadas del mapa: x = este, y = norte (metros).
export const T = { ASFALTO: 0, VEREDA: 1, EDIFICIO: 2, ACEQUIA: 3, AGUA: 4, BAJO: 5, FUERA: 6 };
export const ALTO_VEREDA = 0.2;
export const ANCHO_ACEQUIA = 0.8;

function pares(a) {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push([a[i], a[i + 1]]);
  return out;
}

class Hash {
  constructor(x0, y0, x1, y1, tam) {
    this.x0 = x0; this.y0 = y0; this.tam = tam;
    this.nx = Math.ceil((x1 - x0) / tam) + 1;
    this.ny = Math.ceil((y1 - y0) / tam) + 1;
    this.celdas = new Map();
  }
  clave(i, j) { return j * this.nx + i; }
  agregarCaja(minx, miny, maxx, maxy, id) {
    const i0 = Math.max(0, Math.floor((minx - this.x0) / this.tam));
    const i1 = Math.min(this.nx - 1, Math.floor((maxx - this.x0) / this.tam));
    const j0 = Math.max(0, Math.floor((miny - this.y0) / this.tam));
    const j1 = Math.min(this.ny - 1, Math.floor((maxy - this.y0) / this.tam));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = this.clave(i, j);
      let a = this.celdas.get(k);
      if (!a) { a = []; this.celdas.set(k, a); }
      a.push(id);
    }
  }
  // Devuelve ids únicos en el radio (usa marca para evitar duplicados)
  consultar(x, y, r, marca, out) {
    out.length = 0;
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / this.tam));
    const i1 = Math.min(this.nx - 1, Math.floor((x + r - this.x0) / this.tam));
    const j0 = Math.max(0, Math.floor((y - r - this.y0) / this.tam));
    const j1 = Math.min(this.ny - 1, Math.floor((y + r - this.y0) / this.tam));
    marca.n++;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = this.celdas.get(this.clave(i, j));
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const id = a[q];
        if (marca.v[id] === marca.n) continue;
        marca.v[id] = marca.n;
        out.push(id);
      }
    }
    return out;
  }
}

export class Mundo2D {
  constructor(mapa) {
    const [px0, py0, px1, py1] = mapa.play;
    this.play = mapa.play;
    this.x0 = Math.floor(px0 - 30); this.y0 = Math.floor(py0 - 30);
    this.w = Math.ceil(px1 + 30 - this.x0); this.h = Math.ceil(py1 + 30 - this.y0);
    this.celda = new Uint8Array(this.w * this.h);

    // ---- raster
    for (const b of mapa.blocks) for (const s of b.side) this.llenar(s, T.VEREDA);
    for (const p of mapa.plazas) for (const s of p.side) this.llenar(s, T.VEREDA);
    for (const s of mapa.islands) this.llenar(s, T.VEREDA);
    for (const a of mapa.aceq) this.rasterSegmento(a[0], a[1], a[2], a[3], 0.62, T.ACEQUIA);
    for (const l of mapa.lots) this.llenar({ o: l.p }, T.EDIFICIO);
    for (const l of mapa.landmarks) this.llenar({ o: l.p }, T.EDIFICIO);
    for (const wtr of mapa.water) this.llenar(wtr, T.AGUA);

    // ---- paredes (segmentos)
    const segs = [];
    const anillo = (a) => {
      const p = pares(a);
      for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length];
        if (Math.hypot(q[0] - p[i][0], q[1] - p[i][1]) > 0.05) segs.push(p[i][0], p[i][1], q[0], q[1]);
      }
    };
    for (const l of mapa.lots) anillo(l.p);
    for (const l of mapa.landmarks) anillo(l.p);
    for (const wtr of mapa.water) anillo(wtr.o);
    anillo([px0, py0, px1, py0, px1, py1, px0, py1]);
    this.paredes = new Float32Array(segs);
    this.nParedes = segs.length / 4;
    this.hParedes = new Hash(this.x0, this.y0, this.x0 + this.w, this.y0 + this.h, 8);
    for (let i = 0; i < this.nParedes; i++) {
      const o = i * 4, s = this.paredes;
      this.hParedes.agregarCaja(Math.min(s[o], s[o + 2]), Math.min(s[o + 1], s[o + 3]), Math.max(s[o], s[o + 2]), Math.max(s[o + 1], s[o + 3]), i);
    }
    this.marcaP = { v: new Uint32Array(this.nParedes), n: 0 };

    // ---- acequias
    this.aceq = new Float32Array(mapa.aceq.flat());
    this.nAceq = mapa.aceq.length;
    this.hAceq = new Hash(this.x0, this.y0, this.x0 + this.w, this.y0 + this.h, 8);
    for (let i = 0; i < this.nAceq; i++) {
      const o = i * 4, s = this.aceq;
      this.hAceq.agregarCaja(Math.min(s[o], s[o + 2]) - 1, Math.min(s[o + 1], s[o + 3]) - 1, Math.max(s[o], s[o + 2]) + 1, Math.max(s[o + 1], s[o + 3]) + 1, i);
    }
    this.marcaA = { v: new Uint32Array(this.nAceq), n: 0 };

    // ---- troncos
    this.troncos = new Float32Array(mapa.trees.length * 3);
    this.hTroncos = new Hash(this.x0, this.y0, this.x0 + this.w, this.y0 + this.h, 6);
    mapa.trees.forEach((t, i) => {
      this.troncos[i * 3] = t[0]; this.troncos[i * 3 + 1] = t[1]; this.troncos[i * 3 + 2] = 0.22 + 0.12 * t[2];
      this.hTroncos.agregarCaja(t[0] - 1, t[1] - 1, t[0] + 1, t[1] + 1, i);
    });
    this.marcaT = { v: new Uint32Array(mapa.trees.length), n: 0 };

    // ---- obstáculos bajos (bancos, canteros): cajas orientadas
    this.bajos = [];
    this.hBajos = new Hash(this.x0, this.y0, this.x0 + this.w, this.y0 + this.h, 8);
    this.marcaB = { v: new Uint32Array(Math.max(1, mapa.bancos.length + 8)), n: 0 };
    for (const b of mapa.bancos) {
      const [x, y, ang, tipo] = b;
      const dims = tipo === 0 ? [1.8, 0.6, 0.5] : tipo === 1 ? [1.7, 1.7, 0.6] : [2.0, 0.65, 0.5];
      this.agregarBajo(x, y, ang, dims[0] / 2, dims[1] / 2, dims[2]);
    }

    // ---- calles (para saber dónde estás)
    this.nombres = mapa.names;
    const cs = [];
    for (const s of mapa.streets) {
      if (!s.n && s.n !== 0) continue;
      for (let i = 0; i + 3 < s.p.length; i += 2) cs.push(s.p[i], s.p[i + 1], s.p[i + 2], s.p[i + 3], s.n);
    }
    this.calles = new Float32Array(cs);
    this.nCalles = cs.length / 5;
    this.hCalles = new Hash(this.x0, this.y0, this.x0 + this.w, this.y0 + this.h, 20);
    for (let i = 0; i < this.nCalles; i++) {
      const o = i * 5, s = this.calles;
      this.hCalles.agregarCaja(Math.min(s[o], s[o + 2]), Math.min(s[o + 1], s[o + 3]), Math.max(s[o], s[o + 2]), Math.max(s[o + 1], s[o + 3]), i);
    }
    this.marcaC = { v: new Uint32Array(this.nCalles), n: 0 };

    // ---- fuera del rectángulo jugable
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + i + 0.5, y = this.y0 + j + 0.5;
      if (x < px0 || x > px1 || y < py0 || y > py1) this.celda[j * this.w + i] = T.FUERA;
    }

    this.tmp = [];
    // campo de flujo
    this.R = 115;
    this.lado = this.R * 2 + 1;
    this.dist = new Uint16Array(this.lado * this.lado);
    this.cola = new Int32Array(this.lado * this.lado);
    this.fi0 = 0; this.fj0 = 0; this.flujoListo = false;
  }

  agregarBajo(x, y, ang, hx, hy, alto) {
    const id = this.bajos.length;
    const c = Math.cos(ang), s = Math.sin(ang);
    this.bajos.push({ x, y, c, s, hx, hy, alto });
    const r = Math.hypot(hx, hy);
    this.hBajos.agregarCaja(x - r, y - r, x + r, y + r, id);
    if (this.marcaB.v.length <= id) {
      const v = new Uint32Array(id * 2 + 8); v.set(this.marcaB.v); this.marcaB.v = v;
    }
    // raster para la IA
    for (let dy = -r - 1; dy <= r + 1; dy += 0.5) for (let dx = -r - 1; dx <= r + 1; dx += 0.5) {
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      if (Math.abs(lx) <= hx + 0.2 && Math.abs(ly) <= hy + 0.2) {
        const i = Math.floor(x + dx - this.x0), j = Math.floor(y + dy - this.y0);
        if (i >= 0 && j >= 0 && i < this.w && j < this.h) {
          const k = j * this.w + i;
          if (this.celda[k] === T.VEREDA || this.celda[k] === T.ASFALTO) this.celda[k] = T.BAJO;
        }
      }
    }
    return id;
  }

  llenar(poly, valor) {
    const anillos = [pares(poly.o), ...(poly.h || []).map(pares)];
    let miny = Infinity, maxy = -Infinity;
    for (const a of anillos) for (const p of a) { miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); }
    const j0 = Math.max(0, Math.floor(miny - this.y0)), j1 = Math.min(this.h - 1, Math.ceil(maxy - this.y0));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const y = this.y0 + j + 0.5;
      xs.length = 0;
      for (const a of anillos) {
        for (let k = 0; k < a.length; k++) {
          const p = a[k], q = a[(k + 1) % a.length];
          if ((p[1] <= y && q[1] > y) || (q[1] <= y && p[1] > y)) {
            xs.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
          }
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil(xs[k] - this.x0 - 0.5));
        const i1 = Math.min(this.w - 1, Math.floor(xs[k + 1] - this.x0 - 0.5));
        for (let i = i0; i <= i1; i++) this.celda[j * this.w + i] = valor;
      }
    }
  }

  rasterSegmento(ax, ay, bx, by, r, valor) {
    const minx = Math.min(ax, bx) - r, maxx = Math.max(ax, bx) + r;
    const miny = Math.min(ay, by) - r, maxy = Math.max(ay, by) + r;
    for (let j = Math.floor(miny - this.y0); j <= Math.ceil(maxy - this.y0); j++) {
      if (j < 0 || j >= this.h) continue;
      for (let i = Math.floor(minx - this.x0); i <= Math.ceil(maxx - this.x0); i++) {
        if (i < 0 || i >= this.w) continue;
        const x = this.x0 + i + 0.5, y = this.y0 + j + 0.5;
        if (distSeg(x, y, ax, ay, bx, by) <= r) this.celda[j * this.w + i] = valor;
      }
    }
  }

  tipo(x, y) {
    const i = Math.floor(x - this.x0), j = Math.floor(y - this.y0);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return T.FUERA;
    return this.celda[j * this.w + i];
  }

  suelo(x, y) {
    const t = this.tipo(x, y);
    return t === T.VEREDA || t === T.BAJO || t === T.EDIFICIO ? ALTO_VEREDA : 0;
  }

  // ¿Está el punto dentro del cauce de una acequia? Devuelve índice o -1
  enAcequia(x, y, margen = 0) {
    const ids = this.hAceq.consultar(x, y, 1.2, this.marcaA, this.tmp);
    const s = this.aceq;
    for (const i of ids) {
      const o = i * 4;
      const ax = s[o], ay = s[o + 1], bx = s[o + 2], by = s[o + 3];
      const dx = bx - ax, dy = by - ay;
      const L2 = dx * dx + dy * dy;
      const t = ((x - ax) * dx + (y - ay) * dy) / L2;
      if (t < 0 || t > 1) continue;
      const qx = ax + dx * t, qy = ay + dy * t;
      if (Math.hypot(x - qx, y - qy) < ANCHO_ACEQUIA / 2 + margen) return i;
    }
    return -1;
  }

  // Empuja un círculo fuera de paredes. opciones: acequias (bool), bajos (alturaPies o null)
  resolver(pos, r, { acequias = false, pies = null, troncos = true } = {}) {
    let x = pos.x, y = pos.y;
    let choco = false;
    for (let pasada = 0; pasada < 2; pasada++) {
      const ids = this.hParedes.consultar(x, y, r + 1, this.marcaP, this.tmp);
      const s = this.paredes;
      for (const i of ids) {
        const o = i * 4;
        const [qx, qy] = cercano(x, y, s[o], s[o + 1], s[o + 2], s[o + 3]);
        const dx = x - qx, dy = y - qy, d = Math.hypot(dx, dy);
        if (d < r && d > 1e-6) { x = qx + (dx / d) * r; y = qy + (dy / d) * r; choco = true; }
      }
      if (acequias) {
        const ia = this.hAceq.consultar(x, y, r + 1.2, this.marcaA, this.tmp);
        const a = this.aceq;
        const ra = r + ANCHO_ACEQUIA / 2;
        for (const i of ia) {
          const o = i * 4;
          const [qx, qy] = cercano(x, y, a[o], a[o + 1], a[o + 2], a[o + 3]);
          const dx = x - qx, dy = y - qy, d = Math.hypot(dx, dy);
          if (d < ra && d > 1e-6) { x = qx + (dx / d) * ra; y = qy + (dy / d) * ra; choco = true; }
        }
      }
      if (troncos) {
        const it = this.hTroncos.consultar(x, y, r + 1, this.marcaT, this.tmp);
        const t = this.troncos;
        for (const i of it) {
          const dx = x - t[i * 3], dy = y - t[i * 3 + 1], d = Math.hypot(dx, dy), rr = r + t[i * 3 + 2];
          if (d < rr && d > 1e-6) { x = t[i * 3] + (dx / d) * rr; y = t[i * 3 + 1] + (dy / d) * rr; }
        }
      }
      const ib = this.hBajos.consultar(x, y, r + 2, this.marcaB, this.tmp);
      for (const i of ib) {
        const b = this.bajos[i];
        if (pies !== null && pies > this.suelo(b.x, b.y) + b.alto - 0.05) continue;
        // a espacio local
        const dx = x - b.x, dy = y - b.y;
        const lx = dx * b.c + dy * b.s, ly = -dx * b.s + dy * b.c;
        const cx = Math.max(-b.hx, Math.min(b.hx, lx)), cy = Math.max(-b.hy, Math.min(b.hy, ly));
        let ex = lx - cx, ey = ly - cy, d = Math.hypot(ex, ey);
        if (d < r) {
          let nlx, nly;
          if (d < 1e-6) {
            // dentro: salir por el lado más cercano
            const px = b.hx - Math.abs(lx), py = b.hy - Math.abs(ly);
            if (px < py) { nlx = Math.sign(lx) * (b.hx + r); nly = ly; } else { nlx = lx; nly = Math.sign(ly) * (b.hy + r); }
          } else { nlx = cx + (ex / d) * r; nly = cy + (ey / d) * r; }
          x = b.x + nlx * b.c - nly * b.s; y = b.y + nlx * b.s + nly * b.c;
          choco = true;
        }
      }
    }
    pos.x = x; pos.y = y;
    return choco;
  }

  // Altura de un obstáculo bajo bajo el punto (para pararse arriba de un banco)
  alturaBajo(x, y) {
    const ib = this.hBajos.consultar(x, y, 2, this.marcaB, this.tmp);
    let h = 0;
    for (const i of ib) {
      const b = this.bajos[i];
      const dx = x - b.x, dy = y - b.y;
      const lx = dx * b.c + dy * b.s, ly = -dx * b.s + dy * b.c;
      if (Math.abs(lx) <= b.hx && Math.abs(ly) <= b.hy) h = Math.max(h, b.alto);
    }
    return h;
  }

  // ¿Hay pared entre dos puntos?
  visible(ax, ay, bx, by, conAcequias = false) {
    const mx = (ax + bx) / 2, my = (ay + by) / 2, r = Math.hypot(bx - ax, by - ay) / 2 + 1;
    const ids = this.hParedes.consultar(mx, my, r, this.marcaP, this.tmp);
    const s = this.paredes;
    for (const i of ids) {
      const o = i * 4;
      if (cruzan(ax, ay, bx, by, s[o], s[o + 1], s[o + 2], s[o + 3])) return false;
    }
    if (conAcequias) {
      const ia = this.hAceq.consultar(mx, my, r, this.marcaA, this.tmp);
      const a = this.aceq;
      for (const i of ia) {
        const o = i * 4;
        if (distSegSeg(ax, ay, bx, by, a[o], a[o + 1], a[o + 2], a[o + 3]) < ANCHO_ACEQUIA / 2 + 0.3) return false;
      }
    }
    return true;
  }

  // Recorta la cámara contra paredes: devuelve fracción [0,1] del segmento libre
  recorte(ax, ay, bx, by) {
    const mx = (ax + bx) / 2, my = (ay + by) / 2, r = Math.hypot(bx - ax, by - ay) / 2 + 1;
    const ids = this.hParedes.consultar(mx, my, r, this.marcaP, this.tmp);
    const s = this.paredes;
    let tmin = 1;
    for (const i of ids) {
      const o = i * 4;
      const t = interseccionT(ax, ay, bx, by, s[o], s[o + 1], s[o + 2], s[o + 3]);
      if (t !== null && t < tmin) tmin = t;
    }
    return tmin;
  }

  calleCercana(x, y) {
    const ids = this.hCalles.consultar(x, y, 25, this.marcaC, this.tmp);
    const s = this.calles;
    let mejor = -1, dmin = 26, segunda = -1, d2 = 26;
    for (const i of ids) {
      const o = i * 5;
      const d = distSeg(x, y, s[o], s[o + 1], s[o + 2], s[o + 3]);
      const n = s[o + 4];
      if (!this.nombres[n]) continue;
      if (d < dmin) {
        if (mejor !== -1 && mejor !== n) { segunda = mejor; d2 = dmin; }
        dmin = d; mejor = n;
      } else if (n !== mejor && d < d2) { d2 = d; segunda = n; }
    }
    return { calle: mejor >= 0 ? this.nombres[mejor] : '', cruce: segunda >= 0 && d2 < 12 ? this.nombres[segunda] : '' };
  }

  caminable(i, j) {
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false;
    const t = this.celda[j * this.w + i];
    return t === T.ASFALTO || t === T.VEREDA;
  }

  // BFS 8-conexo alrededor del objetivo
  calcularFlujo(x, y) {
    const R = this.R, L = this.lado;
    const ci = Math.floor(x - this.x0), cj = Math.floor(y - this.y0);
    this.fi0 = ci - R; this.fj0 = cj - R;
    const dist = this.dist, cola = this.cola;
    dist.fill(65535);
    let cab = 0, fin = 0;
    const ini = R * L + R;
    dist[ini] = 0; cola[fin++] = ini;
    const vec = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (cab < fin) {
      const k = cola[cab++];
      const li = k % L, lj = (k - li) / L;
      const d = dist[k] + 1;
      for (let v = 0; v < 8; v++) {
        const ni = li + vec[v][0], nj = lj + vec[v][1];
        if (ni < 0 || nj < 0 || ni >= L || nj >= L) continue;
        const nk = nj * L + ni;
        if (dist[nk] <= d) continue;
        const gi = ni + this.fi0, gj = nj + this.fj0;
        if (!this.caminable(gi, gj)) continue;
        if (v >= 4 && (!this.caminable(li + this.fi0 + vec[v][0], lj + this.fj0) || !this.caminable(li + this.fi0, lj + this.fj0 + vec[v][1]))) continue;
        dist[nk] = d; cola[fin++] = nk;
      }
    }
    this.flujoListo = true;
  }

  // Dirección hacia el objetivo según el campo de flujo; null si fuera de rango
  direccionFlujo(x, y, out) {
    if (!this.flujoListo) return null;
    const L = this.lado;
    const li = Math.floor(x - this.x0) - this.fi0, lj = Math.floor(y - this.y0) - this.fj0;
    if (li < 2 || lj < 2 || li >= L - 2 || lj >= L - 2) return null;
    let best = 65535, bi = 0, bj = 0;
    const propio = this.dist[lj * L + li];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      if (!di && !dj) continue;
      const d = this.dist[(lj + dj) * L + li + di];
      if (d < best) { best = d; bi = di; bj = dj; }
    }
    if (best === 65535 || (propio !== 65535 && best >= propio)) {
      if (propio === 0) return null;
      if (best === 65535) return null;
    }
    const n = Math.hypot(bi, bj);
    out.x = bi / n; out.y = bj / n;
    out.d = propio === 65535 ? best + 2 : propio;
    return out;
  }

  // Celda caminable aleatoria a cierta distancia
  puntoAleatorio(cx, cy, rmin, rmax, rand, tipoDeseado = null) {
    for (let k = 0; k < 60; k++) {
      const a = rand() * Math.PI * 2, r = rmin + rand() * (rmax - rmin);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      const t = this.tipo(x, y);
      if ((tipoDeseado === null && (t === T.ASFALTO || t === T.VEREDA)) || t === tipoDeseado) return { x, y };
    }
    return null;
  }

  cercanoDeTipo(x, y, tipo, rmax = 15) {
    for (let r = 0; r <= rmax; r += 0.5) {
      for (let a = 0; a < 16; a++) {
        const px = x + Math.cos((a / 16) * Math.PI * 2) * r, py = y + Math.sin((a / 16) * Math.PI * 2) * r;
        if (this.tipo(px, py) === tipo && this.tipo(px + 0.6, py) === tipo && this.tipo(px - 0.6, py) === tipo && this.tipo(px, py + 0.6) === tipo && this.tipo(px, py - 0.6) === tipo) return { x: px, y: py };
      }
    }
    return { x, y };
  }
}

export function distSeg(px, py, ax, ay, bx, by) {
  const [qx, qy] = cercano(px, py, ax, ay, bx, by);
  return Math.hypot(px - qx, py - qy);
}

function cercano(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [ax + dx * t, ay + dy * t];
}

function lado(ax, ay, bx, by, cx, cy) { return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); }

function cruzan(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = lado(cx, cy, dx, dy, ax, ay), d2 = lado(cx, cy, dx, dy, bx, by);
  const d3 = lado(ax, ay, bx, by, cx, cy), d4 = lado(ax, ay, bx, by, dx, dy);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

function interseccionT(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return t;
  return null;
}

function distSegSeg(ax, ay, bx, by, cx, cy, dx, dy) {
  if (cruzan(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(distSeg(ax, ay, cx, cy, dx, dy), distSeg(bx, by, cx, cy, dx, dy), distSeg(cx, cy, ax, ay, bx, by), distSeg(dx, dy, ax, ay, bx, by));
}
