import {
  abs, buffer, clamp, composer, cos, dt, exp, first, floor, fract, length, max, mix, picture, pointers, px, scene, shader, shapes,
  sin, size, smoothstep, step, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer, Pointer } from 'claude-code/shader'

const set = values({ amount: [0, 1], speed: [0, 1], wind: [-1, 1], size: [0, 1], ball: [-34, 34], edge: [0, 64], columns: [0, 512] })

const FLAKES = 420
// While the person scrolls, the app keeps their last message at the top on a solid strip, with flakes only beside it.
// They come into view below it, or its edges would show. In points from the top of the window.
const TOP = [110, 190] as const

const hash = (x: number, y: number) => fract(sin(x * 127.1 + y * 311.7) * 43758.5453)
const isLight = () => step(0.5, scene.sample(vec2(0.5, 0.5)).g)

// How far the snowfall moved, kept so that a new speed never makes the flakes jump.
const fall: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const was = first ? 0 : fall.at(vec2(0, 0)).x
  return vec4(was + clamp(dt, 0.001, 0.05) * (0.25 + 1.5 * set.speed), 0, 0, 0)
})

const clear = picture(() => vec4(0))

// Every flake has a size, speed, sway and path of its own, and new ones each time it falls.
const flakes = shapes(
  { count: 1, instances: FLAKES, cover: 0.05, draw: 'points', blend: 'over' },
  (_, i) => {
    const own = hash(i, 1)
    const pace = (28 + 44 * hash(i, 2) + 38 * own * own) / max(size.y, 1)
    const run = fall.at(vec2(0, 0)).x * pace + hash(i, 3)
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
      a: vec4((0.3 + 0.5 * hash(seed, 10)) * smoothstep(TOP[0], TOP[1], size.y - y), 0, 0, 0),
      hide: hash(i, 11) > set.amount,
    }
  },
  p => {
    const color = vec3(mix(vec3(0.92), vec3(0.6, 0.69, 0.78), isLight()))
    const alpha = p.a.x * smoothstep(0.5, 0.3, length(vec2(p.coord - 0.5)))
    return vec4(color * alpha, alpha)
  },
)

// The app shows the drift only up to `edge` rows above the prompt box, so from there on the ball is drawn here.
// `ball` is its radius: above zero while the hand holds it, below zero once it flies, zero without one.
// `columns` is how many columns the prompt box is wide.
// The app eases every value to its goal over 0.3 seconds, so this works out the goal, or a thrown ball would first shrink.
const past: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const was = past.at(vec2(0, 0))
  const old = first ? set.ball : was.x
  return vec4(set.ball, clamp(old + (set.ball - old) / (1 - exp(-max(dt, 0.001) / 0.3)), -64, 64), 0, 0)
})
// In the hand, and in the first frame after, when the pointer still tells where it was let go.
const isHeld = (one: Pointer) => one.down > 0.5 && one.gone <= dt + 0.001 && radius() > -0.5
const radius = () => past.at(vec2(0, 0)).y
const box = () => composer.w * size.y

// The size of a point of the drift, whose cells are 7.8 by 20. The app does not tell the size of a cell in points,
// but the width of one follows from the prompt box, and the font makes a row 2.24 times as high.
// shortcut: 2.24 is measured in the app's own font, measure again if the ball splits or jumps at the edge.
const scale = () => {
  const column = ((composer.z - composer.x) * size.x) / max(set.columns, 1)
  return vec2(column / 7.8, (column * 2.24) / 20)
}

// Where the ball is and how fast, in points. It follows the hand and flies on like a ball of drift.ts.
const flight: Buffer = buffer({ size: [1, 1], float: 32, filter: 'nearest' }, () => {
  const was = flight.at(vec2(0, 0))
  const pace = clamp(dt, 0.001, 0.1)
  const pull = 1500 * scale().y
  // drift.ts falls in steps of 0.016 seconds, which is a little faster than a smooth fall.
  let next = vec4(was.xy + was.zw * pace - vec2(0, (pull / 2) * pace * (pace + 0.016)), was.z, was.w - pull * pace)
  for (const one of pointers) {
    if (isHeld(one)) {
      const speed = clamp((one.at - was.xy) / pace, -1700 * scale(), 1700 * scale())
      // Let go within a frame, it moved for less than that frame, so its speed is the one before.
      const share = one.gone > 0 ? 0 : 1 - exp(-pace / 0.031)
      next = vec4(one.at, one.age === 0 ? vec2(0) : mix(was.zw, speed, share))
    }
  }
  return first ? vec4(0) : next
})

const ball = shapes(
  { count: 4, cover: 0.02, draw: 'strip', blend: 'over' },
  corner => {
    const r = abs(radius())
    const from = vec2((corner % 2) * 2 - 1, floor(corner / 2) * 2 - 1) * (r + 1)
    return {
      at: ((flight.at(vec2(0, 0)).xy + from * scale()) / size) * 2 - 1,
      a: vec4(from, r, flight.at(vec2(0, 0)).x / max(r, 1)),
      hide: r < 1,
    }
  },
  p => {
    const r = p.a.z
    const turn = p.a.w
    const inside = (x: number, y: number, wide: number) => smoothstep(0.5, -0.5, length(p.a.xy - vec2(x, y) * r) - wide * r)
    let shade = 0
    for (const at of [0.4, 2.1, 3.3, 5.2]) shade = max(shade, inside(sin(at + turn) * 0.55, cos(at + turn) * 0.55, 0.1))
    const snow = inside(-0.1, 0.1, 0.84) * (1 - shade)
    const color = mix(vec3(0.725, 0.784, 0.847), vec3(0.922, 0.949, 0.976), snow)
    // The two may overlap, but must not leave a gap, so this starts lower than the drift ends.
    const alpha = inside(0, 0, 1) * step(box() + set.edge * scale().y * 20 * 0.85, p.point.y)
    return vec4(color * alpha, alpha)
  },
)

// shortcut: backdrop-60.ts is this file at 60 frames a second, change both; share the code once a shader may import another file.
export default shader({ fps: 30, passes: [fall, past, flight, clear, flakes, ball] })
