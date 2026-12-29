import { clamp } from './sim'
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
  /** Seconds in which it finds no hold on another ball, after a knock. */
  loose: number
}

/** The snow on the prompt box, in points: x from the box's left edge, y up from its top. */
export type Drift = {
  deep: number[]
  hills: number
  balls: Ball[]
  held: Ball | null
  hand: { x: number; y: number }
  /** How high in the snow a new ball was started. It rolls until the hand is well above that. */
  from: number
  /** Above this the app cuts everything off, so no ball gets there. */
  roof: number
  vx: number
  vy: number
}

const COLUMNS = 256
const LOWEST = 9
// Steeper than this, in points up for each point across, the snow slides.
const STEEPEST = 0.8
const SCRAPED = 1.2
const NEW_BALL = 4
const LARGEST = 34
const MOST_BALLS = 8
// How far past its middle a rolling ball clears the snow, in radii.
const REACH = 0.55
const TOP_SPEED = 1700
const CRUMB = 6
// A push slower than this moves a snowman along, a faster one knocks it over.
const KNOCK = 120
const BOUNCE = 1.3

/**
 * How deep the snow gets at a place, for a `height` from 0 to 100. At 50 the highest hills grow to some 65 points.
 * The hills wander with time, so it never ends up level.
 */
const limitAt = (x: number, hills: number, height: number) => {
  const wave = Math.sin(x / 83 + hills) + 0.7 * Math.sin(x / 37 - hills * 1.7) + 0.8 * Math.sin(x / 190 + hills * 0.6)
  return LOWEST + (6 + height) * 1.8 * (0.5 + wave / 5) ** 1.6
}

export const createDrift = (wide: number, share: number, height: number, hills = Math.random() * 1000): Drift => ({
  deep: Array.from({ length: COLUMNS }, (_, i) => limitAt(((i + 0.5) / COLUMNS) * wide, hills, height) * share),
  hills,
  balls: [],
  held: null,
  hand: { x: 0, y: 0 },
  from: 0,
  roof: Infinity,
  vx: 0,
  vy: 0,
})

/** Whether the lower ball is large enough for the upper one to stand on. */
const canHold = (lower: Ball, upper: Ball) => lower.r > upper.r * 0.75
const isCarrying = ({ balls }: Drift, ball: Ball) => balls.some(other => other.on === ball)
export const isResting = ({ balls, held }: Drift) => !held && balls.every(ball => ball.on !== null && ball.vx === 0 && ball.r >= CRUMB)

/** Takes hold of the ball under the hand, or starts one from the snow there. */
export function grab(drift: Drift, x: number, y: number, wide: number) {
  const { balls, deep } = drift
  drift.from = 0
  let ball = balls.findLast(one => Math.hypot(x - one.x, y - one.y) < one.r + 5)
  if (!ball) {
    const lying = deep[Math.floor((x / wide) * COLUMNS)] ?? 0
    if (lying < 2.5 || y < -8 || y > lying + 8) return
    if (balls.length >= MOST_BALLS) {
      const [smallest] = balls.filter(one => one.on === 'box' && !isCarrying(drift, one)).sort((a, b) => a.r - b.r)
      if (!smallest) return
      balls.splice(balls.indexOf(smallest), 1)
    }
    ball = { x, y, vx: 0, vy: 0, r: NEW_BALL, spin: 0, on: null, loose: 0 }
    balls.push(ball)
    drift.from = y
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
    balls.push({ x: held.x - r, y: held.y + r * 2, vx: held.vx * 0.85 + 50, vy: held.vy * 0.85 + 70, r, spin: 0, on: null, loose: 0 })
  }
}

function carry(drift: Drift, ball: Ball, wide: number, dt: number) {
  const { deep, hand } = drift
  const from = ball.x
  const y = Math.min(hand.y, drift.roof - ball.r)
  drift.vx += ((hand.x - from) / dt - drift.vx) * 0.4
  drift.vy += ((y - ball.y) / dt - drift.vy) * 0.4
  ball.x = hand.x
  ball.y = y
  // The ball clears the snow under itself, so what lies around it tells how high the snow is here.
  const lying = Math.max(...deep.filter((_, i) => Math.abs(((i + 0.5) / COLUMNS) * wide - ball.x) < ball.r + 12))
  // Over a ball that can carry it, it is about to be set down there, however high the snow is.
  // It leaves the ground before it could touch even the largest ball at the foot of a snowman.
  const isOver = drift.balls.some(one => {
    const isFree = one !== ball && canHold(one, ball) && !isCarrying(drift, one)
    return isFree && Math.abs(one.x - ball.x) < ball.r + LARGEST && ball.y > one.y + one.r + 5
  })
  if (!isOver && ball.x > 0 && ball.x < wide && ball.y < Math.max(lying, drift.from, 15) + ball.r * 2) {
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
    ball.r = Math.min(Math.sqrt(ball.r ** 2 + taken / 26), LARGEST)
    ball.y = SCRAPED + ball.r
    // The hand may be lower than the middle of the ball, which is no speed.
    drift.vy = 0
  }
  ball.spin += (ball.x - from) / ball.r
}

function fall(drift: Drift, ball: Ball, wide: number, dt: number) {
  const before = ball.y - ball.r
  const wasOnBox = ball.on === 'box'
  ball.vy -= 1500 * dt
  ball.x += ball.vx * dt
  ball.y += ball.vy * dt
  if (ball.y > drift.roof - ball.r) {
    ball.y = drift.roof - ball.r
    ball.vy = Math.min(ball.vy, 0)
  }
  ball.spin += (ball.vx * dt) / ball.r
  ball.on = null
  ball.loose = Math.max(ball.loose - dt, 0)
  if (ball.x > -ball.r * 0.3 && ball.x < wide + ball.r * 0.3) {
    if (wasOnBox || (before >= SCRAPED - 3 && ball.y - ball.r <= SCRAPED)) {
      ball.on = 'box'
      ball.y = SCRAPED + ball.r
      ball.vx = Math.abs(ball.vx) < 4 ? 0 : ball.vx * Math.exp(-3 * dt)
      ball.vy = 0
    }
  }
  for (const under of ball.loose > 0 ? [] : drift.balls) {
    if (under === ball || under === drift.held || under.on === ball || !canHold(under, ball)) continue
    const seat = under.y + under.r * 0.72 + ball.r
    const isAbove = ball.y > under.y + under.r * 0.5 && ball.y <= seat + 1 && ball.vy <= 0
    if (!isAbove || Math.abs(ball.x - under.x) >= under.r * 0.8 || Math.abs(ball.vx) >= 260) continue
    ball.on = under
    ball.x += (under.x - ball.x) * 0.3
    ball.y = seat
    ball.vx = ball.vy = 0
  }
  // Crumbs melt.
  if (ball.on && ball.r < CRUMB) ball.r -= dt * 1.5
}

/** Snow slides down where it is too steep, over both ends too, and a ball presses it flat where it lies. */
function slide({ deep, balls }: Drift, wide: number, dt: number) {
  const step = wide / COLUMNS
  const most = STEEPEST * step
  for (let round = Math.ceil(dt / 0.016); round > 0; round--) {
    for (let i = 0; i <= COLUMNS; i++) {
      const drop = (deep[i - 1] ?? 0) - (deep[i] ?? 0)
      const moved = Math.sign(drop) * Math.max(Math.abs(drop) - most, 0) * 0.35
      if (i > 0) deep[i - 1] = (deep[i - 1] ?? 0) - moved
      if (i < COLUMNS) deep[i] = (deep[i] ?? 0) + moved
    }
  }
  for (const ball of balls) {
    if (ball.on !== 'box') continue
    const from = Math.max(Math.floor((ball.x - ball.r * 0.8) / step), 0)
    const to = Math.min(Math.ceil((ball.x + ball.r * 0.8) / step), COLUMNS)
    for (let i = from; i < to; i++) deep[i] = Math.min(deep[i] ?? 0, SCRAPED + ball.r * 0.35)
  }
}

/** Whatever stands on a ball that was knocked away loses its hold. */
function topple(balls: readonly Ball[], ball: Ball, vx: number) {
  for (const above of balls) {
    if (above.on !== ball) continue
    above.on = null
    above.loose = 0.6
    above.vx = vx
    above.vy = 80
    topple(balls, above, vx * 1.4)
  }
}

/** Two balls that touch push each other apart. The one in the hand gives no way. */
function collide(drift: Drift, a: Ball, b: Ball) {
  const { held } = drift
  const away = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const overlap = a.r + b.r - away
  if (overlap <= 0 || a.on === b || b.on === a || a.r < CRUMB || b.r < CRUMB) return
  const nx = (b.x - a.x) / away
  const ny = (b.y - a.y) / away
  const [high, low] = ny > 0 ? [b, a] : [a, b]
  // Coming down on a ball that can carry it, it is about to stand there.
  const canStand = low !== held && high.loose === 0 && canHold(low, high) && Math.abs(high.vx) < 260
  if (Math.abs(ny) > 0.6 && (high === held || canStand)) return

  const giveA = a === held ? 0 : 1 / a.r ** 2
  const giveB = b === held ? 0 : 1 / b.r ** 2
  const give = giveA + giveB
  const speedOf = (ball: Ball) => (ball === held ? drift : ball)
  const hit = (speedOf(a).vx - speedOf(b).vx) * nx + (speedOf(a).vy - speedOf(b).vy) * ny
  const shift = (ball: Ball, share: number, side: number) => {
    if (ball === held) return
    const push = side * (share / give)
    ball.x += nx * overlap * push
    if (ball.on === 'box') ball.spin += (nx * overlap * push) / ball.r
    else ball.y += ny * overlap * push
    if (hit <= 0) return
    ball.vx = clamp(ball.vx + nx * hit * BOUNCE * push, -TOP_SPEED, TOP_SPEED)
    if (ball.on !== 'box') ball.vy = clamp(ball.vy + ny * hit * BOUNCE * push, -TOP_SPEED, TOP_SPEED)
    if (hit < KNOCK) return
    if (ball.on !== 'box') {
      ball.on = null
      ball.loose = 0.6
    }
    topple(drift.balls, ball, nx * side * Math.min(hit * 0.3, 180))
  }
  shift(a, giveA, -1)
  shift(b, giveB, 1)
}

export function stepDrift(drift: Drift, weather: Weather, wide: number, dt: number) {
  const { deep, balls } = drift
  const old = [...deep]
  const even = 1 - Math.exp(-2 * dt)
  drift.hills += dt / 150
  const gain = 1.1 * (weather.amount / 100) * (0.4 + weather.speed / 100) * dt
  old.forEach((depth, i) => {
    const beside = ((old[i - 1] ?? depth) + (old[i + 1] ?? depth)) / 2
    const next = weather.settle
      ? depth + gain * (0.4 + 1.2 * Math.random()) * (1 - depth / limitAt(((i + 0.5) / COLUMNS) * wide, drift.hills, weather.height))
      : depth * Math.exp(-dt)
    deep[i] = Math.max(next + (beside - depth) * even, 0)
  })
  slide(drift, wide, dt)
  if (isResting(drift)) return
  for (const ball of balls) {
    if (ball === drift.held) carry(drift, ball, wide, dt)
    else fall(drift, ball, wide, dt)
  }
  // A few rounds, so that a push runs through a whole row of balls.
  for (let round = 0; round < 4; round++) {
    balls.forEach((a, i) => balls.slice(i + 1).forEach(b => collide(drift, a, b)))
  }
  drift.balls = balls.filter(ball => ball === drift.held || (ball.r > 1.5 && ball.y > -300))
}

export function clearDrift(drift: Drift) {
  drift.deep.fill(0)
  drift.balls = []
  drift.held = null
}
