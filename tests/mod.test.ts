import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { DEFAULTS } from '../hooks/settings'

const VIEW = { offset: 0, bodyRows: 30 }
const PANE = { title: 'Snow', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: VIEW, view: {} } as const
const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 60, scroll: VIEW, view: {} } as const
const BACKDROP = { scene: 'snow', plugin: 'snowdrift', glass: false } as const
const UNDERLAY = { columns: 80, rows: 24, isWorking: false, view: {} } as const

function engine(on: On, stored?: Record<string, unknown>) {
  const themes: unknown[] = []
  const kept: { settings?: unknown } = { settings: stored }
  on('store.get', () => ({ value: kept.settings }))
  on('store.set', (_, e) => {
    kept.settings = e.value
    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'snow' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('theme.clear', () => {
    themes.push('clear')
    return { value: { isDrawn: false, reason: 'cleared' } }
  })
  on('ui.open', () => ({ value: { isPlaced: true, requestId: 'pane' } }))
  return { themes, kept, clock: mock.clock(on) }
}

const snow = (args: string) =>
  ({ command: 'snow', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 80 } }) as const

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

test('/snow drives the backdrop, and its settings are stored', async ($, on) => {
  const { themes, kept } = engine(on)
  await $.session.start(START)
  expect(themes).toHaveLength(1)

  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Backdrop', requestId: 'theme', props: BACKDROP })
  await $.command.run(snow('blizzard'))
  expect((await ui.find({ type: 'Shader' }))?.props).toMatchObject({ values: { amount: 1, speed: 0.9, wind: 0.85 } })
  expect(kept.settings).toMatchObject({ amount: 100 })

  const clears = async () => ((await ui.find({ type: 'Shader' }))?.props as { values: { clears: number } }).values.clears
  const before = await clears()
  await $.command.run(snow('clear'))
  expect(await clears()).not.toBe(before)

  // Presets draw again even while the snow is on; other settings do not.
  expect(themes).toHaveLength(2)
  await $.command.run(snow('wind 20'))
  expect(themes).toHaveLength(2)
  expect(themes[0]).toMatchObject({ backdrop: { glass: { blur: 0, opacity: 0 } } })
  await $.command.run(snow('on'))
  expect(themes).toHaveLength(3)

  await $.command.run(snow('off'))
  expect(themes.at(-1)).toBe('clear')
  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  await ui.unmount()
})

test('the snow moves up onto a band another mod draws, and back down', async ($, on) => {
  const { clock } = engine(on)
  await $.session.start({ ...START, surface: null })
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Backdrop', requestId: 'theme', props: BACKDROP })
  const lift = async () => ((await ui.find({ type: 'Shader' }))?.props as { values: { band: number } }).values.band
  expect(await lift()).toBe(0)
  const rows = [{ plugin: 'other', tree: { type: 'Text' as const, props: {}, children: ['a band'] } }]
  for (const shown of [rows, []]) {
    const list = await $.ui.mount({
      plugin: 'snowdrift', surface: 'desktop', component: 'AbovePromptList', props: { ...BAND, rows: shown },
    })
    await clock.advance(1500)
    expect(await lift()).toBe(shown.length)
    await list.unmount()
  }
  await ui.unmount()
})

test('a session that starts with the snow off sets no theme', async ($, on) => {
  const { themes } = engine(on, { ...DEFAULTS, on: false })
  await $.session.start(START)
  expect(themes).toHaveLength(0)
})

test('the terminal snows behind the interface in fullscreen, else in a strip', async ($, on) => {
  engine(on)
  await $.session.start(START)
  const under = await $.ui.mount({ plugin: 'snowdrift', surface: 'terminal', component: 'Underlay', props: UNDERLAY })
  const text = async () => JSON.stringify(await under.drawn({ in: 'snow' }))
  await under.advance(300)
  const moving = await text()
  await under.setWindowFocused(false)
  const paused = await text()
  await under.advance(2000)
  expect(await text()).toBe(paused)
  await under.setWindowFocused(true)
  await under.advance(2000)
  expect(await text()).not.toBe(moving)
  await under.setMotionReduced(true)
  const still = await text()
  await under.advance(2000)
  expect(await text()).toBe(still)
  await under.unmount()

  for (const isFullscreen of [true, false]) {
    const band = await $.ui.mount({
      plugin: 'snowdrift', surface: 'terminal', component: 'AbovePrompt', props: BAND,
      viewport: { columns: 80, rows: 24, isFullscreen },
    })
    expect((await band.find({ type: 'Client' })) !== undefined).toBe(!isFullscreen)
    await band.unmount()
  }
})

test('two quick presses in the settings panel both land', async ($, on) => {
  const { kept } = engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Pane', requestId: 'snow-settings', props: PANE })
  await Promise.all([ui.press({ key: 'wind-more' }), ui.press({ key: 'wind-more' })])
  expect(kept.settings).toMatchObject({ wind: 35 })
  await ui.press({ key: 'settle' })
  expect(kept.settings).toMatchObject({ settle: false })
  await ui.press({ key: 'defaults' })
  expect(kept.settings).toEqual(DEFAULTS)
  await ui.unmount()
})
