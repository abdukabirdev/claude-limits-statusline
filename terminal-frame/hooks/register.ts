// terminal-frame: рамка вокруг всего окна и искры на пустом месте.
// Слой Underlay лежит под интерфейсом: текст Claude Code всегда поверх рисунка.

import type { Register } from 'claude-code'
import { drawScene, encode } from './scene'

const TICK_MS = 200 // кадр, пока Claude работает
const IDLE_EVERY = 5 // в покое кадр раз в секунду
const WORK_SPEED = 2 // во сколько раз быстрее движение за работой

const KEY = 'scene'
let size = { columns: 0, rows: 0 }
let time = 0
let tick = 0
let isWorking = false

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    let isBusy = false
    $.clock.every(TICK_MS, async () => {
      tick += 1
      if (isBusy || size.columns === 0) return
      if (!isWorking && tick % IDLE_EVERY !== 0) return
      isBusy = true
      try {
        time += (TICK_MS / 1000) * (isWorking ? WORK_SPEED : IDLE_EVERY)
        // Перекрашивает только этот слой, остальной интерфейс не перерисовывается.
        await $.ui.blit({ requestId: 'site:underlay', key: KEY, ...size, cells: encode(drawScene(size.columns, size.rows, time)) })
      } catch {
        // Слоя сейчас нет на экране: рисовать нечего.
      } finally {
        isBusy = false
      }
    })
    return started
  })

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    isWorking = e.props.isWorking
    // Больше 512 x 256 ячеек Raster не принимает.
    size = { columns: Math.min(512, e.props.columns), rows: Math.min(256, e.props.rows) }
    const { Box, Raster } = $.ui.resolve(e)
    return Box({
      children: [Raster({ key: KEY, ...size, cells: encode(drawScene(size.columns, size.rows, time)) })],
    })
  })
}
