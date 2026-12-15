import { Redis } from '@upstash/redis';
import { createHash } from 'node:crypto';

export const DIFS = ['facil', 'normal', 'dificil'];

let cliente = null;
export function db() {
  if (cliente) return cliente;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  cliente = new Redis({ url, token });
  return cliente;
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// Identificador anónimo del cliente para limitar abusos (no se guarda la IP en claro)
export function huella(req) {
  const ip = (req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for') || 'anon').split(',')[0].trim();
  return createHash('sha256').update(`lcdz:${ip}`).digest('hex').slice(0, 24);
}

export async function limitar(r, clave, max, segundos) {
  const k = `rl:${clave}`;
  const n = await r.incr(k);
  if (n === 1) await r.expire(k, segundos);
  return n <= max;
}

export async function leerJson(req) {
  try {
    const texto = await req.text();
    if (texto.length > 2000) return null;
    return JSON.parse(texto);
  } catch {
    return null;
  }
}
