import type { Beneath, ClientModule } from 'claude-code'

import { clearDrift, createDrift, grab, isResting, isStill, release, stepDrift } from './drift'
import type { Ball, Drift } from './drift'
import type { Weather } from './sim'
import type { HighBall } from '../types'

/** `columns` is where the prompt box ends, the region goes on to the right of it. */
type DriftProps = { weather: Weather; interaction: boolean; pause: boolean; clears: number; columns: number }
type Ground = { x: number; y: number; columns: number }
type Live = {
  props: DriftProps
  ground?: Ground
  box?: Ground
  edge: number
  drift?: Drift
  ticks: number
  isDrawn?: boolean
  thrown?: Ball
  told?: HighBall
}
type Fill = { x: number; y: number; wide: number; high: number; color: string; isRound?: boolean }

const STEP = 16
// While nothing rolls or falls, the snow only grows, so one step in so many is enough.
const REST = 30
// One cell in points. shortcut: the app's default code font; with another size balls turn out up to 3% oval.
const CELL = { wide: 7.8, high: 20 }
const SNOW = '#ebf2f9'
const SHADE = '#b9c8d8'
const DARK = '#23262b'
const SCARF = '#c7403a'
const NOSE = '#e08033'
// How far up each layer of shade reaches, and its color, darker further down.
const LAYERS = [[0.85, '#d6e2ee'], [0.66, '#c6d5e6'], [0.46, '#bacbdf'], [0.26, '#b0c4da']] as const
// Edges land on whole pixels, so neighbors overlap by this much, or the snow behind shines through as a line.
const OVERLAP = 1.5
const GLITTER = '#ffffffd0'
const GLITTERS = 26
// A drawing past 100000 characters is refused, so the finer parts give way to many large balls.
const MOST_CHARACTERS = 98_000
const CORNER = 10
const SPECKS = [0.4, 2.1, 3.3, 5.2]

const charactersOf = (fills: readonly Fill[]) => fills.reduce((sum, fill) => sum + (fill.isRound ? 205 : 150), 0)

/** What stands under the snow: the prompt box, and the top edge of what stands on it. */
function groundOf(beneath: readonly Beneath[], columns: number): { box: Ground; ground: Ground } | undefined {
  // The prompt box and what stands on it end just before `columns`, the glow of a voice call behind them goes on.
  // What lies outside the chat starts at the top.
  const solid = beneath
    .filter(one => one.kind === 'interface' && one.y > 0.05 && one.x < columns - 3)
    .filter(one => one.x + one.columns > columns - 3 && one.x + one.columns < columns)
    .sort((a, b) => b.y + b.rows - a.y - a.rows)
  const box = solid[0]
  if (!box) return undefined
  // shortcut: a band without a background of its own is not seen, measure its lines if one shows up.
  const ground = solid.reduce((top, one) => {
    const isOnTop = one.y < top.y && one.y + one.rows > top.y - 2 && one.columns > box.columns / 2
    return isOnTop ? one : top
  }, box)
  return { box, ground }
}

/** The row above which the app shows nothing of the region. What lies there spans the whole chat. */
const edgeOf = (beneath: readonly Beneath[], box: Ground) =>
  Math.max(0, ...beneath.filter(one => one.y < 0.05 && one.columns > box.columns).map(one => one.y + one.rows))

/** Tells the backdrop about the ball it draws above where the drift ends, and where that is. */
function tell(live: Live, post: (data: HighBall) => void) {
  const { drift, ground, box, told, thrown } = live
  if (!drift || !ground || !box) return
  // The ball is measured from what stands on the prompt box.
  const isBack = thrown && thrown.vy <= 0 && ground.y - (thrown.y + thrown.r) / CELL.high > live.edge
  const { held } = drift
  let ball = 0
  if (held) {
    live.thrown = held
    // It grows while it rolls. Only once it is lifted is its size settled.
    const isLifted = held.y > held.r + 8
    ball = isLifted || !told || told.ball <= 0 ? held.r : told.ball
  } else if (thrown && drift.balls.includes(thrown) && !thrown.on && !isBack) {
    ball = -thrown.r
  }
  const edge = box.y - live.edge
  if (ball === told?.ball && edge === told.edge && box.columns === told.columns) return
  live.told = { ball, edge, columns: box.columns }
  post(live.told)
}

const dot = (x: number, y: number, r: number, color: string, top = y + r): Fill =>
  ({ x: x - r, y: top, wide: r * 2, high: top - y + r, color, isRound: true })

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

const depthAt = (deep: readonly number[], share: number) =>
  deep[Math.min(Math.floor(share * deep.length), deep.length - 1)] ?? 0

/** The snow as a row of round columns, whose tops blend into a smooth line. The app cuts their feet off at the box. */
function outline(deep: readonly number[], wide: number) {
  const count = Math.max(Math.round((wide - CORNER * 2) / 7), 1)
  const columns = Array.from({ length: count + 1 }, (_, i) => {
    const x = CORNER + (i / count) * (wide - CORNER * 2)
    return dot(x, 0, CORNER, SNOW, depthAt(deep, x / wide))
  }).filter(fill => fill.y > 0.3)
  // Tops land on whole pixels, so one more pixel, only partly covered, stands for the rest of the height.
  // Eight steps of it are enough: the app sets the style of every box that changed anew.
  const rests = columns.map(fill => {
    const alpha = Math.round((1 - Math.sqrt(1 - Math.floor((fill.y % 1) * 8) / 8)) * 255)
    return { ...fill, y: Math.ceil(fill.y), color: SNOW + alpha.toString(16).padStart(2, '0') }
  })
  return { rests, columns: columns.map(fill => ({ ...fill, y: Math.floor(fill.y) || fill.y })) }
}

/** Layers of shade in the lower part of the snow, then a little glitter. */
function inside(deep: readonly number[], wide: number): Fill[][] {
  const count = Math.round(wide / 4)
  const layers = LAYERS.map(([share, color]) => {
    const layer: Fill[] = []
    for (let i = 0; i < count; i++) {
      // Steps of two points, as each step is a box more to draw.
      const high = Math.round((depthAt(deep, (i + 0.5) / count) * share - 3) / 2) * 2
      const x = (i / count) * wide
      const end = Math.min(x + wide / count + OVERLAP, wide)
      const last = layer.at(-1)
      if (last?.high === high) last.wide = end - last.x
      else layer.push({ x, y: high, wide: end - x, high, color })
    }
    return layer.filter(fill => fill.high > 0)
  })
  const glitter: Fill[] = []
  for (let i = 0; i < GLITTERS; i++) {
    const share = (i + 0.5 + 0.4 * Math.sin(i * 12.9)) / GLITTERS
    const depth = depthAt(deep, share)
    const size = i % 3 ? 1 : 2
    if (depth > 8) {
      glitter.push({ x: share * wide, y: Math.round(depth * (0.5 + 0.35 * Math.sin(i * 7.7))), wide: size, high: size, color: GLITTER })
    }
  }
  return [...layers, glitter]
}

/** The snow on the prompt box, or on the band above it, and the balls rolled from it. */
const DriftView: ClientModule<DriftProps, { live: Live }> = (props, surface) => {
  const { Box } = surface.elements
  const live = surface.state?.live ?? { props, edge: 0, ticks: 0 }
  if (live.drift && live.props.clears !== props.clears) clearDrift(live.drift)
  live.props = props
  const under = groundOf(surface.beneath, props.columns)
  live.ground = under?.ground
  live.box = under?.box
  if (under) live.edge = edgeOf(surface.beneath, under.box)
  const { ground } = live
  if (ground) live.drift ??= createDrift(ground.columns * CELL.wide, props.weather.settle ? 0.6 : 0, props.weather.height)

  if (surface.state === undefined) {
    surface.setState({ live })
    surface.every(STEP, () => {
      const { drift, ground: under } = live
      if (!drift || !under || surface.isMotionReduced || (live.props.pause && !surface.isWindowFocused)) return
      live.ticks += 1
      tell(live, surface.post)
      const isSlow = isResting(drift)
      if (isSlow && live.ticks % REST > 0) return
      stepDrift(drift, live.props.weather, under.columns * CELL.wide, ((isSlow ? REST : 1) * STEP) / 1000)
      // A ball above the edge is drawn by the backdrop alone, so there is nothing new to draw here once it has left.
      const wasDrawn = live.isDrawn
      live.isDrawn = drift.balls.some(ball => !isStill(ball) && under.y - (ball.y - ball.r) / CELL.high > live.edge)
      if (wasDrawn || live.isDrawn || live.ticks % REST === 0) surface.setState({ live })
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
  const { rests, columns } = outline(drift.deep, wide)
  const balls = drift.balls.flatMap(ball => ballFills(ball, drift.balls))
  let room = MOST_CHARACTERS - charactersOf(columns) - charactersOf(balls)
  const ifRoomy = (part: Fill[]) => {
    room -= charactersOf(part)
    return room < 0 ? [] : part
  }
  // In a box each, or one more in the first would move all the others on, and the app would set them all anew.
  const groups = [ifRoomy(rests), columns, ...inside(drift.deep, wide).map(ifRoomy), balls]
  return (
    <Box width={surface.columns} height={surface.rows}>
      {groups.map(group => (
        <Box position="absolute" left={0} top={0} width={surface.columns} height={surface.rows}>
          {group.map(fill => (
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
      ))}
    </Box>
  )
}

export default DriftView
