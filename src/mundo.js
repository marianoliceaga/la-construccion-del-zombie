import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as TX from './texturas.js';
import * as PBR from './texpbr.js';
import { FACHADA_COMUN, fachadaFrag } from './fachada.js';
import * as DET from './detalles.js';
import { T } from './colision.js';
import * as EMB from './emblematicos.js';
import * as HIST from './historicos.js';
import { Metrotranvia } from './metrotranvia.js';
import { plazas } from './plazas.js';

const CH = 160; // tamaño de chunk (m)
const PI = Math.PI;

// Sol del atardecer: azimut desde el norte (horario), elevación en grados
export const SOL = { azimut: 246, elevacion: 13 };
export function dirSol() {
  const az = THREE.MathUtils.degToRad(SOL.azimut), el = THREE.MathUtils.degToRad(SOL.elevacion);
  return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
}

// Niebla atmosférica: densidad que cae con la altura y tinte cálido hacia el sol
// (perspectiva aérea). Reemplaza los chunks de niebla de three para todos los materiales.
function instalarNiebla(sol, colSol, densidad, caida) {
  const v3 = (v) => `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`;
  const c3 = (c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
  const SC = THREE.ShaderChunk;
  SC.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogView;\n#endif';
  SC.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogView = mvPosition.xyz;\n#endif';
  SC.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor;
 varying float vFogDepth;
 varying vec3 vFogView;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear;
  uniform float fogFar;
 #endif
#endif`;
  SC.fog_fragment = `#ifdef USE_FOG
 {
  vec3 fW = transpose(mat3(viewMatrix)) * vFogView;
  float fd = length(fW);
  vec3 fdir = fW / max(fd, 1e-3);
  float kk = fd * fdir.y * ${caida.toFixed(4)};
  float tt = abs(kk) > 1e-4 ? (1.0 - exp(-kk)) / kk : 1.0;
  float opt = ${densidad.toFixed(5)} * exp(-max(cameraPosition.y, 0.0) * ${caida.toFixed(4)}) * fd * tt;
  #ifdef FOG_EXP2
   float lejos = 0.0;
  #else
   float lejos = smoothstep(fogNear, fogFar, fd);
  #endif
  float fogFactor = max(1.0 - exp(-opt), lejos);
  float sunA = max(dot(fdir, ${v3(sol)}), 0.0);
  vec3 fc = mix(fogColor, ${c3(colSol)}, pow(sunA, 5.0) * 0.85);
  fc *= 1.0 - 0.18 * clamp(fdir.y * 3.0, 0.0, 1.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, fogFactor);
 }
#endif`;
}

function pares(a) {
  const out = [];
  for (let i = 0; i < a.length; i += 2) out.push(new THREE.Vector2(a[i], a[i + 1]));
  return out;
}
function areaFirmada(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; }
  return s / 2;
}
function forma(poly) {
  let ext = pares(poly.o);
  if (areaFirmada(ext) < 0) ext = ext.reverse();
  const s = new THREE.Shape(ext);
  for (const h of poly.h || []) {
    let hp = pares(h);
    if (areaFirmada(hp) > 0) hp = hp.reverse();
    s.holes.push(new THREE.Path(hp));
  }
  return s;
}
function centro(a) {
  let x = 0, y = 0;
  const n = a.length / 2;
  for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; }
  return [x / n, y / n];
}

// Separa una geometría no indexada con grupos en una geometría por grupo
function separarGrupos(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const res = [];
  const grupos = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
  for (const gr of grupos) {
    const ng = new THREE.BufferGeometry();
    for (const [nombre, attr] of Object.entries(g.attributes)) {
      const it = attr.itemSize;
      ng.setAttribute(nombre, new THREE.BufferAttribute(attr.array.slice(gr.start * it, (gr.start + gr.count) * it), it));
    }
    res[gr.materialIndex] = res[gr.materialIndex] ? mergeGeometries([res[gr.materialIndex], ng]) : ng;
  }
  return res;
}

// Quita las caras que miran hacia abajo (la tapa inferior de un extruido apoyado en el suelo no se ve nunca)
function sinFondo(g) {
  const N = g.attributes.normal, n = g.attributes.position.count, quedan = [];
  for (let t = 0; t < n; t += 3) if (N.getY(t) > -0.5) quedan.push(t);
  if (quedan.length * 3 === n) return g;
  const ng = new THREE.BufferGeometry();
  for (const [nombre, attr] of Object.entries(g.attributes)) {
    const it = attr.itemSize, a = new attr.array.constructor(quedan.length * 3 * it);
    quedan.forEach((t, j) => a.set(attr.array.subarray(t * it, (t + 3) * it), j * 3 * it));
    ng.setAttribute(nombre, new THREE.BufferAttribute(a, it));
  }
  return ng;
}

// Plano XY (mapa) -> mundo XZ: (x, y, z) -> (x, z, -y)
// Junta todas las mallas de un grupo en una por material (las mallas instanciadas quedan aparte).
// Un monumento armado con decenas de piezas pasa a costar un puñado de llamadas de dibujo.
function fusionarPorMaterial(raiz) {
  raiz.updateMatrixWorld(true);
  const inv = raiz.matrixWorld.clone().invert();
  const porMat = new Map();
  const salida = new THREE.Group();
  const m4 = new THREE.Matrix4();
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    m4.multiplyMatrices(inv, o.matrixWorld);
    if (o.isInstancedMesh) {
      const c = o.clone();
      m4.decompose(c.position, c.quaternion, c.scale);
      salida.add(c);
      return;
    }
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m4);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const grupos = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    for (const gr of grupos) {
      const mat = mats[gr.materialIndex];
      const parte = new THREE.BufferGeometry();
      for (const k of ['position', 'normal']) {
        const a = g.attributes[k];
        parte.setAttribute(k, new THREE.Float32BufferAttribute(a.array.slice(gr.start * 3, (gr.start + gr.count) * 3), 3));
      }
      if (!porMat.has(mat)) porMat.set(mat, { geos: [], sombra: false });
      const e = porMat.get(mat);
      e.geos.push(parte);
      e.sombra ||= o.castShadow;
    }
  });
  for (const [mat, { geos, sombra }] of porMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = sombra; m.receiveShadow = true;
    salida.add(m);
  }
  salida.position.copy(raiz.position); salida.quaternion.copy(raiz.quaternion); salida.scale.copy(raiz.scale);
  return salida;
}

function aMundo(geo, y0 = 0) {
  geo.rotateX(-PI / 2);
  if (y0) geo.translate(0, y0, 0);
  return geo;
}

export class Escenario {
  constructor(renderer, mapa, mundo2d, calidad) {
    this.renderer = renderer;
    this.mapa = mapa;
    this.m2 = mundo2d;
    this.calidad = calidad;
    this.scene = new THREE.Scene();
    this.chunks = new Map();
    this.animables = [];
    this.tiempo = 0;
    this.sinAO = [];
    this.lodArboles = CH * (this.calidad.detalle >= 2 ? 1.05 : 0.6);
    this.materiales();
    this.cielo();
    this.suelo();
    this.veredas();
    this.acequias();
    this.techosInfo = [];
    this.edificios();
    DET.techos(this, this.techosInfo);
    DET.peatonalSarmiento(this);
    this.arboles();
    this.faroles();
    this.carteles();
    this.nombresDeCalles();
    this.bancos();
    plazas(this);
    this.vallas();
    DET.autos(this);
    DET.podotactiles(this);
    DET.cafes(this);
    DET.cables(this);
    this.escudo();
    if (this.mapa.tranvia) this.tranvia = new Metrotranvia(this, this.mapa.tranvia);
    this.cordillera();
    this.armarChunks();
  }

  chunk(x, y) {
    const i = Math.floor(x / CH), j = Math.floor(y / CH);
    const k = `${i},${j}`;
    let c = this.chunks.get(k);
    if (!c) {
      c = { i, j, grupo: new THREE.Group(), geos: new Map(), cx: (i + 0.5) * CH, cy: (j + 0.5) * CH };
      this.chunks.set(k, c);
      this.scene.add(c.grupo);
    }
    return c;
  }
  agregar(clave, geo, x, y) {
    const c = this.chunk(x, y);
    let a = c.geos.get(clave);
    if (!a) { a = []; c.geos.set(clave, a); }
    a.push(geo);
  }

  materiales() {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const N = this.calidad.detalle >= 2 ? 1024 : 512;
    const M = {};
    // PBR: color + normal + rugosidad, metros por repetición = m
    const pbr = (t, m, extra = {}, macro = null) => {
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (t[k]) { t[k].repeat.set(1 / m, 1 / m); t[k].anisotropy = aniso; }
      const mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, ...extra });
      if (macro) PBR.variacionMacro(mat, macro);
      return mat;
    };
    M.asfalto = pbr(PBR.asfalto(N), 8, { normalScale: new THREE.Vector2(0.22, 0.22) }, { escala: 0.018, fuerza: 0.2, tinte: [0.9, 0.9, 0.94] });
    const tVe = PBR.granitico(N);
    M.vereda = pbr(tVe, 2, { normalScale: new THREE.Vector2(0.8, 0.8) }, { escala: 0.03, fuerza: 0.12, tinte: [0.96, 0.93, 0.9] });
    const tPl = PBR.adoquinPlaza(N);
    M.plaza = pbr(tPl, 2.4, {}, { escala: 0.02, fuerza: 0.2, tinte: [1.0, 0.92, 0.86] });
    // adoquín de granito gris de los callejones (más chico que el de las plazas)
    M.adoquin = pbr(PBR.adoquinPlaza(512, true), 1.3, {}, { escala: 0.02, fuerza: 0.2, tinte: [0.97, 0.98, 1.0] });
    // Plaza España: solados rojos; Plaza San Martín renovada: granito gris claro a nivel de vereda
    M.plazaRoja = pbr(tPl, 2.4, { color: 0xd98a72 }, { escala: 0.02, fuerza: 0.18, tinte: [1.0, 0.9, 0.88] });
    M.plazaGris = pbr(tVe, 2, { color: 0xd8d6d2, normalScale: new THREE.Vector2(0.6, 0.6) }, { escala: 0.025, fuerza: 0.12, tinte: [0.97, 0.97, 1.0] });
    M.peatonal = pbr(PBR.peatonal(N), 2.4, {}, { escala: 0.03, fuerza: 0.15, tinte: [0.95, 0.95, 1.0] });
    const tC = PBR.hormigon(512, { seed: 17, tono: '#aaa49b', humedad: 0.5 });
    M.cordon = pbr(tC, 1.2, {}, { escala: 0.05, fuerza: 0.2, tinte: [0.9, 0.88, 0.85] });
    M.canal = pbr(PBR.hormigon(512, { seed: 19, tono: '#827c70', humedad: 0.8, musgo: 1 }), 1.5, { color: 0xb8b0a0 });
    const tW = PBR.aguaNormal(256); tW.repeat.set(0.8, 0.5);
    M.agua = new THREE.MeshStandardMaterial({ color: 0x5e5f47, roughness: 0.06, metalness: 0.1, normalMap: tW, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.2 });
    this.texAgua = tW;
    M.pasto = pbr(PBR.pasto(N), 3, { normalScale: new THREE.Vector2(1, 1) }, { escala: 0.04, fuerza: 0.3, tinte: [1.1, 1.0, 0.75] });
    const tL = PBR.pinturaGastada(256);
    for (const k of ['map', 'normalMap', 'roughnessMap']) tL[k].repeat.set(1, 0.33);
    // pintura vial blanca y amarilla: un solo material, el color va por vértice (una llamada por chunk)
    M.linea = new THREE.MeshStandardMaterial({ map: tL.map, normalMap: tL.normalMap, roughnessMap: tL.roughnessMap, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    const cCorteza = TX.lienzoCorteza();
    const tCo = TX.texDeCanvas(cCorteza);
    M.corteza = new THREE.MeshStandardMaterial({ map: tCo, normalMap: PBR.normalDeCanvas(cCorteza, 3), roughness: 0.92, color: 0xb0a898 });
    // el mismo mesh lleva el núcleo de la copa (aCopa = 1): no se dibuja, solo proyecta la sombra densa del follaje
    M.corteza.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCopa;\nvarying float vCopa;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCopa = aCopa;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCopa;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (vCopa > 0.5) discard;');
    };
    M.corteza.customProgramCacheKey = () => 'cortezaCopa';
    const tH = TX.texHojas(); tH.repeat.set(2, 2);
    M.hojasPlanta = tH;
    M.hojas = new THREE.MeshStandardMaterial({ map: TX.texRamillete(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, color: 0xc4d0a0, vertexColors: true });
    {
      // translucidez de las hojas a contraluz
      const sl = dirSol();
      M.hojas.onBeforeCompile = (sh) => {
        // los planos de hojas llevan normales de copa: no se invierten del lado de atrás
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
          THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 sunV = normalize((viewMatrix * vec4(${sl.x.toFixed(4)}, ${sl.y.toFixed(4)}, ${sl.z.toFixed(4)}, 0.0)).xyz);
  float bl = pow(max(dot(normalize(-vViewPosition), sunV), 0.0), 5.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.8, 0.95, 0.45) * bl * 0.75;
}`);
      };
      M.hojas.customProgramCacheKey = () => 'hojasTrans2';
    }
    M.metal = new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.45, metalness: 0.7 });
    M.foco = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffc070, emissiveIntensity: 2.2 });
    M.madera = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.8 });
    M.edificio = this.materialFachada();
    this.M = M;
  }

  materialFachada() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFac;\nattribute vec2 aExt;\nvarying vec4 vFac;\nvarying vec3 vPosW;\nvarying vec3 vNw;\nvarying vec2 vExt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = aFac;\nvExt = aExt;\nvNw = normal;\nvPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FACHADA_COMUN)
        .replace('#include <color_fragment>', fachadaFrag(dirSol()))
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMetal;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = perturbar(-vViewPosition, normal, fAlt, faceDirection);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += fEmis;');
    };
    m.customProgramCacheKey = () => 'fachada2';
    return m;
  }

  // ------------------------------------------------------------------ cielo y luces
  cielo() {
    const sc = this.scene;
    const sol = dirSol();
    this.dirSol = sol;
    instalarNiebla(sol, new THREE.Color(0xf0a070), 0.0028, 0.02);
    const solCielo = new THREE.Vector3();
    {
      const az = THREE.MathUtils.degToRad(SOL.azimut), el = THREE.MathUtils.degToRad(5.5);
      solCielo.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    }
    const sky = new Sky();
    sky.scale.setScalar(8000);
    const u = sky.material.uniforms;
    u.turbidity.value = 7;
    u.rayleigh.value = 2.4;
    u.mieCoefficient.value = 0.006;
    u.mieDirectionalG.value = 0.86;
    u.sunPosition.value.copy(solCielo);
    this.sky = sky;
    sc.add(sky);
    this.sinAO = this.sinAO || [];
    this.sinAO.push(sky);

    // Mapa de entorno a partir del cielo (reflejos en vidrios y agua)
    const pm = new THREE.PMREMGenerator(this.renderer);
    const esc = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(1000);
    sky2.material.uniforms.turbidity.value = 7;
    sky2.material.uniforms.rayleigh.value = 2.4;
    sky2.material.uniforms.mieCoefficient.value = 0.006;
    sky2.material.uniforms.mieDirectionalG.value = 0.86;
    // suelo cálido en el mapa de entorno para que los reflejos no queden negros abajo
    const pisoEnv = new THREE.Mesh(new THREE.CircleGeometry(900, 24), new THREE.MeshBasicMaterial({ color: 0x4a3b33 }));
    pisoEnv.rotation.x = -PI / 2; pisoEnv.position.y = -2;
    esc.add(pisoEnv);
    sky2.material.uniforms.sunPosition.value.copy(solCielo);
    esc.add(sky2);
    const rt = pm.fromScene(esc, 0, 0.1, 2000);
    sc.environment = rt.texture;
    sc.environmentIntensity = 0.55;
    pm.dispose();

    const lejos = this.calidad.lejos;
    sc.fog = new THREE.Fog(0x8a8c98, lejos * 0.55, lejos);

    const hemi = new THREE.HemisphereLight(0xa9b6d6, 0x6b5242, 0.75);
    sc.add(hemi);
    const luz = new THREE.DirectionalLight(0xffbf86, 3.6);
    luz.castShadow = this.calidad.sombras > 0;
    if (luz.castShadow) {
      luz.shadow.mapSize.set(this.calidad.sombras, this.calidad.sombras);
      const cam = luz.shadow.camera;
      cam.left = -75; cam.right = 75; cam.top = 48; cam.bottom = -48;
      cam.near = 10; cam.far = 900;
      luz.shadow.bias = -0.0004;
      luz.shadow.normalBias = 0.06;
      luz.shadow.radius = this.calidad.nivel === 'baja' ? 1 : 2.5;
      luz.shadow.blurSamples = 12;
      cam.layers.enable(1); // capa 1: mallas que solo proyectan sombra (núcleos de copas, palmeras)
      cam.updateProjectionMatrix();
    }
    sc.add(luz);
    sc.add(luz.target);
    this.luz = luz;
  }

  seguirSombra(x, z) {
    const l = this.luz;
    // anclado a texel para evitar parpadeo
    const paso = 150 / (this.calidad.sombras || 1024);
    const sx = Math.round(x / paso) * paso, sz = Math.round(z / paso) * paso;
    l.target.position.set(sx, 0, sz);
    l.position.set(sx + this.dirSol.x * 420, this.dirSol.y * 420, sz + this.dirSol.z * 420);
  }

  // ------------------------------------------------------------------ suelo
  suelo() {
    const sc = this.scene;
    // base lejana
    const base = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: 0x3a3634, roughness: 1 }));
    base.rotation.x = -PI / 2; base.position.y = -0.75;
    sc.add(base);
    // asfalto: un polígono grande con agujeros (las manzanas)
    const geos = [];
    for (const p of this.mapa.asphalt) geos.push(new THREE.ShapeGeometry(forma(p)));
    const ga = aMundo(mergeGeometries(geos));
    const asf = new THREE.Mesh(ga, this.M.asfalto);
    asf.receiveShadow = true;
    sc.add(asf);
    // calle peatonal
    for (const p of this.mapa.ped) {
      const g = aMundo(new THREE.ShapeGeometry(forma(p)), 0.03);
      const m = new THREE.Mesh(g, this.M.peatonal); m.receiveShadow = true; sc.add(m);
    }
    // callejones de adoquín (Vicente López y Planes, al sur de la plazoleta Pellegrini; pasaje Rubén Lemos)
    for (const p of this.mapa.adoq || []) {
      const [cx, cy] = centro(p.o);
      this.agregar('adoquin', aMundo(new THREE.ShapeGeometry(forma(p)), 0.02), cx, cy);
    }
    // líneas de calzada y sendas peatonales
    const inter = new Map();
    for (const it of this.mapa.inters) inter.set(`${it.x},${it.y}`, it);
    const quad = (cx, cy, ux, uy, largo, ancho, y) => {
      const g = new THREE.PlaneGeometry(largo, ancho);
      g.rotateX(-PI / 2);
      g.rotateY(Math.atan2(uy, ux));
      g.translate(cx, y, -cy);
      return g;
    };
    const BLANCA = new THREE.Color(0xe8e3d8), AMARILLA = new THREE.Color(0xe6b437);
    const pintura = (g, c) => {
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g;
    };
    const cercaDeCruce = (x, y, r) => {
      for (const it of this.mapa.inters) if (Math.abs(it.x - x) < r && Math.abs(it.y - y) < r && Math.hypot(it.x - x, it.y - y) < r) return true;
      return false;
    };
    for (const s of this.mapa.streets) {
      if (s.t === 'ped' || s.a) continue; // peatonales y callejones de adoquín: sin pintura
      const p = s.p;
      const avenida = s.w >= 13;
      // líneas discontinuas
      let acum = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 0.1) continue;
        const ux = (bx - ax) / L, uy = (by - ay) / L;
        for (let t = (3 - acum % 8 + 8) % 8; t < L; t += 8) {
          const cx = ax + ux * (t + 1.5), cy = ay + uy * (t + 1.5);
          if (cercaDeCruce(cx, cy, s.w / 2 + 9)) continue;
          if (this.m2.tipo(cx, cy) === T.FUERA) continue;
          if (avenida) {
            this.agregar('linea', pintura(quad(cx - uy * 0.12, cy + ux * 0.12, ux, uy, 3, 0.12, 0.012), AMARILLA), cx, cy);
            this.agregar('linea', pintura(quad(cx + uy * 0.12, cy - ux * 0.12, ux, uy, 3, 0.12, 0.012), AMARILLA), cx, cy);
          } else this.agregar('linea', pintura(quad(cx, cy, ux, uy, 3, 0.13, 0.012), BLANCA), cx, cy);
        }
        acum += L;
        // sendas peatonales a ambos lados de cada cruce
        for (const [qx, qy, sg] of [[ax, ay, 1], [bx, by, -1]]) {
          if (!inter.has(`${qx},${qy}`)) continue;
          const d = 9 + (avenida ? 1.5 : 0);
          if (L < d + 3) continue;
          const cx = qx + ux * d * sg, cy = qy + uy * d * sg;
          if (this.m2.tipo(cx, cy) === T.FUERA) continue;
          const n = Math.floor((s.w - 1) / 1.0);
          for (let k = 0; k < n; k += 2) {
            const off = -s.w / 2 + 0.75 + k * 1.0 + 0.25;
            const px = cx - uy * off, py = cy + ux * off;
            this.agregar('linea', pintura(quad(px, py, ux, uy, 3.0, 0.5, 0.013), BLANCA), px, py);
          }
        }
      }
    }
  }

  veredas() {
    const add = (poly, mTop, h = 0.9, top = 0.2) => {
      const g = new THREE.ExtrudeGeometry(forma(poly), { depth: h, bevelEnabled: false });
      aMundo(g, top - h);
      const [capas0, lados] = separarGrupos(g);
      const capas = sinFondo(capas0);
      const [cx, cy] = centro(poly.o);
      this.agregar(mTop, capas, cx, cy);
      if (lados) this.agregar('cordon', lados, cx, cy);
    };
    for (const b of this.mapa.blocks) for (const s of b.side) add(s, 'vereda');
    const solado = { 'Plaza España': 'plazaRoja', 'Plaza San Martín': 'plazaGris', 'Plazoleta Pellegrini': 'vereda' }; // Pellegrini: baldosa granítica de 64 panes, como las veredas de Alem
    for (const p of this.mapa.plazas) for (const s of p.side) add(s, solado[p.name] || 'plaza');
    for (const s of this.mapa.islands) add(s, 'plaza');
    for (const g of this.mapa.grass) add(g, 'pasto', 0.2, 0.3);
    // agua de fuentes
    for (const w of this.mapa.water) {
      const g = aMundo(new THREE.ShapeGeometry(forma(w)), 0.34); // sobre el solado de las plazas (0.2)
      const [cx, cy] = centro(w.o);
      this.agregar('agua', g, cx, cy);
      // borde
      const borde = new THREE.ExtrudeGeometry(forma({ o: w.o }), { depth: 0.55, bevelEnabled: false });
      const [, lados] = separarGrupos(aMundo(borde, -0.05));
      this.agregar('cordon', lados, cx, cy);
    }
  }

  acequias() {
    const W = 0.8;
    for (const a of this.mapa.aceq) {
      const [ax, ay, bx, by] = a;
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      const cx = (ax + bx) / 2, cy = (ay + by) / 2;
      const mk = (y, ancho) => {
        const g = new THREE.PlaneGeometry(L + 0.4, ancho);
        // UV a lo largo del canal (para el agua que corre)
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (L + 0.4) / 3);
        g.rotateX(-PI / 2);
        g.rotateY(Math.atan2(uy, ux));
        g.translate(cx, y, -cy);
        return g;
      };
      this.agregar('canal', mk(-0.6, W + 0.1), cx, cy);
      this.agregar('agua', mk(-0.36, W + 0.05), cx, cy);
    }
  }

  // ------------------------------------------------------------------ edificios
  edificios() {
    const PALETA = {
      // fotos aéreas del microcentro: predominan blancos, grises y cremas; pocos ocres
      revoque: ['#ece6da', '#e2d6c2', '#d8c3a6', '#f0ece4', '#c4bfb6', '#d1a586', '#e4d6a8', '#bfc4b4', '#dcd2c2', '#cfc3b3'],
      torre: ['#a4a7a8', '#cdbfa8', '#8f9496', '#b7ab98', '#d6d0c4'],
      vidrio: ['#38444e', '#2f3b3a', '#46515c'],
      ladrillo: ['#7e4c3e', '#8a5a4a', '#704537'],
      interior: ['#8a8178', '#77706a'],
    };
    const col = new THREE.Color();
    const porChunk = new Map();
    const buf = (c) => {
      let b = porChunk.get(c);
      if (!b) { b = { pos: [], nor: [], col: [], fac: [], ext: [] }; porChunk.set(c, b); }
      return b;
    };

    const r = TX.rng(77);
    // Medianeras: la parte de un muro que queda dentro del edificio vecino (hasta su altura) no se ve nunca.
    // Se anota la altura de cada lote por arista (en sentido antihorario) y cada muro empieza a la altura
    // del vecino que comparte esa arista.
    const ccw = (pts) => {
      let a2 = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
      return a2 < 0 ? pts.slice().reverse() : pts;
    };
    const clave = (p, q) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}|${Math.round(q[0] * 10)},${Math.round(q[1] * 10)}`;
    const altoArista = new Map();
    for (const l of this.mapa.lots) {
      const pts = [];
      for (let i = 0; i < l.p.length; i += 2) pts.push([l.p[i], l.p[i + 1]]);
      const clase = EMB.claseLoteEmblematico(pts);
      if (clase === 'hotel' || clase === 'banco') continue;
      const h = l.f === 0 || clase === 'fondo' ? 3.2 : 4.2 + (l.f - 1) * 3.1 + 0.8;
      const pc = ccw(pts);
      for (let i = 0; i < pc.length; i++) altoArista.set(clave(pc[i], pc[(i + 1) % pc.length]), h);
    }
    const lote = (pts2, h, estilo, color, seed, frente, pisos = 0) => {
      // pts2: [[x,y],...] en el mapa, CCW
      const pts = ccw(pts2);
      let cx = 0, cy = 0;
      for (const p of pts) { cx += p[0]; cy += p[1]; }
      cx /= pts.length; cy /= pts.length;
      const c = this.chunk(cx, cy);
      const b = buf(c);
      col.set(color);
      let extL = 0;
      const push = (x, y, z, nx, ny, nz, u, v, st) => {
        b.pos.push(x, y, z); b.nor.push(nx, ny, nz); b.col.push(col.r, col.g, col.b); b.fac.push(u, v, st, seed); b.ext.push(h, extL);
      };
      const m2 = this.m2;
      const calle = (t) => t === T.VEREDA || t === T.ASFALTO || t === T.ACEQUIA;
      const conParapeto = estilo >= 0 && h > 4;
      const hTecho = conParapeto ? h - 0.85 : h;
      if (conParapeto) this.techosInfo.push({ pts, h: hTecho, f: pisos });
      // paredes
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 0.05) continue;
        // normal hacia afuera (derecha en CCW)
        const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
        let st = estilo;
        extL = L;
        if (frente && estilo >= 0) {
          const [fx, fy, fux, fuy] = frente;
          const mx = (p[0] + q[0]) / 2 - fx, my = (p[1] + q[1]) / 2 - fy;
          const distLinea = Math.abs(mx * fuy - my * fux);
          const cosF = Math.abs(((q[0] - p[0]) / L) * fux + ((q[1] - p[1]) / L) * fuy);
          const paralelo = cosF > 0.9;
          if (distLinea < 1.2 && paralelo) st = estilo + 8;
          else if (cosF < 0.4 && estilo !== 6) {
            // muro perpendicular al frente: esquina (da a la calle) o medianera ciega
            const ox = (p[0] + q[0]) / 2 + nx * 2.2, oy = (p[1] + q[1]) / 2 + ny * 2.2;
            st = calle(m2.tipo(ox, oy)) ? estilo + 8 : estilo + 16;
          }
        }
        // mundo: (x, y, z) = (mx, alto, -my); normal (nx, 0, -ny)
        const A = [p[0], 0, -p[1]], B = [q[0], 0, -q[1]];
        const y0 = Math.min(h, altoArista.get(clave(q, p)) || 0); // pie del muro: alto del vecino de esa medianera
        const v0 = [A[0], y0, A[2], 0, y0], v1 = [B[0], y0, B[2], L, y0], v2 = [B[0], h, B[2], L, h], v3 = [A[0], h, A[2], 0, h];
        if (y0 < h) for (const v of [v0, v1, v2, v0, v2, v3]) push(v[0], v[1], v[2], nx, 0, -ny, v[3], v[4], st);
        if (conParapeto) {
          // cara interna del parapeto (mira hacia la azotea)
          const w0 = [A[0], hTecho, A[2], 0, hTecho], w1 = [B[0], hTecho, B[2], L, hTecho];
          for (const v of [w0, v2, w1, w0, v3, v2]) push(v[0], v[1], v[2], -nx, 0, ny, v[3], v[4], -2);
        }
      }
      // techo
      const contorno = pts.map((p) => new THREE.Vector2(p[0], p[1]));
      const tris = THREE.ShapeUtils.triangulateShape(contorno, []);
      const ctecho = new THREE.Color(estilo === -2 ? '#7b746b' : ['#7d7a75', '#8c867c', '#6f6c68', '#9b8f80'][(seed * 7) % 4 | 0]);
      const cGuardada = col.clone();
      col.copy(ctecho);
      for (const t of tris) {
        // CCW en el mapa => normal hacia arriba en el mundo
        for (const k of [t[0], t[1], t[2]]) {
          const p = pts[k];
          extL = 0;
          push(p[0], hTecho, -p[1], 0, 1, 0, p[0], p[1], -1);
        }
      }
      col.copy(cGuardada);
    };
    this.lote = lote;

    for (const l of this.mapa.lots) {
      const pts = [];
      for (let i = 0; i < l.p.length; i += 2) pts.push([l.p[i], l.p[i + 1]]);
      const seed = Math.floor(r() * 997) + 1;
      // manzana del Park Hyatt: el frente sobre Chile lo arma el hotel; el lote del fondo es patio
      const clase = EMB.claseLoteEmblematico(pts);
      if (clase === 'hotel' || clase === 'banco') continue;
      if (l.f === 0 || clase === 'fondo') {
        lote(pts, 3.2, -2, PALETA.interior[(r() * 2) | 0], seed, null);
        continue;
      }
      const f = l.f;
      let estilo, color;
      const s = l.s;
      if (f >= 10) {
        estilo = [1, 2, 4, 2, 1, 4, 0, 2][s];
        color = estilo === 1 ? PALETA.vidrio[s % 3] : PALETA.torre[(r() * 5) | 0];
      } else if (f <= 3) {
        estilo = [0, 3, 7, 0, 3, 0, 7, 3][s];
        color = estilo === 7 ? PALETA.ladrillo[s % 3] : PALETA.revoque[(r() * 10) | 0];
      } else {
        estilo = [0, 2, 4, 7, 2, 0, 4, 2][s];
        color = estilo === 7 ? PALETA.ladrillo[s % 3] : estilo === 4 ? PALETA.torre[(r() * 5) | 0] : PALETA.revoque[(r() * 10) | 0];
      }
      const h = 4.2 + (f - 1) * 3.1 + 0.8;
      lote(pts, h, estilo, color, seed, l.e, f);
    }

    // Edificios emblemáticos frente a la plaza
    EMB.plazaHotel(this);
    EMB.bancoNacion(this);
    for (const lm of this.mapa.landmarks) {
      const pts = [];
      for (let i = 0; i < lm.p.length; i += 2) pts.push([lm.p[i], lm.p[i + 1]]);
      if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (lm.k === 'legislatura') {
        lote(pts, 12, 6, '#d9d0bd', 13, null);
        this.legislatura(pts);
        continue;
      }
      if (lm.k === 'teatro') EMB.teatroIndependencia(this, pts);
      const hist = { sanfrancisco: HIST.sanFrancisco, jesuitas: HIST.jesuitas, loreto: HIST.loreto, pasaje: HIST.pasajeSanMartin, gomez: HIST.edificioGomez, correo: HIST.correo,
        agustinalvarez: HIST.agustinAlvarez, pasadocuyano: HIST.pasadoCuyano, teatromendoza: HIST.teatroMendoza, eca: HIST.eca,
        hipotecario: HIST.hipotecario, bolsa: HIST.bolsa, bolsa2: HIST.bolsa2, buci: HIST.torreBuci }[lm.k];
      if (hist) hist(this, pts);
    }

    for (const [c, b] of porChunk) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('aFac', new THREE.Float32BufferAttribute(b.fac, 4));
      g.setAttribute('aExt', new THREE.Float32BufferAttribute(b.ext, 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.M.edificio);
      m.castShadow = true; m.receiveShadow = true;
      c.grupo.add(m);
    }
  }

  // Legislatura de Mendoza (esquina de Peatonal Sarmiento y Patricias Mendocinas), como se la ve hoy:
  // fachada continua símil piedra de la reforma de los años 40, con ingreso por la peatonal bajo un
  // frontis liso con el escudo provincial sostenido por cuatro columnas de fuste liso y capitel jónico,
  // ventanas separadas por machones, cornisa, zócalo alto y bow windows en los extremos.
  legislatura(pts0) {
    const H = 12;
    let pts = pts0, a2 = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
    if (a2 < 0) pts = pts.slice().reverse();
    const tx = TX.texLegislatura();
    const mFach = new THREE.MeshStandardMaterial({ map: tx.color, bumpMap: tx.alto, bumpScale: 1.4, roughnessMap: tx.rug, roughness: 1 });
    const mPiedra = new THREE.MeshStandardMaterial({ color: 0xe4dccb, roughness: 0.82 });
    const mGranito = new THREE.MeshStandardMaterial({ color: 0x8e8880, roughness: 0.55 });
    const mVidrio = new THREE.MeshStandardMaterial({ map: tx.bow, roughness: 0.15, metalness: 0.2 });
    const mMadera = new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.55 });
    const calle = (t) => t === T.VEREDA || t === T.ASFALTO || t === T.ACEQUIA;
    // revestimiento de los muros (apenas por fuera del volumen del lote)
    const pos = [], uv = [], nor = [];
    let frente = null, dmin = Infinity;
    const aLaCalle = [];
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; }
    cx /= pts.length; cy /= pts.length;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.5) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      const nx = uy, ny = -ux;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const aCalle = calle(this.m2.tipo(mx + nx * 3, my + ny * 3));
      // el frente va sobre la Peatonal Sarmiento
      const d = Math.hypot(mx - 236, my + 50);
      if (aCalle && L > 16 && d < dmin) { dmin = d; frente = { p, q, L, ux, uy, nx, ny, mx, my }; }
      if (aCalle) aLaCalle.push({ L, ux, uy, nx, ny, mx, my });
      const nb = Math.max(1, Math.round(L / 3.6));
      const e = 0.03;
      const A = [p[0] + nx * e, -(p[1] + ny * e)], B = [q[0] + nx * e, -(q[1] + ny * e)];
      // las medianeras van lisas (se toma una franja de machón del módulo)
      const u0 = aCalle ? 0 : 0.04, u1 = aCalle ? nb : 0.04;
      const vs = [[A, 0, u0], [B, 0, u1], [B, H, u1], [A, 0, u0], [B, H, u1], [A, H, u0]];
      for (const [P, y, u] of vs) { pos.push(P[0], y, P[1]); uv.push(u, y / H); nor.push(nx, 0, -ny); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const muros = new THREE.Mesh(g, mFach);
    muros.receiveShadow = true;
    const grupo = this.chunk(cx, cy).grupo;
    grupo.add(muros);
    const piedra = [], granito = [], vidrio = [], madera = [];
    // marco local de un muro: X a lo largo, Y arriba, Z hacia la calle; origen al pie del muro
    const marco = ({ ux, uy, nx, ny, mx, my }) => new THREE.Matrix4().makeBasis(
      new THREE.Vector3(ux, 0, -uy), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, -ny),
    ).setPosition(mx, 0, -my);
    const caja = (arr, w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y + h / 2, z); arr.push(b); return b; };
    // cornisa y zócalo con volumen en todos los muros a la calle
    for (const m of aLaCalle) {
      const Mm = marco(m);
      caja(piedra, m.L + 0.5, 0.4, 0.45, 0, 11.1, 0.2).applyMatrix4(Mm);
      caja(granito, m.L + 0.24, 1.5, 0.12, 0, 0, 0.06).applyMatrix4(Mm);
    }
    if (!frente) return;
    const { L, ux, uy, nx, ny, mx, my } = frente;
    const M = marco(frente);
    const Minv = M.clone().invert();
    // lo de los muros ya está en coordenadas del mundo: llevarlo al marco del frente
    for (const b of [...piedra, ...granito]) b.applyMatrix4(Minv);
    // ---- pórtico
    const sep = 3.4, nC = 4, ancho = sep * (nC - 1), ZC = 2.4, Y0 = 0.9;
    // escalinata y basamento
    for (let k = 0; k < 3; k++) { const dk = ZC + 1.6 + (2 - k) * 0.45; caja(granito, ancho + 3.4, 0.3, dk, 0, k * 0.3, dk / 2); }
    for (let k = 0; k < nC; k++) {
      const x = -ancho / 2 + k * sep;
      caja(piedra, 1.05, 0.25, 1.05, x, Y0, ZC);
      const toro = new THREE.TorusGeometry(0.44, 0.1, 8, 20); toro.rotateX(PI / 2); toro.translate(x, Y0 + 0.33, ZC); piedra.push(toro);
      const fuste = new THREE.CylinderGeometry(0.36, 0.44, 8.0, 20); fuste.translate(x, Y0 + 0.35 + 4.0, ZC); piedra.push(fuste);
      const equino = new THREE.CylinderGeometry(0.47, 0.38, 0.22, 20); equino.translate(x, Y0 + 8.46, ZC); piedra.push(equino);
      // volutas jónicas a los costados del capitel
      for (const lado of [-1, 1]) {
        const vol = new THREE.CylinderGeometry(0.2, 0.2, 0.95, 14); vol.rotateX(PI / 2); vol.translate(x + lado * 0.45, Y0 + 8.45, ZC); piedra.push(vol);
      }
      caja(piedra, 1.1, 0.16, 1.1, x, Y0 + 8.62, ZC);
      // colisión de cada columna
      const wx = mx + ux * x + nx * ZC, wy = my + uy * x + ny * ZC;
      this.m2.agregarBajo(wx, wy, Math.atan2(uy, ux), 0.5, 0.5, 10);
    }
    // arquitrabe, friso y cornisa del pórtico
    const yE = Y0 + 8.78;
    caja(piedra, ancho + 1.6, 0.8, ZC + 0.6, 0, yE, (ZC + 0.6) / 2);
    caja(piedra, ancho + 1.6, 0.55, ZC + 0.5, 0, yE + 0.8, (ZC + 0.5) / 2);
    caja(piedra, ancho + 2.2, 0.38, ZC + 0.95, 0, yE + 1.35, (ZC + 0.95) / 2);
    // frontis triangular liso
    const yF = yE + 1.73, bF = (ancho + 2.2) / 2, hF = 2.5;
    {
      const t = new THREE.Shape();
      t.moveTo(-bF, 0); t.lineTo(bF, 0); t.lineTo(0, hF); t.closePath();
      const tri = new THREE.ExtrudeGeometry(t, { depth: ZC + 0.6, bevelEnabled: false });
      tri.translate(0, yF, 0); piedra.push(tri);
      // cornisas inclinadas
      const ang = Math.atan2(hF, bF), lr = Math.hypot(bF, hF) + 0.4;
      for (const lado of [-1, 1]) {
        const b = new THREE.BoxGeometry(lr, 0.32, ZC + 0.95);
        b.translate(0, 0.16, 0); b.rotateZ(-lado * ang);
        b.translate(lado * bF / 2, yF + hF / 2 - 0.02, (ZC + 0.95) / 2);
        piedra.push(b);
      }
    }
    // puerta principal de madera con su marco
    caja(piedra, 3.2, 5.3, 0.25, 0, Y0, 0.12);
    caja(madera, 2.5, 4.8, 0.32, 0, Y0, 0.12);
    // bow windows en los extremos del frente, en la planta alta
    for (const lado of [-1, 1]) {
      const x = lado * (L / 2 - 2.1);
      // medio hexágono: tres paños de vidrio hacia la calle
      const bow = new THREE.CylinderGeometry(1.4, 1.4, 3.3, 3, 1, true, -PI / 2, PI);
      bow.scale(1, 1, 0.62); bow.translate(x, 6.55 + 1.65, 0); vidrio.push(bow);
      for (const [y, h] of [[6.3, 0.25], [9.85, 0.35]]) {
        const losa = new THREE.CylinderGeometry(1.55, 1.55, h, 3, 1, false, -PI / 2, PI);
        losa.scale(1, 1, 0.66); losa.translate(x, y + h / 2, 0); piedra.push(losa);
      }
      // ménsula
      const mn = new THREE.CylinderGeometry(1.1, 0.25, 0.9, 3, 1, false, -PI / 2, PI);
      mn.scale(1, 1, 0.6); mn.translate(x, 5.85, 0); piedra.push(mn);
    }
    // escudo provincial en el tímpano
    const escudo = new THREE.Group();
    {
      const oval = (a0, a1) => {
        const s = new THREE.Shape(); s.moveTo(0, 0);
        for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; s.lineTo(Math.cos(a) * 0.62, Math.sin(a) * 0.8); }
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false });
      };
      escudo.add(new THREE.Mesh(oval(0, PI), new THREE.MeshStandardMaterial({ color: 0x4f9ee0, roughness: 0.5 })));
      escudo.add(new THREE.Mesh(oval(PI, PI * 2), new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.5 })));
      const oro = new THREE.MeshStandardMaterial({ color: 0xc99a3a, roughness: 0.35, metalness: 0.7 });
      const aro = new THREE.TorusGeometry(1, 0.07, 6, 32); aro.scale(0.68, 0.86, 1); aro.translate(0, 0, 0.1);
      escudo.add(new THREE.Mesh(aro, oro));
      const laurel = new THREE.TorusGeometry(1, 0.1, 6, 32, PI * 1.5); laurel.rotateZ(-PI * 1.25); laurel.scale(0.85, 1.0, 1); laurel.translate(0, 0, 0.06);
      escudo.add(new THREE.Mesh(laurel, new THREE.MeshStandardMaterial({ color: 0x5a7a3a, roughness: 0.5, metalness: 0.2 })));
      const sol = new THREE.CircleGeometry(0.32, 16, 0, PI); sol.translate(0, 0.95, 0.12);
      escudo.add(new THREE.Mesh(sol, oro));
      const manos = new THREE.CapsuleGeometry(0.06, 0.7, 3, 8); manos.rotateZ(PI / 2); manos.translate(0, 0.05, 0.16);
      escudo.add(new THREE.Mesh(manos, new THREE.MeshStandardMaterial({ color: 0xe8c9a5, roughness: 0.7 })));
      escudo.position.set(0, yF + 1.05, ZC + 0.62);
    }
    // armar
    const local = new THREE.Group();
    const juntar = (arr, mat, sombra = true) => {
      if (!arr.length) return;
      const m = new THREE.Mesh(mergeGeometries(arr.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => { if (mat !== mVidrio) x.deleteAttribute('uv'); return x; })), mat);
      m.castShadow = sombra; m.receiveShadow = true;
      local.add(m);
    };
    juntar(piedra, mPiedra); juntar(granito, mGranito); juntar(vidrio, mVidrio); juntar(madera, mMadera);
    local.add(escudo);
    local.applyMatrix4(M);
    grupo.add(local);
    // escalinata
    const dE = (ZC + 2.5) / 2;
    this.m2.agregarBajo(mx + nx * dE, my + ny * dE, Math.atan2(uy, ux), (ancho + 3.4) / 2, dE, 0.6);
  }

  // ------------------------------------------------------------------ plátanos
  arboles() {
    // Arbolado mendocino: moreras (casi la mitad), fresnos y plátanos, plantados en hilera sobre la acequia.
    // Cada especie tiene su propio tronco con ramas y una copa armada con racimos de hojas.
    const r = TX.rng(99);
    const det = this.calidad.nivel === 'baja' ? 0 : 1;
    const racimo = (d, rr) => {
      const g = new THREE.IcosahedronGeometry(1, d);
      const p = g.attributes.position;
      const f1 = rr() * 6, f2 = rr() * 6;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = 0.8 + 0.25 * Math.sin(x * 3.3 + y * 1.9 + f1) * Math.cos(z * 2.7 - y * 1.3 + f2);
        p.setXYZ(i, x * n, y * n, z * n);
      }
      return g;
    };
    // racimo de hojas como planos cruzados con la textura de ramillete (lo que usan los juegos realistas)
    const ramillete = (nq, rr) => {
      const planos = [];
      for (let k = 0; k < nq; k++) {
        const g = new THREE.PlaneGeometry(2, 2, 1, 1);
        g.rotateX((rr() - 0.5) * 0.9);
        g.rotateY((k / nq) * PI + (rr() - 0.5) * 0.5);
        planos.push(g.toNonIndexed());
      }
      return mergeGeometries(planos);
    };
    const Y = new THREE.Vector3(0, 1, 0), qq = new THREE.Quaternion();
    const rama = (a, b, r0, r1, seg = 6) => {
      const v = new THREE.Vector3().subVectors(b, a), L = v.length();
      const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true).toNonIndexed();
      g.translate(0, L / 2, 0);
      qq.setFromUnitVectors(Y, v.normalize());
      g.applyQuaternion(qq); g.translate(a.x, a.y, a.z);
      return g;
    };
    const conAtributo = (g, v) => { g.setAttribute('aCopa', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1)); return g; };

    const ESPECIES = [
      // morera podada: fuste corto, ramas abiertas en paraguas, copa ancha y densa, verde claro
      { fuste: 2.9, ramas: 4, abre: 1.05, copa: [7.2, 5.6, 3.0], n: 30, tam: [1.25, 1.9], hsl: [0.225, 0.52, 0.5], corteza: 0x9a8b78, grosor: 0.4, inclina: 0.05 },
      // fresno: copa ovalada más alta y aireada, verde más oscuro
      { fuste: 4.3, ramas: 3, abre: 0.6, copa: [10.2, 4.9, 4.6], n: 30, tam: [1.15, 1.75], hsl: [0.27, 0.42, 0.4], corteza: 0x8c877d, grosor: 0.34, inclina: 0.13 },
      // plátano: tronco alto y claro, copa grande, hoja verde amarillenta
      { fuste: 5.2, ramas: 4, abre: 0.8, copa: [12.2, 6.6, 5.0], n: 40, tam: [1.4, 2.25], hsl: [0.19, 0.46, 0.52], corteza: 0xc9c6aa, grosor: 0.44, inclina: 0.17 },
    ];
    const geos = ESPECIES.map((E, ie) => {
      const rr = TX.rng(311 + ie * 17);
      const [cy, rh, rv] = E.copa;
      // tronco + ramas principales + secundarias
      // se anotan las piezas y se arman dos versiones: cerca (redonda) y lejos (pocas caras, sin ramitas)
      const piezas = [];
      const pieza = (a, b, r0, r1, seg, ramita = false) => piezas.push([a, b, r0, r1, seg, ramita]);
      const base = new THREE.Vector3(0, 0, 0), horq = new THREE.Vector3(0.15, E.fuste, -0.1);
      // tronco con ensanche en la base (raíces)
      const cuello = new THREE.Vector3(0.03, 0.55, -0.02);
      pieza(base, cuello, E.grosor * 1.5, E.grosor, 12);
      pieza(cuello, horq, E.grosor, E.grosor * 0.75, 12);
      const puntas = [];
      for (let k = 0; k < E.ramas; k++) {
        const a = (k / E.ramas) * PI * 2 + rr() * 0.6;
        const fin = new THREE.Vector3(Math.cos(a) * rh * 0.55 * E.abre, cy - rv * 0.15 + rr() * rv * 0.4, Math.sin(a) * rh * 0.55 * E.abre);
        const medio = horq.clone().lerp(fin, 0.5); medio.y += 0.4;
        pieza(horq, medio, E.grosor * 0.62, E.grosor * 0.42, 8);
        pieza(medio, fin, E.grosor * 0.42, E.grosor * 0.18, 6);
        puntas.push(fin);
        for (let j = 0; j < 2; j++) {
          const b = new THREE.Vector3(fin.x + (rr() - 0.5) * rh * 0.6, fin.y + rr() * rv * 0.5, fin.z + (rr() - 0.5) * rh * 0.6);
          pieza(medio.clone().lerp(fin, 0.6), b, E.grosor * 0.2, E.grosor * 0.07, 4, true);
        }
      }
      const armar = (lejos) => mergeGeometries(piezas.filter((q) => !(lejos && q[5])).map(([a, b, r0, r1, seg]) => rama(a, b, r0, r1, lejos ? Math.max(4, Math.round(seg / 2)) : seg)).map((g) => { g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).map((_, i) => (i % 2 ? g.attributes.position.getY(i >> 1) * 0.35 : (Math.atan2(g.attributes.position.getZ(i >> 1), g.attributes.position.getX(i >> 1)) / PI) * 0.5 + 0.5)), 2)); return conAtributo(g, 0); }));
      // núcleo opaco de la copa (da sombra y cuerpo)
      const nuc = racimo(1, rr); nuc.scale(rh * 0.68, rv * 0.55, rh * 0.68); nuc.translate(0, cy, 0);
      nuc.computeVertexNormals();
      const nucLejos = racimo(0, rr); nucLejos.scale(rh * 0.68, rv * 0.55, rh * 0.68); nucLejos.translate(0, cy, 0);
      nucLejos.computeVertexNormals();
      // las ramas conservan las normales suaves del cilindro (recalcularlas después de unir las deja facetadas)
      // tronco con el núcleo (solo para la cámara de sombras) y tronco solo (lo que se ve): el núcleo se
      // descartaba píxel a píxel en la pasada principal, pero sus triángulos se procesaban igual
      const ramas = armar(false), ramasLejos = armar(true);
      // la sombra no distingue ramitas ni facetas del tronco: el sustituto cercano usa las ramas de lejos
      const tronco = mergeGeometries([ramasLejos.clone(), conAtributo(nuc, 1)]);
      const troncoLejos = mergeGeometries([ramasLejos, conAtributo(nucLejos, 1)]);

      // racimos de hojas dentro de la envolvente de la copa (versión cercana y versión liviana para lejos)
      const lr = [], lrLejos = [];
      const c = new THREE.Vector3(0, cy, 0), tmp = new THREE.Vector3(), rot = new THREE.Euler();
      const preparar = (g, tinte, verdor) => {
        // normales mezcladas con las de la copa (sombreado suave de conjunto) + oclusión interna
        const P = g.attributes.position, N = g.attributes.normal;
        const col = new Float32Array(P.count * 3);
        for (let k = 0; k < P.count; k++) {
          tmp.set((P.getX(k) - c.x) / rh, (P.getY(k) - c.y) / rv, (P.getZ(k) - c.z) / rh);
          const dist = Math.min(1.2, tmp.length());
          tmp.normalize();
          const nx = N.getX(k) * 0.15 + tmp.x * 0.85, ny = N.getY(k) * 0.15 + tmp.y * 0.85 + 0.15, nz = N.getZ(k) * 0.15 + tmp.z * 0.85;
          const nl = Math.hypot(nx, ny, nz) || 1;
          N.setXYZ(k, nx / nl, ny / nl, nz / nl);
          const ao = Math.min(1.08, Math.max(0.42, 0.3 + 0.5 * dist + 0.22 * (tmp.y * 0.5 + 0.5)));
          col[k * 3] = ao * tinte; col[k * 3 + 1] = ao * tinte * verdor; col[k * 3 + 2] = ao * tinte;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
      };
      const nR = Math.round(E.n * 2.4);
      for (let i = 0; i < nR; i++) {
        let dx, dy, dz, l;
        do { dx = rr() * 2 - 1; dy = rr() * 2 - 1; dz = rr() * 2 - 1; l = dx * dx + dy * dy + dz * dz; } while (l > 1 || l < 0.02);
        l = Math.sqrt(l);
        const f = (0.62 + 0.38 * Math.sqrt(rr())) / l;
        dx *= f; dy *= f; dz *= f;
        if (dy < -0.35) dy = -0.35 + (dy + 0.35) * 0.4; // la copa es más chata abajo
        const s = (E.tam[0] + rr() * (E.tam[1] - E.tam[0])) * 0.8;
        rot.set((rr() - 0.5) * 0.8, rr() * PI * 2, (rr() - 0.5) * 0.8);
        const m = new THREE.Matrix4().makeRotationFromEuler(rot);
        m.premultiply(new THREE.Matrix4().makeTranslation(dx * rh, cy + dy * rv, dz * rh));
        m.multiply(new THREE.Matrix4().makeScale(s, s * 0.78, s));
        const tinte = 0.9 + rr() * 0.2, verdor = 0.94 + rr() * 0.12;
        const semilla = rr() * 1e6;
        lr.push(preparar(ramillete(det ? 3 : 2, TX.rng(semilla)).applyMatrix4(m), tinte, verdor));
        if (i % 3 !== 2) lrLejos.push(preparar(ramillete(2, TX.rng(semilla)).applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeScale(1.15, 1.15, 1.15))), tinte, verdor));
      }
      const hojas = mergeGeometries(lr);
      const hojasLejos = mergeGeometries(lrLejos);
      return { tronco, troncoLejos, ramas, ramasLejos, hojas, hojasLejos };
    });

    // especie por tramo de cuadra (las calles mendocinas suelen tener una especie dominante)
    // El azar de cada árbol sale de su posición (no de una secuencia común): agregar o quitar árboles en un
    // lugar del mapa no cambia especie, giro ni tamaño de los demás.
    const semilla = (x, y, k) => ((Math.round(x * 10) * 73856093) ^ (Math.round(y * 10) * 19349663) ^ (k * 83492791)) >>> 0;
    const especie = (x, y) => {
      const h = Math.abs(Math.sin(Math.floor(x / 75) * 127.1 + Math.floor(y / 75) * 311.7) * 43758.5453) % 1;
      const ra = TX.rng(semilla(x, y, 1));
      const mezcla = ra();
      const v = mezcla < 0.18 ? ra() : h;
      return v < 0.5 ? 0 : v < 0.8 ? 1 : 2;
    };
    const porChunk = new Map();
    for (const t of this.mapa.trees) {
      if (t[3] === 3) continue; // palmeras: las arma plazas.js
      const c = this.chunk(t[0], t[1]);
      let a = porChunk.get(c);
      if (!a) { a = [[], [], []]; porChunk.set(c, a); }
      a[especie(t[0], t[1])].push(t);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    // Los árboles de las acequias crecen inclinados hacia la calzada buscando luz:
    // las copas de las dos veredas se juntan sobre la calle (los "túneles verdes" mendocinos)
    const qInc = new THREE.Quaternion(), eje = new THREE.Vector3();
    const haciaCalle = (x, y) => {
      let sx = 0, sy = 0;
      for (const rad of [3, 5.5]) {
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * PI * 2, dx = Math.cos(a), dy = Math.sin(a);
          if (this.m2.tipo(x + dx * rad, y + dy * rad) === T.ASFALTO) { sx += dx; sy += dy; }
        }
      }
      const l = Math.hypot(sx, sy);
      return l > 0.5 ? [sx / l, sy / l] : null;
    };
    const cc = new THREE.Color(), ct = new THREE.Color();
    const sombraArboles = this.calidad.sombraArboles;
    for (const [c, listas] of porChunk) {
      listas.forEach((lista, ie) => {
        const n = lista.length;
        if (!n) return;
        const E = ESPECIES[ie], G = geos[ie];
        const iC = new THREE.InstancedMesh(G.hojas, this.M.hojas, n);
        const iT = new THREE.InstancedMesh(G.ramas, this.M.corteza, n);
        lista.forEach((t, k) => {
          const sc = t[2], r = TX.rng(semilla(t[0], t[1], 2));
          e.set((r() - 0.5) * 0.06, r() * PI * 2, (r() - 0.5) * 0.06); q.setFromEuler(e);
          const dir = haciaCalle(t[0], t[1]);
          if (dir) {
            // eje = arriba × dirección (en el mundo, el mapa (x, y) es (x, -z))
            eje.set(-dir[1], 0, -dir[0]).normalize();
            qInc.setFromAxisAngle(eje, E.inclina * (0.7 + r() * 0.6));
            q.premultiply(qInc);
          }
          p.set(t[0], 0.2, -t[1]);
          s.set(sc * (0.9 + r() * 0.2), sc * (0.88 + r() * 0.24), sc * (0.9 + r() * 0.2));
          m4.compose(p, q, s);
          iC.setMatrixAt(k, m4); iT.setMatrixAt(k, m4);
          cc.setHSL(E.hsl[0] + (r() - 0.5) * 0.03, E.hsl[1] + (r() - 0.5) * 0.12, E.hsl[2] + (r() - 0.5) * 0.1);
          iC.setColorAt(k, cc);
          ct.setHex(E.corteza).multiplyScalar(0.9 + r() * 0.2);
          iT.setColorAt(k, ct);
        });
        for (const im of [iC, iT]) { im.computeBoundingSphere(); im.receiveShadow = true; c.grupo.add(im); }
        (c.lodHojas ||= []).push({ im: iC, cerca: G.hojas, lejos: G.hojasLejos }, { im: iT, cerca: G.ramas, lejos: G.ramasLejos });
        // el pase de AO no respeta el alphaTest de las hojas: los árboles quedan fuera
        this.sinAO.push(iC, iT);
        (c.menores ||= []).push(iC, iT);
        iT.castShadow = false;
        if (sombraArboles && this.luz.castShadow) {
          // la sombra del árbol (tronco + copa densa) la dibuja una copia que solo ve la cámara de sombras (capa 1)
          const iS = new THREE.InstancedMesh(G.tronco, this.M.corteza, n);
          iS.instanceMatrix = iT.instanceMatrix;
          iS.layers.set(1); iS.castShadow = true; iS.receiveShadow = false;
          iS.computeBoundingSphere();
          c.grupo.add(iS);
          c.lodHojas.push({ im: iS, cerca: G.tronco, lejos: G.troncoLejos });
          c.menores.push(iS);
        }
      });
    }
  }


  // ------------------------------------------------------------------ faroles
  faroles() {
    const pos = [];
    for (const a of this.mapa.aceq) {
      const [ax, ay, bx, by] = a;
      const L = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / L, uy = (by - ay) / L;
      let nx = -uy, ny = ux;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (this.m2.tipo(mx + nx * 2.2, my + ny * 2.2) !== T.VEREDA) { nx = -nx; ny = -ny; }
      for (let t = 6; t < L; t += 34) {
        const x = ax + ux * t + nx * 1.6, y = ay + uy * t + ny * 1.6;
        if (this.m2.tipo(x, y) !== T.VEREDA) continue;
        pos.push([x, y, Math.atan2(-ny, -nx)]);
      }
    }
    // poste, brazo y cabezal en una sola malla instanciada (una llamada por chunk): un atlas de dos texeles
    // pinta el metal y el foco, y el emissiveMap hace que solo el foco brille
    const uvEn = (g, u) => { g = g.toNonIndexed(); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, u, 0.5); return g; };
    const poste = new THREE.CylinderGeometry(0.07, 0.1, 6.2, 6, 1, true);
    poste.translate(0, 3.1, 0);
    // brazo sin sus dos puntas (una dentro del poste y la otra dentro del cabezal)
    let brazo = new THREE.BoxGeometry(1.8, 0.07, 0.07).toNonIndexed();
    { const N = brazo.attributes.normal, keep = [];
      for (let t = 0; t < N.count; t += 3) if (Math.abs(N.getX(t)) < 0.5) keep.push(t);
      const ng = new THREE.BufferGeometry();
      for (const [k, at] of Object.entries(brazo.attributes)) { const it = at.itemSize, a = new at.array.constructor(keep.length * 3 * it); keep.forEach((t, j) => a.set(at.array.subarray(t * it, (t + 3) * it), j * 3 * it)); ng.setAttribute(k, new THREE.BufferAttribute(a, it)); }
      brazo = ng; }
    brazo.translate(0.85, 6.1, 0);
    const cab = new THREE.BoxGeometry(0.6, 0.14, 0.3);
    cab.translate(1.7, 6.0, 0);
    const geo = mergeGeometries([uvEn(poste, 0.25), uvEn(brazo, 0.25), uvEn(cab, 0.75)]);
    if (!this.M.farol) {
      const dt = (a, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([...a, 255, ...b, 255]), 2, 1); t.magFilter = t.minFilter = THREE.NearestFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
      this.M.farol = new THREE.MeshStandardMaterial({ map: dt([47, 50, 54], [255, 240, 208], true), emissiveMap: dt([0, 0, 0], [255, 255, 255]), emissive: 0xffc070, emissiveIntensity: 2.2, roughness: 0.45, metalness: 0.6 });
    }
    this.instanciar(pos, geo, this.M.farol, true);
  }

  instanciar(lista, geo, mat, sombra) {
    const porChunk = new Map();
    for (const it of lista) {
      const c = this.chunk(it[0], it[1]);
      let a = porChunk.get(c);
      if (!a) { a = []; porChunk.set(c, a); }
      a.push(it);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [c, a] of porChunk) {
      const im = new THREE.InstancedMesh(geo, mat, a.length);
      a.forEach((it, k) => {
        p.set(it[0], it[3] ?? 0.2, -it[1]);
        q.setFromAxisAngle(up, it[2]);
        m4.compose(p, q, s);
        im.setMatrixAt(k, m4);
      });
      im.computeBoundingSphere();
      im.castShadow = sombra && this.calidad.sombraArboles;
      im.receiveShadow = true;
      c.grupo.add(im);
    }
  }

  // ------------------------------------------------------------------ carteles de comercios
  // Genéricos por rubro en todo el mapa; en la Peatonal Sarmiento, los nombres reales de OSM.
  carteles() {
    const reales = this.mapa.carteles || [];
    const escala = [0.5, 0.8, 1][this.calidad.detalle] ?? 0.8;
    const { textura, uv, colores } = TX.atlasCarteles(escala, reales, this.renderer.capabilities.maxTextureSize);
    textura.anisotropy = 4;
    // la textura es la máscara de la letra: fondo y letra salen de los colores de cada cartel
    const mat = new THREE.MeshStandardMaterial({ map: textura, roughness: 0.6 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aFondo;\nattribute vec3 aLetra;\nvarying vec3 vFondo;\nvarying vec3 vLetra;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFondo = aFondo;\nvLetra = aLetra;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFondo;\nvarying vec3 vLetra;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(vFondo, vLetra, texture2D(map, vMapUv).r);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.45;');
    };
    mat.customProgramCacheKey = () => 'cartelMascara';
    const colorDe = new Map();
    const lin = (hex) => {
      let c = colorDe.get(hex);
      if (!c) { c = new THREE.Color(hex); colorDe.set(hex, c); }
      return c;
    };
    this.puntosLibros = [];
    const m2 = this.m2;
    const tmp = [];
    // pared más cercana que da a la vereda
    const pared = (x, y) => {
      const ids = m2.hParedes.consultar(x, y, 22, m2.marcaP, tmp);
      let mejor = null, dmin = 22;
      for (const i of ids) {
        const o = i * 4, s = m2.paredes;
        const ax = s[o], ay = s[o + 1], bx = s[o + 2], by = s[o + 3];
        const L = Math.hypot(bx - ax, by - ay);
        if (L < 3.4) continue;
        const dx = bx - ax, dy = by - ay;
        let t = ((x - ax) * dx + (y - ay) * dy) / (L * L);
        t = Math.max(1.6 / L, Math.min(1 - 1.6 / L, t));
        const qx = ax + dx * t, qy = ay + dy * t;
        const d = Math.hypot(x - qx, y - qy);
        if (d >= dmin) continue;
        let nx = dy / L, ny = -dx / L;
        const t1 = m2.tipo(qx + nx * 1.5, qy + ny * 1.5);
        const t2 = m2.tipo(qx - nx * 1.5, qy - ny * 1.5);
        if (t1 !== T.VEREDA && t2 === T.VEREDA) { nx = -nx; ny = -ny; } else if (t1 !== T.VEREDA) continue;
        dmin = d; mejor = { qx, qy, nx, ny, ux: dx / L, uy: dy / L, ax, ay, L, t };
      }
      if (mejor && (EMB.dentroBancoNacion(mejor.qx - mejor.nx, mejor.qy - mejor.ny) || HIST.dentroSinCarteles(mejor.qx - mejor.nx, mejor.qy - mejor.ny))) return null;
      return mejor;
    };
    const puestos = [];
    const libre = (x, y, w) => !puestos.some((p) => Math.hypot(p.x - x, p.y - y) < (p.w + w) / 2 + 0.35);
    const colgar = (q, clave, w, h, y) => {
      const g = new THREE.PlaneGeometry(w, h);
      const at = g.attributes.uv;
      const [u0, v0, du, dv] = uv[clave];
      for (let i = 0; i < at.count; i++) at.setXY(i, u0 + at.getX(i) * du, v0 + at.getY(i) * dv);
      const [cf, cl] = colores[clave].map(lin);
      const n = at.count, af = new Float32Array(n * 3), al = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { af.set([cf.r, cf.g, cf.b], i * 3); al.set([cl.r, cl.g, cl.b], i * 3); }
      g.setAttribute('aFondo', new THREE.BufferAttribute(af, 3));
      g.setAttribute('aLetra', new THREE.BufferAttribute(al, 3));
      // orientar: normal del plano (0,0,1) -> (nx, 0, -ny)
      const rot = Math.atan2(q.nx, -q.ny);
      g.rotateY(rot);
      const px = q.qx + q.nx * 0.14, py = q.qy + q.ny * 0.14;
      g.translate(px, y, -py);
      this.agregar('cartel', g, px, py);
      const caja = new THREE.BoxGeometry(w + 0.15, h + 0.14, 0.12);
      caja.rotateY(rot);
      caja.translate(q.qx + q.nx * 0.07, y, -(q.qy + q.ny * 0.07));
      caja.deleteAttribute('uv');
      this.agregar('metalOscuro', caja, px, py);
      puestos.push({ x: q.qx, y: q.qy, w });
    };
    const libros = (q, cat) => {
      if (cat === 'libreria' || cat === 'kiosco') this.puntosLibros.push({ x: q.qx + q.nx * 1.9, y: q.qy + q.ny * 1.9, cat });
    };
    // carteles reales: ancho según el nombre; si se pisa con el vecino, se corre por la misma pared
    reales.forEach((r, k) => {
      const q = pared(r.x, r.y);
      if (!q) return;
      const w = Math.min(3.3, Math.max(2.0, 1.3 + r.n.length * 0.12)), h = w / 4;
      for (const dd of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const t = q.t + dd / q.L;
        if (t * q.L < w / 2 + 0.2 || (1 - t) * q.L < w / 2 + 0.2) continue;
        const c = { ...q, qx: q.ax + q.ux * q.L * t, qy: q.ay + q.uy * q.L * t };
        if (!libre(c.qx, c.qy, w)) continue;
        colgar(c, 'r' + k, w, h, 3.35);
        libros(c, r.c);
        break;
      }
    });
    for (const [cat, x, y] of this.mapa.shops) {
      if (!uv[cat]) continue;
      const q = pared(x, y);
      if (!q || !libre(q.qx, q.qy, 2.6)) continue;
      colgar(q, cat, 2.6, 0.65, 3.35);
      libros(q, cat);
    }
    this.M.cartel = mat;
    this.M.metalOscuro = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.5, metalness: 0.6 });
  }

  // Carteles con nombres de calles en las esquinas
  nombresDeCalles() {
    const nombres = this.mapa.names.filter((n) => n);
    const idx = new Map(nombres.map((n, i) => [n, i]));
    const { textura, uv } = TX.atlasCalles(nombres, this.calidad.detalle >= 2 ? 1 : 0.5);
    textura.anisotropy = 4;
    this.M.calle = new THREE.MeshStandardMaterial({ map: textura, roughness: 0.5 });
    const m2 = this.m2;
    const tmp = [];
    const postes = [];
    for (const it of this.mapa.inters) {
      if (it.n.length < 2) continue;
      // esquina de vereda más cercana
      const esq = m2.cercanoDeTipo(it.x + 0.01, it.y + 0.01, T.VEREDA, 16);
      if (m2.tipo(esq.x, esq.y) !== T.VEREDA) continue;
      postes.push([esq.x, esq.y, 0]);
      it.n.slice(0, 2).forEach((ni, k) => {
        const nombre = this.mapa.names[ni];
        if (!idx.has(nombre)) return;
        // dirección de esa calle cerca del cruce
        const ids = m2.hCalles.consultar(it.x, it.y, 20, m2.marcaC, tmp);
        let dir = null;
        for (const i of ids) {
          const o = i * 5, s = m2.calles;
          if (s[o + 4] !== ni) continue;
          const L = Math.hypot(s[o + 2] - s[o], s[o + 3] - s[o + 1]);
          if (L < 1) continue;
          dir = [(s[o + 2] - s[o]) / L, (s[o + 3] - s[o + 1]) / L];
          break;
        }
        if (!dir) return;
        const [u0, v0, du, dv] = uv[idx.get(nombre)];
        for (const lado of [0, 1]) {
          const g = new THREE.PlaneGeometry(1.25, 0.2);
          const at = g.attributes.uv;
          for (let i = 0; i < at.count; i++) at.setXY(i, u0 + at.getX(i) * du, v0 + at.getY(i) * dv);
          g.rotateY(Math.atan2(dir[1], dir[0]) + lado * PI);
          const nx = -dir[1] * (lado ? -0.012 : 0.012), ny = dir[0] * (lado ? -0.012 : 0.012);
          g.translate(esq.x + dir[0] * 0.66 - nx, 2.75 + k * 0.26, -(esq.y + dir[1] * 0.66 - ny));
          this.agregar('calle', g, esq.x, esq.y);
        }
      });
    }
    const poste = new THREE.CylinderGeometry(0.04, 0.04, 3.1, 6);
    poste.translate(0, 1.55, 0);
    this.instanciar(postes, poste, this.M.metal, false);
  }

  // ------------------------------------------------------------------ bancos y canteros
  bancos() {
    // sin las caras que no se ven: tope y pie de las patas (dentro del asiento y sobre el piso) y la base del respaldo
    const sinCaras = (g, quitar) => { g = g.toNonIndexed(); const N = g.attributes.normal, keep = [];
      for (let t = 0; t < N.count; t += 3) if (!quitar.some(([x, y, z]) => N.getX(t) === x && N.getY(t) === y && N.getZ(t) === z)) keep.push(t);
      const ng = new THREE.BufferGeometry();
      for (const [k, at] of Object.entries(g.attributes)) { const it = at.itemSize, a = new at.array.constructor(keep.length * 3 * it); keep.forEach((t, j) => a.set(at.array.subarray(t * it, (t + 3) * it), j * 3 * it)); ng.setAttribute(k, new THREE.BufferAttribute(a, it)); }
      return ng; };
    const ARR = [0, 1, 0], ABA = [0, -1, 0];
    const banco = mergeGeometries([
      (() => { const g = new THREE.BoxGeometry(1.8, 0.08, 0.5); g.translate(0, 0.45, 0); return g.toNonIndexed(); })(),
      (() => { const g = new THREE.BoxGeometry(1.8, 0.45, 0.06); g.translate(0, 0.72, -0.24); return sinCaras(g, [ABA]); })(),
      (() => { const g = new THREE.BoxGeometry(0.08, 0.45, 0.45); g.translate(-0.8, 0.22, 0); return sinCaras(g, [ARR, ABA]); })(),
      (() => { const g = new THREE.BoxGeometry(0.08, 0.45, 0.45); g.translate(0.8, 0.22, 0); return sinCaras(g, [ARR, ABA]); })(),
    ]);
    // macetero de la peatonal Sarmiento revestido en mosaico (trencadís)
    const cantero = new THREE.CylinderGeometry(0.9, 0.82, 0.62, 28, 1, true); cantero.translate(0, 0.31, 0);
    const borde = new THREE.TorusGeometry(0.88, 0.07, 6, 28); borde.rotateX(PI / 2); borde.translate(0, 0.62, 0);
    const tierra = new THREE.CircleGeometry(0.86, 24); tierra.rotateX(-PI / 2); tierra.translate(0, 0.56, 0);
    const rp = TX.rng(5);
    const planta = mergeGeometries([0, 1, 2, 3, 4].map((k) => {
      const g = new THREE.IcosahedronGeometry(0.42 + rp() * 0.2, 1);
      const a = k * 1.3;
      g.translate(Math.cos(a) * 0.35 * (k ? 1 : 0), 0.85 + rp() * 0.35, Math.sin(a) * 0.35 * (k ? 1 : 0));
      return g;
    }));
    const b0 = [], b1 = [], b2 = [];
    for (const [x, y, ang, tipo] of this.mapa.bancos) {
      const suelo = this.m2.tipo(x, y) === T.ASFALTO ? 0.03 : 0.2;
      const it = [x, y, ang, suelo];
      if (tipo >= 3) continue; // bancos de azulejos (Plaza España) y de hierro (Pellegrini): plazas.js
      (tipo === 0 ? b0 : tipo === 1 ? b1 : b2).push(it);
    }
    const tMos = TX.texDeCanvas(TX.lienzoMosaico()); tMos.repeat.set(1, 1);
    const mCant = new THREE.MeshStandardMaterial({ map: tMos, roughness: 0.35, metalness: 0, side: THREE.DoubleSide });
    const mBorde = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.6 });
    const mTierra = new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 1 });
    const mPlanta = new THREE.MeshStandardMaterial({ map: this.M.hojasPlanta, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x9fc070, roughness: 0.85 });
    this.instanciar(b0.concat(b2), banco, this.M.madera, true); // mismo banco de madera: una sola malla
    this.instanciar(b1, cantero, mCant, true);
    this.instanciar(b1, borde, mBorde, false);
    this.instanciar(b1, tierra, mTierra, false);
    this.instanciar(b1, planta, mPlanta, false);
  }

  // ------------------------------------------------------------------ vallas en el borde
  vallas() {
    const [x0, y0, x1, y1] = this.mapa.play;
    const lista = [];
    const tramo = (ax, ay, bx, by, nx, ny) => {
      const L = Math.hypot(bx - ax, by - ay);
      for (let t = 1; t < L; t += 2.1) {
        const x = ax + ((bx - ax) * t) / L, y = ay + ((by - ay) * t) / L;
        const tt = this.m2.tipo(x + nx * 1.2, y + ny * 1.2);
        if (tt === T.ASFALTO || tt === T.VEREDA) lista.push([x, y, Math.atan2(by - ay, bx - ax), tt === T.VEREDA ? 0.2 : 0]);
      }
    };
    tramo(x0, y0, x1, y0, 0, 1); tramo(x0, y1, x1, y1, 0, -1);
    tramo(x0, y0, x0, y1, 1, 0); tramo(x1, y0, x1, y1, -1, 0);
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#1d1d1d' : '#f2c200'; x.beginPath(); x.moveTo(i * 40 - 20, 64); x.lineTo(i * 40 + 12, 0); x.lineTo(i * 40 + 44, 0); x.lineTo(i * 40 + 12, 64); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
    const g = mergeGeometries([
      (() => { const b = new THREE.BoxGeometry(2.0, 0.35, 0.08); b.translate(0, 0.95, 0); return b; })(),
      (() => { const b = new THREE.BoxGeometry(0.08, 1.1, 0.5); b.translate(-0.9, 0.55, 0); return b; })(),
      (() => { const b = new THREE.BoxGeometry(0.08, 1.1, 0.5); b.translate(0.9, 0.55, 0); return b; })(),
    ]);
    this.instanciar(lista, g, mat, false);
  }

  // ------------------------------------------------------------------ el escudo
  // Escudo lumínico de la Plaza Independencia: el escudo de Mendoza de pie sobre un pedestal, de ~16 m.
  // El emblema se arma acostado (como un plano del mapa) y después se para; tiene frente y dorso.
  escudo() {
    const grupo = new THREE.Group();
    const emb = new THREE.Group();
    const tCeleste = TX.texFlores(['#6fb6ff', '#8cc8ff', '#4f9ee8', '#b5dcff'], '#2a4519', 62);
    const tBlanco = TX.texFlores(['#ffffff', '#f4f4ee', '#e8e8f2', '#fffbe8'], '#2a4519', 63);
    for (const t of [tCeleste, tBlanco]) t.repeat.set(0.5, 0.5);
    // esmaltes y metal dorado (el escudo es una estructura de chapa pintada con lámparas)
    const mC = new THREE.MeshStandardMaterial({ color: 0x2f86d6, roughness: 0.42, metalness: 0.05 });
    const mB = new THREE.MeshStandardMaterial({ color: 0xf2f1ea, roughness: 0.3, metalness: 0.05 });
    const mO = new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.3, metalness: 0.75 });
    const mV = new THREE.MeshStandardMaterial({ color: 0x3f6a2c, roughness: 0.5, metalness: 0.3 });
    const mPiedra = new THREE.MeshStandardMaterial({ color: 0xe9dfca, roughness: 0.55, metalness: 0.2 });
    const mCantera = new THREE.MeshStandardMaterial({ color: 0xcdc3b0, roughness: 0.85 });
    const mFlorC = new THREE.MeshStandardMaterial({ map: tCeleste, roughness: 0.9 });
    const mFlorB = new THREE.MeshStandardMaterial({ map: tBlanco, roughness: 0.9 });
    const mPiel = new THREE.MeshStandardMaterial({ color: 0xe8c9a5, roughness: 0.7 });
    const RX = 6.2, RY = 7.8; // semiejes (x = este, y = norte)
    const elipse = (rx, ry, a0, a1, n = 48) => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; s.lineTo(Math.cos(a) * rx, Math.sin(a) * ry); }
      s.lineTo(0, 0);
      return s;
    };
    const lecho = (shape, mat, alto, y0 = 0.2) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: alto, bevelEnabled: false, curveSegments: 24 });
      aMundo(g, y0);
      const m = new THREE.Mesh(g, [mat, mPiedra]);
      m.receiveShadow = true; m.castShadow = true;
      emb.add(m);
      return m;
    };
    // borde de piedra
    const borde = elipse(RX + 0.6, RY + 0.6, 0, PI * 2, 64);
    borde.holes.push(new THREE.Path(elipse(RX, RY, 0, PI * 2, 64).getPoints().reverse()));
    lecho(borde, mPiedra, 0.42);
    // mitad superior (norte) celeste, inferior blanca
    lecho(elipse(RX, RY, 0, PI, 48), mC, 0.35);
    lecho(elipse(RX, RY, PI, PI * 2, 48), mB, 0.35);
    // lámparas del contorno (de noche lo iluminan; con el bloom brillan)
    {
      const n = 64;
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffc878, emissiveIntensity: 2.4, roughness: 0.3 }), n);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2;
        m4.makeTranslation(Math.cos(a) * (RX + 0.3), 0.66, -Math.sin(a) * (RY + 0.3));
        im.setMatrixAt(i, m4);
      }
      emb.add(im);
    }
    // sol naciente
    const sol = new THREE.Shape();
    const SY = RY + 1.4;
    sol.moveTo(-3, SY);
    for (let i = 0; i <= 18; i++) {
      const a = PI - (i / 18) * PI;
      const rr = i % 2 ? 2.4 : 3.4;
      sol.lineTo(Math.cos(a) * rr, SY + Math.sin(a) * rr);
    }
    sol.lineTo(3, SY);
    lecho(sol, mO, 0.45);
    const disco = elipse(1.6, 1.6, 0, PI, 24);
    const gd = new THREE.ExtrudeGeometry(disco, { depth: 0.55, bevelEnabled: false });
    gd.translate(0, SY, 0);
    aMundo(gd, 0.2);
    emb.add(new THREE.Mesh(gd, [mO, mPiedra]));
    // laureles
    for (const lado of [-1, 1]) {
      const s = new THREE.Shape();
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = -PI / 2 + (i / 24) * (PI * 0.92);
        pts.push(new THREE.Vector2(lado * Math.cos(a) * (RX + 1.35), Math.sin(a) * (RY + 1.35)));
      }
      for (let i = 24; i >= 0; i--) {
        const a = -PI / 2 + (i / 24) * (PI * 0.92);
        pts.push(new THREE.Vector2(lado * Math.cos(a) * (RX + 1.1), Math.sin(a) * (RY + 1.1)));
      }
      s.setFromPoints(pts);
      lecho(s, mV, 0.6);
    }
    // hojas de laurel de a pares a lo largo de cada rama
    {
      const N = 22, hojas = [];
      for (const lado of [-1, 1]) {
        for (let i = 0; i < N; i++) {
          const a = -PI / 2 + ((i + 0.5) / N) * (PI * 0.9);
          const ca = Math.cos(a), sa = Math.sin(a);
          // tangente de la rama (hacia la punta) en el plano del dibujo
          const tx = -lado * sa * (RX + 1.2), ty = ca * (RY + 1.2);
          const ang = Math.atan2(ty, tx);
          for (const k of [-1, 1]) {
            const r = 1.2 + k * 0.42;
            hojas.push([lado * ca * (RX + r), sa * (RY + r), ang + k * lado * 0.55, 1 - i / (N * 2.4)]);
          }
        }
      }
      const g = new THREE.SphereGeometry(1, 8, 6);
      g.scale(0.62, 0.14, 0.24); // hoja lanceolada: larga en x, chata en el relieve
      const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x4d7f34, roughness: 0.5, metalness: 0.3 }), hojas.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      hojas.forEach(([x, y, ang, t], i) => {
        // el dibujo (x, y) pasa a (x, alto, -y): girar en torno al eje vertical local
        e.set(0, ang, 0.18);
        q.setFromEuler(e);
        v.set(x, 0.86, -y);
        sc.setScalar(0.75 + 0.35 * t);
        im.setMatrixAt(i, m4.compose(v, q, sc));
      });
      im.castShadow = true;
      emb.add(im);
    }
    // cornucopias (cuernos de la abundancia)
    for (const lado of [-1, 1]) {
      const curva = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lado * 0.6, 0.6, RY + 0.4),
        new THREE.Vector3(lado * 3.2, 0.7, RY + 1.2),
        new THREE.Vector3(lado * 5.6, 0.9, RY - 0.4),
        new THREE.Vector3(lado * 6.4, 1.2, RY - 2.4),
      ]);
      const g = new THREE.TubeGeometry(curva, 24, 0.45, 10, false);
      const p = g.attributes.position;
      // ensanchar hacia la boca
      for (let i = 0; i < p.count; i++) {
        const seg = Math.floor(i / 11) / 24;
        const c = curva.getPoint(seg);
        const k = 0.4 + seg * 1.4;
        p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9a23a, roughness: 0.35, metalness: 0.6 }));
      m.castShadow = true;
      emb.add(m);
    }
    // manos estrechadas y pica con gorro frigio
    for (const lado of [-1, 1]) {
      // antebrazo que se afina hacia la muñeca, manga con puño blanco y mano cerrada
      const brazo = new THREE.CylinderGeometry(0.36, 0.5, 3.0, 14);
      brazo.rotateZ(lado * PI / 2); // la punta fina hacia la muñeca
      brazo.translate(lado * 2.55, 0.85, -0.6);
      const m = new THREE.Mesh(brazo, mPiel); m.castShadow = true; emb.add(m);
      const manga = new THREE.CylinderGeometry(0.62, 0.66, 1.0, 14);
      manga.rotateZ(PI / 2);
      manga.translate(lado * 4.4, 0.85, -0.6);
      const mm = new THREE.Mesh(manga, mC); mm.castShadow = true; emb.add(mm);
      const puno = new THREE.CylinderGeometry(0.68, 0.68, 0.28, 14);
      puno.rotateZ(PI / 2);
      puno.translate(lado * 3.85, 0.85, -0.6);
      emb.add(new THREE.Mesh(puno, mB));
      const mano = new THREE.SphereGeometry(0.58, 14, 10);
      mano.scale(1.05, 0.85, 1.15);
      mano.translate(lado * 0.42, 0.95, -0.6 - lado * 0.12);
      const mp = new THREE.Mesh(mano, mPiel); mp.castShadow = true; emb.add(mp);
      // pulgar sobre el dorso de la otra mano
      const pulgar = new THREE.CapsuleGeometry(0.15, 0.45, 4, 8);
      pulgar.rotateZ(PI / 2);
      pulgar.translate(-lado * 0.25, 1.4, -0.6 - lado * 0.3);
      emb.add(new THREE.Mesh(pulgar, mPiel));
    }
    const pica = new THREE.CylinderGeometry(0.09, 0.09, 12.5, 8);
    pica.rotateX(PI / 2);
    pica.translate(0, 1.0, -0.4);
    emb.add(new THREE.Mesh(pica, new THREE.MeshStandardMaterial({ color: 0x6b4b2a, roughness: 0.6 })));
    const gorro = new THREE.SphereGeometry(0.9, 16, 12);
    gorro.scale(1, 0.75, 1.2);
    gorro.translate(0, 1.2, -6.8);
    const mg = new THREE.Mesh(gorro, new THREE.MeshStandardMaterial({ color: 0xc41f28, roughness: 0.45 }));
    mg.castShadow = true;
    emb.add(mg);
    const punta = new THREE.ConeGeometry(0.5, 1.2, 12);
    punta.rotateX(-PI / 2.6);
    punta.translate(0, 1.5, -7.6);
    emb.add(new THREE.Mesh(punta, mg.material));
    // cinta celeste y blanca
    for (const [k, c] of [[0, 0x8cc8ff], [1, 0xffffff]]) {
      const cinta = new THREE.TorusGeometry(1.2 + k * 0.25, 0.12, 6, 24, PI);
      cinta.rotateX(PI / 2);
      cinta.translate(0, 0.75, RY + 0.5);
      emb.add(new THREE.Mesh(cinta, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })));
    }

    // parar el emblema: el norte del dibujo (el sol) queda arriba y el relieve mira al frente
    const E = 0.65; // ~16 m de alto con el pedestal, como el escudo lumínico real
    emb.rotation.x = PI / 2;
    emb.scale.setScalar(E);
    const frente = new THREE.Group();
    frente.add(emb);
    const dorso = frente.clone();
    dorso.rotation.y = PI;
    const monumento = new THREE.Group();
    monumento.add(frente, dorso);
    // chapa de fondo entre el frente y el dorso
    {
      const g = new THREE.ExtrudeGeometry(elipse(RX + 0.6, RY + 0.6, 0, PI * 2, 64), { depth: 0.4, bevelEnabled: false, curveSegments: 24 });
      g.translate(0, 0, -0.2);
      const m = new THREE.Mesh(g, mPiedra);
      m.scale.setScalar(E);
      m.castShadow = true;
      monumento.add(m);
    }
    // pedestal de dos escalones
    const PH = 1.5;
    for (const [w, h, d, y] of [[10.5, 0.75, 4.4, 0], [8.4, 0.75, 3.0, 0.75]]) {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(0, y + h / 2, 0);
      const m = new THREE.Mesh(g, mCantera);
      m.castShadow = true; m.receiveShadow = true;
      monumento.add(m);
    }
    const alto = (RY + 1.6) * E + PH;
    frente.position.y = dorso.position.y = alto;
    monumento.children[2].position.y = alto;
    monumento.position.y = 0.2;
    monumento.rotation.y = PI / 2; // de frente a la peatonal Sarmiento (este) y de dorso al oeste
    grupo.add(fusionarPorMaterial(monumento));
    // cantero de flores celestes y blancas alrededor del pedestal
    const R = 7.6;
    const cordon = elipse(R + 0.4, R + 0.4, 0, PI * 2, 64);
    cordon.holes.push(new THREE.Path(elipse(R, R, 0, PI * 2, 64).getPoints().reverse()));
    const lechoG = (shape, mat, h) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 24 });
      aMundo(g, 0.2);
      const m = new THREE.Mesh(g, [mat, mCantera]);
      m.receiveShadow = true;
      grupo.add(m);
    };
    lechoG(cordon, mCantera, 0.35);
    lechoG(elipse(R, R, 0, PI, 48), mFlorC, 0.25);
    lechoG(elipse(R, R, PI, PI * 2, 48), mFlorB, 0.25);
    // el pedestal no se atraviesa
    this.m2.agregarBajo(0, 0, 0, 2.3, 5.3, 3);

    // haz de luz para guiarte desde lejos
    const haz = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 6, 140, 32, 1, true),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { t: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec2 vUv; uniform float t; void main(){ float a = pow(1.0 - vUv.y, 1.6) * 0.16 * (0.75 + 0.25*sin(t*2.0 + vUv.x*40.0)); a *= smoothstep(0.0, 0.08, vUv.y); gl_FragColor = vec4(1.0, 0.62, 0.25, a); }',
      }),
    );
    haz.position.y = 70.2;
    grupo.add(haz);
    this.haz = haz;
    const anillo = new THREE.Mesh(
      new THREE.RingGeometry(9.2, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false, fog: false }),
    );
    anillo.rotation.x = -PI / 2; anillo.position.y = 0.24;
    grupo.add(anillo);
    this.anilloMeta = anillo;
    this.sinAO.push(haz, anillo);
    this.scene.add(grupo);
    this.grupoEscudo = grupo;
  }

  // ------------------------------------------------------------------ cordillera de los Andes
  cordillera() {
    // Los Andes al oeste, a contraluz del atardecer: siluetas azuladas que nacen de la bruma
    const bruma = new THREE.Color(0x8a8c98);
    const capas = [
      // la precordillera arranca a pocos km al oeste del centro y ocupa buena parte del horizonte
      { dist: 3800, hmin: 0.06, hmax: 0.2, col: new THREE.Color(0x5d6079), nieve: 0.15, seed: 3 },
      { dist: 3000, hmin: 0.035, hmax: 0.12, col: new THREE.Color(0x46475c), nieve: 9, seed: 5 },
      { dist: 2300, hmin: 0.015, hmax: 0.055, col: new THREE.Color(0x3a3746), nieve: 9, seed: 7 },
    ];
    const nieve = new THREE.Color(0xc9bcc8);
    const grupo = new THREE.Group();
    const sol = dirSol();
    const azSol = Math.atan2(sol.x, -sol.z);
    const FIL = [0, 0.35, 0.7, 0.9, 1];
    capas.forEach((c, ci) => {
      const N = 900;
      const pos = [], col = [], idx = [];
      const ruido = (a) => {
        let v = 0, amp = 1, f = 1;
        for (let o = 0; o < 7; o++) {
          v += amp * (1 - Math.abs(Math.sin(a * f * 9.1 + c.seed * 3.7 + o * 1.3) * Math.cos(a * f * 5.3 - c.seed + o * 2.1)));
          amp *= 0.5; f *= 2.13;
        }
        return Math.pow(v / 1.95, 1.6);
      };
      const cc = new THREE.Color();
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * PI * 2;
        const x = Math.sin(a) * c.dist, z = -Math.cos(a) * c.dist;
        // altos hacia el oeste, la llanura hacia el este
        const wfac = Math.pow(Math.max(0, Math.cos(a + PI / 2) * 0.5 + 0.5), 1.8);
        const h = c.dist * (c.hmin * (0.08 + 0.92 * wfac) + (c.hmax - c.hmin) * ruido(a) * wfac);
        const alto = h / c.dist > c.nieve;
        for (const f of FIL) {
          const y = -60 + (h + 60) * f;
          pos.push(x, y, z);
          // abajo: bruma; arriba: roca en sombra; cumbres altas: nieve
          cc.copy(bruma).lerp(c.col, Math.min(1, f * (1.15 - ci * 0.12)));
          if (alto && f > 0.85) cc.lerp(nieve, (f - 0.85) / 0.15 * 0.8);
          col.push(cc.r, cc.g, cc.b);
        }
        if (i < N) {
          const F = FIL.length;
          for (let k = 0; k < F - 1; k++) {
            const a0 = i * F + k, b0 = (i + 1) * F + k;
            idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
      m.renderOrder = -1;
      grupo.add(m);
    });
    // silueta del Gran Mendoza: techos bajos, copas de árboles y alguna torre perdiéndose en la bruma.
    // Evita que la llanura más allá de la distancia de dibujado parezca un mar.
    {
      const R = 980, N = 1600;
      const rr = TX.rng(1234);
      const pos = [], col = [], idx = [];
      const bajo = new THREE.Color(0x8a8c98), alto = new THREE.Color(0x737683), copa = new THREE.Color(0x747a7a);
      let a = 0, v = 0;
      const pared = (a0, a1, h, c) => {
        const x0 = Math.sin(a0) * R, z0 = -Math.cos(a0) * R, x1 = Math.sin(a1) * R, z1 = -Math.cos(a1) * R;
        const b = pos.length / 3;
        pos.push(x0, -30, z0, x1, -30, z1, x1, h, z1, x0, h, z0);
        for (const k of [0, 0, 1, 1]) { const cc = k ? c : bajo; col.push(cc.r, cc.g, cc.b); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      };
      while (a < PI * 2) {
        const w = (8 + rr() * 40) / R;
        const t = rr();
        let h, c;
        if (t < 0.45) { h = 9 + rr() * 6; c = copa; }               // arboleda
        else if (t < 0.93) { h = 5 + rr() * 9; c = alto; }          // casas y galpones
        else { h = 22 + rr() * 38; c = alto; }                      // edificio en altura
        // las copas se arman con varios bultos
        if (c === copa) { const n = 3 + ((rr() * 3) | 0); for (let k = 0; k < n; k++) pared(a + (w * k) / n, a + (w * (k + 1)) / n, h * (0.8 + rr() * 0.3), c); }
        else pared(a, a + w, h, c.clone().lerp(bajo, rr() * 0.3));
        a += w; v++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
      m.renderOrder = -1;
      grupo.add(m);
    }
    this.scene.add(grupo);
    this.cordilleraG = grupo;
    this.sinAO.push(grupo);
  }

  // ------------------------------------------------------------------ armado final
  armarChunks() {
    const mapaMat = {
      vereda: [this.M.vereda, false, true], plaza: [this.M.plaza, false, true], adoquin: [this.M.adoquin, false, true], plazaRoja: [this.M.plazaRoja, false, true], plazaGris: [this.M.plazaGris, false, true], cordon: [this.M.cordon, false, true],
      pasto: [this.M.pasto, false, true], canal: [this.M.canal, false, true], agua: [this.M.agua, false, true],
      linea: [this.M.linea, false, true, ['color']], cartel: [this.M.cartel, false, false, ['aFondo', 'aLetra']],
      metalOscuro: [this.M.metalOscuro, true, true], calle: [this.M.calle, false, false], podo: [this.M.podo, false, true],
      peatonal: [this.M.peatonal, false, true], riel: [this.M.riel, false, true],
    };
    for (const c of this.chunks.values()) {
      for (const [clave, geos] of c.geos) {
        const def = mapaMat[clave];
        if (!def) continue;
        const limpias = geos.map((g) => {
          const ng = g.index ? g.toNonIndexed() : g;
          if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
          for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv', ...(def[3] || [])].includes(k)) ng.deleteAttribute(k);
          if (!ng.attributes.normal) ng.computeVertexNormals();
          ng.clearGroups();
          return ng;
        });
        const g = mergeGeometries(limpias);
        if (!g) continue;
        const m = new THREE.Mesh(g, def[0]);
        m.castShadow = def[1] && this.calidad.sombras > 0;
        m.receiveShadow = def[2];
        c.grupo.add(m);
      }
      c.geos.clear();
    }
  }

  actualizar(dt, camara) {
    this.tiempo += dt;
    this.texAgua.offset.x -= dt * 0.12;
    this.texAgua.offset.y += dt * 0.02;
    this.haz.material.uniforms.t.value = this.tiempo;
    this.anilloMeta.material.opacity = 0.35 + 0.25 * Math.sin(this.tiempo * 3);
    this.sky.position.copy(camara.position);
    this.cordilleraG.position.set(camara.position.x, 0, camara.position.z);
    if (this.tranvia) this.tranvia.actualizar(dt);
    const lejos = this.calidad.lejos + CH;
    const cx = camara.position.x, cy = -camara.position.z;
    // los objetos chicos (árboles, autos, tanques) se recortan antes que los edificios
    const lejosMenor = this.calidad.lejos * 0.62 + CH * 0.5;
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.cx - cx, c.cy - cy);
      c.grupo.visible = d < lejos;
      if (c.menores) { const v = d < lejosMenor; for (const m of c.menores) m.visible = v; }
      // copas livianas para los árboles lejanos
      if (c.lodHojas) { const cerca = d < this.lodArboles; for (const o of c.lodHojas) o.im.geometry = cerca ? o.cerca : o.lejos; }
    }
  }
}
