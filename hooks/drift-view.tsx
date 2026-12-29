import type { Beneath, ClientModule } from 'claude-code'

import { clearDrift, createDrift, grab, isResting, release, stepDrift } from './drift'
import type { Ball, Drift } from './drift'
import type { Weather } from './sim'

export type DriftProps = { weather: Weather; interaction: boolean; pause: boolean; clears: number }
type Ground = { x: number; y: number; columns: number }
type Live = { props: DriftProps; ground?: Ground; drift?: Drift; ticks: number }
type Fill = { x: number; y: number; wide: number; high: number; color: string; isRound?: boolean }

const STEP = 16
// While nothing rolls or falls, the snow only grows, so one step in so many is enough.
const REST = 30
// One cell in points. shortcut: the app's default code font; with another size balls turn out up to 3% oval.
const CELL = { wide: 7.8, high: 20 }
const SNOW = '#e1eaf3'
const SHADE = '#b9c8d8'
const DEEP = '#d2deea'
// A drawing past 100000 characters is refused, so the shade inside the snow gives way to many large balls.
const MOST_FILLS = 480
const DARK = '#23262b'
const SCARF = '#c7403a'
const NOSE = '#e08033'
const CORNER = 10
const SPECKS = [0.4, 2.1, 3.3, 5.2]

/** The top edge of what stands on the prompt box, or of the box itself. */
export function groundOf(beneath: readonly Beneath[], columns: number): Ground | undefined {
  // The region ends just past the box's right edge, and what it has outside the chat starts at its top.
  const solid = beneath
    .filter(one => one.kind === 'interface' && one.y > 0.05 && one.x + one.columns > columns - 3)
    .sort((a, b) => b.y + b.rows - a.y - a.rows)
  const box = solid[0]
  if (!box) return undefined
  // shortcut: a band without a background of its own is not seen, measure its lines if one shows up.
  return solid.reduce((top, one) => {
    const isOnTop = one.y < top.y && one.y + one.rows > top.y - 2 && one.columns > box.columns / 2
    return isOnTop ? one : top
  }, box)
}

const dot = (x: number, y: number, r: number, color: string): Fill =>
  ({ x: x - r, y: y + r, wide: r * 2, high: r * 2, color, isRound: true })

// The app rounds a corner by some 12 points at most, so a larger disc is a ring of small ones around a core.
const disc = (x: number, y: number, r: number, color: string): Fill[] => {
  if (r <= CORNER) return [dot(x, y, r, color)]
  const count = Math.ceil(r / 2)
  const ring = Array.from({ length: count }, (_, i) => {
    const at = (i / count) * Math.PI * 2
    return dot(x + Math.cos(at) * (r - CORNER), y + Math.sin(at) * (r - CORNER), CORNER, color)
  })
  return [...ring, dot(x, y, r * 0.72, color)]
}

function ballFills(ball: Ball, balls: readonly Ball[]): Fill[] {
  const { x, y, r, spin } = ball
  const fills = [...disc(x, y, r, SHADE), ...disc(x - r * 0.1, y + r * 0.1, r * 0.84, SNOW)]
  // A part of the figure, placed from the ball's middle in radii: its left and top edge, width and height.
  const part = (left: number, top: number, wide: number, high: number, color: string) =>
    fills.push({ x: x + left * r, y: y + top * r, wide: wide * r, high: high * r, color, isRound: color !== DARK || wide < 0.5 })
  const isCarrying = balls.some(other => other.on === ball)
  if (isCarrying) {
    part(-0.08, 0.35, 0.16, 0.16, DARK)
    part(-0.08, -0.1, 0.16, 0.16, DARK)
  } else if (ball.on !== null && ball.on !== 'box') {
    part(-0.44, 0.34, 0.2, 0.22, DARK)
    part(0.24, 0.34, 0.2, 0.22, DARK)
    part(0, 0.05, 0.55, 0.16, NOSE)
    part(-0.78, -0.68, 1.56, 0.3, SCARF)
    part(0.3, -0.7, 0.3, 0.75, SCARF)
    part(-0.95, 0.89, 1.9, 0.18, DARK)
    part(-0.58, 1.75, 1.16, 0.9, DARK)
    part(-0.58, 1.1, 1.16, 0.22, SCARF)
  } else {
    for (const at of SPECKS) {
      part(Math.sin(at + spin) * 0.55 - 0.1, Math.cos(at + spin) * 0.55 + 0.1, 0.2, 0.2, SHADE)
    }
  }
  return fills
}

/** The snow as a row of round columns, whose tops blend into a smooth line. The app cuts their feet off at the box. */
function snowFills(deep: readonly number[], wide: number, topOf: (depth: number) => number, color: string): Fill[] {
  const count = Math.max(Math.round((wide - CORNER * 2) / 6), 1)
  return Array.from({ length: count + 1 }, (_, i) => {
    const x = CORNER + (i / count) * (wide - CORNER * 2)
    const high = topOf(deep[Math.floor((x / wide) * deep.length)] ?? 0)
    return { x: x - CORNER, y: high, wide: CORNER * 2, high: high + CORNER, color, isRound: true }
  }).filter(fill => fill.y > 0.3)
}

/** The snow on the prompt box, or on the band above it, and the balls rolled from it. */
const DriftView: ClientModule<DriftProps, { live: Live }> = (props, surface) => {
  const { Box } = surface.elements
  const live = surface.state?.live ?? { props, ticks: 0 }
  if (live.drift && live.props.clears !== props.clears) clearDrift(live.drift)
  live.props = props
  live.ground = groundOf(surface.beneath, surface.columns)
  const { ground } = live
  if (ground) live.drift ??= createDrift(ground.columns * CELL.wide, props.weather.settle ? 0.6 : 0)

  if (surface.state === undefined) {
    surface.setState({ live })
    surface.every(STEP, () => {
      const { drift, ground: under } = live
      if (!drift || !under || surface.isMotionReduced || (live.props.pause && !surface.isWindowFocused)) return
      live.ticks += 1
      const isSlow = isResting(drift)
      if (isSlow && live.ticks % REST > 0) return
      stepDrift(drift, live.props.weather, under.columns * CELL.wide, ((isSlow ? REST : 1) * STEP) / 1000)
      surface.setState({ live })
    })
    surface.onPointer(event => {
      const { drift, ground: under } = live
      if (!drift || !under) return
      const x = ((event.fine?.x ?? event.x + 0.5) - under.x) * CELL.wide
      const y = (under.y - (event.fine?.y ?? event.y + 0.5)) * CELL.high
      if (event.type === 'down' && event.button === 'left' && live.props.interaction && !surface.isMotionReduced) {
        grab(drift, x, y, under.columns * CELL.wide)
      } else if (event.type === 'move') drift.hand = { x, y }
      else if (event.type === 'up') release(drift)
    })
  }

  const { drift } = live
  if (!drift || !ground) return <Box />
  const round = (value: number) => Math.round(value * 100) / 100
  const wide = ground.columns * CELL.wide
  const snow = snowFills(drift.deep, wide, depth => depth, SNOW)
  const inside = snowFills(drift.deep, wide, depth => depth * 0.75 - 4, DEEP)
  const balls = drift.balls.flatMap(ball => ballFills(ball, drift.balls))
  const isRoomy = snow.length + inside.length + balls.length <= MOST_FILLS
  const fills = [...snow, ...(isRoomy ? inside : []), ...balls]
  return (
    <Box width={surface.columns} height={surface.rows}>
      {fills.map(fill => (
        <Box
          position="absolute"
          left={round(ground.x + fill.x / CELL.wide)}
          top={round(ground.y - fill.y / CELL.high)}
          width={round(fill.wide / CELL.wide)}
          height={round(fill.high / CELL.high)}
          backgroundColor={fill.color}
          {...(fill.isRound && { borderStyle: 'round', borderColor: fill.color, padding: 0 })}
        />
      ))}
    </Box>
  )
}

export default DriftView
