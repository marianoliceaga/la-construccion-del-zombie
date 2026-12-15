// Esquinas de largada: a 5-7 cuadras (por calle) del escudo. Compartido con el servidor.
export function candidatosLargada(mapa) {
  const [x0, y0, x1, y1] = mapa.play;
  return mapa.inters.filter((it) => it.d >= 640 && it.d <= 960 && it.x > x0 + 45 && it.x < x1 - 45 && it.y > y0 + 45 && it.y < y1 - 45 && it.n.length >= 2);
}
