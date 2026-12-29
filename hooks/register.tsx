import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement } from 'claude-code'

import type { HighBall, SnowSettings } from '../types'
import { DEFAULTS, PRESETS, RANGES, restore, run, SWITCHES } from './settings'

const PANEL = 'snow-settings'
const STRIP_ROWS = 3
const DRIFT_ROWS = 40

const settings = atom({ plugin: 'snowdrift', key: 'settings' } as const, DEFAULTS, { shape: 'settings-5' })
const clears = atom({ plugin: 'snowdrift', key: 'clears' } as const, 0)
const nudge = atom({ plugin: 'snowdrift', key: 'nudge' } as const, false)
const high = atom({ plugin: 'snowdrift', key: 'high' } as const, { ball: 0, edge: 14, columns: 98.5 })
// The stock page color in each mode, so no scene shows. shortcut: assumes the stock theme, read the page color if the API ever tells it.
const PAGE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 10" preserveAspectRatio="xMidYMid slice"><style>rect{fill:#f9f9f7}@media (prefers-color-scheme:dark){rect{fill:#181817}}</style><rect width="16" height="10"/></svg>'

/** What every drawing of the snow is told. */
async function sharedProps($: EngineInterface, now: SnowSettings) {
  const { amount, speed, wind, size, settle, height, pause } = now
  return { weather: { amount, speed, wind, size, settle, height }, pause, clears: await read($, clears) }
}

async function applyLook($: EngineInterface, next: SnowSettings) {
  try {
    // Clear glass: with none, the app paints a solid strip around the prompt box, over the snow.
    await (next.on ? $.theme.set({ backdrop: { scene: 'snow', glass: { blur: 0, opacity: 0 } } }) : $.theme.clear())
  } catch (error) {
    $.ui.log(`snowdrift: the theme was refused: ${String(error)}`)
  }
}

/** Takes over what another session stored, and answers the settings in force. */
async function sync($: EngineInterface) {
  const now = await read($, settings)
  const next = restore(await $.store.get('snow'))
  if (JSON.stringify(now) === JSON.stringify(next)) return now
  await update($, settings, () => next)
  if (now.on !== next.on) await applyLook($, next)
  return next
}

type Args = string | ((now: SnowSettings) => string)

async function command($: EngineInterface, args: Args) {
  const now = await sync($)
  const text = typeof args === 'string' ? args : args(now)
  const outcome = run(now, text)
  const next = outcome.settings
  if (next) {
    await $.store.set('snow', next)
    await update($, settings, () => next)
    // Whatever turns the snow on draws it again, for a session the mod joined late.
    const turnsOn = next.on && run({ ...now, on: false }, text).settings?.on
    if (now.on !== next.on || turnsOn) await applyLook($, next)
  }
  if (outcome.action === 'clear') await update($, clears, n => n + 1)
  if (outcome.action === 'settings') await $.ui.open({ id: PANEL, title: 'Snow settings', focus: true, rows: 18 })
  return outcome.text
}

// One change at a time: each reads the store, then writes it.
let last: Promise<unknown> = Promise.resolve()

function change($: EngineInterface, args: Args) {
  const mine = last.then(() => command($, args))
  last = mine.catch(() => undefined)
  return mine
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'snow',
      description: 'Control the snow: on, off, light, normal, heavy, blizzard, more, less, settings, help',
      argumentHint: '[option]',
    })
    const stored = restore(await $.store.get('snow'))
    await update($, settings, () => stored)
    // Off sets nothing: clearing here would take another mod's theme away.
    if (stored.on) await applyLook($, stored)
    // Without the focus the app rests a backdrop after 20 seconds in which nothing about it changed.
    if (e.surface !== 'terminal') {
      $.clock.every(10_000, async () => {
        const now = await read($, settings)
        if (now.on && !now.pause) await update($, nudge, is => !is)
      })
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await sync($)
    return next(e)
  })

  on('command.run', { command: 'snow' }, async ($, e) => ({
    text: await change($, e.args),
    isTextDisplayOnly: true,
  }))

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== 'snowdrift') return next(e)
    const now = await read($, settings)
    if (!now.on) return next(e)
    const { Shader, Svg } = $.ui.resolve(e)
    const values = {
      // Too small a change to see, or for the shader to notice.
      amount: now.amount / 100 - ((await read($, nudge)) ? 0.00001 : 0),
      speed: now.speed / 100,
      wind: now.wind / 100,
      size: now.size / 100,
      ...(await read($, high)),
    }
    const page = <Svg source={PAGE} alt="Falling snow" />
    // The app reads the file name off the source, so each needs an element of its own.
    if (now.fps === 60) return <Shader module="./backdrop-60.ts" values={values}>{page}</Shader>
    return <Shader module="./backdrop.ts" values={values}>{page}</Shader>
  })

  // The lying snow floats in front: the app blurs whatever a backdrop shows around the prompt box.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const now = await read($, settings)
    if (e.surface !== 'desktop' || !now.on || e.plugin !== 'snowdrift') return next(e)
    const { Box, Client } = $.ui.resolve(e)
    const columns = e.props.floatColumns
    if (columns < 20) return next(e)
    return (
      <Box width={0} height={1}>
        <Box position="absolute" left={-columns} bottom={0} width={columns * 2} height={DRIFT_ROWS}>
          {/* Twice as wide, to reach past the prompt box up to the right edge of the chat, where the app cuts it. */}
          <Client
            key="drift"
            module="./drift-view.tsx"
            width={columns * 2}
            height={DRIFT_ROWS}
            props={{ ...(await sharedProps($, now)), interaction: now.interaction, columns }}
          />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    const now = await read($, settings)
    if (e.surface !== 'terminal' || !now.on) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    const { columns, rows } = e.props
    return (
      <Box>
        <Client
          key="snow"
          module="./snow.tsx"
          width={columns}
          height={rows}
          props={{ ...(await sharedProps($, now)), columns, rows, limit: 1 + now.height * 0.06 }}
        />
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, settings)
    const isHidden = !now.on || e.props.hasSurvey || e.props.isCollapsed || e.viewport?.isFullscreen !== false
    if (e.surface !== 'terminal' || isHidden) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    const columns = e.props.bodyColumns
    return (
      <Box>
        <Client
          key="snow"
          module="./snow.tsx"
          width={columns}
          height={STRIP_ROWS}
          props={{ ...(await sharedProps($, now)), columns, rows: STRIP_ROWS, limit: 0.5 + now.height * 0.02 }}
        />
      </Box>
    )
  })

  // The app keeps the last message in view at the top, on a solid strip that hides the ball. It leaves that out once a
  // plugin draws messages, so this says it does, for a message that never comes.
  // shortcut: relies on what the app does today, look again if the strip is back.
  on('ui.render', { component: 'UserMessage', requestId: 'none' }, (_, e, next) => next(e))

  // A ball was taken, thrown or came back down.
  on('ui.message', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.element !== 'drift') return next(e)
    await update($, high, () => e.data as HighBall)
    return {}
  })

  // A slider of the panel was moved.
  on('ui.message', { component: 'Pane' }, async ($, e, next) => {
    if (!Object.hasOwn(RANGES, e.element) || typeof e.data !== 'number') return next(e)
    await change($, `${e.element} ${e.data}`)
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    // Only the desktop app draws sliders and switches, elsewhere plain buttons do the same.
    const app = e.surface === 'desktop' ? $.ui.resolve(e) : undefined
    const now = await read($, settings)

    const button = (args: string, label: string, isPicked = false) => (
      <Button key={args} label={label} variant={isPicked ? 'primary' : 'secondary'} onPress={() => change($, args)} />
    )
    const row = (label: string, control: RenderElement) => (
      <Box alignItems="center" justifyContent="space-between" gap={2}>
        <Text>{label}</Text>
        {control}
      </Box>
    )
    const toggle = (label: string, name: 'on' | (typeof SWITCHES)[number]) => {
      const isOn = now[name]
      const args = name === 'on' ? (isOn ? 'off' : 'on') : name
      if (!app) return row(label, button(args, isOn ? 'on' : 'off'))
      const color = isOn ? 'suggestion' : 'promptBorder'
      return row(
        label,
        <Button key={args} plain label={`${label}: ${isOn ? 'on' : 'off'}`} onPress={() => change($, args)}>
          <Box
            width={4.6}
            height={1}
            paddingX={0.2}
            paddingY={0}
            alignItems="center"
            justifyContent={isOn ? 'flex-end' : 'flex-start'}
            borderStyle="round"
            borderColor="#00000000"
            backgroundColor={color}
          >
            <Box width={1.8} height={0.7} padding={0} borderStyle="round" borderColor="#ffffff" backgroundColor="#ffffff" />
          </Box>
        </Button>,
      )
    }
    const range = (label: string, name: keyof typeof RANGES) => {
      const [low, high] = RANGES[name]
      if (app) {
        return (
          <Box alignItems="center" gap={2}>
            <Box width={11} flexShrink={0}>
              <Text>{label}</Text>
            </Box>
            <app.Client key={name} module="./slider.tsx" flexGrow={1} height={1} props={{ value: now[name], low, high }} />
          </Box>
        )
      }
      return row(
        label,
        <Box gap={1} alignItems="center">
          <Button key={`${name}-less`} label="-" onPress={() => change($, held => `${name} ${held[name] - 10}`)} />
          <Box width={4} justifyContent="center">
            <Text>{String(now[name])}</Text>
          </Box>
          <Button key={`${name}-more`} label="+" onPress={() => change($, held => `${name} ${held[name] + 10}`)} />
        </Box>,
      )
    }
    const group = (title: string, ...rows: RenderElement[]) => (
      <Box flexDirection="column" gap="xs">
        <Text size="footnote" weight="semibold" dimColor>
          {title}
        </Text>
        <Box
          flexDirection="column"
          gap={e.surface === 'terminal' ? 0 : 'md'}
          {...(e.surface !== 'terminal' && { borderStyle: 'round', backgroundColor: 'userMessageBackground' })}
        >
          {rows}
        </Box>
      </Box>
    )
    const isPreset = (name: string) =>
      Object.entries(PRESETS[name] ?? {}).every(([key, value]) => now[key as keyof SnowSettings] === value)

    return (
      <Box flexDirection="column" gap={e.surface === 'terminal' ? 0 : 'lg'}>
        {group(
          'Snow',
          toggle('Let it snow', 'on'),
          <Box gap="xs" flexWrap="wrap">
            {Object.keys(PRESETS).map(name => button(name, name[0]?.toUpperCase() + name.slice(1), isPreset(name)))}
          </Box>,
        )}
        {group('Falling flakes', range('Amount', 'amount'), range('Speed', 'speed'), range('Wind', 'wind'), range('Size', 'size'))}
        {group('Settled snow', toggle('Let snow settle', 'settle'), range('Height', 'height'), toggle('Roll snowballs', 'interaction'))}
        {group(
          'Performance',
          row(
            'Frames per second',
            <Box gap="xs">{[30, 60].map(fps => button(`fps ${fps}`, String(fps), now.fps === fps))}</Box>,
          ),
          toggle('Pause in other windows', 'pause'),
        )}
        <Box gap="xs" justifyContent="flex-end">
          {button('clear', 'Clear snow')}
          {button('defaults', 'Restore defaults')}
        </Box>
      </Box>
    )
  })
}
