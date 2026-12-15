// POST /api/partida {dif} → crea una sesión de partida y elige la esquina de largada
import { randomUUID } from 'node:crypto';
import { db, json, huella, limitar, leerJson, DIFS } from './_comun.js';
import { LARGADAS } from './_largadas.js';

export async function POST(req) {
  const r = db();
  if (!r) return json({ error: 'El ranking no está configurado.' }, 503);
  const body = await leerJson(req);
  const dif = body && body.dif;
  if (!DIFS.includes(dif)) return json({ error: 'Dificultad inválida.' }, 400);
  try {
    if (!(await limitar(r, `p:${huella(req)}`, 40, 600))) return json({ error: 'Demasiadas partidas seguidas. Esperá un rato.' }, 429);
    const id = randomUUID();
    const k = Math.floor(Math.random() * LARGADAS.length);
    await r.set(`partida:${id}`, JSON.stringify({ dif, k, t0: Date.now() }), { ex: 3600 });
    return json({ id, k });
  } catch (e) {
    console.error('partida', e);
    return json({ error: 'Error del servidor.' }, 500);
  }
}
