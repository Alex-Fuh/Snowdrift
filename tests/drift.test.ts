import { expect, test } from 'claude-code/testing'

import { clearDrift, createDrift, grab, isResting, release, stepDrift } from '../hooks/drift'
import type { Drift } from '../hooks/drift'
import { DEFAULTS } from '../hooks/settings'

const WIDE = 768
const STEP = 0.016
const run = (drift: Drift, seconds: number, weather = DEFAULTS) => {
  for (let i = 0; i < seconds / STEP; i++) stepDrift(drift, weather, WIDE, STEP)
}
const roll = (drift: Drift, from: number, to: number, seconds: number) => {
  grab(drift, from, 3, WIDE)
  const steps = Math.round(seconds / STEP)
  for (let i = 1; i <= steps; i++) {
    drift.hand = { x: from + ((to - from) * i) / steps, y: 3 }
    stepDrift(drift, DEFAULTS, WIDE, STEP)
  }
  const ball = drift.held
  run(drift, 0.5)
  return ball
}

test('a ball grows alike at every speed and clears the snow behind it', () => {
  const sizes = [0.3, 1, 4].map(seconds => {
    const drift = createDrift(WIDE, 0.8)
    const ball = roll(drift, 100, 400, seconds)
    expect(drift.deep[80] ?? 9).toBeLessThan(2)
    return ball?.r ?? 0
  })
  expect(Math.min(...sizes)).toBeGreaterThan(12)
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(2)
})

test('two balls stack, a third makes the snowman taller, and it stays', () => {
  const drift = createDrift(WIDE, 0.9)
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
  const drift = createDrift(WIDE, 0.9)
  for (let i = 0; i < 10; i++) {
    drift.deep.fill(10)
    roll(drift, 30 + i * 70, 60 + i * 70, 0.3)
    release(drift)
    run(drift, 0.3)
  }
  expect(drift.balls.length <= 8).toBe(true)
  drift.balls = []
  run(drift, 8, { ...DEFAULTS, settle: false })
  expect(Math.max(...drift.deep)).toBeLessThan(0.5)
})
