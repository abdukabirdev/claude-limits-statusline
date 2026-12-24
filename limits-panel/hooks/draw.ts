// Чистая отрисовка: данные -> цветные куски текста. Без обращений к Claude Code.

export type RGB = readonly [number, number, number]
export type Seg = { text: string; color: RGB; bold?: boolean }
export type Line = Seg[]

export type Limit = { percent: number; resetsAt?: number } // resetsAt в мс
export type PanelData = {
  now: number
  model: string
  effort?: string
  folder: string
  branch?: string
  changed: number
  added?: number // строк добавлено и удалено за сессию
  removed?: number
  startedAt?: number
  context?: { percent?: number; tokens?: number; window: number }
  five?: Limit
  week?: Limit
  history?: readonly number[] // расход пяти часов по ходу окна, в процентах
}

export type AgentData = {
  type: string
  name?: string
  label: string
  status: string
  startTime: number
  tokenCount: number
  parentId?: string
}

// ---------- цвета: меняй здесь

export const C = {
  frame: [48, 92, 70] as RGB, // рамка в покое
  glow: [190, 250, 210] as RGB, // блик, бегущий по рамке
  accent: [134, 232, 165] as RGB,
  text: [220, 238, 227] as RGB,
  muted: [134, 164, 148] as RGB,
  track: [40, 60, 50] as RGB,
  alarm: [255, 107, 129] as RGB,
  alarmDark: [128, 52, 74] as RGB,
}

// Цвет шкалы и процента по расходу: до 50% зелёный, до 75% жёлтый, до 90% оранжевый, дальше красный.
const LEVELS: { below: number; from: RGB; to: RGB }[] = [
  { below: 50, from: [44, 122, 84], to: [134, 232, 165] },
  { below: 75, from: [140, 118, 46], to: [249, 222, 120] },
  { below: 90, from: [146, 86, 42], to: [251, 172, 104] },
  { below: Infinity, from: C.alarmDark, to: C.alarm },
]
const level = (percent: number) => LEVELS.find(l => percent < l.below) ?? LEVELS[LEVELS.length - 1]!

const FRAME_ALARM = 95 // с этого процента краснеет рамка
const COMPACT_WARNING = 80 // с этого процента контекста мигает «скоро сжатие»
const GLOW_SIZE = 9 // ширина блика в символах
export const PANEL_ROWS = 5
const MIN_PANEL_WIDTH = 48

// ---------- слова

const WORDS = {
  ru: {
    days: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
    d: 'д', h: 'ч', m: 'м', s: 'с',
    context: 'контекст', five: '5 часов', week: 'неделя',
    shortContext: 'конт', shortFive: '5ч', shortWeek: 'нед',
    of: 'из', reset: 'сброс', in: 'через', until: 'хватит до', atReset: 'к сбросу', perDay: '%/день', compactSoon: 'скоро сжатие',
    wait: 'появится после первого ответа',
  },
  en: {
    days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    d: 'd', h: 'h', m: 'm', s: 's',
    context: 'context', five: '5 hours', week: 'week',
    shortContext: 'ctx', shortFive: '5h', shortWeek: 'wk',
    of: 'of', reset: 'resets', in: 'in', until: 'lasts until', atReset: 'at reset', perDay: '%/day', compactSoon: 'compaction soon',
    wait: 'shown after the first reply',
  },
}
export type Lang = keyof typeof WORDS

// ---------- мелочи

const mix = (a: RGB, b: RGB, k: number): RGB => {
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * k)
  return [at(0), at(1), at(2)]
}

export const hex = (c: RGB): string => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')

const charWidth = (ch: string): number => {
  const c = ch.codePointAt(0) ?? 0
  if (/\p{M}/u.test(ch) || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f)) return 0
  const isWide =
    (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd)
  return isWide ? 2 : 1
}

export const width = (s: string): number => [...s].reduce((n, ch) => n + charWidth(ch), 0)
export const lineWidth = (line: Line): number => line.reduce((n, seg) => n + width(seg.text), 0)

// Убирает управляющие символы: имена веток и подписи агентов приходят извне.
export const clean = (s: string): string =>
  s.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').trim()

export const cut = (s: string, max: number): string => {
  if (width(s) <= max) return s
  if (max <= 0) return ''
  let out = ''
  let used = 0
  for (const ch of s) {
    if (used + charWidth(ch) > max - 1) break
    out += ch
    used += charWidth(ch)
  }
  return out + '…'
}

const two = (n: number) => String(n).padStart(2, '0')
const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${two(d.getHours())}:${two(d.getMinutes())}`
}

const span = (ms: number, lang: Lang): string => {
  const w = WORDS[lang]
  const min = Math.max(0, Math.floor(ms / 60_000))
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  if (d > 0) return `${d}${w.d} ${h}${w.h}`
  if (h > 0) return `${h}${w.h} ${min % 60}${w.m}`
  return `${min}${w.m}`
}

const tokens = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`
  return String(n)
}

// "claude-opus-5-6[1m]" -> "Opus 5.6"
export const modelName = (id: string): string => {
  const m = /^(?:.*\.)?claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id)
  if (!m?.[1]) return clean(id)
  return `${m[1][0]?.toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`
}

// ---------- содержимое панели

const bar = (percent: number, size: number): Line => {
  const p = Math.max(0, Math.min(100, percent))
  const full = p > 0 ? Math.max(1, Math.round((p / 100) * size)) : 0
  const { from, to } = level(percent)
  const line: Line = []
  for (let i = 0; i < full; i++) line.push({ text: '━', color: mix(from, to, size > 1 ? i / (size - 1) : 1) })
  if (full < size) line.push({ text: '─'.repeat(size - full), color: C.track })
  return line
}

// Чем больше rank, тем раньше кусок исчезает в узком окне.
// line нужен, когда внутри куска несколько цветов.
type Detail = { text: string; color: RGB; rank: number; line?: Line }

const fitDetails = (details: Detail[], room: number): Line => {
  let left = details
  const size = (list: Detail[]) => list.reduce((n, d) => n + width(d.text), 0) + Math.max(0, list.length - 1) * 3
  while (left.length && size(left) > room) {
    const worst = Math.max(...left.map(d => d.rank))
    left = left.filter(d => d.rank !== worst)
  }
  return left.flatMap((d, i): Line => [...(i ? [{ text: ' · ', color: C.frame }] : []), ...(d.line ?? [{ text: d.text, color: d.color }])])
}

const meter = (label: string, percent: number | undefined, details: Detail[], room: number): Line => {
  const size = Math.max(8, Math.min(30, Math.floor(room * 0.24)))
  const line: Line = [{ text: label.padEnd(10), color: C.muted }]
  if (percent === undefined) line.push({ text: '─'.repeat(size), color: C.track }, { text: '    —  ', color: C.muted })
  else
    line.push(...bar(percent, size), {
      text: `${Math.round(percent)}%`.padStart(5) + '  ',
      color: level(percent).to,
      bold: true,
    })
  return [...line, ...fitDetails(details, room - lineWidth(line))]
}

const SPARK = '▁▂▃▄▅▆▇█'
const sparkline = (values: readonly number[]): Line =>
  values.map(v => ({
    text: SPARK[Math.max(0, Math.min(SPARK.length - 1, Math.floor((v / 100) * SPARK.length)))] ?? '',
    color: level(v).to,
  }))

// Когда закончится пятичасовой лимит при нынешнем темпе.
export const forecast = (five: Limit, now: number): { runsOutAt?: number; atReset?: number } => {
  if (five.resetsAt === undefined || five.resetsAt <= now || five.percent <= 0 || five.percent >= 100) return {}
  const elapsed = now - (five.resetsAt - 5 * 3_600_000)
  if (elapsed < 15 * 60_000) return {}
  const rate = five.percent / elapsed
  const atReset = five.percent + rate * (five.resetsAt - now)
  return atReset >= 100 ? { runsOutAt: now + (100 - five.percent) / rate } : { atReset }
}

const contextRow = (data: PanelData, room: number, lang: Lang): Line => {
  const ctx = data.context
  const details: Detail[] = []
  if (ctx?.tokens !== undefined)
    details.push({ text: `${tokens(ctx.tokens)} ${WORDS[lang].of} ${tokens(ctx.window)}`, color: C.muted, rank: 2 })
  if ((ctx?.percent ?? 0) >= COMPACT_WARNING)
    details.push({ text: `▲ ${WORDS[lang].compactSoon}`, color: Math.floor(data.now / 1000) % 2 ? C.alarm : C.alarmDark, rank: 1 })
  return meter(WORDS[lang].context, ctx?.percent, details, room)
}

const fiveRow = (data: PanelData, room: number, lang: Lang): Line => {
  const w = WORDS[lang]
  const five = data.five
  if (!five) return meter(w.five, undefined, [{ text: w.wait, color: C.muted, rank: 1 }], room)
  const details: Detail[] = []
  if (data.history && data.history.length >= 2) {
    const line = sparkline(data.history.slice(-8))
    details.push({ text: line.map(s => s.text).join(''), color: C.accent, rank: 4, line })
  }
  if (five.resetsAt !== undefined) {
    details.push({ text: `${w.reset} ${hhmm(five.resetsAt)}`, color: C.muted, rank: 2 })
    details.push({ text: `${w.in} ${span(five.resetsAt - data.now, lang)}`, color: C.muted, rank: 3 })
  }
  const f = forecast(five, data.now)
  if (f.runsOutAt !== undefined) details.push({ text: `${w.until} ~${hhmm(f.runsOutAt)}`, color: C.alarm, rank: 1 })
  else if (f.atReset !== undefined) details.push({ text: `${w.atReset} ~${Math.round(f.atReset)}%`, color: level(f.atReset).to, rank: 1 })
  return meter(w.five, five.percent, details, room)
}

const weekRow = (data: PanelData, room: number, lang: Lang): Line => {
  const w = WORDS[lang]
  const week = data.week
  if (!week) return meter(w.week, undefined, [], room)
  const details: Detail[] = []
  if (week.resetsAt !== undefined) {
    const left = week.resetsAt - data.now
    details.push({ text: `${w.reset} ${w.days[new Date(week.resetsAt).getDay()]} ${hhmm(week.resetsAt)}`, color: C.muted, rank: 2 })
    details.push({ text: `${w.in} ${span(left, lang)}`, color: C.muted, rank: 3 })
    if (left >= 86_400_000) {
      const perDay = Math.max(0, 100 - week.percent) / (left / 86_400_000)
      details.push({ text: `≈${Math.round(perDay)}${w.perDay}`, color: level(100 - Math.min(100, perDay * 5)).to, rank: 1 })
    }
  }
  return meter(w.week, week.percent, details, room)
}

// ---------- рамка

// Соседние символы одного цвета склеиваются, чтобы дерево было маленьким.
const merge = (line: Line): Line => {
  const out: Line = []
  for (const seg of line) {
    const last = out[out.length - 1]
    if (last && last.bold === seg.bold && hex(last.color) === hex(seg.color)) last.text += seg.text
    else out.push({ ...seg })
  }
  return out
}

export const perimeter = (w: number): number => 2 * w + 2 * (PANEL_ROWS - 2)

export function drawPanel(data: PanelData, w: number, phase: number, lang: Lang): Line[] {
  if (w < MIN_PANEL_WIDTH) return [drawCompact(data, w, lang)]

  const isAlarm = Math.max(data.five?.percent ?? 0, data.week?.percent ?? 0) >= FRAME_ALARM
  const base = isAlarm ? C.alarmDark : C.frame
  const glow = isAlarm ? C.alarm : C.glow
  const total = perimeter(w)
  // Место символа на контуре: по часовой стрелке от левого верхнего угла.
  const edge = (index: number, text: string): Seg => {
    const raw = Math.abs(index - (((phase % total) + total) % total))
    const far = Math.min(raw, total - raw)
    const k = Math.round(Math.exp(-((far / GLOW_SIZE) ** 2)) * 8) / 8
    return { text, color: mix(base, glow, k) }
  }

  // Горизонталь с подписями: ╭─ слева ───── справа ─╮
  const rail = (ends: [string, string], left: Line, right: Line, indexAt: (x: number) => number): Line => {
    const line: Line = [edge(indexAt(0), ends[0]), edge(indexAt(1), '─'), ...left]
    let x = 2 + lineWidth(left)
    const stop = w - 2 - lineWidth(right)
    for (; x < stop; x++) line.push(edge(indexAt(x), '─'))
    return merge([...line, ...right, edge(indexAt(w - 2), '─'), edge(indexAt(w - 1), ends[1])])
  }

  const space = w - 7 // углы, черточки и хотя бы 3 символа рамки между подписями
  const model = cut(data.model, 24)
  const left: Line = [{ text: ' ◆ ', color: C.accent }, { text: model, color: C.text, bold: true }]
  if (data.effort) left.push({ text: ` · ${clean(data.effort)}`, color: C.muted })
  left.push({ text: ' ', color: C.muted })

  const room = space - lineWidth(left)
  const changed = data.branch ? (data.changed ? ` ●${data.changed}` : ' ✓') : ''
  const folder = cut(clean(data.folder), Math.max(4, Math.floor(room / 2) - 2))
  const branchRoom = room - width(folder) - width(changed) - 5
  const right: Line = [{ text: ` ${folder}`, color: C.text }]
  if (data.branch && branchRoom >= 4) {
    right.push({ text: ` ⎇ ${cut(clean(data.branch), branchRoom)}`, color: C.muted })
    if (changed) right.push({ text: changed, color: C.accent })
  }
  right.push({ text: ' ', color: C.muted })

  const inside = w - 6
  const body = (row: Line, y: number): Line =>
    merge([
      edge(total - y, '│'),
      { text: '  ', color: C.muted },
      ...row,
      { text: ' '.repeat(Math.max(0, inside - lineWidth(row)) + 2), color: C.muted },
      edge(w - 1 + y, '│'),
    ])

  const facts = [
    ...(data.startedAt === undefined ? [] : [span(data.now - data.startedAt, lang)]),
    ...(data.added || data.removed ? [`+${data.added ?? 0} −${data.removed ?? 0}`] : []),
  ].join(' · ')
  const age: Line = facts ? [{ text: ` ${facts} `, color: C.muted }] : []
  return [
    rail(['╭', '╮'], left, right, x => x),
    body(contextRow(data, inside, lang), 1),
    body(fiveRow(data, inside, lang), 2),
    body(weekRow(data, inside, lang), 3),
    rail(['╰', '╯'], age, [{ text: ` ${hhmm(data.now)} `, color: C.text }], x => 2 * w + PANEL_ROWS - 3 - x),
  ]
}

// Одна строка для узкого или низкого окна.
export function drawCompact(data: PanelData, w: number, lang: Lang): Line {
  const words = WORDS[lang]
  const line: Line = []
  const add = (label: string, percent: number | undefined) => {
    const value = percent === undefined ? '—' : `${Math.round(percent)}%`
    const next: Line = [
      { text: `${line.length ? ' · ' : ''}${label} `, color: C.muted },
      { text: value, color: percent === undefined ? C.muted : level(percent).to, bold: true },
    ]
    if (lineWidth(line) + lineWidth(next) <= w) line.push(...next)
  }
  add(words.shortFive, data.five?.percent)
  add(words.shortWeek, data.week?.percent)
  add(words.shortContext, data.context?.percent)
  return line
}

// ---------- строка агента (ANSI: поле body умеет цвета)

const SPIN = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

const icon = (status: string, frame: number): Seg => {
  switch (status) {
    case 'running': return { text: SPIN[frame % SPIN.length] ?? '•', color: C.accent }
    case 'completed': return { text: '✓', color: C.accent }
    case 'failed':
    case 'killed': return { text: '×', color: C.alarm }
    default: return { text: '·', color: C.muted } // ждёт
  }
}

const elapsed = (ms: number, lang: Lang): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s >= 3600) return span(ms, lang)
  const w = WORDS[lang]
  return s >= 60 ? `${Math.floor(s / 60)}${w.m} ${two(s % 60)}${w.s}` : `${s}${w.s}`
}

export function drawAgent(agent: AgentData, columns: number, now: number, frame: number, lang: Lang): string {
  const w = Math.max(12, columns - (agent.parentId ? 4 : 0))
  // У завершённого агента время окончания неизвестно, поэтому счётчик не показываем.
  const isLive = agent.status === 'running' || agent.status === 'waiting'
  const facts = [
    ...(isLive && agent.startTime > 0 ? [elapsed(now - agent.startTime, lang)] : []),
    ...(agent.tokenCount > 0 ? [`↓ ${tokens(agent.tokenCount)}`] : []),
  ].join(' · ')
  const right = facts && w >= 50 ? ` ${facts} ` : ''
  const name = cut(clean(agent.name || agent.type), Math.min(20, Math.floor(w / 3)))
  const head: Line = [
    { text: ' ', color: C.muted },
    icon(agent.status, frame),
    { text: ` ${name}  `, color: isLive ? C.accent : C.muted },
  ]
  const room = w - lineWidth(head) - width(right)
  const label = cut(clean(agent.label), Math.max(0, room - 1))
  const line: Line = [
    ...head,
    { text: label, color: isLive ? C.text : C.muted },
    { text: ' '.repeat(Math.max(0, room - width(label))), color: C.muted },
    { text: right, color: C.muted },
  ]
  return line.map(s => `\x1b[38;2;${s.color.join(';')}m${s.text}`).join('') + '\x1b[0m'
}
