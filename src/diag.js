// Diagnóstico en pantalla con ?diag en la dirección: muestra errores y estado en celulares, donde no hay consola.
export const diagActivo = new URLSearchParams(location.search).has('diag');
const lineas = [];
const estados = new Map();
let caja = null;

const texto = (x) => {
  if (x instanceof Error) return x.message;
  if (typeof x === 'object' && x) { try { return JSON.stringify(x); } catch { return String(x); } }
  return String(x);
};

function pintar() {
  if (!diagActivo || !document.body) return;
  if (!caja) {
    caja = document.createElement('div');
    caja.style.cssText = 'position:fixed;left:4px;top:4px;right:4px;z-index:99999;max-height:62vh;overflow:hidden;'
      + 'pointer-events:none;white-space:pre-wrap;word-break:break-all;font:10px/1.3 monospace;color:#7f7;background:rgba(0,0,0,.78);padding:4px';
    document.body.append(caja);
  }
  caja.textContent = [...estados].map(([k, v]) => `${k}: ${v}`).join('\n') + '\n—\n' + lineas.join('\n');
}

export function diag(...a) {
  if (!diagActivo) return;
  lineas.push(a.map(texto).join(' ').slice(0, 320));
  if (lineas.length > 30) lineas.shift();
  pintar();
}

export function diagEstado(k, v) {
  if (!diagActivo) return;
  estados.set(k, v);
  pintar();
}

if (diagActivo) {
  addEventListener('error', (e) => diag('ERROR', e.message, `${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => diag('PROMESA', e.reason));
  for (const k of ['error', 'warn']) {
    const orig = console[k].bind(console);
    console[k] = (...a) => { diag(k.toUpperCase(), ...a); orig(...a); };
  }
  diagEstado('navegador', navigator.userAgent);
}
