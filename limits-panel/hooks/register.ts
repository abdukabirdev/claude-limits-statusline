// limits-panel: панель лимитов под строкой ввода, на месте статуслайна, и строки агентов в том же стиле.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import { PANEL_ROWS, clean, drawAgent, drawCompact, drawPanel, hex, modelName, perimeter } from './draw'
import type { Lang, Limit, PanelData } from './draw'
import { addSample, countLines, isStale } from './usage'
import type { History, SavedUsage } from './usage'

const TICK_MS = 250 // кадр анимации, пока Claude работает
const IDLE_EVERY = 4 // в покое рисуем каждый четвёртый кадр, то есть раз в секунду
const USAGE_MS = 1000
const GIT_MS = 5000
const WINDOW_MS = 60_000
const HISTORY_KEY = 'five-hour-history'

const lines = atom({ plugin: 'limits-panel', key: 'lines' } as const, { added: 0, removed: 0 })
const lastEffort = atom({ plugin: 'limits-panel', key: 'effort' } as const, null)

let data: PanelData | undefined
let lang: Lang = 'ru'
let phase = 0
let frame = 0
let panelWidth = 80
let isWorking = false
let isLoading = false
let usageAt = -Infinity
let gitAt = -Infinity
let git: { branch?: string; changed: number } = { changed: 0 }
let savedUsage: string | undefined
let history: History | undefined
let compact: { model: string; window: number; at: number } | undefined

const baseId = (model: string): string => model.replace(/\[.*\]$/, '') // без «[1m]»

async function loadGit($: EngineInterface, cwd: string): Promise<void> {
  try {
    const out = await $.process.run(['git', '--no-optional-locks', 'status', '--porcelain', '--branch'], { cwd, timeoutMs: 3000 })
    if (out.exitCode !== 0) {
      git = { changed: 0 }
      return
    }
    const [head = '', ...files] = out.stdout.split('\n').filter(Boolean)
    const name = head.replace(/^## (No commits yet on )?/, '').split('...')[0] ?? ''
    git = { branch: clean(name.startsWith('HEAD (') ? 'HEAD' : name.replace(/ \[.*$/, '')), changed: files.length }
  } catch {
    // git не установлен или долго отвечает: остаётся прошлое значение
  }
}

// Окно, при котором Claude Code сжимает переписку: бывает меньше полного окна модели
// (400k из 1M). От него же считает процент обычный статуслайн.
async function loadWindow($: EngineInterface, model: string, now: number): Promise<number | undefined> {
  if (compact?.model !== model || now - compact.at >= WINDOW_MS) {
    const { context } = await $.session.usage({ breakdown: 'summary' })
    const window = context.breakdown?.rawMaxTokens
    if (window) compact = { model, window, at: now }
  }
  return compact?.model === model ? compact.window : undefined
}

// Файл читает ограничитель ~/.claude/usage-gate.mjs: без него он не узнает, что лимит кончился.
// Пишем, только когда цифра этой сессии изменилась: простаивающая сессия не затирает свежую.
async function saveUsage($: EngineInterface, five: Limit, now: number): Promise<void> {
  const key = `${five.percent}|${five.resetsAt}`
  if (key === savedUsage) return
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  if (!home) return
  const path = `${home}/.claude/five_hour_usage.json`
  const next: SavedUsage = {
    pct: five.percent,
    ...(five.resetsAt === undefined ? {} : { resets_at: Math.round(five.resetsAt / 1000) }),
    written_at: Math.floor(now / 1000),
  }
  const isFirst = savedUsage === undefined
  if (!isFirst || !isStale(next, await $.fs.read(path).catch(() => ''))) await $.fs.write(path, JSON.stringify(next))
  savedUsage = key
}

async function loadHistory($: EngineInterface, five: Limit, now: number): Promise<void> {
  if (five.resetsAt === undefined) return
  const stored = (await $.store.get(HISTORY_KEY)) as History | undefined
  const next = addSample(stored, five.percent, five.resetsAt, now)
  if (next !== stored) await $.store.set(HISTORY_KEY, next)
  history = next
}

// Усилие последнего запроса; до первого запроса или после смены модели то, что задано в настройках.
async function loadEffort($: EngineInterface, model: string): Promise<string | undefined> {
  const id = baseId(model)
  const last = await read($, lastEffort)
  if (last?.model === id) return last.level ?? undefined
  const { modelSettings, effortLevel } = (await $.settings.read()) as {
    modelSettings?: Record<string, { effortLevel?: string }>
    effortLevel?: string
  }
  return modelSettings?.[id]?.effortLevel ?? effortLevel
}

async function load($: EngineInterface): Promise<void> {
  if (isLoading) return
  const now = await $.clock.now()
  if (now - usageAt < USAGE_MS - 50) return
  isLoading = true
  try {
    usageAt = now
    const [usage, model, cwd] = await Promise.all([$.session.usage(), $.session.model(), $.session.cwd()])
    if (now - gitAt >= GIT_MS) {
      gitAt = now
      await loadGit($, cwd)
    }
    const used = usage.context.tokens
    const window = (used === undefined ? undefined : await loadWindow($, model, now)) ?? usage.context.window
    const limit = (kind: string): Limit | undefined => {
      const found = usage.rateLimits.find(r => r.kind === kind)
      if (!found) return undefined
      const at = found.resetsAt ? Date.parse(found.resetsAt) : NaN
      return { percent: found.percentUsed, ...(Number.isFinite(at) ? { resetsAt: at } : {}) }
    }
    const five = limit('five_hour')
    if (five) {
      // Сбой записи не должен гасить панель: следующая секунда попробует снова.
      await saveUsage($, five, now).catch(error => $.ui.log(`five_hour_usage.json: ${String(error)}`))
      await loadHistory($, five, now).catch(() => undefined)
    }
    const { added, removed } = await read($, lines)
    data = {
      now,
      model: modelName(model),
      effort: await loadEffort($, model).catch(() => undefined),
      folder: cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd,
      branch: git.branch,
      changed: git.changed,
      added,
      removed,
      startedAt: usage.startedAt,
      context: { window, ...(used === undefined ? {} : { tokens: used, percent: Math.min(100, (used / window) * 100) }) },
      five,
      week: limit('seven_day'),
      history: history?.samples.map(s => s.pct),
    }
  } finally {
    isLoading = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    if ((await $.env.get('STATUSLINE_LANG'))?.toLowerCase().startsWith('en')) lang = 'en'
    let isBusy = false
    $.clock.every(TICK_MS, async () => {
      if (isBusy) return
      isBusy = true
      try {
        frame += 1
        if (!isWorking && frame % IDLE_EVERY !== 0) return
        phase = (phase + (isWorking ? 3 : 2)) % perimeter(panelWidth)
        await load($)
        $.ui.invalidate('ui.render')
      } catch {
        // Не вышло обновить: остаются прошлые цифры, следующий кадр попробует снова.
      } finally {
        isBusy = false
      }
    })
    return started
  })

  // Уровень усилия виден только в запросах к модели: события classic.* пользовательским модам не отдают.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) {
      const now = { model: baseId(e.model), level: e.effort === undefined ? null : String(e.effort) }
      await update($, lastEffort, was => (was?.model === now.model && was.level === now.level ? was : now))
    }
    return yield* next(e)
  })

  // Сколько строк добавили и удалили правки, как считал статуслайн. На сам вызов не влияет.
  on('tool.call', { tool: ['Edit', 'Write'] }, async ($, e, next) => {
    const ran = await next(e)
    const { added, removed } = ran.deny === undefined && !ran.isError ? countLines(ran.result) : { added: 0, removed: 0 }
    if (added || removed) await update($, lines, was => ({ added: was.added + added, removed: was.removed + removed }))
    return ran
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    isWorking = e.props.isWorking
    if (e.props.maxRows < 1) return next(e)
    if (!data) await load($)
    if (!data) return next(e)

    panelWidth = Math.max(1, Math.floor(e.props.columns))
    const rows =
      e.props.maxRows < PANEL_ROWS ? [drawCompact(data, panelWidth, lang)] : drawPanel(data, panelWidth, phase, lang)

    const { Box, Text } = $.ui.resolve(e)
    return Box({
      flexDirection: 'column',
      children: rows.map(line =>
        Text({
          wrap: 'truncate',
          children: line.map(seg =>
            Text({ color: hex(seg.color), bold: seg.bold ?? false, children: [seg.text] }),
          ),
        }),
      ),
    })
  })

  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const body = drawAgent(e.props, e.props.columns ?? 80, await $.clock.now(), frame, lang)
    return next({ ...e, props: { ...e.props, body } })
  })
}
