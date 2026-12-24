// limits-panel: панель лимитов над строкой ввода и строки агентов в том же стиле.

import type { EngineInterface, Register } from 'claude-code'
import { C, PANEL_ROWS, clean, drawAgent, drawCompact, drawPanel, hex, modelName, perimeter } from './draw'
import type { Lang, Limit, PanelData } from './draw'

const TICK_MS = 250 // кадр анимации, пока Claude работает
const IDLE_EVERY = 4 // в покое рисуем каждый четвёртый кадр, то есть раз в секунду
const USAGE_MS = 1000
const GIT_MS = 5000

let data: PanelData | undefined
let lang: Lang = 'ru'
let effort: string | undefined
let phase = 0
let frame = 0
let panelWidth = 80
let isWorking = false
let isLoading = false
let usageAt = -Infinity
let gitAt = -Infinity
let git: { branch?: string; changed: number } = { changed: 0 }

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
    git = { changed: 0 } // git не установлен или долго отвечает
  }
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
    const limit = (kind: string): Limit | undefined => {
      const found = usage.rateLimits.find(r => r.kind === kind)
      if (!found) return undefined
      const at = found.resetsAt ? Date.parse(found.resetsAt) : NaN
      return { percent: found.percentUsed, ...(Number.isFinite(at) ? { resetsAt: at } : {}) }
    }
    data = {
      now,
      model: modelName(model),
      effort,
      folder: cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd,
      branch: git.branch,
      changed: git.changed,
      startedAt: usage.startedAt,
      context: usage.context,
      five: limit('five_hour'),
      week: limit('seven_day'),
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

  // Уровень усилия Claude Code сообщает вместе с вызовами инструментов и в конце ответа.
  on('classic.PostToolUse', async ($, e, next) => {
    if (!e.agent_id && e.effort) effort = e.effort.level
    return next(e)
  })
  on('classic.Stop', async ($, e, next) => {
    if (!e.agent_id && e.effort) effort = e.effort.level
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    isWorking = e.props.isWorking
    if (e.surface !== 'terminal' || e.props.hasSurvey || e.props.isCollapsed) return next(e)
    if (!data) await load($)
    if (!data) return next(e)

    panelWidth = Math.max(1, Math.floor(e.props.bodyColumns))
    const lines =
      e.props.maxRows < PANEL_ROWS ? [drawCompact(data, panelWidth, lang)] : drawPanel(data, panelWidth, phase, lang)

    const { Box, Text } = $.ui.resolve(e)
    const backgroundColor = hex(C.background)
    return Box({
      flexDirection: 'column',
      children: lines.map(line =>
        Text({
          wrap: 'truncate',
          children: line.map(seg =>
            Text({ color: hex(seg.color), backgroundColor, bold: seg.bold ?? false, children: [seg.text] }),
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
