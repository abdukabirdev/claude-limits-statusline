// Собирает один кадр слоя под интерфейсом: погода, фейерверк, персонаж, рамка.

import { createCanvas, put, putPixels } from './canvas'
import type { Canvas } from './canvas'
import { mix, random } from './color'
import type { RGB } from './color'
import { HERO_HEIGHT, HERO_WIDTH, heroPixels } from './hero'
import type { Mood } from './hero'
import { SCENES, drawWeather } from './weather'
import type { SceneName } from './weather'

// ---------- настройки: меняй здесь

const FRAME: RGB = [52, 74, 72] // рамка в покое
const ALARM: RGB = [255, 107, 129] // рамка при ошибке
const GLOW_SIZE = 16 // длина огня в символах
const BULBS: RGB[] = [[255, 107, 129], [255, 206, 122], [94, 230, 168], [111, 205, 232], [183, 162, 255]]
const BULB_STEP = 6

export type World = {
  time: number // секунды анимации
  phase: number // путь огней по рамке
  scene: SceneName
  hasBulbs: boolean
  alarmAt: number // когда случилась ошибка, в секундах анимации
  fireworksAt: number
  hero?: { mood: Mood; text: string; textAt: number }
}

export const ALARM_SECONDS = 2.4
export const FIREWORK_SECONDS = 4.5
const TEXT_SECONDS = 6
const MIN_HERO = { columns: 90, rows: 24 }

export function drawScene(columns: number, rows: number, world: World): Uint32Array {
  const canvas = createCanvas(columns, rows)
  if (columns < 20 || rows < 8) return canvas.cells
  drawWeather(canvas, world.scene, world.time)
  drawFireworks(canvas, world.time - world.fireworksAt)
  if (world.hero && columns >= MIN_HERO.columns && rows >= MIN_HERO.rows) drawHero(canvas, world.hero, world.time)
  drawFrame(canvas, world)
  return canvas.cells
}

// ---------- персонаж

function drawHero(canvas: Canvas, hero: NonNullable<World['hero']>, time: number): void {
  // Летает по правой части окна: там текст бывает реже.
  const isAsleep = hero.mood === 'sleep'
  const swing = isAsleep ? 0 : 1
  const maxX = canvas.columns - HERO_WIDTH - 5
  const minX = Math.floor(canvas.columns * 0.56)
  const x = Math.round((minX + maxX) / 2 + (Math.sin(time * 0.17) * swing * (maxX - minX)) / 2)
  const maxTop = Math.max(2, Math.floor(canvas.rows * 0.66) * 2 - HERO_HEIGHT)
  const middle = (4 + maxTop) / 2
  const top = Math.round(middle + Math.sin(time * 0.11) * swing * ((maxTop - 4) / 2) + Math.sin(time * 1.3))
  putPixels(canvas, x, top, heroPixels(hero.mood, time))

  const row = Math.floor(top / 2)
  if (hero.mood === 'work') {
    // Искры из-под облака, пока Claude работает.
    for (let n = 0; n < 7; n++) {
      const age = (time * (0.7 + random(n, 21)) + random(n, 22)) % 1
      const sx = x + 2 + Math.floor(random(n, 23) * (HERO_WIDTH - 4))
      put(canvas, sx, row + HERO_HEIGHT / 2 + 1 + Math.floor(age * 3), age < 0.5 ? '•' : '·', mix([255, 206, 122], [30, 38, 44], age))
    }
  }
  if (isAsleep) {
    const step = Math.floor(time) % 3
    for (let i = 0; i <= step; i++) put(canvas, x + HERO_WIDTH + i, row + 3 - i, i === 2 ? 'Z' : 'z', 0x8d9ea1)
  } else if (hero.text && time - hero.textAt < TEXT_SECONDS) drawBubble(canvas, x, row + 4, hero.text)
}

function drawBubble(canvas: Canvas, heroX: number, y: number, text: string): void {
  const line = [...text]
  const left = heroX - line.length - 6
  if (left < 3) return
  const border = 0x6f7f9a
  for (let i = 0; i < line.length + 4; i++) {
    const isEdge = i === 0 || i === line.length + 3
    put(canvas, left + i, y - 1, i === 0 ? '╭' : isEdge ? '╮' : '─', border)
    put(canvas, left + i, y, isEdge ? (i === 0 ? '│' : '╞') : (line[i - 2] ?? ' '), isEdge ? border : 0xf2e6c8)
    put(canvas, left + i, y + 1, i === 0 ? '╰' : isEdge ? '╯' : '─', border)
  }
}

// ---------- фейерверк в конце долгого ответа

function drawFireworks(canvas: Canvas, age: number): void {
  if (age < 0 || age > FIREWORK_SECONDS) return
  for (let n = 0; n < 6; n++) {
    const local = age - n * 0.5
    if (local < 0 || local > 1.9) continue
    const cx = canvas.columns * (0.12 + random(n, 31) * 0.76)
    const cy = canvas.rows * (0.15 + random(n, 32) * 0.38)
    const color = BULBS[n % BULBS.length] ?? FRAME
    const radius = 7 * (1 - (1 - Math.min(1, local / 1.2)) ** 3)
    for (let ray = 0; ray < 22; ray++) {
      const angle = (ray / 22) * Math.PI * 2
      for (const [part, glyph] of [[1, '•'], [0.72, '∙'], [0.45, '·']] as const) {
        const x = Math.round(cx + Math.cos(angle) * radius * part * 2)
        const y = Math.round(cy + Math.sin(angle) * radius * part + local * local * 0.8)
        if (x > 1 && x < canvas.columns - 2 && y > 0 && y < canvas.rows - 1) put(canvas, x, y, glyph, mix(color, [22, 28, 32], (local / 1.9) ** 1.5))
      }
    }
  }
}

// ---------- рамка: два огня, гирлянда, красная вспышка при ошибке

function drawFrame(canvas: Canvas, world: World): void {
  const { columns, rows } = canvas
  const total = 2 * (columns + rows) - 4
  const head = ((world.phase % total) + total) % total
  const [one, two] = SCENES[world.scene].glow
  const age = world.time - world.alarmAt
  const alarm = age >= 0 && age < ALARM_SECONDS ? (1 - age / ALARM_SECONDS) * (0.6 + 0.4 * Math.cos(age * 9)) : 0

  const edge = (index: number): number => {
    if (alarm > 0) return mix(FRAME, ALARM, alarm)
    const from = (at: number) => {
      const raw = Math.abs(index - (at % total))
      return Math.min(raw, total - raw)
    }
    const a = from(head)
    const b = from(head + total / 2)
    return mix(FRAME, a <= b ? one : two, Math.exp(-((Math.min(a, b) / GLOW_SIZE) ** 2)))
  }
  const draw = (x: number, y: number, glyph: string, index: number) => {
    const isBulb = world.hasBulbs && alarm === 0 && glyph === '─' && index % BULB_STEP === 0
    if (!isBulb) return put(canvas, x, y, glyph, edge(index))
    const n = index / BULB_STEP
    const light = (Math.sin(world.time * 2.2 + n * 1.9) + 1) / 2
    put(canvas, x, y, '•', mix([58, 54, 60], BULBS[n % BULBS.length] ?? FRAME, 0.25 + light * 0.75))
  }

  const right = columns - 1
  const bottom = rows - 1
  for (let x = 1; x < right; x++) {
    draw(x, 0, '─', x)
    draw(x, bottom, '─', right + bottom + (right - x))
  }
  for (let y = 1; y < bottom; y++) {
    draw(right, y, '│', right + y)
    draw(0, y, '│', total - y)
  }
  draw(0, 0, '╭', 0)
  draw(right, 0, '╮', right)
  draw(right, bottom, '╯', right + bottom)
  draw(0, bottom, '╰', 2 * right + bottom)
}
