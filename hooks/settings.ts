import type { SnowSettings } from '../types'
import { clamp } from './sim'

export const DEFAULTS: SnowSettings = {
  on: true,
  amount: 45,
  speed: 45,
  wind: 15,
  size: 50,
  height: 50,
  fps: 30,
  settle: true,
  interaction: true,
  pause: false,
}

export const PRESETS: Record<string, Partial<SnowSettings>> = {
  light: { amount: 20, speed: 35, wind: 5 },
  normal: { amount: 45, speed: 45, wind: 15 },
  heavy: { amount: 70, speed: 60, wind: 30 },
  blizzard: { amount: 100, speed: 90, wind: 85 },
}

export const RANGES = {
  amount: [0, 100],
  speed: [0, 100],
  wind: [-100, 100],
  size: [0, 100],
  height: [0, 100],
} as const

export const SWITCHES = ['settle', 'interaction', 'pause'] as const

type NumberName = keyof typeof RANGES
type SwitchName = (typeof SWITCHES)[number]

const isNumberName = (name: string): name is NumberName => Object.hasOwn(RANGES, name)
const isSwitchName = (name: string): name is SwitchName =>
  (SWITCHES as readonly string[]).includes(name)

const clampTo = (name: NumberName, value: number) =>
  clamp(Math.round(value), RANGES[name][0], RANGES[name][1])

/** Stored settings are outside input: keep what fits, default the rest. */
export function restore(stored: unknown): SnowSettings {
  const settings: SnowSettings = { ...DEFAULTS }
  const from = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>
  for (const name of Object.keys(RANGES) as NumberName[]) {
    const value = from[name]
    if (typeof value === 'number' && Number.isFinite(value)) settings[name] = clampTo(name, value)
  }
  for (const name of ['on', ...SWITCHES] as const) {
    const value = from[name]
    if (typeof value === 'boolean') settings[name] = value
  }
  if (from.fps === 60) settings.fps = 60
  return settings
}

type Outcome = {
  settings?: SnowSettings
  action?: 'clear' | 'settings'
  text: string
}

const HELP = [
  '/snow                      turn the snow on or off (also: on, off)',
  '/snow light|normal|heavy|blizzard',
  '/snow more|less            change the amount one step',
  '/snow settings             open the settings panel',
  '/snow clear                remove the settled snow',
  '/snow defaults             restore the default settings',
  '/snow status               show the current settings',
  '/snow amount|speed|size 0-100',
  '/snow height 0-100         how high the settled snow gets',
  '/snow wind -100-100        negative blows left',
  '/snow fps 30|60            60 is smoother and takes more power',
  '/snow settle|interaction on|off',
  '/snow pause on|off         stop while another window is in use',
].join('\n')

const show = (value: number | boolean) => (typeof value === 'number' ? String(value) : value ? 'on' : 'off')

const describe = (settings: SnowSettings) =>
  Object.entries(settings)
    .map(([name, value]) => `${name === 'on' ? 'snow' : name}: ${show(value)}`)
    .join('\n')

/** What `/snow <args>` does to the settings, with the line it answers. */
export function run(settings: SnowSettings, args: string): Outcome {
  const [word = '', value, ...rest] = args.trim().toLowerCase().split(/\s+/)
  const unknown: Outcome = { text: `Unknown option "${args.trim()}".\n${HELP}` }

  if (rest.length > 0) return unknown

  if (isNumberName(word)) {
    const [low, high] = RANGES[word]
    if (value === undefined) return { text: `${word}: ${settings[word]} (${low} to ${high})` }
    const number = Number(value)
    if (!Number.isFinite(number)) return { text: `${word} takes a number from ${low} to ${high}.` }
    const next = clampTo(word, number)
    return { settings: { ...settings, [word]: next }, text: `${word}: ${next}` }
  }
  if (isSwitchName(word)) {
    if (value !== undefined && value !== 'on' && value !== 'off') return { text: `${word} takes on or off.` }
    const next = value === undefined ? !settings[word] : value === 'on'
    return { settings: { ...settings, [word]: next }, text: `${word}: ${show(next)}` }
  }
  if (word === 'fps') {
    if (value === undefined) return { text: `fps: ${settings.fps} (30 or 60)` }
    if (value !== '30' && value !== '60') return { text: 'fps takes 30 or 60.' }
    return { settings: { ...settings, fps: value === '60' ? 60 : 30 }, text: `fps: ${value}` }
  }
  if (value !== undefined) return unknown

  if (Object.hasOwn(PRESETS, word)) {
    return { settings: { ...settings, ...PRESETS[word], on: true }, text: `Snow: ${word}.` }
  }
  switch (word) {
    case '':
    case 'on':
    case 'off': {
      const on = word === '' ? !settings.on : word === 'on'
      return { settings: { ...settings, on }, text: `Snow is ${show(on)}.` }
    }
    case 'more':
    case 'less': {
      const amount = clampTo('amount', settings.amount + (word === 'more' ? 15 : -15))
      return { settings: { ...settings, amount, on: true }, text: `amount: ${amount}` }
    }
    case 'defaults':
      return { settings: { ...DEFAULTS }, text: 'Default settings restored.' }
    case 'clear':
      return { action: 'clear', text: 'Settled snow removed.' }
    case 'settings':
      return { action: 'settings', text: 'Snow settings opened.' }
    case 'status':
      return { text: describe(settings) }
    case 'help':
      return { text: HELP }
    default:
      return unknown
  }
}
