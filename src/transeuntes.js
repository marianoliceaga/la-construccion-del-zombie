// Transeúntes: gente común (avatares casuales de Microsoft Rocketbox, licencia MIT) que camina por las
// veredas alrededor del jugador. No interfieren con el juego: esquivan al jugador y siguen de largo.
//
// Para que el costo no crezca con la cantidad de gente, los esqueletos se comparten: hay un esqueleto
// animado por avatar y ritmo de paso (6 × 2), fuera de la escena, y cada transeúnte es solo una malla
// con "bind" separado que usa uno de ellos. Animar 12 esqueletos cuesta lo mismo para 6 personas que
// para 30; cada transeúnte suma una llamada de dibujo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { T } from './colision.js';

const BASE = import.meta.env.BASE_URL + 'personajes/transeuntes/';
const AVATARES = [['mujer1', 'F'], ['mujer2', 'F'], ['mujer3', 'F'], ['hombre1', 'M'], ['hombre2', 'M'], ['hombre3', 'M']];
// velocidad natural (m/s) de cada caminata, medida en la conversión (tools/rocketbox)
const VEL = { M: 1.012, F: 1.214 };
const RITMOS = [0.88, 1.04];
const PI = Math.PI;

// cantidad y radio según la calidad
const CANTIDAD = { baja: 10, media: 14, alta: 20 };
const RADIO = { baja: 48, media: 62, alta: 80 };

export async function cargarTranseuntes(reales) {
  const loader = new GLTFLoader();
  const [animF, ...avs] = await Promise.all([
    loader.loadAsync(BASE + 'caminarF.glb'),
    ...AVATARES.map(([n]) => loader.loadAsync(BASE + n + '.glb')),
  ]);
  const clipF = animF.animations[0];
  clipF.tracks = clipF.tracks.filter((t) => t.name.startsWith('Bip01'));
  return {
    avs,
    clip: { F: clipF, M: reales.clips.caminar },
    raiz: { F: animF.scene.getObjectByName('Bip01').position.y, M: reales.raizAnim },
  };
}

const rotY = (dx, dy) => Math.atan2(dx, -dy);

export class Transeuntes {
  constructor({ scene, m2, datos, nivel, sombras }) {
    this.m2 = m2;
    this.radio = RADIO[nivel] || RADIO.media;
    // generador propio: no altera la secuencia de Math.random del resto del juego
    let semilla = 0x9e3779b9;
    this.rand = () => { semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    this.grupo = new THREE.Group();
    this.grupo.visible = false;
    scene.add(this.grupo);

    // por avatar: geometría con el bind horneado, material y un esqueleto por ritmo (en baja, uno solo)
    const ritmos = nivel === 'baja' ? RITMOS.slice(0, 1) : RITMOS;
    this.tipos = datos.avs.map((g, i) => {
      const sexo = AVATARES[i][1];
      let sm = null;
      g.scene.traverse((o) => { if (o.isSkinnedMesh) sm = o; });
      const mat = sm.material;
      mat.envMapIntensity = 0.8;
      mat.alphaTest = 0; // el alfa de las texturas no baja del corte: opaco, sin descarte
      mat.transparent = false;
      const geo = sm.geometry.clone();
      geo.applyMatrix4(sm.bindMatrix);
      const raizY = g.scene.getObjectByName('Bip01').position.y;
      const dy = raizY - datos.raiz[sexo];
      const rigs = ritmos.map((ritmo, k) => {
        const rig = SkeletonUtils.clone(g.scene);
        rig.scale.setScalar(0.01);
        let rm = null;
        rig.traverse((o) => { if (o.isSkinnedMesh) rm = o; });
        const mixer = new THREE.AnimationMixer(rig);
        const acc = mixer.clipAction(datos.clip[sexo]);
        acc.play();
        acc.timeScale = ritmo;
        acc.time = (k * 0.43 + i * 0.17) % 1 * datos.clip[sexo].duration;
        return { rig, mixer, esqueleto: rm.skeleton, bip: rig.getObjectByName('Bip01'), dy, usos: 0, ritmo };
      });
      return { geo, mat, sexo, rigs };
    });

    const n = CANTIDAD[nivel] || CANTIDAD.media;
    const esfera = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.15);
    this.gente = [];
    for (let i = 0; i < n; i++) {
      const tipo = this.tipos[i % this.tipos.length];
      const rig = tipo.rigs[(i / this.tipos.length | 0) % tipo.rigs.length];
      const m = new THREE.SkinnedMesh(tipo.geo, tipo.mat);
      m.bindMode = THREE.DetachedBindMode;
      m.bind(rig.esqueleto, new THREE.Matrix4());
      m.boundingSphere = esfera;
      m.castShadow = sombras;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.grupo.add(m);
      const escala = 0.95 + this.rand() * 0.1;
      this.gente.push({
        m, rig, escala, x: 0, y: 0, h: 0, ang: 0, vel: VEL[tipo.sexo] * rig.ritmo * escala,
        tGiro: 0, activo: false,
      });
    }
    this._pos = { x: 0, y: 0 };
    this._v = new THREE.Vector3();
  }

  // ¿se puede caminar por (x, y)? solo veredas y plazas
  libre(x, y) { return this.m2.tipo(x, y) === T.VEREDA; }

  // largo de vereda libre en una dirección (para arrancar a lo largo de la cuadra y no contra la pared)
  largo(x, y, a, max = 6) {
    const c = Math.cos(a), s = Math.sin(a);
    let d = 0.5;
    while (d < max && this.libre(x + c * d, y + s * d)) d += 0.5;
    return d;
  }

  ubicar(t, p, frustum, inicial) {
    for (let k = 0; k < 20; k++) {
      const q = this.m2.puntoAleatorio(p.x, p.y, inicial ? 6 : this.radio * 0.55, this.radio, this.rand, T.VEREDA);
      if (!q) continue;
      // fuera de la vista al reaparecer, para que nadie aparezca de golpe delante de la cámara
      if (!inicial && frustum && frustum.containsPoint(this._v.set(q.x, 1, -q.y)) && Math.hypot(q.x - p.x, q.y - p.y) < this.radio * 0.8) continue;
      let mejor = 0, am = 0;
      const a0 = this.rand() * PI * 2;
      for (let i = 0; i < 8; i++) {
        const a = a0 + (i / 8) * PI * 2, L = this.largo(q.x, q.y, a);
        if (L > mejor) { mejor = L; am = a; }
      }
      if (mejor < 1.5) continue;
      t.x = q.x; t.y = q.y; t.ang = am; t.tGiro = 2 + this.rand() * 6; t.activo = true;
      return true;
    }
    t.activo = false;
    return false;
  }

  // al empezar una partida: gente repartida alrededor del jugador
  reiniciar(p) {
    for (const t of this.gente) this.ubicar(t, p, null, true);
    this.grupo.visible = true;
  }

  ocultar() { this.grupo.visible = false; }

  actualizar(dt, p, frustum) {
    if (!this.grupo.visible) return;
    dt = Math.min(dt, 0.05);
    for (const tipo of this.tipos) for (const r of tipo.rigs) r.usos = 0;
    const pos = this._pos;
    for (const t of this.gente) {
      const dJ = Math.hypot(t.x - p.x, t.y - p.y);
      if (!t.activo || dJ > this.radio + 12) {
        if (!this.ubicar(t, p, frustum, false)) { t.m.visible = false; continue; }
      }
      // caminar; si adelante se termina la vereda, doblar hacia donde siga
      const c = Math.cos(t.ang), s = Math.sin(t.ang);
      if (!this.libre(t.x + c * 1.3, t.y + s * 1.3)) {
        const lado = this.rand() < 0.5 ? 1 : -1;
        let nuevo = t.ang + PI;
        for (const k of [1, -1, 2, -2, 3, -3]) {
          const a = t.ang + lado * k * (PI / 4);
          if (this.largo(t.x, t.y, a, 3) >= 3) { nuevo = a; break; }
        }
        t.ang = nuevo;
      }
      t.tGiro -= dt;
      if (t.tGiro <= 0) {
        // de vez en cuando un leve cambio de rumbo, si hay lugar
        const a = t.ang + (this.rand() - 0.5) * 0.6;
        if (this.largo(t.x, t.y, a, 4) >= 4) t.ang = a;
        t.tGiro = 3 + this.rand() * 6;
      }
      let vx = Math.cos(t.ang) * t.vel, vy = Math.sin(t.ang) * t.vel;
      // esquivar al jugador: se corre hacia un costado y sigue
      if (dJ < 1.6 && dJ > 1e-3) {
        const k = (1.6 - dJ) * 2.2;
        vx += ((t.x - p.x) / dJ) * k; vy += ((t.y - p.y) / dJ) * k;
      }
      pos.x = t.x + vx * dt; pos.y = t.y + vy * dt;
      this.m2.resolver(pos, 0.28, { acequias: true });
      if (this.libre(pos.x, pos.y)) { t.x = pos.x; t.y = pos.y; } else t.ang += PI * 0.5;
      t.h = this.m2.suelo(t.x, t.y);
      const m = t.m;
      m.visible = true;
      m.position.set(t.x, t.h, -t.y);
      m.rotation.y = rotY(Math.cos(t.ang), Math.sin(t.ang));
      m.scale.setScalar(t.escala);
      m.updateMatrix();
      t.rig.usos++;
    }
    // animar solo los esqueletos que alguien usa
    for (const tipo of this.tipos) {
      for (const r of tipo.rigs) {
        if (!r.usos) continue;
        r.mixer.update(dt);
        r.bip.position.y += r.dy;
        r.rig.updateMatrixWorld(true);
      }
    }
  }
}
