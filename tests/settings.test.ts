import { expect, test } from 'claude-code/testing'

import { DEFAULTS, PRESETS, RANGES, restore, run, SWITCHES } from '../hooks/settings'

test('presets, steps and switches change the settings', () => {
  for (const name of Object.keys(PRESETS)) {
    expect(run({ ...DEFAULTS, on: false }, name).settings).toMatchObject({ ...PRESETS[name], on: true })
  }
  expect(run(DEFAULTS, '').settings?.on).toBe(false)
  expect(run(DEFAULTS, 'more').settings?.amount).toBe(60)
  expect(run({ ...DEFAULTS, amount: 5 }, 'less').settings?.amount).toBe(0)
  for (const name of SWITCHES) expect(run(DEFAULTS, `${name} off`).settings?.[name]).toBe(false)
  for (const name of Object.keys(RANGES) as (keyof typeof RANGES)[]) {
    expect(run(DEFAULTS, `${name} 9999`).settings?.[name]).toBe(100)
  }
  expect(run(DEFAULTS, 'wind -40').settings?.wind).toBe(-40)
  expect(run(DEFAULTS, 'fps 60').settings?.fps).toBe(60)
  expect(run({ ...DEFAULTS, fps: 60 }, 'fps 30').settings?.fps).toBe(30)
  expect(run({ ...DEFAULTS, settle: false, amount: 3 }, 'defaults').settings).toEqual(DEFAULTS)
})

test('a bad argument changes nothing and says what is allowed', () => {
  for (const args of ['banana', 'constructor', 'amount lots', 'settle maybe', 'moon off', 'light 5', 'fps', 'fps 45', 'wind 1 2']) {
    const outcome = run(DEFAULTS, args)
    expect(outcome.settings).toBeUndefined()
    expect(outcome.text.length).toBeGreaterThan(10)
  }
})

test('stored settings are checked', () => {
  expect(restore(undefined)).toEqual(DEFAULTS)
  expect(restore({ fps: 60 }).fps).toBe(60)
  expect(restore({ fps: 45 }).fps).toBe(30)
  expect(restore({ amount: 'x', speed: 900, settle: false, moon: 1 })).toEqual({ ...DEFAULTS, speed: 100, settle: false })
})
