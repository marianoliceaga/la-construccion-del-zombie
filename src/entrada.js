// Teclado + mouse + controles táctiles
export class Entrada {
  constructor() {
    this.teclas = new Set();
    this.mx = 0; this.my = 0;
    this.sprint = false; this.joySprint = false;
    this.saltar = false; this.tirar = false; this.atras = false;
    this.pulsoSalto = false; this.pulsoTiro = false;
    this.tactil = false;
    this.joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
    this.tSprint = false; this.tAtras = false;
    this.habilitado = false;
    this.alPausa = null;
    this.alSonido = null;

    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      const k = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && this.habilitado) e.preventDefault();
      if (!this.teclas.has(k)) {
        if (k === 'Space') this.pulsoSalto = true;
        if (k === 'KeyE' || k === 'KeyF' || k === 'Enter') this.pulsoTiro = true;
        if ((k === 'KeyP' || k === 'Escape') && this.alPausa) this.alPausa();
        if (k === 'KeyM' && this.alSonido) this.alSonido();
      }
      this.teclas.add(k);
    });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    addEventListener('blur', () => { this.teclas.clear(); this.joy.id = null; this.joy.dx = this.joy.dy = 0; this.moverPomo(0, 0); });
    const canvas = document.getElementById('escena');
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && this.habilitado && !this.tactil) this.pulsoTiro = true; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // táctil
    this.tactil = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && navigator.maxTouchPoints > 0;
    const zona = document.getElementById('zona-joy');
    this.base = document.getElementById('joy-base');
    this.pomo = document.getElementById('joy-pomo');
    zona.addEventListener('pointerdown', (e) => {
      if (this.joy.id !== null) return;
      e.preventDefault();
      this.joy.id = e.pointerId;
      const r = zona.getBoundingClientRect();
      this.joy.x0 = e.clientX; this.joy.y0 = e.clientY;
      // el tamaño del joystick depende de la altura de la pantalla (CSS): medio ancho real de la base
      const m = this.base.offsetWidth / 2 || 65;
      this.joy.R = m * 0.85;
      this.base.style.left = `${e.clientX - r.left - m}px`;
      this.base.style.top = `${e.clientY - r.top - m}px`;
      this.base.style.bottom = 'auto';
      zona.setPointerCapture(e.pointerId);
    });
    zona.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joy.id) return;
      const R = this.joy.R || 55;
      let dx = e.clientX - this.joy.x0, dy = e.clientY - this.joy.y0;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      this.joy.dx = dx / R; this.joy.dy = dy / R;
      this.moverPomo(dx, dy);
    });
    const soltar = (e) => {
      if (e.pointerId !== this.joy.id) return;
      this.joy.id = null; this.joy.dx = this.joy.dy = 0;
      this.moverPomo(0, 0);
      this.base.style.left = ''; this.base.style.top = ''; this.base.style.bottom = '';
    };
    zona.addEventListener('pointerup', soltar);
    zona.addEventListener('pointercancel', soltar);

    const boton = (id, abajo, arriba) => {
      const b = document.getElementById(id);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('activo'); abajo(); b.setPointerCapture(e.pointerId); });
      const fin = () => { b.classList.remove('activo'); if (arriba) arriba(); };
      b.addEventListener('pointerup', fin);
      b.addEventListener('pointercancel', fin);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    boton('t-libro', () => { this.pulsoTiro = true; });
    boton('t-saltar', () => { this.pulsoSalto = true; });
    boton('t-correr', () => { this.tSprint = !this.tSprint; document.getElementById('t-correr').classList.toggle('fijo', this.tSprint); });
    boton('t-atras', () => { this.tAtras = true; }, () => { this.tAtras = false; });
  }

  moverPomo(dx, dy) { this.pomo.style.transform = `translate(${dx}px, ${dy}px)`; }

  // Se llama una vez por cuadro: arma el estado y consume pulsos
  leer() {
    const t = this.teclas;
    let x = 0, y = 0;
    if (t.has('KeyW') || t.has('ArrowUp')) y += 1;
    if (t.has('KeyS') || t.has('ArrowDown')) y -= 1;
    if (t.has('KeyA') || t.has('ArrowLeft')) x -= 1;
    if (t.has('KeyD') || t.has('ArrowRight')) x += 1;
    if (x || y) { const n = Math.hypot(x, y); x /= n; y /= n; }
    let joySprint = false;
    if (this.joy.id !== null) {
      const m = Math.hypot(this.joy.dx, this.joy.dy);
      if (m > 0.12) { x = this.joy.dx; y = -this.joy.dy; joySprint = m > 0.96; }
    }
    this.mx = x; this.my = y;
    this.joySprint = joySprint || this.tSprint;
    this.sprint = t.has('ShiftLeft') || t.has('ShiftRight');
    this.saltar = this.pulsoSalto;
    this.tirar = this.pulsoTiro || t.has('KeyE') && false;
    this.atras = t.has('KeyC') || this.tAtras;
    this.pulsoSalto = false; this.pulsoTiro = false;
    return this;
  }

  reiniciar() {
    this.pulsoSalto = this.pulsoTiro = false;
    this.teclas.clear();
    this.tSprint = false;
    document.getElementById('t-correr').classList.remove('fijo');
  }
}
