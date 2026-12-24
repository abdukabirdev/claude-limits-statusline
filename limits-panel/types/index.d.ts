export type Lines = { added: number; removed: number }
export type Effort = { model: string; level: string | null }

declare module 'claude-code' {
  interface PluginState {
    'limits-panel': { lines: Lines; effort: Effort | null }
  }
}
