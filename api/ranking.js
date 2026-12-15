// GET /api/ranking?dif=normal → top 20
// POST /api/ranking {id, apodo, tiempo, convertidos} → registra el puntaje de una partida ganada
import { db, json, huella, limitar, leerJson, DIFS } from './_comun.js';
import { LARGADAS } from './_largadas.js';
import { calcularPuntaje } from '../src/puntaje.js';

const MAX_GUARDADOS = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const parsear = (v) => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
};

function limpiarApodo(s) {
  if (typeof s !== 'string') return '';
  const sinControl = s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, '');
  return Array.from(sinControl.replace(/\s+/g, ' ').trim()).slice(0, 16).join('').trim();
}

export async function GET(req) {
  const r = db();
  if (!r) return json({ error: 'El ranking no está configurado.' }, 503);
  const dif = new URL(req.url).searchParams.get('dif');
  if (!DIFS.includes(dif)) return json({ error: 'Dificultad inválida.' }, 400);
  try {
    const crudo = await r.zrange(`rk:${dif}`, 0, 19, { rev: true });
    const top = crudo.map(parsear).filter(Boolean).map((e) => ({
      apodo: String(e.apodo), puntaje: e.puntaje, tiempo: e.tiempo, convertidos: e.convertidos,
    }));
    return json({ dif, top });
  } catch (e) {
    console.error('ranking GET', e);
    return json({ error: 'Error del servidor.' }, 500);
  }
}

export async function POST(req) {
  const r = db();
  if (!r) return json({ error: 'El ranking no está configurado.' }, 503);
  const b = await leerJson(req);
  if (!b || typeof b.id !== 'string' || !UUID.test(b.id)) return json({ error: 'Partida inválida.' }, 400);
  const apodo = limpiarApodo(b.apodo);
  if (!apodo) return json({ error: 'Poné un apodo.' }, 400);
  const tiempo = Number(b.tiempo), convertidos = Number(b.convertidos);
  if (!Number.isFinite(tiempo) || !Number.isInteger(convertidos)) return json({ error: 'Datos inválidos.' }, 400);
  try {
    if (!(await limitar(r, `r:${huella(req)}`, 15, 600))) return json({ error: 'Demasiados envíos. Esperá un rato.' }, 429);
    const s = parsear(await r.getdel(`partida:${b.id}`));
    if (!s || !DIFS.includes(s.dif) || !(s.k >= 0 && s.k < LARGADAS.length)) return json({ error: 'La partida no existe o ya se usó.' }, 400);
    const distancia = LARGADAS[s.k];
    const transcurrido = (Date.now() - s.t0) / 1000;
    // controles de plausibilidad: nadie corre más rápido que el sprint, ni más tiempo del que pasó
    if (tiempo < (distancia * 0.75) / 8.0 || tiempo > transcurrido + 3 || tiempo > 3600) return json({ error: 'Ese tiempo no es posible.' }, 400);
    if (convertidos < 0 || convertidos > Math.min(400, tiempo * 2)) return json({ error: 'Datos inválidos.' }, 400);
    const puntaje = calcularPuntaje(distancia, tiempo, convertidos);
    const entrada = JSON.stringify({ id: b.id, apodo, puntaje, tiempo: Math.round(tiempo * 10) / 10, convertidos, fecha: Date.now() });
    const clave = `rk:${s.dif}`;
    await r.zadd(clave, { score: puntaje, member: entrada });
    await r.zremrangebyrank(clave, 0, -(MAX_GUARDADOS + 1));
    const pos = await r.zrevrank(clave, entrada);
    return json({ puntaje, posicion: pos === null || pos === undefined ? null : pos + 1, dif: s.dif });
  } catch (e) {
    console.error('ranking POST', e);
    return json({ error: 'Error del servidor.' }, 500);
  }
}
