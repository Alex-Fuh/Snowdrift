import {
  buffer, clamp, dt, first, floor, fract, length, max, mix, picture, px, scene, shader, shapes, sin, size, smoothstep, step,
  values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const set = values({ amount: [0, 1], speed: [0, 1], wind: [-1, 1], size: [0, 1] })

const FLAKES = 420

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

// shortcut: backdrop-60.ts is this file at 60 frames a second, change both; share the code once a shader may import another file.
export default shader({ fps: 30, passes: [fall, clear, flakes] })
