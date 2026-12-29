import { expect, test } from 'claude-code/testing'

import { DEFAULTS } from '../hooks/settings'
import { createSnow, stepSnow } from '../hooks/sim'

const total = (pile: number[]) => pile.reduce((sum, height) => sum + height, 0)

test('snow piles up to its limit, and melts when it may not settle', () => {
  const snow = createSnow(40, 12, 3)
  for (let i = 0; i < 6000; i++) stepSnow(snow, { ...DEFAULTS, amount: 100, speed: 100 }, 0.1)
  const settled = total(snow.pile)
  expect(settled).toBeGreaterThan(40)
  expect(Math.max(...snow.pile) <= 3).toBe(true)
  for (let i = 0; i < 100; i++) stepSnow(snow, { ...DEFAULTS, settle: false }, 0.1)
  expect(total(snow.pile)).toBeLessThan(settled / 10)
})
