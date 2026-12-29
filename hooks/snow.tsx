import type { ClientModule } from 'claude-code'

import { createSnow, stepSnow } from './sim'
import type { Snow, Weather } from './sim'

type SnowProps = { weather: Weather; columns: number; rows: number; limit: number; pause: boolean; clears: number }
type Live = { props: SnowProps; snow: Snow }

const STEP = 100
const COLORS = ['#7f93ad', '#9db4d0', '#c2d6ec'] as const
const PILE = '#c2d6ec'
const BLOCKS = ' ▁▂▃▄▅▆▇█'

const glyphs = (size: number) => (size < 34 ? '..·' : size < 67 ? '·+*' : '*❅❆')

const create = ({ weather, columns, rows, limit }: SnowProps) =>
  createSnow(columns, rows, limit, weather.settle ? limit * 0.2 : 0)

/** The falling snow of the terminal: behind the interface, or as a strip above the prompt. */
const Snowfall: ClientModule<SnowProps, { live: Live }> = (props, surface) => {
  const { Box, Text } = surface.elements
  const live = surface.state?.live ?? { props, snow: create(props) }
  const old = live.props
  live.props = props
  if (old.columns !== props.columns || old.rows !== props.rows) live.snow = create(props)
  live.snow.limit = props.limit
  if (old.clears !== props.clears) live.snow.pile.fill(0)

  if (surface.state === undefined) {
    stepSnow(live.snow, props.weather, 0)
    surface.setState({ live })
    surface.every(STEP, () => {
      if (surface.isMotionReduced || (live.props.pause && !surface.isWindowFocused)) return
      stepSnow(live.snow, live.props.weather, STEP / 1000)
      surface.setState({ live })
    })
  }

  const { snow } = live
  const marks = glyphs(props.weather.size)
  const cells = Array.from({ length: snow.height }, () => Array<[string, string]>(snow.width).fill([' ', '']))
  const put = (x: number, y: number, glyph: string, color: string) => {
    const line = cells[y]
    if (line) line[x] = [glyph, color]
  }
  for (const one of snow.flakes) {
    put(Math.floor(one.x), Math.floor(one.y), marks[one.depth] ?? '*', COLORS[one.depth] ?? PILE)
  }
  snow.pile.forEach((height, x) => {
    for (let up = 0; up < height; up++) {
      const block = BLOCKS[Math.min(8, Math.round((height - up) * 8))] ?? ' '
      if (block !== ' ') put(x, snow.height - 1 - up, block, PILE)
    }
  })

  return (
    <Box flexDirection="column">
      {cells.map(line => {
        const runs: { text: string; color: string }[] = []
        for (const [glyph, color] of line) {
          const last = runs.at(-1)
          if (last && (last.color === color || glyph === ' ')) last.text += glyph
          else runs.push({ text: glyph, color })
        }
        return (
          <Text wrap="clip">
            {runs.map(run => (run.color === '' ? <Text>{run.text}</Text> : <Text color={run.color}>{run.text}</Text>))}
          </Text>
        )
      })}
    </Box>
  )
}

export default Snowfall
