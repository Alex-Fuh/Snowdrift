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

  // Presets draw again even while the snow is on; other settings do not.
  expect(themes).toHaveLength(2)
  await $.command.run(snow('wind 20'))
  expect(themes).toHaveLength(2)
  expect(themes[0]).toMatchObject({ backdrop: { glass: { blur: 0, opacity: 0 } } })
  await $.command.run(snow('on'))
  expect(themes).toHaveLength(3)

  const module = async () => (await ui.find({ type: 'Shader' }))?.props.module
  const usual = await module()
  expect(usual).toBeDefined()
  await $.command.run(snow('fps 60'))
  expect(await module()).not.toBe(usual)

  await $.command.run(snow('off'))
  expect(themes.at(-1)).toBe('clear')
  expect(await ui.find({ type: 'Shader' })).toBeUndefined()
  await ui.unmount()
})

const BESIDE = { maxColumns: 0, floatRows: 14, floatColumns: 120, isWorking: false, view: {} } as const
const shape = (x: number, y: number, columns: number, rows: number) => ({ x, y, columns, rows, kind: 'interface' as const })
// The prompt box, a wide band on it, a small button above, and what lies outside the chat.
const BOX = shape(20, 36, 98.7, 4)
const ONE_ROW = shape(20, 33.2, 98.7, 2.4)
const DETAILS = shape(20, 29, 98.7, 6.6)
// The glow behind the prompt box during a voice call.
const GLOW = shape(-5, 14, 148.7, 30)
const OTHERS = [shape(68, 26, 4, 1.6), shape(0, 0, 240, 10), shape(0, 10, 12, 30), shape(130, 12, 20, 28)]

test('the snow lies on whatever stands on the prompt box, rolls into a snowman and clears', async ($, on) => {
  engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'BesidePrompt', props: BESIDE })
  await ui.resize({ columns: 240, rows: 40, in: 'drift' })
  type Drawn = { props: { left: number; top: number; width: number; height: number; backgroundColor?: string; borderStyle?: string } }
  const fills = async () => {
    const text = JSON.stringify(await ui.drawn({ in: 'drift' }))
    expect(text.length).toBeLessThan(96_000)
    const all: Drawn['props'][] = []
    JSON.parse(text, (_, value) => {
      if (value?.backgroundColor) all.push(value)
      return value
    })
    return all
  }
  const bottoms = async () => Math.max(...(await fills()).map(one => one.top + one.height))
  for (const [band, top] of [[[], 36], [[ONE_ROW], 33.2], [[GLOW], 36], [[GLOW, ONE_ROW], 33.2], [[DETAILS], 29]] as const) {
    await ui.setBeneath([BOX, ...band, ...OTHERS], { in: 'drift' })
    // The feet of the snow reach half a row further, where the app cuts them off.
    expect(Math.abs((await bottoms()) - top - 0.5)).toBeLessThan(0.06)
  }
  // Boxes of shade side by side have to overlap, or the bright snow shines through between them as a line.
  const shade = (await fills()).filter(one => one.borderStyle === undefined && one.height > 0.15)
  expect(shade.length).toBeGreaterThan(20)
  for (const [i, one] of shade.entries()) {
    const next = shade[i + 1]
    const gap = next && next.backgroundColor === one.backgroundColor ? next.left - one.left - one.width : 1
    expect(gap > -0.03 && gap < 0.3).toBe(false)
  }

  const roll = async (from: number, to: number, end = 28.8) => {
    await ui.pointer({ type: 'down', x: from, y: 28, fine: { x: from, y: 28.8 }, button: 'left' })
    for (let i = 1; i <= 30; i++) {
      const x = from + ((to - from) * i) / 30
      const y = i < 15 ? 28.8 : end
      await ui.pointer({ type: 'move', x: Math.floor(x), y: Math.floor(y), fine: { x, y }, button: 'left' })
      await ui.advance(32)
    }
    await ui.advance(400)
    await ui.pointer({ type: 'up', x: Math.floor(to), y: Math.floor(end), button: 'left' })
    await ui.advance(1500)
  }
  const isDrawn = async (color: string) => (await fills()).some(one => one.backgroundColor === color)
  await roll(30, 80)
  expect(await isDrawn('#b9c8d8')).toBe(true)
  await roll(115, 80.3, 25.5)
  // Only a snowman wears a scarf.
  expect(await isDrawn('#c7403a')).toBe(true)
  // A ball held beside the prompt box is there too, not cut off at its edge.
  const drift = await ui.find({ type: 'Client' })
  expect(Number(drift?.props.width)).toBeGreaterThan(150)
  // Above row 10 the app shows none of this, so the backdrop draws the ball there until it is back.
  const scene = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Backdrop', requestId: 'theme', props: BACKDROP })
  const high = async () => (await scene.find({ type: 'Shader' }))?.props.values as { ball: number; edge: number }
  expect((await high()).ball).toBe(0)
  // By then the snowman stands still, so only this ball has the drift drawn again.
  await ui.advance(4000)
  await ui.pointer({ type: 'down', x: 60, y: 28, fine: { x: 60, y: 28.8 }, button: 'left' })
  await ui.advance(32)
  await ui.pointer({ type: 'move', x: 60, y: 2, button: 'left' })
  await ui.advance(100)
  expect((await high()).ball).toBeGreaterThan(3)
  expect((await high()).edge).toBe(26)
  // The drift itself has drawn it leave, and then rests.
  expect((await fills()).some(one => one.backgroundColor === '#b9c8d8' && Math.abs(one.left - 60) < 4 && one.top > 10)).toBe(false)
  const drawings = new Set<string>()
  for (let i = 0; i < 10; i++) {
    await ui.pointer({ type: 'move', x: 60, y: 2, fine: { x: 60, y: 2 + i / 10 }, button: 'left' })
    await ui.advance(16)
    drawings.add(JSON.stringify(await fills()))
  }
  expect(drawings.size).toBeLessThan(3)
  await ui.pointer({ type: 'up', x: 60, y: 2, button: 'left' })
  await ui.advance(100)
  expect((await high()).ball).toBeLessThan(-3)
  await ui.advance(4000)
  expect((await high()).ball).toBe(0)
  // It learns of a new edge before the next ball is taken.
  await ui.setBeneath([BOX, DETAILS, shape(0, 0, 240, 20)], { in: 'drift' })
  await ui.advance(100)
  expect((await high()).edge).toBe(16)
  await ui.setBeneath([BOX, DETAILS, ...OTHERS], { in: 'drift' })
  await scene.unmount()
  await $.command.run(snow('clear'))
  expect(await fills()).toHaveLength(0)
  await ui.unmount()
})

test('the backdrop is kept awake without focus, unless the snow may pause', async ($, on) => {
  const { clock } = engine(on)
  await $.session.start({ ...START, surface: null })
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Backdrop', requestId: 'theme', props: BACKDROP })
  const values = async () => JSON.stringify((await ui.find({ type: 'Shader' }))?.props)
  const first = await values()
  await clock.advance(10_000)
  const second = await values()
  expect(second).not.toBe(first)
  await $.command.run(snow('pause on'))
  await clock.advance(10_000)
  expect(await values()).toBe(second)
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
  await under.setWindowFocused(false)
  const unfocused = await text()
  await under.advance(2000)
  expect(await text()).not.toBe(unfocused)
  await under.setWindowFocused(true)
  const lying = async () => [...(await text())].filter(glyph => '▁▂▃▄▅▆▇█'.includes(glyph)).length
  await under.advance(60_000)
  const before = await lying()
  await $.command.run(snow('height 60'))
  expect(await lying()).toBeGreaterThan(before * 0.9)
  await $.command.run(snow('pause on'))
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
  await $.command.run(snow('settle off'))
  const bare = await $.ui.mount({ plugin: 'snowdrift', surface: 'terminal', component: 'Underlay', props: UNDERLAY })
  expect(/[▁▂▃▄▅▆▇█]/.test(JSON.stringify(await bare.drawn({ in: 'snow' })))).toBe(false)
  await bare.unmount()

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
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'terminal', component: 'Pane', requestId: 'snow-settings', props: PANE })
  await Promise.all([ui.press({ key: 'wind-more' }), ui.press({ key: 'wind-more' })])
  expect(kept.settings).toMatchObject({ wind: 35 })
  await ui.press({ key: 'settle' })
  expect(kept.settings).toMatchObject({ settle: false })
  await ui.press({ key: 'fps 60' })
  expect(kept.settings).toMatchObject({ fps: 60 })
  await ui.press({ key: 'defaults' })
  expect(kept.settings).toEqual(DEFAULTS)
  await ui.unmount()
})

test('a slider in the settings panel is dragged, held to its range and moved by keys', async ($, on) => {
  const { kept } = engine(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ plugin: 'snowdrift', surface: 'desktop', component: 'Pane', requestId: 'snow-settings', props: PANE })
  await ui.resize({ columns: 40, rows: 1, in: 'wind' })
  const drag = async (type: 'down' | 'move' | 'up', x: number) => {
    await ui.pointer({ type, x, y: 0, button: 'left', in: 'wind' })
    await ui.advance(50)
  }
  await drag('move', 5)
  expect(kept.settings).toBeUndefined()
  await drag('down', 20)
  await drag('move', 200)
  expect(kept.settings).toMatchObject({ wind: 100 })
  await drag('move', -50)
  await drag('up', -50)
  expect(kept.settings).toMatchObject({ wind: -100, amount: DEFAULTS.amount })
  // Let go, it shows the setting again, also one that something else changed.
  await ui.press({ key: 'blizzard' })
  expect(JSON.stringify(await ui.drawn({ in: 'wind' }))).toContain('"85"')
  await $.command.run(snow('wind -100'))
  // The bar ends at zero, in the middle, whichever way the wind blows.
  const bar = JSON.stringify(await ui.drawn({ in: 'wind' })).match(/"left":([\d.]+),"top":0.4,"width":([\d.]+)[^}]*suggestion/)
  expect(Math.abs(Number(bar?.[1]) + Number(bar?.[2]) - 17.5)).toBeLessThan(0.01)
  await drag('move', 20)
  await ui.key({ key: 'right', in: 'wind' })
  await ui.advance(50)
  expect(kept.settings).toMatchObject({ wind: -95 })
  await ui.press({ key: 'defaults' })
  expect(JSON.stringify(await ui.drawn({ in: 'wind' }))).toContain('"15"')
  await ui.unmount()
})
