import type { Weather } from './sim'

export type Ball = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  spin: number
  /** What it lies on: the box, another ball, or nothing while it is held or falls. */
  on: 'box' | Ball | null
}

/** The snow on the prompt box, in points: x from the box's left edge, y up from its top. */
export type Drift = { deep: number[]; balls: Ball[]; held: Ball | null; hand: { x: number; y: number }; vx: number; vy: number }

const COLUMNS = 256
const DEPTH = 15
const SCRAPED = 1.2
const NEW_BALL = 4
const LARGEST = 34
const MOST_BALLS = 8
// How far past its middle a rolling ball clears the snow, in radii.
const REACH = 0.55
const TOP_SPEED = 1700

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)
const limitAt = (x: number) => DEPTH * (1 + 0.13 * Math.sin(x / 47) + 0.09 * Math.sin(x / 19 + 2))

export const createDrift = (wide: number, share: number): Drift => ({
  deep: Array.from({ length: COLUMNS }, (_, i) => limitAt(((i + 0.5) / COLUMNS) * wide) * share),
  balls: [],
  held: null,
  hand: { x: 0, y: 0 },
  vx: 0,
  vy: 0,
})

const isCarrying = ({ balls }: Drift, ball: Ball) => balls.some(other => other.on === ball)
export const isResting = ({ balls, held }: Drift) => !held && balls.every(ball => ball.on !== null && ball.r >= 6)

/** Takes hold of the ball under the hand, or starts one from the snow there. */
export function grab(drift: Drift, x: number, y: number, wide: number) {
  const { balls, deep } = drift
  let ball = balls.findLast(one => Math.hypot(x - one.x, y - one.y) < one.r + 5)
  if (!ball) {
    const lying = deep[Math.floor((x / wide) * COLUMNS)] ?? 0
    if (lying < 2.5 || y < -8 || y > lying + 8) return
    if (balls.length >= MOST_BALLS) {
      const [smallest] = balls.filter(one => one.on === 'box' && !isCarrying(drift, one)).sort((a, b) => a.r - b.r)
      if (!smallest) return
      balls.splice(balls.indexOf(smallest), 1)
    }
    ball = { x, y, vx: 0, vy: 0, r: NEW_BALL, spin: 0, on: null }
    balls.push(ball)
  }
  ball.on = null
  drift.held = ball
  drift.hand = { x, y }
  drift.vx = drift.vy = 0
}

export function release(drift: Drift) {
  const { held, balls, vx, vy } = drift
  if (!held) return
  held.vx = clamp(vx, -TOP_SPEED, TOP_SPEED)
  held.vy = clamp(vy, -TOP_SPEED, TOP_SPEED)
  drift.held = null
  if (Math.hypot(vx, vy) > 350 && balls.length < MOST_BALLS) {
    const r = Math.max(2.5, held.r * 0.33)
    balls.push({ x: held.x - r, y: held.y + r * 2, vx: held.vx * 0.85 + 50, vy: held.vy * 0.85 + 70, r, spin: 0, on: null })
  }
}

function carry(drift: Drift, ball: Ball, wide: number, dt: number) {
  const { deep, hand } = drift
  const from = ball.x
  drift.vx += ((hand.x - from) / dt - drift.vx) * 0.4
  drift.vy += ((hand.y - ball.y) / dt - drift.vy) * 0.4
  ball.x = hand.x
  ball.y = hand.y
  if (ball.x > 0 && ball.x < wide && ball.y < DEPTH + ball.r * 2) {
    // Rolling: the ball grows by exactly the snow it clears, and sits on the cleared box.
    const low = Math.min(from, ball.x) - REACH * ball.r
    const high = Math.max(from, ball.x) + REACH * ball.r
    let taken = 0
    deep.forEach((depth, i) => {
      const at = ((i + 0.5) / COLUMNS) * wide
      if (at < low || at > high || depth <= SCRAPED) return
      taken += (depth - SCRAPED) * (wide / COLUMNS)
      deep[i] = SCRAPED
    })
    ball.r = Math.min(Math.sqrt(ball.r ** 2 + taken / 10), LARGEST)
    ball.y = SCRAPED + ball.r
  }
  ball.spin += (ball.x - from) / ball.r
}

function fall(drift: Drift, ball: Ball, wide: number, dt: number) {
  const before = ball.y - ball.r
  const wasOnBox = ball.on === 'box'
  ball.vy -= 1500 * dt
  ball.x += ball.vx * dt
  ball.y += ball.vy * dt
  ball.spin += (ball.vx * dt) / ball.r
  ball.on = null
  if (ball.x > -ball.r * 0.3 && ball.x < wide + ball.r * 0.3) {
    if (wasOnBox || (before >= SCRAPED - 3 && ball.y - ball.r <= SCRAPED)) {
      ball.on = 'box'
      ball.y = SCRAPED + ball.r
      ball.vx *= Math.exp(-5 * dt)
      ball.vy = 0
    }
  }
  for (const under of drift.balls) {
    if (under === ball || under === drift.held || under.on === ball || under.r <= ball.r * 0.75) continue
    const seat = under.y + under.r * 0.72 + ball.r
    const isAbove = ball.y > under.y + under.r * 0.5 && ball.y <= seat + 1 && ball.vy <= 0
    if (!isAbove || Math.abs(ball.x - under.x) >= under.r * 0.8 || Math.abs(ball.vx) >= 260) continue
    ball.on = under
    ball.x += (under.x - ball.x) * 0.3
    ball.y = seat
    ball.vx = ball.vy = 0
  }
  // Crumbs melt.
  if (ball.on && ball.r < 6) ball.r -= dt * 1.5
}

export function stepDrift(drift: Drift, weather: Weather, wide: number, dt: number) {
  const { deep, balls } = drift
  const old = [...deep]
  const even = 1 - Math.exp(-2 * dt)
  const gain = 0.55 * (weather.amount / 100) * (0.4 + weather.speed / 100) * dt
  old.forEach((depth, i) => {
    const beside = ((old[i - 1] ?? depth) + (old[i + 1] ?? depth)) / 2
    const next = weather.settle
      ? depth + gain * (0.4 + 1.2 * Math.random()) * (1 - depth / limitAt(((i + 0.5) / COLUMNS) * wide))
      : depth * Math.exp(-dt)
    deep[i] = Math.max(next + (beside - depth) * even, 0)
  })
  if (isResting(drift)) return
  for (const ball of balls) {
    if (ball === drift.held) carry(drift, ball, wide, dt)
    else fall(drift, ball, wide, dt)
  }
  drift.balls = balls.filter(ball => ball === drift.held || (ball.r > 1.5 && ball.y > -300))
}

export function clearDrift(drift: Drift) {
  drift.deep.fill(0)
  drift.balls = []
  drift.held = null
}
