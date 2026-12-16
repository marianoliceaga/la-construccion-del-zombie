// Personajes realistas: avatares de Microsoft Rocketbox (licencia MIT) con animaciones de captura de movimiento.
// Los GLB salen de tools/rocketbox/convertir.html. Encima de la captura se suman poses procedurales
// (agarrar, tirar el libro, saltar, festejar, rendirse, el zombie leyendo) rotando huesos en el espacio del personaje.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const BASE = import.meta.env.BASE_URL + 'personajes/';
const TRAJES = ['traje1', 'traje2', 'traje3', 'traje4', 'traje5', 'traje6', 'traje7'];
// velocidad natural de cada clip (m/s), medida en la conversión antes de quitar el avance de la raíz
const VEL = { quieto: 0, caminar: 1.012, correr: 2.88, sprint: 5.839, zombie: 0.816, rengo: 0.713 };
const LOCO = ['caminar', 'correr', 'sprint'];
const HUESO = {
  cadera: 'Bip01_Pelvis', columna: 'Bip01_Spine', pecho: 'Bip01_Spine2', cuello: 'Bip01_Neck', cabeza: 'Bip01_Head',
  brazoL: 'Bip01_L_UpperArm', antebrazoL: 'Bip01_L_Forearm', manoL: 'Bip01_L_Hand',
  brazoR: 'Bip01_R_UpperArm', antebrazoR: 'Bip01_R_Forearm', manoR: 'Bip01_R_Hand',
  musloL: 'Bip01_L_Thigh', piernaL: 'Bip01_L_Calf', pieL: 'Bip01_L_Foot',
  musloR: 'Bip01_R_Thigh', piernaR: 'Bip01_R_Calf', pieR: 'Bip01_R_Foot',
};
const PI = Math.PI;
const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// rotación de un hueso en el espacio del modelo (producto de rotaciones locales hasta la raíz)
function rotModelo(o, raiz, q) {
  q.identity();
  for (let n = o; n && n !== raiz; n = n.parent) q.premultiply(n.quaternion);
  return q;
}

// ligero: texturas 4 veces más chicas (calidad media y baja, celulares): menos descarga y memoria de video
export async function cargarReales(progreso, ligero = false) {
  const loader = new GLTFLoader();
  const archivos = ['animaciones', 'protagonista', ...TRAJES];
  const avance = archivos.map(() => 0);
  const pesos = [0.9, 1.4, ...TRAJES.map(() => 0.55)];
  const total = pesos.reduce((a, b) => a + b, 0);
  const avisar = () => progreso && progreso(avance.reduce((a, v, i) => a + v * pesos[i], 0) / total);
  const res = await Promise.all(archivos.map((a, i) => loader.loadAsync(BASE + (ligero && a !== 'animaciones' ? 'movil/' : '') + a + '.glb', (e) => {
    if (e.total) { avance[i] = e.loaded / e.total; avisar(); }
  })));
  return new Reales(res[0], res[1], res.slice(2));
}

class Plantilla {
  constructor(gltf) {
    this.escena = gltf.scene;
    this.escena.traverse((o) => {
      if (o.isSkinnedMesh) {
        this.material = o.material;
        o.material.envMapIntensity = 0.8;
        // el alfa de las texturas nunca baja de 192 (sobre 255): el recorte por alfa no saca nada
        // y en Safari de iOS es un punto de falla (descarta el personaje entero). Opaco y sin descarte.
        o.material.alphaTest = 0;
        o.material.transparent = false;
      }
    });
    const z = this.material.clone();
    z.color.setRGB(0.66, 0.8, 0.6); // piel verdosa y ropa sucia
    z.roughness = 0.85;
    this.materialZombie = z;
    this.raizY = this.escena.getObjectByName('Bip01').position.y;
  }
}

class Reales {
  constructor(anim, prota, trajes) {
    for (const c of anim.animations) c.tracks = c.tracks.filter((t) => t.name.startsWith('Bip01'));
    this.clips = Object.fromEntries(anim.animations.map((c) => [c.name, c]));
    this.raizAnim = anim.scene.getObjectByName('Bip01').position.y;
    this.prota = new Plantilla(prota);
    this.trajes = trajes.map((g) => new Plantilla(g));
    this.fases = this.medirFases();
  }

  // desfase de cada ciclo de locomoción: momento en que el pie izquierdo está más adelante,
  // para que al mezclar caminar/correr/sprint las piernas vayan en la misma fase
  medirFases() {
    const m = SkeletonUtils.clone(this.prota.escena);
    const mixer = new THREE.AnimationMixer(m);
    const pie = m.getObjectByName('Bip01_L_Foot'), pelvis = m.getObjectByName('Bip01_Pelvis');
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const fases = {};
    for (const n of [...LOCO, 'zombie', 'rengo']) {
      const clip = this.clips[n];
      if (!clip) continue;
      const acc = mixer.clipAction(clip);
      acc.play();
      let mejor = -1e9, tMejor = 0;
      for (let i = 0; i < 48; i++) {
        acc.time = (i / 48) * clip.duration;
        mixer.update(0);
        m.updateMatrixWorld(true);
        pie.getWorldPosition(a); pelvis.getWorldPosition(b);
        const d = a.z - b.z;
        if (d > mejor) { mejor = d; tMejor = i / 48; }
      }
      acc.stop();
      fases[n] = tMejor;
    }
    return fases;
  }

  protagonista(sombra) { return new PersonajeReal(this, this.prota, sombra, 1); }
  perseguidor(i, sombra) {
    const k = i % this.trajes.length;
    const r = Math.sin(i * 12.9898) * 43758.5453;
    const escala = 0.95 + (r - Math.floor(r)) * 0.11;
    const p = new PersonajeReal(this, this.trajes[k], sombra, escala);
    p.variante = k;
    p.paso = i % 2 ? 'zombie' : 'rengo';
    return p;
  }
}

const _q = new THREE.Quaternion(), _w = new THREE.Quaternion(), _e = new THREE.Quaternion(), _eu = new THREE.Euler();

export class PersonajeReal {
  constructor(reales, pl, sombra, escala) {
    this.real = true;
    this.R = reales;
    this.pl = pl;
    this.mesh = new THREE.Group();
    this.modelo = SkeletonUtils.clone(pl.escena);
    this.modelo.scale.setScalar(0.01 * escala);
    this.mesh.add(this.modelo);
    this.modelo.traverse((o) => {
      if (o.isSkinnedMesh) {
        this.malla = o;
        o.castShadow = sombra;
        o.receiveShadow = true;
      }
    });
    this.h = {};
    for (const [k, n] of Object.entries(HUESO)) this.h[k] = this.modelo.getObjectByName(n);
    this.raiz = this.modelo.getObjectByName('Bip01');
    this.dy = pl.raizY - reales.raizAnim;
    this.mixer = new THREE.AnimationMixer(this.modelo);
    this.acc = {};
    for (const [n, c] of Object.entries(reales.clips)) {
      const a = this.mixer.clipAction(c);
      a.play();
      a.setEffectiveWeight(0);
      this.acc[n] = a;
    }
    this.peso = Object.fromEntries(Object.keys(this.acc).map((n) => [n, 0]));
    this.fase = Math.random();
    this.tQuieto = Math.random() * 3;
    this.tZombie = Math.random() * 3;
    this.respira = Math.random() * 10;
    this.lanzar = 0;
    this.agarre = 0;
    this.paso = 'zombie';
    // ancla para objetos en el pecho: ejes del personaje y metros
    this.ancla = new THREE.Object3D();
    this.modelo.updateMatrixWorld(true);
    rotModelo(this.h.pecho, this.modelo, this.ancla.quaternion).invert();
    this.ancla.scale.setScalar(100);
    this.h.pecho.add(this.ancla);
    this.esZombie = false;
  }

  cambiarGeometria() {}
  zombificar() { this.malla.material = this.pl.materialZombie; this.esZombie = true; }
  normalizar() { this.malla.material = this.pl.material; this.esZombie = false; }

  // rota un hueso en los ejes del personaje (x: izquierda, y: arriba, z: adelante), como los huesos del esqueleto simple
  girar(k, x, y, z, w = 1) {
    if (!w) return;
    const b = this.h[k];
    rotModelo(b, this.modelo, _w);
    _e.setFromEuler(_eu.set(x * w, y * w, z * w));
    // L' = L · W⁻¹ · E · W
    _q.copy(_w).invert().multiply(_e).multiply(_w);
    b.quaternion.multiply(_q);
  }

  // pose: { vel, aire, caido, agarrar, zombie, festejo, rendido, lejos, dt }
  animar(p) {
    // lejos de la cámara se anima uno de cada tres cuadros
    let dt = p.dt;
    if (p.lejos) {
      this.acum = (this.acum || 0) + dt;
      this.salto = ((this.salto || 0) + 1) % 3;
      if (this.salto) return;
      dt = this.acum;
    }
    this.acum = 0;
    dt = Math.min(dt, 0.1);
    this.respira += dt;
    const v = p.vel;
    const objetivo = { quieto: 0, caminar: 0, correr: 0, sprint: 0, zombie: 0, rengo: 0 };
    const quieto = p.festejo || p.rendido || p.aire;
    if (p.zombie) objetivo[this.paso] = 1;
    else if (quieto || v < 0.15) objetivo.quieto = 1;
    else {
      const a = suave(0.15, 0.6, v), b = suave(1.7, 2.5, v), c = suave(4.0, 5.4, v);
      objetivo.quieto = 1 - a;
      objetivo.caminar = a * (1 - b);
      objetivo.correr = a * b * (1 - c);
      objetivo.sprint = a * b * c;
    }
    const k = Math.min(1, dt * 7);
    let ritmo = 0;
    for (const n in this.acc) {
      const w = (this.peso[n] += ((objetivo[n] ?? 0) - this.peso[n]) * k);
      this.acc[n].setEffectiveWeight(w < 0.01 ? 0 : w);
      if (LOCO.includes(n) && w > 0) {
        const c = this.acc[n].getClip();
        const escala = Math.min(1.5, Math.max(0.55, v / VEL[n]));
        ritmo += w * escala / c.duration;
      }
    }
    // fase común de la marcha
    const sumaLoco = this.peso.caminar + this.peso.correr + this.peso.sprint;
    if (sumaLoco > 0.001 && !p.aire) this.fase = (this.fase + dt * ritmo / sumaLoco) % 1;
    for (const n of LOCO) {
      const c = this.acc[n].getClip();
      this.acc[n].time = (((this.fase + (this.R.fases[n] || 0)) % 1) + 1) % 1 * c.duration;
    }
    this.tQuieto += dt;
    this.acc.quieto.time = this.tQuieto % this.acc.quieto.getClip().duration;
    this.tZombie += dt * Math.min(1.4, Math.max(0.35, v / VEL[this.paso]));
    for (const n of ['zombie', 'rengo']) if (this.acc[n]) this.acc[n].time = this.tZombie % this.acc[n].getClip().duration;
    this.mixer.update(0);
    this.raiz.position.y += this.dy;

    // ---- capas procedurales sobre la captura
    const R = this.respira;
    if (p.zombie) {
      // lee el libro: brazos adelante, cabeza gacha
      this.girar('brazoL', -0.95, 0, -0.32);
      this.girar('brazoR', -0.95, 0, 0.32);
      this.girar('antebrazoL', -0.85, 0, 0);
      this.girar('antebrazoR', -0.85, 0, 0);
      this.girar('cabeza', 0.38, 0, 0.1 * Math.sin(R * 0.7));
      return;
    }
    if (p.festejo) {
      const t = R * 8;
      this.girar('brazoL', 0, 0, 2.6 + Math.sin(t) * 0.3);
      this.girar('brazoR', 0, 0, -2.6 - Math.sin(t + 1) * 0.3);
      this.girar('antebrazoL', 0, 0, 0.4);
      this.girar('antebrazoR', 0, 0, -0.4);
      this.girar('cabeza', -0.25, 0, 0);
      this.raiz.position.y += Math.abs(Math.sin(t * 0.5)) * 18;
      return;
    }
    if (p.rendido) {
      this.girar('brazoL', 0, 0, 2.7);
      this.girar('brazoR', 0, 0, -2.7);
      this.girar('antebrazoL', 0, 0, 0.6);
      this.girar('antebrazoR', 0, 0, -0.6);
      this.girar('cabeza', 0.3, 0, 0);
      this.girar('musloL', -0.9, 0, 0); this.girar('musloR', -0.9, 0, 0);
      this.girar('piernaL', 1.8, 0, 0); this.girar('piernaR', 1.8, 0, 0);
      this.girar('pieL', -0.9, 0, 0); this.girar('pieR', -0.9, 0, 0);
      this.raiz.position.y -= 42;
      return;
    }
    if (p.aire) {
      this.girar('musloL', -0.9, 0, 0); this.girar('musloR', -0.2, 0, 0);
      this.girar('piernaL', 1.2, 0, 0); this.girar('piernaR', 0.7, 0, 0);
      this.girar('brazoL', -0.6, 0, 0.5); this.girar('brazoR', 0.5, 0, -0.5);
    }
    if (p.caido) {
      const t = R * 10;
      this.girar('columna', 0.35, 0, 0);
      this.girar('brazoL', -0.5, 0, 1.4 + Math.sin(t) * 0.5);
      this.girar('brazoR', -0.5, 0, -1.4 - Math.cos(t) * 0.5);
      this.girar('cabeza', -0.3, 0, 0);
    }
    this.agarre += ((p.agarrar ? 1 : 0) - this.agarre) * Math.min(1, dt * 8);
    if (this.agarre > 0.01) {
      const w = this.agarre;
      this.girar('brazoL', -1.2 + 0.1 * Math.sin(R * 9), 0, -0.15, w);
      this.girar('brazoR', -1.2 + 0.1 * Math.cos(R * 9), 0, 0.15, w);
      this.girar('antebrazoL', 0.9, 0, 0, w); // estira los brazos hacia la presa
      this.girar('antebrazoR', 0.9, 0, 0, w);
    }
    // tiro del libro (brazo derecho)
    if (this.lanzar > 0) {
      const t = 1 - this.lanzar / 0.35;
      const ang = t < 0.4 ? -2.6 * (t / 0.4) : -2.6 + 3.4 * ((t - 0.4) / 0.6);
      this.girar('pecho', 0, -0.4 + t * 0.8, 0);
      this.girar('brazoR', ang, 0, -0.2);
      this.girar('antebrazoR', t < 0.4 ? -1.2 : -0.3, 0, 0);
      this.lanzar = Math.max(0, this.lanzar - dt);
    }
  }
}
