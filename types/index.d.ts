export type SnowSettings = {
  on: boolean
  amount: number
  speed: number
  wind: number
  size: number
  settle: boolean
  interaction: boolean
}

declare module 'claude-code' {
  interface PluginState {
    snowdrift: {
      settings: Shaped<SnowSettings>
      clears: number
      hasBand: boolean
    }
  }
}
