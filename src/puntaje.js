// Puntaje: velocidad para llegar al escudo + perseguidores convertidos. Compartido con el servidor.
export function calcularPuntaje(distancia, tiempo, convertidos) {
  const par = distancia / 4.4;
  return Math.round(2000 * Math.min(2, par / Math.max(1, tiempo))) + 60 * convertidos;
}
