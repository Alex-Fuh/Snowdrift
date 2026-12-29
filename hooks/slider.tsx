import type { ClientModule } from 'claude-code'

import { clamp } from './sim'

type SliderProps = { value: number; low: number; high: number }
type Slider = { props: SliderProps; held?: number; isDown?: boolean }

const STEP = 5
/** Round in the desktop app, where a cell is some 7.8 by 20 points. */
const KNOB = 2.05
/** Room at the right end for the number. */
const NUMBER = 5
/** A border rounds a Box, a colored one would show as a line on a see-through fill. */
const CLEAR = '#00000000'

/** A bar to drag, with its number beside it. It posts each new value. */
const SliderView: ClientModule<SliderProps, { live: Slider }> = (props, surface) => {
  const { Box, Text } = surface.elements
  const live = surface.state?.live ?? { props }
  live.props = props
  // What was picked shows at once, until the setting has caught up with it.
  if (!live.isDown && live.held === props.value) live.held = undefined
  const wide = Math.max(surface.columns - NUMBER - KNOB, 1)

  if (surface.state === undefined) {
    surface.setState({ live })
    const pick = (wanted: number) => {
      const { value, low, high } = live.props
      const next = clamp(Math.round(wanted / STEP) * STEP, low, high)
      if (next === (live.held ?? value)) return
      live.held = next
      surface.post(next)
      surface.setState({ live })
    }
    surface.onPointer(event => {
      if (event.type === 'down' && event.button === 'left') live.isDown = true
      if (live.isDown && (event.type === 'down' || event.type === 'move')) {
        const { low, high } = live.props
        const room = Math.max(surface.columns - NUMBER - KNOB, 1)
        pick(low + (((event.fine?.x ?? event.x + 0.5) - KNOB / 2) / room) * (high - low))
      }
      if (event.type === 'up') {
        live.isDown = false
        surface.setState({ live })
      }
    })
    surface.onKey(event => {
      const way = event.key === 'right' || event.key === 'up' ? 1 : event.key === 'left' || event.key === 'down' ? -1 : 0
      if (way !== 0) pick((live.held ?? live.props.value) + way * STEP)
    })
  }

  const value = live.held ?? props.value
  const at = (one: number) => ((one - props.low) / (props.high - props.low)) * wide
  const zero = at(Math.max(props.low, 0))
  const bar = (left: number, width: number, color: string) => (
    <Box position="absolute" left={left} top={0.4} width={width} height={0.2} borderStyle="round" borderColor={CLEAR} backgroundColor={color} padding={0} />
  )
  return (
    <Box width={surface.columns} height={1}>
      {bar(0, wide + KNOB, 'promptBorder')}
      {bar(Math.min(zero, at(value)) + (props.low < 0 ? KNOB / 2 : 0), Math.abs(at(value) - zero) + (props.low < 0 ? 0 : KNOB / 2), 'suggestion')}
      <Box position="absolute" left={at(value)} top={0.1} width={KNOB} height={0.8} borderStyle="round" borderColor="#ffffff" backgroundColor="#ffffff" padding={0} />
      <Box position="absolute" right={0} top={0} width={NUMBER} height={1} justifyContent="flex-end">
        <Text tabular dimColor>
          {String(value)}
        </Text>
      </Box>
    </Box>
  )
}

export default SliderView
