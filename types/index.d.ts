export type SnowSettings = {
  on: boolean
  amount: number
  speed: number
  wind: number
  size: number
  settle: boolean
  interaction: boolean
  /** Hold still while another window has the focus. */
  pause: boolean
}

declare module 'claude-code' {
  interface PluginState {
    snowdrift: {
      settings: Shaped<SnowSettings>
      clears: number
      nudge: boolean
    }
  }
}
