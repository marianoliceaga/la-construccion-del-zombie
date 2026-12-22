// Música y efectos generados con WebAudio (sin archivos)
const NOTA = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Sonido {
  constructor() {
    this.ctx = null;
    this.activo = localStorage.getItem('lcdz-sonido') !== 'no';
    this.modo = null;
    this.tension = 0;
    this.paso = 0;
  }

  iniciar() {
    if (this.ctx) { this.despertar(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // iOS: sesión de reproducción, así suena aunque el iPhone esté en modo silencio
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.activo ? 0.9 : 0;
    this.master.connect(comp);
    this.gMusica = ctx.createGain(); this.gMusica.gain.value = 0.42; this.gMusica.connect(this.master);
    this.gSfx = ctx.createGain(); this.gSfx.gain.value = 0.9; this.gSfx.connect(this.master);
    // eco suave para la música
    this.eco = ctx.createDelay(1); this.eco.delayTime.value = 0.34;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.eco.connect(lp); lp.connect(fb); fb.connect(this.eco); lp.connect(this.gMusica);
    // ruido blanco
    const len = ctx.sampleRate * 1.5;
    this.ruido = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.proxima = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.programar(), 25);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else if (this.activo) this.ctx.resume().catch(() => {});
    });
    this.despertar();
  }

  // Llamar dentro de un gesto (toque, clic, tecla). En iOS el contexto puede quedar 'suspended' o
  // 'interrupted' (llamada, cambio de app); se reanuda y se toca un sonido mudo para habilitar la salida.
  despertar() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch {}
  }

  alternar() {
    this.activo = !this.activo;
    localStorage.setItem('lcdz-sonido', this.activo ? 'si' : 'no');
    if (this.master) this.master.gain.setTargetAtTime(this.activo ? 0.9 : 0, this.ctx.currentTime, 0.05);
    return this.activo;
  }

  musica(modo) {
    if (this.modo === modo) return;
    this.modo = modo;
    this.paso = 0;
    if (this.ctx) this.proxima = this.ctx.currentTime + 0.12;
  }

  // ------------------------------------------------------------ primitivas
  osc(tipo, f0, f1, t, dur, vol, destino, ataque = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = tipo;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(destino || this.gSfx);
    o.start(t); o.stop(t + dur + 0.05);
    return { o, g };
  }
  ruidoF(tipo, f0, f1, q, t, dur, vol, destino, ataque = 0.003) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.ruido;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = tipo; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(destino || this.gSfx);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------ música
  programar() {
    if (!this.ctx || !this.modo) return;
    const c = this.ctx;
    while (this.proxima < c.currentTime + 0.14) {
      if (this.modo === 'juego') this.pasoJuego(this.proxima, this.paso);
      else if (this.modo === 'menu') this.pasoMenu(this.proxima, this.paso);
      const bpm = this.modo === 'juego' ? 132 : 84;
      this.proxima += 60 / bpm / 4;
      this.paso++;
    }
  }

  pasoJuego(t, p) {
    const M = this.gMusica;
    const s = p % 16, compas = Math.floor(p / 16) % 4;
    const acordes = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
    const raiz = [45, 41, 48, 43][compas];
    const ten = this.tension;
    // bombo
    if (s % 4 === 0 || (ten > 0.6 && s === 14)) this.osc('sine', 150, 42, t, 0.28, 0.9, M);
    // redoblante
    if (s === 4 || s === 12) { this.ruidoF('bandpass', 1900, 1500, 0.8, t, 0.16, 0.45, M); this.osc('triangle', 200, 160, t, 0.09, 0.25, M); }
    // platillos
    if (s % 2 === 0 || ten > 0.45) this.ruidoF('highpass', 8000, 8000, 0.5, t, s % 4 === 2 ? 0.08 : 0.035, s % 4 === 2 ? 0.16 : 0.07 + ten * 0.06, M);
    // bajo en corcheas con filtro
    if (s % 2 === 0) {
      const n = (s === 6 || s === 14) ? raiz + 12 : raiz;
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTA(n);
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
      f.frequency.setValueAtTime(380 + ten * 600, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.16);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.36, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(f); f.connect(g); g.connect(M); o.start(t); o.stop(t + 0.25);
    }
    // colchón
    if (s === 0) for (const n of acordes[compas]) this.osc('triangle', NOTA(n), null, t, 1.75, 0.05, M, 0.25);
    // arpegio (con más tensión)
    if (ten > 0.25 || compas % 2 === 1) {
      const ac = acordes[compas];
      const n = ac[[0, 1, 2, 1][s % 4]] + 12 + (s >= 8 ? 12 : 0) * (ten > 0.7 ? 1 : 0);
      this.osc('square', NOTA(n), null, t, 0.11, 0.035 + ten * 0.025, this.eco);
    }
    // motivo melódico cada 4 compases
    if (compas === 3 && [0, 3, 6, 10].includes(s)) {
      const mel = { 0: 76, 3: 74, 6: 72, 10: 71 }[s];
      this.osc('sawtooth', NOTA(mel), null, t, 0.3, 0.05, this.eco, 0.01);
    }
  }

  pasoMenu(t, p) {
    const M = this.gMusica;
    const s = p % 12, compas = Math.floor(p / 12) % 4; // 6/8: 12 semicorcheas por compás
    const acordes = [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 56, 59]]; // Am G F E (cadencia andaluza)
    const ac = acordes[compas];
    // punteo de guitarra
    if (s % 2 === 0) {
      const orden = [0, 1, 2, 1, 2, 1];
      const n = ac[orden[s / 2]] + (s === 0 ? -12 : 0);
      this.pluck(NOTA(n), t, s === 0 ? 0.22 : 0.12, M);
    }
    if (s === 0) for (const n of ac) this.osc('sine', NOTA(n - 12), null, t, 2.4, 0.04, M, 0.4);
    if (s === 6) this.ruidoF('bandpass', 3000, 2000, 1, t, 0.05, 0.04, M);
  }

  pluck(f, t, vol, dest) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(3200, t); fl.frequency.exponentialRampToValueAtTime(300, t + 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(fl); fl.connect(g); g.connect(dest); g.connect(this.eco);
    o.start(t); o.stop(t + 1.2);
  }

  // ------------------------------------------------------------ efectos
  ok() { return this.ctx && this.activo; }
  t() { return this.ctx.currentTime + 0.005; }
  pisada(fuerte = false) { if (!this.ok()) return; this.ruidoF('lowpass', 900 + Math.random() * 400, 300, 1, this.t(), 0.07, fuerte ? 0.13 : 0.07); }
  salto() { if (!this.ok()) return; const t = this.t(); this.osc('sine', 280, 520, t, 0.14, 0.12); this.ruidoF('bandpass', 900, 1800, 1, t, 0.12, 0.06); }
  aterrizar() { if (!this.ok()) return; this.ruidoF('lowpass', 600, 200, 1, this.t(), 0.12, 0.18); }
  chapuzon() {
    if (!this.ok()) return;
    const t = this.t();
    this.ruidoF('lowpass', 3500, 300, 1, t, 0.6, 0.5);
    this.ruidoF('bandpass', 1200, 600, 3, t + 0.05, 0.4, 0.2);
    for (let i = 0; i < 6; i++) this.osc('sine', 500 + Math.random() * 700, 900 + Math.random() * 900, t + 0.1 + i * 0.07, 0.06, 0.05);
  }
  tirar() { if (!this.ok()) return; this.ruidoF('bandpass', 500, 2400, 2.5, this.t(), 0.26, 0.28); }
  golpe() {
    if (!this.ok()) return;
    const t = this.t();
    this.osc('sine', 160, 60, t, 0.18, 0.5);
    this.ruidoF('highpass', 2500, 4000, 0.7, t, 0.12, 0.22);
    for (let i = 0; i < 5; i++) this.ruidoF('bandpass', 3000 + Math.random() * 3000, 2000, 4, t + 0.04 + i * 0.03, 0.04, 0.08);
  }
  gruñido(vol = 1, grave = 0) {
    if (!this.ok() || vol < 0.03) return;
    const c = this.ctx, t = this.t();
    const o = c.createOscillator(); o.type = 'sawtooth';
    const f0 = 120 - grave * 25 + Math.random() * 30;
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.7, t + 0.9);
    const lfo = c.createOscillator(); lfo.frequency.value = 7 + Math.random() * 4;
    const lg = c.createGain(); lg.gain.value = 9; lfo.connect(lg); lg.connect(o.frequency);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520 + Math.random() * 200; f.Q.value = 3;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1100; f2.Q.value = 5;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(f); o.connect(f2); f.connect(g); f2.connect(g); g.connect(this.gSfx);
    o.start(t); lfo.start(t); o.stop(t + 1.05); lfo.stop(t + 1.05);
  }
  recarga() { if (!this.ok()) return; const t = this.t(); [72, 76, 79, 84].forEach((n, i) => this.osc('triangle', NOTA(n), null, t + i * 0.06, 0.18, 0.18)); }
  // edificio tocado: dos notas; con el último, el arpegio entero
  toque(final = false) {
    if (!this.ok()) return;
    const t = this.t();
    (final ? [72, 76, 79, 84, 88] : [79, 84]).forEach((n, i) => this.osc('triangle', NOTA(n), null, t + i * 0.07, 0.24, 0.17));
    this.osc('sine', NOTA(96), null, t + 0.05, 0.45, 0.04);
  }
  sinLibros() { if (!this.ok()) return; this.osc('square', 180, 120, this.t(), 0.12, 0.08); }
  agarron() {
    if (!this.ok()) return;
    const t = this.t();
    this.osc('sine', 110, 70, t, 0.2, 0.4);
    this.osc('sawtooth', 210, 150, t, 0.18, 0.1);
  }
  latido() { if (!this.ok()) return; const t = this.t(); this.osc('sine', 62, 45, t, 0.14, 0.5); this.osc('sine', 62, 45, t + 0.2, 0.14, 0.35); }
  cuenta(final = false) { if (!this.ok()) return; this.osc('square', final ? 880 : 440, null, this.t(), final ? 0.35 : 0.15, 0.12); }
  victoria() {
    if (!this.ok()) return;
    const t = this.t();
    [57, 61, 64, 69, 73, 76].forEach((n, i) => this.osc('sawtooth', NOTA(n + 12), null, t + i * 0.09, 0.5, 0.1, this.eco));
    [69, 73, 76].forEach((n) => this.osc('triangle', NOTA(n), null, t + 0.6, 1.6, 0.12, this.gSfx, 0.02));
    this.ruidoF('highpass', 6000, 6000, 0.5, t + 0.6, 1.4, 0.15);
  }
  derrota() {
    if (!this.ok()) return;
    const t = this.t();
    [[64, 0], [63, 0.35], [62, 0.7], [61, 1.05]].forEach(([n, d], i) => {
      const r = this.osc('sawtooth', NOTA(n - 12), i === 3 ? NOTA(n - 13) : null, t + d, i === 3 ? 1.2 : 0.32, 0.14);
      void r;
    });
  }
}
