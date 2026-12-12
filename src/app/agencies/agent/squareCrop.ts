export function squareCropBounds(width: number, height: number, zoom: number, x: number, y: number) {
  if (![width, height, zoom, x, y].every(Number.isFinite) || width <= 0 || height <= 0 || zoom < 1) throw new Error('Imagen o recorte no válido.');
  const size = Math.min(width, height) / zoom;
  return { left: (width - size) * Math.max(0, Math.min(1, x)), top: (height - size) * Math.max(0, Math.min(1, y)), size };
}
