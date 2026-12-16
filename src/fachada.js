// Shader de fachadas: revoque, ladrillo, hormigón y vidrio con relieve procedural,
// ventanas con interiores en perspectiva (interior mapping), persianas de enrollar,
// splits de aire acondicionado, chorreaduras de suciedad y medianeras.
//
// Atributos por vértice: aFac = (u metros a lo largo del muro, v altura, estilo, semilla)
//                        aExt = (altura del edificio, largo del muro)
// Estilos: -2 interior de manzana, -1 techo, 0/3 revoque, 1 vidrio, 2 torre con balcones,
//          4 torre con parasoles, 6 edificio histórico, 7 ladrillo visto.
//          +8 = frente comercial (planta baja con locales), +16 = medianera ciega.

export const FACHADA_COMUN = /* glsl */`
varying vec4 vFac;
varying vec3 vPosW;
varying vec3 vNw;
varying vec2 vExt;
float h13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vn3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float caja(vec2 p, vec2 a, vec2 b, vec2 aw){
  vec2 s = smoothstep(a - aw, a + aw, p) * (1.0 - smoothstep(b - aw, b + aw, p));
  return s.x * s.y;
}
vec3 perturbar(vec3 sp, vec3 n, float h, float fd){
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  // en bordes más finos que un píxel la derivada salta por bloques de 2x2 y deja líneas punteadas:
  // se limita la inclinación de la normal (~30°)
  float lg = length(g), lim = 0.55 * abs(det);
  g *= lg > lim ? lim / lg : 1.0;
  return normalize(abs(det) * n - g);
}
// Interior de un ambiente visto a través del vidrio.
// p: punto en el plano de la ventana (x, y dentro de la celda), d: rayo en espacio tangente (d.z < 0)
// dims: ancho, alto y profundidad del ambiente. tipo: 0 casa/oficina, 1 local comercial, 2 oficina vidriada
vec3 interior(vec3 p, vec3 d, vec3 dims, float s, float tipo, float prendida, out float esTecho){
  d.x = abs(d.x) < 1e-4 ? 1e-4 : d.x;
  d.y = abs(d.y) < 1e-4 ? 1e-4 : d.y;
  d.z = min(d.z, -1e-3);
  float tx = (d.x > 0.0 ? dims.x - p.x : -p.x) / d.x;
  float ty = (d.y > 0.0 ? dims.y - p.y : -p.y) / d.y;
  float tz = -dims.z / d.z;
  float t = min(min(tx, ty), tz);
  vec3 q = p + d * t;
  float prof = clamp(-q.z / dims.z, 0.0, 1.0);
  vec3 pared = mix(vec3(0.78, 0.72, 0.62), vec3(0.6, 0.66, 0.62), h13(vec3(s, 1.0, 2.0)));
  pared = mix(pared, vec3(0.86, 0.84, 0.8), step(0.55, h13(vec3(s, 3.0, 1.0))));
  vec3 piso = mix(vec3(0.42, 0.26, 0.15), vec3(0.62, 0.6, 0.56), step(0.55, h13(vec3(s, 5.0, 1.0))));
  vec3 c;
  esTecho = 0.0;
  if (tipo > 0.5 && tipo < 1.5) { pared = mix(vec3(0.72, 0.7, 0.66), vec3(0.55, 0.6, 0.62), h13(vec3(s, 2.0, 7.0))); piso = vec3(0.6, 0.58, 0.55); }
  if (t == tz) {
    c = pared;
    if (tipo > 0.5 && tipo < 1.5) {
      // estanterías con mercadería
      // estantes con tablas, fondo en sombra y paquetes de distintas alturas
      float fila = floor(q.y / 0.42), fy = fract(q.y / 0.42);
      float px = q.x * 9.0, ix = floor(px);
      float prod = h13(vec3(floor(ix / (1.0 + floor(h13(vec3(fila, s, 5.0)) * 3.0))), fila, s));
      float alto = 0.45 + 0.4 * h13(vec3(ix, fila, s + 4.0));
      vec3 pc = vec3(h13(vec3(prod, 1.0, s)), h13(vec3(prod, 2.0, s)), h13(vec3(prod, 3.0, s)));
      pc = mix(vec3(dot(pc, vec3(0.33))), pc, 0.45) * 0.6 + 0.1;
      pc *= 0.75 + 0.35 * clamp((fy - 0.08) / alto, 0.0, 1.0);
      float lleno = step(0.08, fy) * step(fy, 0.08 + alto * 0.85) * step(0.06, fract(px)) * step(fract(px), 0.95);
      vec3 cs = mix(c * 0.45, pc, lleno);
      cs = mix(cs, vec3(0.5, 0.48, 0.45), step(fy, 0.06));
      cs *= 1.0 - 0.35 * smoothstep(0.78, 1.0, fy);
      c = mix(c, cs, step(0.3, q.y) * step(q.y, 2.3));
    } else {
      float mx = h13(vec3(s, 7.0, 1.0)) * dims.x * 0.5, mw = 0.9 + h13(vec3(s, 8.0, 1.0)) * 1.4;
      float mueble = step(mx, q.x) * step(q.x, mx + mw) * step(q.y, 0.8 + 0.9 * step(0.7, h13(vec3(s, 9.0, 2.0))));
      c = mix(c, mix(vec3(0.24, 0.16, 0.1), vec3(0.28, 0.3, 0.36), h13(vec3(s, 9.0, 1.0))), mueble);
      float cx = dims.x * (0.25 + 0.5 * h13(vec3(s, 10.0, 1.0)));
      float cuadro = step(abs(q.x - cx), 0.32) * step(abs(q.y - 1.6), 0.24) * step(0.35, h13(vec3(s, 14.0, 1.0)));
      c = mix(c, vec3(h13(vec3(s, 11.0, 1.0)), h13(vec3(s, 12.0, 1.0)), h13(vec3(s, 13.0, 1.0))) * 0.7, cuadro);
      float puerta = step(abs(q.x - dims.x * (0.15 + 0.7 * h13(vec3(s, 15.0, 1.0)))), 0.42) * step(q.y, 2.05) * step(0.5, h13(vec3(s, 16.0, 1.0)));
      c = mix(c, vec3(0.32, 0.22, 0.14), puerta);
    }
  } else if (t == tx) {
    c = pared * 0.8;
    float est = step(0.45, h13(vec3(s, 17.0, 1.0))) * step(prof, 0.75) * step(0.15, prof) * step(q.y, 2.0) * step(0.3, q.y);
    c = mix(c, vec3(0.3, 0.21, 0.13), est * 0.85);
  } else if (d.y > 0.0) {
    c = vec3(0.86, 0.85, 0.82);
    esTecho = 1.0;
    if (tipo > 1.5) {
      // paneles de luz en el cielorraso de las oficinas
      vec2 g = fract(vec2(q.x / 1.2, q.z / 1.2));
      esTecho = 1.0 + 3.0 * step(abs(g.x - 0.5), 0.2) * step(abs(g.y - 0.5), 0.3);
    }
  } else {
    c = piso * (0.85 + 0.15 * step(0.5, fract((tipo > 0.5 ? q.x * 1.6 : q.x * 0.0) + q.z * 2.5)));
  }
  c *= mix(1.0, 0.42, prof);
  return c;
}
`;

export function fachadaFrag(sol) {
  const f = (x) => x.toFixed(4);
  return /* glsl */`
#include <color_fragment>
float fRough = 0.9; float fMetal = 0.0; vec3 fEmis = vec3(0.0); float fAlt = 0.0;
{
  const vec3 SOLW = vec3(${f(sol.x)}, ${f(sol.y)}, ${f(sol.z)});
  float st = vFac.z;
  float u = vFac.x, v = vFac.y, seed = floor(vFac.w + 0.5);
  float H = vExt.x, Lm = max(vExt.y, 0.01);
  float du = max(fwidth(u), 1e-4), dv = max(fwidth(v), 1e-4);
  float lodFino = clamp(1.5 - max(du, dv) * 40.0, 0.0, 1.0);
  vec3 Nw = normalize(vNw);
  if (st > -0.5) {
    bool medianera = st > 15.5;
    float s0 = medianera ? st - 16.0 : st;
    bool frente = s0 > 7.5;
    float sid = frente ? s0 - 8.0 : s0;
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), Nw));
    // sol en espacio tangente (para sombras de vanos y salientes)
    vec3 sT = vec3(dot(SOLW, T), SOLW.y, dot(SOLW, Nw));
    float alSol = step(0.02, sT.z);
    vec2 corr = sT.xy / max(sT.z, 0.02); // desplazamiento de sombra por metro de saliente
    vec3 pared = diffuseColor.rgb;
    float nMed = vn3(vPosW * 1.1 + seed);
    float nBig = vn3(vPosW * vec3(0.18, 0.35, 0.18) + seed * 0.37);
    float nGr = vn3(vPosW * 9.0);
    pared *= 0.88 + 0.12 * nMed;
    pared *= mix(1.0, 0.86, smoothstep(0.55, 0.85, nBig));
    fAlt += ((nGr - 0.5) * 0.004 + (nMed - 0.5) * 0.006) * lodFino;
    // humedad y suciedad al pie del muro
    float pie = 1.0 - smoothstep(0.0, 1.3 + nMed * 0.8, v);
    pared *= 1.0 - 0.28 * pie;
    // chorreaduras desde la cornisa
    float chorro = vn3(vec3(u * 1.7, v * 0.08, seed)) * smoothstep(H - 5.0, H - 0.6, v);
    pared *= 1.0 - 0.22 * smoothstep(0.45, 0.9, chorro);
    if (sid > 6.5 && sid < 7.5) {
      // ladrillo visto
      float fila = floor(v * 13.0);
      float bu = fract(u * 4.0 + 0.5 * mod(fila, 2.0));
      float bv = fract(v * 13.0);
      float junta = max(1.0 - smoothstep(0.05, 0.12, bv), 1.0 - smoothstep(0.02, 0.05, min(bu, 1.0 - bu)));
      float fade = clamp(1.0 - dv * 13.0 * 2.5, 0.0, 1.0);
      vec3 lad = pared * (0.8 + 0.35 * h13(vec3(floor(u * 4.0 + 0.5 * mod(fila, 2.0)), fila, seed)));
      lad = mix(lad, vec3(dot(lad, vec3(0.33))), 0.25);
      lad = mix(lad, vec3(0.42, 0.4, 0.37), junta * 0.85);
      lad *= 0.85 + 0.25 * vn3(vec3(u * 0.7, v * 0.5, seed));
      pared = mix(mix(pared, vec3(0.42, 0.4, 0.37), 0.12), lad, fade);
      fAlt -= junta * 0.008 * fade;
    }
    vec3 col = pared;
    float gH = 4.2, fH = 3.1;
    float base = (frente || sid > 5.5) ? gH : 0.6;
    if (medianera) {
      // medianera: estructura de hormigón armado a la vista, revoque grueso y manchas de agua
      vec3 horm = vec3(0.6, 0.59, 0.56) * (0.85 + 0.15 * nMed);
      float vigas = 1.0 - smoothstep(0.32, 0.36, abs(fract((v - gH) / fH + 0.5) - 0.5) * fH);
      vigas *= step(gH - 0.3, v);
      float ncol = max(1.0, floor(Lm / 4.5 + 0.5));
      float cw = Lm / ncol;
      float colum = 1.0 - smoothstep(0.17, 0.2, abs(fract(u / cw + 0.5) - 0.5) * cw);
      float est = max(vigas, colum);
      col = mix(pared * vec3(0.94, 0.93, 0.9), horm, est);
      fAlt += est * 0.03;
      float mancha = smoothstep(0.55, 0.8, vn3(vec3(u * 0.6, v * 0.25, seed + 3.0)));
      col *= 1.0 - 0.25 * mancha;
      fRough = 0.95;
    } else {
      // zócalo y cornisas en edificios de revoque
      bool revoque = sid < 0.5 || (sid > 2.5 && sid < 3.5) || (sid > 5.5 && sid < 6.5);
      if (revoque) {
        float zoc = 1.0 - smoothstep(0.85, 0.87, v);
        col = mix(col, vec3(0.36, 0.34, 0.32) * (0.85 + 0.3 * nGr * lodFino + 0.15 * nMed), zoc);
        fAlt += zoc * 0.02;
        fRough = mix(fRough, 0.6, zoc);
        float corn = smoothstep(H - 0.95, H - 0.92, v) * (1.0 - smoothstep(H - 0.62, H - 0.6, v));
        float corn2 = smoothstep(H - 0.12, H - 0.1, v);
        col = mix(col, pared * 1.12, max(corn, corn2));
        fAlt += corn * 0.12 + corn2 * 0.06;
        // sombra bajo la cornisa
        float bajoC = (1.0 - smoothstep(0.0, 0.12 * max(corr.y, 0.0) + 0.05, (H - 0.95) - v)) * step(v, H - 0.95);
        col *= 1.0 - 0.45 * bajoC * alSol;
        // molduras de entrepiso
        if (v > gH) {
          float ent = 1.0 - smoothstep(0.06, 0.08, abs(fract((v - gH) / fH + 0.5) - 0.5) * fH);
          col = mix(col, pared * 1.06, ent * step(v, H - 1.0));
          fAlt += ent * 0.03 * step(v, H - 1.0);
        }
      }
      // ---------------------------------------------------------------- planta baja comercial
      if (v < gH && frente && sid < 5.5) {
        float nLoc = max(1.0, floor(Lm / 4.6 + 0.5));
        float lw = Lm / nLoc;
        float su = u / lw; float cu = fract(su); float cid = floor(su);
        float h = h13(vec3(cid, 7.0, seed));
        vec2 aw = vec2(du / lw, dv) * 1.2;
        float vid = caja(vec2(cu, v), vec2(0.08, 0.25), vec2(0.92, 3.1), aw);
        float marco = caja(vec2(cu, v), vec2(0.065, 0.2), vec2(0.935, 3.16), aw) - vid;
        float persiana = step(h, 0.22);
        float lit = step(0.3, h);
        // banda del cartel y dintel
        float banda = step(3.25, v) * step(v, 3.95);
        col = mix(col, col * 0.5 + vec3(0.03), banda);
        col = mix(col, vec3(0.16, 0.16, 0.17), marco);
        fAlt += marco * 0.03 - vid * 0.12;
        fMetal = marco * 0.8; fRough = mix(fRough, 0.35, marco);
        vec3 cv; float rv = 0.05;
        if (persiana > 0.5) {
          // cortina metálica ondulada con grafitis
          float ond = fract(v * 9.0);
          cv = vec3(0.47, 0.48, 0.49) * (0.8 + 0.2 * smoothstep(0.2, 0.8, ond));
          fAlt += vid * (0.12 + 0.01 * sin(ond * 6.283) * lodFino);
          float gr = vn3(vec3(u * 2.2, v * 2.2, seed + cid));
          float gr2 = vn3(vec3(u * 7.0, v * 4.0, seed + cid * 3.0));
          float trazo = 1.0 - smoothstep(0.0, 0.035, abs(gr * 0.7 + gr2 * 0.3 - 0.6));
          float relleno = smoothstep(0.62, 0.64, gr * 0.7 + gr2 * 0.3) * step(0.6, h13(vec3(cid, 11.0, seed)));
          float tag = max(trazo, relleno * 0.85) * step(0.45, v) * step(v, 2.4) * step(0.45, h13(vec3(cid, 9.0, seed)));
          vec3 tc = mix(vec3(0.85, 0.15, 0.25), vec3(0.15, 0.35, 0.85), step(0.5, h13(vec3(cid, 10.0, seed))));
          tc = mix(tc, vec3(0.92, 0.9, 0.85), step(0.75, h13(vec3(cid, 12.0, seed))));
          tc = mix(tc, vec3(0.05), trazo * step(0.5, relleno + 0.5 * step(0.6, h13(vec3(cid, 11.0, seed)))));
          cv = mix(cv, tc, tag);
          cv *= 1.0 - 0.3 * smoothstep(0.5, 0.9, vn3(vec3(u * 3.0, v * 0.5, seed)));
          rv = 0.55;
          fMetal = mix(fMetal, 0.6, vid);
        } else {
          // vidriera con el local adentro
          vec3 V = normalize(vPosW - cameraPosition);
          vec3 d = vec3(dot(V, T), V.y, dot(V, Nw));
          float et;
          vec3 inte = interior(vec3(cu * lw, v - 0.25, 0.0), d, vec3(lw, 3.3, 6.5), cid + seed * 13.0, 1.0, lit, et);
          vec3 luz = mix(vec3(0.08), vec3(0.62, 0.58, 0.5), lit);
          cv = vec3(0.015);
          fEmis = inte * luz * vid + et * lit * vec3(0.35) * vid;
        }
        col = mix(col, cv, vid);
        fRough = mix(fRough, rv, vid);
        if (persiana < 0.5) fMetal = mix(fMetal, 0.0, vid);
      } else {
        // ---------------------------------------------------------------- pisos con ventanas
        float vv = v - base;
        float nPis = floor((H - 0.85 - base) / fH + 0.05);
        if (vv > 0.0 && floor(vv / fH) < nPis) {
          float colW = 3.2, ww = 0.48, wy0 = 0.26, wy1 = 0.82;
          if (sid > 0.5 && sid < 1.5) { colW = 1.55; ww = 0.92; wy0 = 0.0; wy1 = 1.0; }
          else if (sid > 1.5 && sid < 2.5) { colW = 3.6; ww = 0.62; wy0 = 0.06; wy1 = 0.84; }
          else if (sid > 2.5 && sid < 3.5) { colW = 2.4; ww = 0.4; wy0 = 0.18; wy1 = 0.88; }
          else if (sid > 3.5 && sid < 4.5) { colW = 4.4; ww = 0.8; wy0 = 0.3; wy1 = 0.8; }
          else if (sid > 5.5 && sid < 6.5) { colW = 3.0; ww = 0.4; wy0 = 0.12; wy1 = 0.84; fH = 4.6; }
          float nCol = floor(Lm / colW + 0.35);
          if (nCol >= 1.0) {
            colW = Lm / nCol;
            float fl = floor(vv / fH), fv = fract(vv / fH);
            float su = u / colW; float cu = fract(su); float cid = floor(su);
            float aw = du / colW * 1.2, av = dv / fH * 1.2;
            float lod = clamp(1.6 - max(du / colW, dv / fH) * 9.0, 0.0, 1.0);
            // ancho de ventana en metros (no más de 1,9 m salvo vidrio)
            float wwM = sid > 0.5 && sid < 1.5 ? ww * colW : min(ww * colW, 1.9);
            float x0 = 0.5 - wwM / colW * 0.5, x1 = 0.5 + wwM / colW * 0.5;
            // balcón francés (balconera con baranda de hierro) en edificios de revoque
            bool revoqW = sid < 0.5 || (sid > 2.5 && sid < 3.5);
            float balc = (revoqW && v > gH + 0.5 && h13(vec3(cid, fl, seed + 12.0)) < 0.4) ? 1.0 : 0.0;
            if (balc > 0.5) wy0 = 0.04;
            float ven = caja(vec2(cu, fv), vec2(x0, wy0), vec2(x1, wy1), vec2(aw, av));
            float h = h13(vec3(cid, fl, seed));
            float xm = cu * colW, ym = fv * fH; // metros dentro de la celda
            float X0 = x0 * colW, X1 = x1 * colW, Y0 = wy0 * fH, Y1 = wy1 * fH;
            if (sid > 1.5 && sid < 2.5) {
              // losa del balcón y baranda
              float losa = 1.0 - smoothstep(0.2, 0.22, fv * fH);
              col = mix(col, vec3(0.8, 0.79, 0.76) * (0.9 + 0.1 * nMed), losa);
              fAlt += losa * 0.25;
              float sombraLosa = (1.0 - smoothstep(0.0, 0.25 * max(corr.y, 0.0) * 1.2 + 0.02, fH - ym)) * alSol;
              col *= 1.0 - 0.5 * sombraLosa;
            }
            if (sid > 3.5 && sid < 4.5) {
              float para = smoothstep(0.84 - av, 0.84 + av, fv);
              col = mix(col, col * 0.75, para);
              fAlt += para * 0.3;
            }
            if (sid > 5.5 && sid < 6.5) {
              // pilastras
              float pil = 1.0 - smoothstep(0.28, 0.3, min(xm, colW - xm));
              col = mix(col, pared * 1.1, pil);
              fAlt += pil * 0.08;
            }
            // alféizar y sombra del vano
            float alf = caja(vec2(xm, ym), vec2(X0 - 0.07, Y0 - 0.07), vec2(X1 + 0.07, Y0), vec2(du, dv) * 1.2) * step(0.5, lod) * (sid > 0.5 && sid < 2.5 ? 0.0 : 1.0);
            col = mix(col, pared * 1.15 + 0.04, alf);
            fAlt += alf * 0.05;
            // chorreadura bajo el alféizar
            float chorreo = step(X0, xm) * step(xm, X1) * step(ym, Y0) * (1.0 - smoothstep(0.0, 1.6, Y0 - ym)) * vn3(vec3(xm * 6.0, 0.0, cid + fl * 7.0 + seed));
            col *= 1.0 - 0.3 * chorreo * (sid > 0.5 && sid < 1.5 ? 0.0 : 1.0);
            // split de aire acondicionado
            float tieneAC = step(h13(vec3(cid, fl, seed + 9.0)), 0.3) * (sid > 0.5 && sid < 1.5 ? 0.0 : 1.0) * step(0.62, Y0);
            if (tieneAC > 0.5) {
              float ax0 = X1 - 0.85, ax1 = X1 - 0.05, ay0 = max(0.08, Y0 - 0.66), ay1 = Y0 - 0.1;
              float ac = caja(vec2(xm, ym), vec2(ax0, ay0), vec2(ax1, ay1), vec2(du, dv));
              vec2 rel = (vec2(xm, ym) - vec2(ax0, ay0)) / vec2(ax1 - ax0, ay1 - ay0);
              vec3 acc = vec3(0.82, 0.83, 0.82) * (0.92 + 0.08 * nMed);
              float ven2 = 1.0 - smoothstep(0.3, 0.33, length((rel - vec2(0.38, 0.5)) * vec2(ax1 - ax0, ay1 - ay0)));
              acc = mix(acc, vec3(0.2, 0.2, 0.21) * (0.7 + 0.3 * step(0.5, fract(rel.y * 14.0))), ven2 * lod);
              // sombra proyectada del equipo sobre el muro
              vec2 ps = vec2(xm, ym) + corr * 0.32;
              float sombraAC = caja(ps, vec2(ax0, ay0), vec2(ax1, ay1), vec2(0.02)) * (1.0 - ac) * alSol;
              col = mix(col * (1.0 - 0.5 * sombraAC), acc, ac);
              fAlt += ac * 0.3;
              fRough = mix(fRough, 0.5, ac);
              // gotera
              float got = step(abs(xm - (ax0 + 0.1)), 0.04) * step(ym, ay0) * (1.0 - smoothstep(0.0, 2.5, ay0 - ym));
              col *= 1.0 - 0.25 * got;
            }
            // sombra del vano (ventana hundida 15 cm)
            vec2 pv = vec2(xm, ym) + corr * 0.15;
            float enVano = caja(pv, vec2(X0, Y0), vec2(X1, Y1), vec2(0.01));
            float sombraVano = (1.0 - enVano) * alSol;
            if (ven > 0.001 && lod < 0.01) {
              // ventana lejana (menos de un par de píxeles por vano): solo el promedio de vidrio y pared,
              // sin el interior con paralaje, que es lo más caro del shader
              col = mix(pared, vec3(0.08, 0.09, 0.1), ww * (wy1 - wy0) * 0.8);
              fEmis = vec3(0.0);
            } else if (ven > 0.001) {
              vec3 V = normalize(vPosW - cameraPosition);
              vec3 d = vec3(dot(V, T), V.y, dot(V, Nw));
              float lit = step(0.78, h);
              float tipoI = (sid > 0.5 && sid < 1.5) || (sid > 3.5 && sid < 4.5) ? 2.0 : 0.0;
              float et;
              vec3 inte = interior(vec3(xm - X0, ym - Y0, 0.0), d, vec3(X1 - X0, max(Y1 - Y0, 2.4), 4.0 + 2.0 * h13(vec3(cid, fl, seed + 5.0))), cid * 7.0 + fl * 31.0 + seed * 3.0, tipoI, lit, et);
              vec3 luz = mix(vec3(0.07, 0.07, 0.075), vec3(0.85, 0.62, 0.38) * (0.6 + 0.5 * h13(vec3(cid, fl, seed + 2.0))), lit);
              if (tipoI > 1.5) luz = mix(vec3(0.08), vec3(0.55, 0.57, 0.6), step(0.55, h));
              vec3 emI = inte * luz + et * (tipoI > 1.5 ? step(0.55, h) * 0.25 : lit * 0.25) * vec3(1.0, 0.9, 0.75);
              // persiana de enrollar (baja un porcentaje) y cortinas
              float baja = h13(vec3(cid, fl, seed + 4.0));
              baja = tipoI > 1.5 ? 0.0 : (baja < 0.4 ? 0.0 : baja < 0.88 ? (baja - 0.4) * 1.3 : 1.0);
              float yRel = (ym - Y0) / max(Y1 - Y0, 0.01);
              float pers = step(1.0 - baja, yRel);
              vec3 pcol = mix(vec3(0.62, 0.6, 0.55), vec3(0.42, 0.42, 0.41), step(0.5, h13(vec3(seed, 4.0, 4.0))));
              pcol = mix(pcol, vec3(0.45, 0.33, 0.24), step(0.8, h13(vec3(seed, 5.0, 4.0))));
              pcol *= 0.85 + 0.15 * step(0.45, fract(ym * 20.0)) * lod + 0.0 * lod;
              float cort = step(0.55, h13(vec3(cid, fl, seed + 6.0))) * (tipoI > 1.5 ? 0.0 : 1.0);
              float cMask = cort * max(1.0 - smoothstep(0.25, 0.3, (xm - X0) / (X1 - X0)), smoothstep(0.7, 0.75, (xm - X0) / (X1 - X0)));
              vec3 ccol = mix(vec3(0.85, 0.8, 0.7), vec3(0.6, 0.35, 0.3), step(0.7, h13(vec3(cid, fl, seed + 8.0))));
              emI = mix(emI, ccol * (0.12 + lit * 0.9) * (0.85 + 0.15 * sin(xm * 40.0)), cMask * 0.9);
              // marco de aluminio
              float fx = min(xm - X0, X1 - xm), fy = min(ym - Y0, Y1 - ym);
              float mw = sid > 0.5 && sid < 1.5 ? 0.04 : 0.055;
              float marco = (1.0 - smoothstep(mw - 0.01, mw, min(fx, fy)));
              // travesaño / hoja central
              marco = max(marco, (1.0 - smoothstep(0.02, 0.03, abs(xm - (X0 + X1) * 0.5))) * step(0.9, X1 - X0));
              if (tipoI > 1.5) marco = max(marco, 1.0 - smoothstep(0.03, 0.045, abs(ym - Y0 - 0.95)));
              marco *= lod;
              vec3 mcol = mix(vec3(0.12, 0.11, 0.1), vec3(0.8, 0.8, 0.78), step(0.55, h13(vec3(seed, 2.0, 9.0))));
              vec3 vidrio = sid > 0.5 && sid < 1.5 ? diffuseColor.rgb * 0.25 : vec3(0.012);
              vec3 c2 = mix(vidrio, pcol, pers);
              c2 = mix(c2, mcol, marco);
              c2 *= 1.0 - 0.55 * sombraVano * (1.0 - marco) * pers;
              // a la distancia: promedio de vidrio y pared
              vec3 prom = mix(pared, vec3(0.08, 0.09, 0.1), ww * (wy1 - wy0) * 0.8);
              float k = ven * lod;
              col = mix(mix(prom, col, lod), c2, k);
              float vidReal = (1.0 - pers) * (1.0 - marco);
              fRough = mix(fRough, mix(mix(0.5, 0.04, vidReal), 0.35, marco), k);
              fMetal = mix(fMetal, (sid > 0.5 && sid < 1.5 ? 0.75 : 0.0) * vidReal + marco * 0.7, k);
              fEmis = emI * vidReal * k * (sid > 0.5 && sid < 1.5 ? 0.45 : 1.0);
              fAlt -= k * 0.15 * (1.0 - marco);
            }
            float rej = 0.0;
            if (balc > 0.5) {
              float lb = caja(vec2(xm, ym), vec2(X0 - 0.25, 0.0), vec2(X1 + 0.25, 0.13), vec2(du, dv) * 1.2);
              float zona = step(X0 - 0.22, xm) * step(xm, X1 + 0.22) * step(0.13, ym) * step(ym, 1.06);
              float barrote = 1.0 - smoothstep(0.012, 0.022, abs(fract(xm / 0.11) - 0.5) * 0.11);
              float pasam = 1.0 - smoothstep(0.02, 0.032, abs(ym - 1.03));
              float inf = 1.0 - smoothstep(0.012, 0.02, abs(ym - 0.22));
              rej = zona * max(max(barrote * lod, pasam), inf);
              col = mix(col, pared * 1.1, lb);
              fAlt += lb * 0.2;
            } else if (base < 1.0 && fl < 0.5) {
              // rejas en las ventanas bajas
              float zona = step(X0, xm) * step(xm, X1) * step(Y0, ym) * step(ym, Y1);
              float barrote = 1.0 - smoothstep(0.01, 0.018, abs(fract((xm - X0) / 0.12) - 0.5) * 0.12);
              float trav = 1.0 - smoothstep(0.012, 0.02, abs(fract((ym - Y0) / 0.6) - 0.5) * 0.6);
              rej = zona * max(barrote, trav) * lod;
            }
            if (rej > 0.0) {
              col = mix(col, vec3(0.05, 0.05, 0.055), rej);
              fRough = mix(fRough, 0.45, rej); fMetal = mix(fMetal, 0.6, rej);
              fEmis *= 1.0 - rej;
              fAlt += rej * 0.1;
            }
          }
        }
      }
    }
    diffuseColor.rgb = col;
  } else if (st > -1.5) {
    // techo: membrana asfáltica / hormigón con manchas
    float n = vn3(vPosW * 0.35);
    float n2 = vn3(vPosW * 2.0);
    diffuseColor.rgb *= 0.78 + 0.22 * n;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.56), smoothstep(0.6, 0.8, n2) * 0.3);
    fRough = 0.95;
    fAlt += n2 * 0.01;
  } else {
    diffuseColor.rgb *= 0.88 + 0.12 * vn3(vPosW * 1.3);
  }
}
`;
}
