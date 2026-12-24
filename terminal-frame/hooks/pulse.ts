// Счётчики сессии и содержимое панели /pulse.

export type Pulse = {
  tools: Map<string, number>
  files: Map<string, number>
  errors: number
  turns: number[] // длительность ответов, мс
}

export const createPulse = (): Pulse => ({ tools: new Map(), files: new Map(), errors: 0, turns: [] })

const KINDS: Record<string, string> = {
  Read: 'чтение', Glob: 'поиск', Grep: 'поиск', Edit: 'правки', MultiEdit: 'правки', Write: 'новые файлы', NotebookEdit: 'правки',
  Bash: 'команды', PowerShell: 'команды', Task: 'агенты', Agent: 'агенты', WebFetch: 'интернет', WebSearch: 'интернет',
}
const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

const add = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1)

export function countTool(pulse: Pulse, tool: string, input: unknown): void {
  add(pulse.tools, Object.hasOwn(KINDS, tool) ? (KINDS[tool] ?? 'другое') : 'другое')
  if (!EDITS.has(tool) || typeof input !== 'object' || input === null) return
  const path = 'file_path' in input ? input.file_path : undefined
  if (typeof path === 'string') add(pulse.files, path.split(/[\\/]/).pop() || path)
}

export const span = (ms: number): string => {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}с`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}м ${s % 60}с` : `${Math.floor(m / 60)}ч ${m % 60}м`
}

const plural = (n: number, one: string, few: string, many: string): string => {
  const tens = n % 100
  const last = n % 10
  if (tens > 10 && tens < 20) return many
  return last === 1 ? one : last >= 2 && last <= 4 ? few : many
}

export type Piece = { text: string; color: string; bold?: boolean }

const COLORS = ['#ffce7a', '#6fcde8', '#b7a2ff', '#5ee6a8', '#ff9fb0', '#9fd6ff', '#c3cfd1']
const TEXT = '#d7dee0'
const DIM = '#8d9ea1'
const SPARK = [...'▁▂▃▄▅▆▇█']
const clean = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
const cut = (s: string, max: number) => (s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s)

export function drawPulse(pulse: Pulse, columns: number): Piece[][] {
  const top = (map: Map<string, number>, n: number) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n)
  const actions = [...pulse.tools.values()].reduce((a, b) => a + b, 0)
  const worked = pulse.turns.reduce((a, b) => a + b, 0)
  const rows: Piece[][] = [
    [
      { text: String(actions), color: COLORS[0] ?? TEXT, bold: true }, { text: ` ${plural(actions, 'действие', 'действия', 'действий')}   `, color: DIM },
      { text: String(pulse.turns.length), color: COLORS[1] ?? TEXT, bold: true }, { text: ` ${plural(pulse.turns.length, 'ответ', 'ответа', 'ответов')}   `, color: DIM },
      { text: String(pulse.errors), color: pulse.errors ? '#ff6b81' : TEXT, bold: true }, { text: ` ${plural(pulse.errors, 'ошибка', 'ошибки', 'ошибок')}`, color: DIM },
    ],
    [{ text: 'Claude работал ', color: DIM }, { text: span(worked), color: TEXT, bold: true }],
  ]

  const tools = top(pulse.tools, 7)
  if (tools.length) {
    rows.push([], [{ text: 'Чем занимался', color: COLORS[2] ?? TEXT, bold: true }])
    const size = Math.max(4, Math.min(28, columns - 20))
    const most = tools[0]?.[1] ?? 1
    tools.forEach(([name, n], i) => {
      const full = Math.max(1, Math.round((n / most) * size))
      rows.push([
        { text: name.padEnd(13), color: DIM },
        { text: '━'.repeat(full), color: COLORS[i % COLORS.length] ?? TEXT },
        { text: ` ${n}`, color: TEXT },
      ])
    })
  }

  const files = top(pulse.files, 5)
  if (files.length) {
    rows.push([], [{ text: 'Чаще всего правил', color: COLORS[2] ?? TEXT, bold: true }])
    for (const [name, n] of files) rows.push([{ text: `${String(n).padStart(3)}  `, color: COLORS[0] ?? TEXT }, { text: cut(clean(name), columns - 6), color: TEXT }])
  }

  if (pulse.turns.length > 1) {
    const last = pulse.turns.slice(-Math.max(5, Math.min(40, columns - 4)))
    const most = Math.max(...last)
    rows.push([], [{ text: 'Длина ответов', color: COLORS[2] ?? TEXT, bold: true }])
    rows.push([{ text: last.map(ms => SPARK[Math.min(7, Math.floor((ms / most) * 7.99))]).join(''), color: COLORS[3] ?? TEXT }])
    rows.push([{ text: `самый долгий ${span(Math.max(...pulse.turns))}`, color: DIM }])
  }
  if (!actions && !pulse.turns.length) rows.push([], [{ text: 'Пока пусто. Дай Claude задачу, и тут появятся цифры.', color: DIM }])
  return rows
}
