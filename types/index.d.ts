export type SnowSettings = {
  on: boolean
  amount: number
  speed: number
  wind: number
  size: number
  /** How high the settled snow gets. */
  height: number
  /** Frames a second of the flakes in the desktop app. */
  fps: 30 | 60
  settle: boolean
  interaction: boolean
  /** Hold still while another window has the focus. */
  pause: boolean
}

/** The ball the backdrop goes on drawing where the drift ends. */
export type HighBall = {
  /** Its radius in points: above zero in the hand, below zero in flight, zero for none. */
  ball: number
  /** How many rows above the prompt box it was let go. */
  rows: number
  /** How many rows above the prompt box the drift ends. */
  edge: number
  /** How many columns the prompt box is wide. */
  columns: number
}

declare module 'claude-code' {
  interface PluginState {
    snowdrift: {
      settings: Shaped<SnowSettings>
      clears: number
      nudge: boolean
      high: HighBall
    }
  }
}
