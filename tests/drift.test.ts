import { expect, test } from 'claude-code/testing'

import { clearDrift, createDrift, grab, isResting, release, stepDrift } from '../hooks/drift'
import type { Ball, Drift } from '../hooks/drift'
import { DEFAULTS } from '../hooks/settings'

const WIDE = 768
const STEP = 0.016
const run = (drift: Drift, seconds: number, weather = DEFAULTS) => {
  for (let i = 0; i < seconds / STEP; i++) stepDrift(drift, weather, WIDE, STEP)
}
/** Moves the hand there in a straight line. */
const drag = (drift: Drift, x: number, y: number, seconds: number, check?: () => void) => {
  const from = drift.hand
  const steps = Math.round(seconds / STEP)
  for (let i = 1; i <= steps; i++) {
    drift.hand = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps }
    stepDrift(drift, DEFAULTS, WIDE, STEP)
    check?.()
  }
}
const roll = (drift: Drift, from: number, to: number, seconds: number) => {
  grab(drift, from, 3, WIDE)
  drag(drift, to, 3, seconds)
  const ball = drift.held
  run(drift, 0.5)
  return ball
}
const ballAt = (x: number, r: number, under?: Ball): Ball =>
  ({ x, y: under ? under.y + under.r * 0.72 + r : r + 1.2, vx: 0, vy: 0, r, spin: 0, on: under ?? 'box', loose: 0 })

test('a ball grows alike at every speed and clears the snow behind it', () => {
  const sizes = [0.3, 1, 4].map(seconds => {
    const drift = createDrift(WIDE, 0.8, 50, 5)
    const ball = roll(drift, 100, 400, seconds)
    expect(drift.deep[80] ?? 9).toBeLessThan(4)
    return ball?.r ?? 0
  })
  expect(Math.min(...sizes)).toBeGreaterThan(12)
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(2)
})

test('two balls stack, a third makes the snowman taller, and it stays', () => {
  const drift = createDrift(WIDE, 0.9, 50)
  const low = roll(drift, 60, 400, 1)
  release(drift)
  run(drift, 1)
  const high = roll(drift, 740, 520, 1)
  if (!low || !high) throw new Error('no ball was rolled')
  drift.hand = { x: low.x + 2, y: low.y + low.r + high.r + 20 }
  run(drift, 1)
  release(drift)
  run(drift, 2)
  expect(high.on).toBe(low)
  expect(isResting(drift)).toBe(true)
  for (let i = 0; i < 20; i++) stepDrift(drift, DEFAULTS, WIDE, 0.48)
  expect(high.on).toBe(low)
  clearDrift(drift)
  expect(drift.balls).toHaveLength(0)
})

test('the smallest loose ball makes room when all are taken, and snow melts when it may not settle', () => {
  const drift = createDrift(WIDE, 0.9, 50)
  for (let i = 0; i < 10; i++) {
    drift.deep.fill(10)
    expect(roll(drift, 30 + i * 70, 60 + i * 70, 0.3)).not.toBeNull()
    release(drift)
    run(drift, 0.3)
  }
  expect(drift.balls.length <= 8).toBe(true)
  drift.balls = []
  run(drift, 8, { ...DEFAULTS, settle: false })
  expect(Math.max(...drift.deep)).toBeLessThan(0.5)
})

const snowman = (r = 16) => {
  const drift = createDrift(WIDE, 0, 50)
  const low = ballAt(400, 18)
  const high = ballAt(400, 14, low)
  drift.balls.push(low, high, ballAt(250, r))
  run(drift, 0.5)
  grab(drift, 250, r, WIDE)
  return { drift, low, high }
}

test('a slow push moves a snowman along, a fast one knocks it over', () => {
  for (const r of [8, 16]) {
    const slow = snowman(r)
    drag(slow.drift, 450, 3, 4)
    expect(slow.high.on).toBe(slow.low)
    expect(slow.low.x).toBeGreaterThan(470)
  }

  const fast = snowman()
  drag(fast.drift, 420, 3, 0.3)
  release(fast.drift)
  run(fast.drift, 4)
  expect(fast.high.on).toBe('box')
  expect(isResting(fast.drift)).toBe(true)
})

test('pushed balls never lie in each other, a whole row of them included', () => {
  const drift = createDrift(WIDE, 0, 50)
  drift.balls.push(ballAt(200, 16), ballAt(300, 16), ballAt(340, 10), ballAt(380, 16))
  grab(drift, 200, 17, WIDE)
  drag(drift, 420, 3, 1)
  release(drift)
  run(drift, 3)
  expect(drift.balls).toHaveLength(4)
  drift.balls.forEach((a, i) => drift.balls.slice(i + 1).forEach(b => {
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 1)
  }))
})

test('the snow grows into high, uneven hills with no steep walls, and never ends up level', () => {
  const drift = createDrift(WIDE, 0, 50, 5)
  const tops: number[] = []
  for (const minutes of [5, 5, 5, 5]) {
    for (let i = 0; i < minutes * 125; i++) stepDrift(drift, DEFAULTS, WIDE, 0.48)
    tops.push(Math.max(...drift.deep))
    expect(Math.max(...drift.deep) - Math.min(...drift.deep.slice(40, -40))).toBeGreaterThan(8)
    drift.deep.slice(1).forEach((depth, i) => {
      expect(Math.abs(depth - (drift.deep[i] ?? 0))).toBeLessThan(4)
    })
  }
  // Some 65 points at the default height.
  expect(Math.max(...tops)).toBeGreaterThan(58)
  expect(Math.max(...tops)).toBeLessThan(85)
})

test('a ball dragged slowly along the top of a high hill keeps rolling', () => {
  const drift = createDrift(WIDE, 1, 100, 5)
  const top = drift.deep.indexOf(Math.max(...drift.deep.slice(40, 200)))
  const [x, y] = [(top + 0.5) * (WIDE / drift.deep.length), 45]
  grab(drift, x, y, WIDE)
  drag(drift, x + 60, y, 1, () => expect(drift.held?.y).toBeLessThan((drift.held?.r ?? 0) + 2))
})

test('a ball started high in the snow goes onto a ball or a snowman in the same drag', () => {
  for (const isSnowman of [false, true]) {
    const drift = createDrift(WIDE, 1, 60, 7)
    const low = ballAt(330, 22)
    const under = isSnowman ? ballAt(330, 18, low) : low
    drift.balls.push(...new Set([low, under]))
    run(drift, 1)
    const over = under.y + under.r + 10
    grab(drift, 520, 50, WIDE)
    const ball = drift.held
    drag(drift, 420, 50, 1)
    drag(drift, 420, over, 0.3)
    drag(drift, 330, over, 0.7)
    run(drift, 0.3)
    release(drift)
    run(drift, 2)
    expect(ball?.on).toBe(under)
    expect(under.on).toBe(isSnowman ? low : 'box')
    expect(Math.abs(low.x - 330)).toBeLessThan(1)
  }
})

test('a ball pushes small balls and snowmen away with the hand held higher too', () => {
  for (const isSmall of [true, false]) {
    const drift = createDrift(WIDE, 0, 50)
    const low = ballAt(400, isSmall ? 8 : 16)
    const high = ballAt(400, 12, low)
    const ball = ballAt(300, 14)
    drift.balls.push(low, ball, ...(isSmall ? [] : [high]))
    grab(drift, 300, 15, WIDE)
    drag(drift, 300, 35, 0.1)
    drag(drift, 460, 35, 4, () => expect(ball.y).toBeLessThan(ball.r + 3))
    expect(low.x).toBeGreaterThan(425)
    expect(isSmall || high.on === low).toBe(true)
  }
})

test('the height setting changes how high the hills get, also for snow that already lies', () => {
  const drift = createDrift(WIDE, 1, 100, 5)
  const highest = () => Math.max(...drift.deep)
  expect(highest()).toBeGreaterThan(70)
  for (let i = 0; i < 1000; i++) stepDrift(drift, { ...DEFAULTS, height: 0 }, WIDE, 0.48)
  expect(highest()).toBeLessThan(25)
})
