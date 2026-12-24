// terminal-frame: изумрудное оформление Claude Code.
//
// Правило мода: родные строки Claude Code остаются целиком (`next(e)`), украшения
// добавляются рядом. Диалоги разрешений и вопросов мод не трогает.

import type { Register } from 'claude-code'
import { PLACEHOLDER, WAVE_WIDTH, backgroundHint, drawWave, glowLine, spinnerWord } from './decor'
import { drawScene, encode } from './scene'

const TICK_MS = 200 // кадр рамки, пока Claude работает
const IDLE_EVERY = 5 // в покое кадр раз в секунду
const WORK_SPEED = 2 // во сколько раз быстрее движение за работой
const WAVE_MS = 120
const WAVE_RETRY = 8 // сколько кадров ждать, если волны нет на экране

const SCENE = 'scene'
const WAVE = 'wave'
let size = { columns: 0, rows: 0 }
let time = 0
let tick = 0
let isWorking = false
let waveSite: string | undefined
let waveTime = 0
let waveWait = 0

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)

    let isSceneBusy = false
    $.clock.every(TICK_MS, async () => {
      tick += 1
      if (isSceneBusy || size.columns === 0) return
      if (!isWorking && tick % IDLE_EVERY !== 0) return
      isSceneBusy = true
      try {
        time += (TICK_MS / 1000) * (isWorking ? WORK_SPEED : IDLE_EVERY)
        // Перекрашивает только этот слой, остальной интерфейс не перерисовывается.
        await $.ui.blit({ requestId: 'site:underlay', key: SCENE, ...size, cells: encode(drawScene(size.columns, size.rows, time)) })
      } catch {
        // Слоя сейчас нет на экране: рисовать нечего.
      } finally {
        isSceneBusy = false
      }
    })

    let isWaveBusy = false
    $.clock.every(WAVE_MS, async () => {
      if (isWaveBusy || waveSite === undefined) return
      if (waveWait > 0) {
        waveWait -= 1
        return
      }
      isWaveBusy = true
      try {
        waveTime += WAVE_MS / 1000
        const { deny } = await $.ui.blit({ requestId: waveSite, key: WAVE, cells: encode(drawWave(waveTime)) })
        if (deny !== undefined) waveWait = WAVE_RETRY
      } catch {
        waveWait = WAVE_RETRY
      } finally {
        isWaveBusy = false
      }
    })
    return started
  })

  // ---------- рамка и искры под интерфейсом

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    isWorking = e.props.isWorking
    // Больше 512 x 256 ячеек Raster не принимает.
    size = { columns: Math.min(512, e.props.columns), rows: Math.min(256, e.props.rows) }
    const { Box, Raster } = $.ui.resolve(e)
    return Box({
      children: [Raster({ key: SCENE, ...size, cells: encode(drawScene(size.columns, size.rows, time)) })],
    })
  })

  // ---------- «Думаю… (1m 37s · ↓ 10.8k tokens)» и волна под ней

  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const own = await next({ ...e, props: { ...e.props, word: spinnerWord(e.props.mode, e.props.word) } })
    waveSite = e.requestId
    waveWait = 0
    const { Box, Raster } = $.ui.resolve(e)
    return Box({
      flexDirection: 'column',
      children: [
        own,
        Box({ marginLeft: 2, children: [Raster({ key: WAVE, columns: WAVE_WIDTH, rows: 1, cells: encode(drawWave(waveTime)) })] }),
      ],
    })
  })

  // ---------- линии под строками переписки

  // Конец ответа: «Cooked for 1h 26m».
  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.waitingFor) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('done', e.viewport?.columns ?? 80)
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Твоё сообщение. Уведомления и сообщения других агентов остаются как есть.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const kind = e.props.origin.kind
    if (e.surface !== 'terminal' || (kind !== 'composer' && kind !== 'bridge')) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('user', e.viewport?.columns ?? 80)
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Блок кода: язык сверху, линия снизу. По бокам пусто, чтобы код копировался чистым.
  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isClosed) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? 80
    const top = glowLine('code', columns, e.props.language.slice(0, 20) || 'код')
    const bottom = glowLine('codeEnd', columns)
    return Box({
      flexDirection: 'column',
      children: [
        Text({ wrap: 'truncate', children: top.map(p => Text({ color: p.color, children: [p.text] })) }),
        own,
        Text({ wrap: 'truncate', children: bottom.map(p => Text({ color: p.color, children: [p.text] })) }),
      ],
    })
  })

  // Действие с ошибкой: красная линия, чтобы его было видно при прокрутке.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isErrored || e.props.isInterrupted) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('error', e.viewport?.columns ?? 80, 'ошибка')
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Приветствие при запуске.
  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    if (!e.props.isLive) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('welcome', e.viewport?.columns ?? 80)
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // ---------- подписи

  on('ui.render', { component: 'ToolProgress' }, async ($, e, next) =>
    next({ ...e, props: { ...e.props, hint: backgroundHint(e.props.hint) } }),
  )

  on('ui.render', { component: 'Placeholder' }, async ($, e, next) =>
    next({ ...e, props: { ...e.props, text: PLACEHOLDER } }),
  )
}
