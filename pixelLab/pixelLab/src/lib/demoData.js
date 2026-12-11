import { COLOR_BY_STENCIL } from '../data/palette'

export const DEMO_STENCIL = [
  '.......4........',
  '......444.......',
  '.....44444......',
  '....4444444.....',
  '...444444444....',
  '..44444444444...',
  '.4444444444444..',
  '4444444444444444',
  '.4444444444444..',
  '..44444444444...',
  '...444444444....',
  '....4444444.....',
  '.....44444......',
  '.....55555......',
  '....5555555.....',
  '...666666666....',
]

export function createDemoRound() {
  const now = Date.now()
  return {
    id: 'demo-round-1',
    theme: 'Un cohete para todos',
    zone_x: 120,
    zone_y: 112,
    size: 16,
    stencil: DEMO_STENCIL,
    status: 'active',
    score: null,
    critic: null,
    mvp: null,
    starts_at: new Date(now - 34000).toISOString(),
    ends_at: new Date(now + 146000).toISOString(),
  }
}

export function createDemoBoard(round = createDemoRound()) {
  const pixels = new Map()
  const stencil = normalizeStencil(round.stencil)

  stencil.forEach((row, y) => {
    Array.from(row).forEach((id, x) => {
      if (id === '.') return
      const seed = (x * 13 + y * 7) % 9
      if (seed < 3) {
        pixels.set(
          keyForPixel(round.zone_x + x, round.zone_y + y),
          COLOR_BY_STENCIL[id],
        )
      } else if (seed === 4) {
        pixels.set(keyForPixel(round.zone_x + x, round.zone_y + y), '#ffffff')
      }
    })
  })

  const accents = [
    [111, 118, '#487de7'],
    [145, 122, '#ff69b4'],
    [108, 132, '#00a86b'],
    [150, 134, '#ffa500'],
    [114, 145, '#70369d'],
    [146, 147, '#00ffff'],
    [121, 157, '#79c314'],
  ]
  accents.forEach(([x, y, color]) => pixels.set(keyForPixel(x, y), color))
  return pixels
}

export function normalizeStencil(stencil) {
  if (Array.isArray(stencil)) return stencil.map((row) => String(row))
  if (stencil && typeof stencil === 'object') {
    return Array.from({ length: 16 }, (_, index) => String(stencil[index] ?? '................'))
  }
  return Array.from({ length: 16 }, () => '................')
}

export function keyForPixel(x, y) {
  return String(y * 256 + x)
}

export function pixelName(userId) {
  return 'Pintor-' + String(userId ?? 'demo').slice(0, 4).toLowerCase()
}

export const DEMO_LEADERBOARD = [
  { player: 'Pintor-7ac2', pixels: 28 },
  { player: 'Pintor-91f0', pixels: 21 },
  { player: 'Pintor-4db8', pixels: 16 },
  { player: 'Pintor-2a31', pixels: 12 },
  { player: 'Pintor-c0fe', pixels: 9 },
]

export const DEMO_FEED = [
  { id: 'feed-1', name: 'Pintor-7ac2', x: 132, y: 120, color: '#ffa500', time: 'ahora' },
  { id: 'feed-2', name: 'Pintor-91f0', x: 127, y: 125, color: '#e81416', time: 'hace 2 s' },
  { id: 'feed-3', name: 'Pintor-4db8', x: 139, y: 130, color: '#487de7', time: 'hace 5 s' },
  { id: 'feed-4', name: 'Pintor-2a31', x: 123, y: 138, color: '#faeb36', time: 'hace 8 s' },
  { id: 'feed-5', name: 'Pintor-c0fe', x: 141, y: 144, color: '#3ecf8e', time: 'hace 11 s' },
]
