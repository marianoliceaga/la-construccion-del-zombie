import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

// Gradación de color "de película": curva S, sombras frías / luces cálidas,
// saturación, viñeta, aberración cromática leve y grano.
const GradoShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTiempo: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrano: { value: 0.035 },
    uVineta: { value: 0.32 },
    uAberr: { value: 0.0025 },
    uSat: { value: 1.1 },
    uContraste: { value: 0.22 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTiempo, uGrano, uVineta, uAberr, uSat, uContraste;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * r2 * uAberr;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv - off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv + off).b;
      col = clamp(col, 0.0, 1.0);
      // curva S suave
      col = mix(col, col * col * (3.0 - 2.0 * col), uContraste);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // split toning: sombras azul petróleo, luces ámbar
      float sh = (1.0 - l) * (1.0 - l);
      float hi = l * l;
      col += vec3(-0.018, 0.004, 0.03) * sh + vec3(0.03, 0.012, -0.028) * hi;
      l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      // viñeta
      float v = smoothstep(0.85, 0.18, sqrt(r2) * (1.0 + uVineta * 0.6));
      col *= mix(1.0 - uVineta, 1.0, v);
      // grano de película (más visible en sombras)
      float g = hash(gl_FragCoord.xy + fract(uTiempo * 13.7) * 117.0) - 0.5;
      col += g * uGrano * (1.0 - l * 0.7);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camara, Q) {
    this.renderer = renderer;
    this.scene = scene;
    this.camara = camara;
    this.Q = Q;
    this.ocultosAO = [];
    this.activo = Q.post !== 'no';
    if (!this.activo) return;
    const tam = renderer.getDrawingBufferSize(new THREE.Vector2());
        // MSAA con búfer de medio flotante es caro en las GPU de celular (ancho de banda): ahí se usa FXAA
    const msaa = Q.aa && !Q.movil;
    const rt = new THREE.WebGLRenderTarget(tam.x, tam.y, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
    const c = new EffectComposer(renderer, rt);
    c.addPass(new RenderPass(scene, camara));
    if (Q.post === 'alta') {
      const ao = new GTAOPass(scene, camara, tam.x, tam.y);
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 12, distanceFallOff: 1.0 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
      // el cielo, el haz y otros transparentes no deben generar oclusión
      const render = ao.render.bind(ao);
      ao.render = (...a) => {
        const ocultos = [];
        for (const o of this.ocultosAO) if (o.visible) { o.visible = false; ocultos.push(o); }
        render(...a);
        for (const o of ocultos) o.visible = true;
      };
      // AO a media resolución (se reescala al mezclar)
      const tamAO = ao.setSize.bind(ao);
      ao.setSize = (w, h) => tamAO(Math.ceil(w / 2), Math.ceil(h / 2));
      ao.setSize(tam.x, tam.y);
      c.addPass(ao);
      this.ao = ao;
    }
    if (Q.post === 'alta' || Q.post === 'media') {
      const bloom = new UnrealBloomPass(new THREE.Vector2(tam.x / 2, tam.y / 2), 0.24, 0.45, 2.4);
      c.addPass(bloom);
      this.bloom = bloom;
    }
    c.addPass(new OutputPass());
    const grado = new ShaderPass(GradoShader);
    if (Q.post === 'baja') { grado.uniforms.uAberr.value = 0; grado.uniforms.uGrano.value = 0.02; }
    c.addPass(grado);
    this.grado = grado;
    if (!msaa) c.addPass(new FXAAPass());
    else if (Q.post === 'alta') c.addPass(new SMAAPass());
    this.composer = c;
    this.ajustar();
  }

  ocultarEnAO(...objs) { this.ocultosAO.push(...objs.filter(Boolean)); }

  ajustar() {
    if (!this.activo) return;
    const r = this.renderer;
    this.composer.setPixelRatio(r.getPixelRatio());
    const s = r.getSize(new THREE.Vector2());
    this.composer.setSize(s.x, s.y);
    const d = r.getDrawingBufferSize(new THREE.Vector2());
    this.grado.uniforms.uRes.value.set(d.x, d.y);
  }

  // apaga el efecto más caro que siga activo; devuelve false si no queda nada por apagar
  degradar() {
    for (const k of ['ao', 'bloom']) {
      const pase = this[k];
      if (pase && pase.enabled) { pase.enabled = false; console.info(`[calidad] rendimiento bajo: se desactiva ${k}`); return true; }
    }
    return false;
  }

  render(dt) {
    if (!this.activo) { this.renderer.render(this.scene, this.camara); return; }
    this.grado.uniforms.uTiempo.value += dt;
    this.composer.render(dt);
  }
}
