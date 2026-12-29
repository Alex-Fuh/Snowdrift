import {
  abs, atan, buffer, clamp, composer, cos, dt, exp, first, floor, fract, length, max, min, mix, picture, pointers,
  px, scene, shader, shapes, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const set = values({
  amount: [0, 1],
  speed: [0, 1],
  wind: [-1, 1],
  size: [0, 1],
  settle: [0, 1],
  interaction: [0, 1],
  clears: [0, 1],
  band: [0, 1],
})

const COLUMNS = 512
const FLAKES = 420
const BALLS = 8
const DEPTH = 15
// shortcut: a band of one row, its gap included; measure it once shaders are told where the band is.
const BAND = 56
const SCRAPED = 1.2
const NEW_BALL = 4
const LARGEST = 34
// How far past its middle a rolling ball clears the snow, in radii.
const REACH = 0.55

const hash = (x: number, y: number) => fract(sin(x * 127.1 + y * 311.7) * 43758.5453)

// The snow lies on the prompt box, or on the band above it, between these edges.
const left = () => composer.x * size.x + 1
const right = () => composer.z * size.x - 1
const top = () => composer.w * size.y + BAND * set.band

const cell = (index: number, row: number) => balls.at(vec2(index, row))

const depthAt = (x: number) => {
  const place = clamp(((x - left()) / max(right() - left(), 1)) * COLUMNS - 0.5, 0, COLUMNS - 1)
  const first = floor(place)
  return mix(snow.at(vec2(first, 0)).x, snow.at(vec2(min(first + 1, COLUMNS - 1), 0)).x, place - first)
}

// Texel 0: the hand's place, the ball it holds (-1 for none), 1 if that ball is new.
// Texel 1: how far the snowfall moved, the last `clears`, 1 if it changed, the ball let go (-1 for none).
// Texel 2: the hand's smoothed speed, the slot for the crumb a throw breaks off (-1 for none), the hand's last x.
const hand: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const was = hand.at(vec2(0, 0))
  const fall = hand.at(vec2(1, 0))
  const swing = hand.at(vec2(2, 0))
  const pace = clamp(dt, 0.001, 0.05)
  let held = first ? -1 : was.z
  let place = vec2(was.xy)
  let isPressed = 0
  let isNew = 0
  let dropped = -1
  let crumb = -1

  let free = -1
  for (let k = 0; k < BALLS; k++) {
    if (cell(k, 1).z < 0.5) free = k
  }
  for (const one of pointers) {
    if (one.down > 0.5 && one.gone <= 0) {
      place = vec2(one.at)
      isPressed = 1
      if (one.age <= 0 && held < -0.5 && set.interaction > 0.5) {
        for (let k = 0; k < BALLS; k++) {
          const ball = cell(k, 0)
          const more = cell(k, 1)
          if (more.z > 0.5 && length(vec2(place - ball.xy)) < more.x + 5) held = k
        }
        const lying = depthAt(place.x)
        const isOnSnow =
          place.x > left() && place.x < right() && place.y > top() - 8 && place.y < top() + lying + 8 && lying > 2.5
        if (held < -0.5 && isOnSnow && free > -0.5) {
          held = free
          isNew = 1
        }
      }
    }
  }
  const isStart = isPressed > 0.5 && was.z < -0.5
  const move = vec2((place - was.xy) / pace)
  const speed = vec2(isStart ? vec2(0) : mix(swing.xy, move, 0.4))
  if (held > -0.5 && isPressed < 0.5) {
    dropped = held
    held = -1
    if (length(vec2(swing.xy)) > 350) crumb = free
  }

  if (p.cell.x < 0.5) return vec4(place, held, isNew)
  if (p.cell.x < 1.5) {
    return vec4(fall.x + pace * (0.25 + 1.5 * set.speed), set.clears, step(0.0005, abs(set.clears - fall.y)), dropped)
  }
  return vec4(dropped > -0.5 ? swing.xy : speed, crumb, isStart ? place.x : was.x)
})

// One ball a column. Row 0: place and speed. Row 1: radius, turn, 1 if it is there,
// what it rests on (0 nothing, 1 the prompt box, k + 2 ball k). Row 2: 1 if it carries a ball.
const balls: Buffer = buffer({ size: [BALLS, 3], float: 32, filter: 'nearest' }, p => {
  const me = p.cell.x
  const now = hand.at(vec2(0, 0))
  const state = hand.at(vec2(1, 0))
  const swing = hand.at(vec2(2, 0))
  const pace = clamp(dt, 0.001, 0.05)
  let place = vec2(cell(me, 0).xy)
  let speed = vec2(cell(me, 0).zw)
  let r = cell(me, 1).x
  let spin = cell(me, 1).y
  let isThere = cell(me, 1).z
  let rest = cell(me, 1).w
  let carries = 0
  const isHeld = abs(now.z - me) < 0.5

  if (isHeld) {
    if (now.w > 0.5) {
      r = NEW_BALL
      spin = 0
      isThere = 1
    }
    const from = swing.w
    place = vec2(now.xy)
    speed = vec2(0)
    rest = 0
    const isOverBox = place.x > left() && place.x < right()
    if (isOverBox && place.y < top() + DEPTH + r * 2) {
      // Rolling: it takes exactly the snow that `snow` clears below, and sits on the cleared box.
      const start = min(from, place.x) - REACH * r
      const wide = abs(place.x - from) + 2 * REACH * r
      let taken = 0
      for (let i = 0; i < 12; i++) {
        const at = start + ((i + 0.5) / 12) * wide
        if (at > left() && at < right()) taken += max(depthAt(at) - SCRAPED, 0) / 12
      }
      r = min(sqrt(r * r + (taken * wide) / 10), LARGEST)
      place.y = top() + SCRAPED + r
    }
    spin -= (place.x - from) / max(r, 1)
  } else if (isThere > 0.5) {
    if (abs(state.w - me) < 0.5) speed = vec2(clamp(swing.xy, -1700, 1700))
    const before = place.y - r
    const base = top() + SCRAPED
    const isOverBox = place.x > left() - r * 0.3 && place.x < right() + r * 0.3
    speed.y -= 1500 * pace
    place = vec2(place + speed * pace)
    spin -= (speed.x * pace) / max(r, 1)
    let isDown = 0
    if (isOverBox && ((rest > 0.5 && rest < 1.5) || (before >= base - 3 && place.y - r <= base))) {
      isDown = 1
      rest = 1
      place.y = base + r
      speed = vec2(speed.x * exp(-5 * pace), 0)
    }
    for (let k = 0; k < BALLS; k++) {
      const under = cell(k, 0)
      const more = cell(k, 1)
      const seat = under.y + more.x * 0.72 + r
      const isRoomy = more.z > 0.5 && abs(k - me) > 0.5 && abs(now.z - k) > 0.5 && more.x > r * 0.75
      const isAbove = place.y > under.y + more.x * 0.5 && place.y <= seat + 1 && speed.y <= 0
      if (isRoomy && isAbove && abs(place.x - under.x) < more.x * 0.8 && abs(speed.x) < 260) {
        isDown = 1
        rest = k + 2
        place = vec2(mix(place.x, under.x, 0.3), seat)
        speed = vec2(0)
      }
    }
    if (isDown < 0.5) rest = 0
    // Crumbs melt. With every slot taken, so does the smallest ball that is no part of a snowman.
    let isFull = 1
    let isSmallest = 1
    for (let k = 0; k < BALLS; k++) {
      const other = cell(k, 1)
      if (other.z < 0.5) isFull = 0
      if (other.w > 0.5 && other.w < 1.5 && cell(k, 2).x < 0.5 && other.x < cell(me, 1).x) isSmallest = 0
    }
    const isLone = rest > 0.5 && rest < 1.5 && cell(me, 2).x < 0.5
    if (r < 6 && rest > 0.5) r -= pace * 1.5
    else if (isFull > 0.5 && isLone && isSmallest > 0.5) r -= pace * 12
    if (r < 1.5 || place.y < -60 || place.x < -80 || place.x > size.x + 80) isThere = 0
  } else if (abs(swing.z - me) < 0.5 && state.w > -0.5) {
    const from = cell(state.w, 0)
    r = max(2.5, cell(state.w, 1).x * 0.33)
    place = vec2(from.x - r, from.y + r * 2)
    speed = vec2(clamp(swing.xy * 0.85 + vec2(50, 70), -1700, 1700))
    rest = 0
    isThere = 1
  }
  for (let k = 0; k < BALLS; k++) {
    if (cell(k, 1).z > 0.5 && abs(cell(k, 1).w - me - 2) < 0.5 && abs(now.z - k) > 0.5) carries = 1
  }
  if (state.z > 0.5 || first) isThere = 0

  if (p.cell.y < 0.5) return vec4(place, speed)
  if (p.cell.y < 1.5) return vec4(r, spin, isThere, rest)
  return vec4(carries, 0, 0, 0)
})

// How deep the snow lies on the prompt box, in points.
const snow: Buffer = buffer({ size: [COLUMNS, 1], float: 32, filter: 'nearest' }, p => {
  const x = p.cell.x
  const pace = clamp(dt, 0, 0.05)
  const wide = max(right() - left(), 1)
  const at = left() + ((x + 0.5) / COLUMNS) * wide
  let deep = snow.at(vec2(x, 0)).x
  const beside = (snow.at(vec2(max(x - 1, 0), 0)).x + snow.at(vec2(min(x + 1, COLUMNS - 1), 0)).x) / 2
  const wave = 1 + 0.13 * sin(at / 47) + 0.09 * sin(at / 19 + 2)
  const limit = DEPTH * wave
  if (set.settle > 0.5) {
    deep += 0.55 * set.amount * (0.4 + set.speed) * pace * (0.4 + 1.2 * hash(floor(x / 3), floor(hand.at(vec2(1, 0)).x))) * (1 - deep / limit)
  } else {
    deep *= exp(-pace)
  }
  deep = mix(deep, beside, min(1, pace * 2))
  if (first) deep = 0.6 * limit * set.settle
  else if (hand.at(vec2(1, 0)).z > 0.5) deep = 0

  // The hand's ball takes everything between its last place and this one.
  const now = hand.at(vec2(0, 0))
  if (now.z > -0.5) {
    const ball = cell(now.z, 0)
    const r = cell(now.z, 1).x
    const start = hand.at(vec2(2, 0)).w
    if (ball.y - r < top() + DEPTH * 0.5) {
      const reach = REACH * r
      const isPassed = at > min(start, ball.x) - reach && at < max(start, ball.x) + reach
      if (isPassed) deep = min(deep, SCRAPED)
    }
  }
  return vec4(max(deep, 0), 0, 0, 0)
})

const cover = (edge: number) => smoothstep(0.7, -0.7, edge)

// White snow needs a shade of its own on a light page.
const isLight = () => step(0.5, scene.sample(vec2(0.5, 0.5)).g)
const white = () => vec3(mix(vec3(0.915), vec3(0.86, 0.9, 0.94), isLight()))
const shade = () => vec3(mix(vec3(0.78), vec3(0.72, 0.79, 0.86), isLight()))

const corner = (vertex: number) => vec2(vertex % 2, floor(vertex / 2))
const onScreen = (point: vec2) => vec2((point / size) * 2 - 1)

const layer = shapes(
  { count: 4, cover: 0.05, draw: 'strip' },
  vertex => {
    const at = corner(vertex)
    return { at: onScreen(vec2(mix(left() - 2, right() + 2, at.x), top() + mix(-14, DEPTH * 1.6, at.y))) }
  },
  p => {
    const edge = min(p.point.x - left(), right() - p.point.x)
    const deep = depthAt(p.point.x) * sqrt(clamp(edge / 9, 0, 1))
    const above = p.point.y - top()
    const alpha = cover(above - deep) * cover(-edge) * smoothstep(0.2, 1, deep)
    return vec4(mix(shade(), white(), smoothstep(-2, 5, above)) * alpha, alpha)
  },
)

const snowballs = shapes(
  { count: 4, instances: BALLS, cover: 0.2, draw: 'strip' },
  (vertex, k) => {
    const body = cell(k, 0)
    const more = cell(k, 1)
    return {
      at: onScreen(vec2(body.xy + (corner(vertex) * 2 - 1) * (more.x * 1.9 + 2))),
      a: vec4(body.xy, more.xy),
      b: vec4(step(1.5, more.w) * (1 - cell(k, 2).x), cell(k, 2).x, 0, 0),
      hide: more.z < 0.5,
    }
  },
  p => {
    const away = vec2(p.point - p.a.xy)
    const r = max(p.a.z, 1)
    const turn = p.a.w
    const u = (away.x * cos(turn) + away.y * sin(turn)) / r
    const v = (away.y * cos(turn) - away.x * sin(turn)) / r
    const rough = 0.5 + 0.25 * sin(u * 5 + 1.3 * sin(v * 4)) + 0.25 * sin(v * 6 + 2 * sin(u * 3))
    const rim = 0.35 * sin(atan(v, u) * 5) + 0.25 * sin(atan(v, u) * 9 + 1)
    const light = clamp(0.55 + 0.32 * ((away.y - away.x * 0.5) / r) + 0.22 * rough, 0, 1)
    const dark = vec3(0.13, 0.14, 0.16)
    let alpha = cover(length(away) - r - rim)
    let color = vec3(mix(shade(), white(), light))

    if (p.a.z > 0 && p.b.x > 0.5) {
      const eyes = cover(length(vec2(abs(away.x) - r * 0.34, away.y - r * 0.22)) - r * 0.11)
      const nose = cover(max(abs(away.y + r * 0.08) - r * 0.13 * (1 - away.x / (r * 0.75)), max(-away.x, away.x - r * 0.75)))
      const drape = -r * 0.82 - 0.12 * r * cos((away.x / r) * 1.6)
      const scarf = max(
        cover(max(abs(away.y - drape) - r * 0.15, abs(away.x) - r * 0.78)),
        cover(max(abs(away.x - r * 0.42) - r * 0.15, abs(away.y - drape + r * 0.4) - r * 0.4)),
      )
      const hat = max(
        cover(max(abs(away.y - r * 0.8) - r * 0.09, abs(away.x) - r * 0.95)),
        cover(max(abs(away.y - r * 1.3) - r * 0.45, abs(away.x) - r * 0.58)),
      )
      const band = cover(max(abs(away.y - r) - r * 0.12, abs(away.x) - r * 0.58))
      color = vec3(mix(color, dark, eyes))
      color = vec3(mix(color, vec3(0.9, 0.5, 0.2), nose))
      color = vec3(mix(color, vec3(0.24, 0.26, 0.3), hat))
      color = vec3(mix(color, vec3(0.78, 0.25, 0.22), max(scarf, band)))
      alpha = max(alpha, max(max(scarf, hat), max(nose, band)))
    } else if (p.b.y > 0.5) {
      const buttons = min(length(vec2(away.x, away.y - r * 0.25)), length(vec2(away.x, away.y + r * 0.2)))
      color = vec3(mix(color, dark, cover(buttons - r * 0.08)))
    }
    return vec4(color * alpha, alpha)
  },
)

const clear = picture(() => vec4(0))

// Every flake has a size, speed, sway and path of its own, and new ones each time it falls.
const flakes = shapes(
  { count: 1, instances: FLAKES, cover: 0.05, draw: 'points', blend: 'over' },
  (_, i) => {
    const own = hash(i, 1)
    const pace = (28 + 44 * hash(i, 2) + 38 * own * own) / max(size.y, 1)
    const run = hand.at(vec2(1, 0)).x * pace + hash(i, 3)
    const turn = floor(run)
    const fallen = fract(run)
    const seed = i + turn * 17.31
    const phase = hash(seed, 5) * 6.283
    const sway =
      (6 + 16 * hash(seed, 6)) * sin(fallen * (5 + 9 * hash(seed, 7)) + phase) +
      5 * sin(fallen * (17 + 14 * hash(seed, 8)) + phase * 2)
    const blow = set.wind * (0.5 + hash(seed, 9)) * size.y * 0.9
    const x = (hash(seed, 4) * 1.6 - 0.3) * size.x + sway + (fallen - 0.4) * blow
    const y = size.y * (1.02 - 1.04 * fallen)
    const r = (0.55 + 1.5 * own * own * own) * (0.55 + 0.9 * set.size)
    return {
      at: vec2((x / size.x) * 2 - 1, (y / size.y) * 2 - 1),
      size: clamp((r * 2 + 1) / px, 1, 32),
      a: vec4(0.3 + 0.5 * hash(seed, 10), 0, 0, 0),
      hide: hash(i, 11) > set.amount,
    }
  },
  p => {
    const color = vec3(mix(vec3(0.92), vec3(0.6, 0.69, 0.78), isLight()))
    const alpha = p.a.x * smoothstep(0.5, 0.3, length(vec2(p.coord - 0.5)))
    return vec4(color * alpha, alpha)
  },
)

export default shader({ fps: 60, passes: [hand, balls, snow, clear, flakes, layer, snowballs] })
