import type { SnowSettings } from '../types'

export type Weather = Pick<SnowSettings, 'amount' | 'speed' | 'wind' | 'size' | 'settle' | 'height'>
type Flake = { x: number; y: number; depth: number; phase: number; pace: number }
export type Snow = { width: number; height: number; limit: number; pile: number[]; flakes: Flake[] }

// Flakes a cell at full amount.
const DENSITY = 0.05

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** `limit` is how high the settled snow can get. y runs down, from 0 at the top. */
export const createSnow = (width: number, height: number, limit: number, depth = 0): Snow => ({
  width,
  height,
  limit,
  pile: Array.from({ length: width }, (_, x) => depth * (1 + 0.25 * Math.sin(x / 5) + 0.15 * Math.sin(x / 2.3))),
  flakes: [],
})

const flake = (snow: Snow, y: number): Flake => ({
  x: Math.random() * snow.width,
  y,
  depth: Math.floor(Math.random() * 3),
  phase: Math.random() * 6.3,
  pace: 0.6 + Math.random() * 0.8,
})

const addSnow = (snow: Snow, x: number, amount: number) => {
  const at = clamp(Math.floor(x), 0, snow.width - 1)
  snow.pile[at] = clamp((snow.pile[at] ?? 0) + amount, 0, snow.limit)
}

function slump(snow: Snow) {
  const { pile } = snow
  for (let x = 1; x < pile.length; x++) {
    const step = (pile[x] ?? 0) - (pile[x - 1] ?? 0)
    if (Math.abs(step) > 1) {
      pile[x] = (pile[x] ?? 0) - step * 0.2
      pile[x - 1] = (pile[x - 1] ?? 0) + step * 0.2
    }
  }
}

/** Moves the snowfall on. */
export function stepSnow(snow: Snow, weather: Weather, seconds: number) {
  const wanted = Math.round((snow.width * snow.height * DENSITY * weather.amount) / 100)
  const isEmpty = snow.flakes.length === 0
  // The first flakes fill the sky; later ones come in from the top, a few a step.
  for (let i = isEmpty ? wanted : Math.min(wanted - snow.flakes.length, 4); i > 0; i--) {
    snow.flakes.push(flake(snow, isEmpty ? Math.random() * snow.height : -Math.random() * 2))
  }
  const pace = (0.4 + weather.speed / 60) * seconds
  const kept: Flake[] = []

  for (const one of snow.flakes) {
    one.phase += seconds * (0.7 + one.pace)
    one.y += (1.6 + one.depth * 1.3) * one.pace * pace
    one.x += ((weather.wind / 100) * (4 + one.depth * 3) + Math.sin(one.phase) * 1.4) * pace
    one.x = ((one.x % snow.width) + snow.width) % snow.width
    const height = snow.pile[Math.floor(one.x)] ?? 0
    if (one.y < snow.height - height) {
      kept.push(one)
      continue
    }
    if (weather.settle) addSnow(snow, one.x, 0.12 * (1 - height / snow.limit))
    if (snow.flakes.length <= wanted) kept.push(flake(snow, 0))
  }
  snow.flakes = kept
  if (!weather.settle) snow.pile = snow.pile.map(height => (height < 0.05 ? 0 : height * (1 - 0.5 * seconds)))
  slump(snow)
}
