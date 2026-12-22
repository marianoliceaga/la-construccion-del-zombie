// Lotes del mapa que reemplazan los edificios emblemáticos armados a mano. Sin dependencias: lo usan
// el juego y las herramientas de Node que calculan el recorrido de cada largada.

// Manzana del Park Hyatt sobre calle Chile: lotes que ocupa el hotel y el del fondo (patio interno)
export const LOTES_HOTEL = [[-47.8, 55.4], [-47.8, 86.4], [-46.1, 94.1]];
export const LOTE_FONDO = [-58.65, 57.7];

// Lotes que ocupa el Banco Nación en Necochea y 9 de Julio
export const LOTES_BANCO = [[475.6, 287.1], [491.8, 301.2], [505.1, 302.9], [510.6, 333.8]];

// Clase de un lote del mapa que arma un edificio emblemático: 'hotel', 'banco', 'fondo' o null
export function claseLoteEmblematico(pts) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  if (LOTES_HOTEL.some(([x, y]) => Math.hypot(cx - x, cy - y) < 1.5)) return 'hotel';
  if (LOTES_BANCO.some(([x, y]) => Math.hypot(cx - x, cy - y) < 1.5)) return 'banco';
  if (Math.hypot(cx - LOTE_FONDO[0], cy - LOTE_FONDO[1]) < 1.5) return 'fondo';
  return null;
}
