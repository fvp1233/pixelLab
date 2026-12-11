export const PALETTE = [
  { id: '0', name: 'Negro', color: '#000000' },
  { id: '1', name: 'Blanco', color: '#ffffff' },
  { id: '2', name: 'Gris', color: '#7f7f7f' },
  { id: '3', name: 'Plata', color: '#c3c3c3' },
  { id: '4', name: 'Rojo', color: '#e81416' },
  { id: '5', name: 'Naranja', color: '#ffa500' },
  { id: '6', name: 'Amarillo', color: '#faeb36' },
  { id: '7', name: 'Lima', color: '#79c314' },
  { id: '8', name: 'Verde', color: '#00a86b' },
  { id: '9', name: 'Azul', color: '#487de7' },
  { id: 'a', name: 'Índigo', color: '#4b369d' },
  { id: 'b', name: 'Violeta', color: '#70369d' },
  { id: 'c', name: 'Rosa', color: '#ff69b4' },
  { id: 'd', name: 'Café', color: '#8b4513' },
  { id: 'e', name: 'Cian', color: '#00ffff' },
  { id: 'f', name: 'Menta', color: '#3ecf8e' },
]

export const COLOR_BY_STENCIL = Object.fromEntries(
  PALETTE.map(({ id, color }) => [id, color]),
)

export const COLOR_BY_HEX = Object.fromEntries(
  PALETTE.map(({ color }) => [color.toLowerCase(), color]),
)

export function normalizePaletteColor(color) {
  if (typeof color !== 'string') return null
  return COLOR_BY_HEX[color.toLowerCase()] ?? null
}
