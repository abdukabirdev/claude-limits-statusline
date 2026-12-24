// Рисует один кадр слоя под интерфейсом: рамка по краю окна и медленные искры.
// Чистый расчёт, без обращений к Claude Code.

import { mix } from './color'
import type { RGB } from './color'

// ---------- настройки: меняй здесь

const FRAME: RGB = [52, 74, 72] // рамка в покое
const GLOW_ONE: RGB = [255, 214, 140] // первый огонь на рамке: золото
const GLOW_TWO: RGB = [186, 166, 255] // второй огонь: сирень
const SPARK_DARK: RGB = [28, 38, 38] // искра почти погасла
// Цвета искр в пике. Чем чаще цвет в списке, тем больше таких искр.
const SPARK_LIGHTS: RGB[] = [
  [84, 160, 130], // изумруд
  [84, 160, 130],
  [104, 176, 200], // голубой
  [150, 134, 214], // сирень
  [214, 176, 108], // золото
]
const GLOW_SIZE = 16 // длина света в символах
const CELLS_PER_SPARK = 75 // меньше число = больше искр; 0 = без искр

// ---------- расчёт

const DEFAULT = 0x01000000 // цвет терминала по умолчанию
const SPACE = 0x20
const SPARKS = ['·', '∙', '•'].map(ch => ch.codePointAt(0) ?? SPACE)
const code = (ch: string) => ch.codePointAt(0) ?? SPACE

// Постоянное псевдослучайное число от 0 до 1 для искры номер n.
const random = (n: number, salt: number): number => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

// time растёт на 1 за секунду спокойного движения.
export function drawScene(columns: number, rows: number, time: number): Uint32Array {
  const cells = new Uint32Array(columns * rows * 3)
  for (let i = 0; i < cells.length; i += 3) {
    cells[i] = SPACE
    cells[i + 1] = DEFAULT
    cells[i + 2] = DEFAULT
  }
  if (columns < 20 || rows < 8) return cells

  const put = (x: number, y: number, glyph: number, color: number) => {
    const i = (y * columns + x) * 3
    cells[i] = glyph
    cells[i + 1] = color
  }

  // Искры медленно всплывают и мерцают, рамку не задевают.
  const innerW = columns - 6
  const innerH = rows - 2
  const count = CELLS_PER_SPARK > 0 ? Math.floor((columns * rows) / CELLS_PER_SPARK) : 0
  for (let n = 0; n < count; n++) {
    const x = 3 + Math.floor(random(n, 1) * innerW)
    const climb = random(n, 2) * innerH - time * (0.12 + random(n, 3) * 0.3)
    const y = 1 + Math.floor(((climb % innerH) + innerH) % innerH)
    const light = (Math.sin(time * (0.5 + random(n, 4)) + random(n, 5) * 6.28) + 1) / 2
    put(x, Math.min(y, rows - 2), SPARKS[Math.floor(random(n, 6) * SPARKS.length)] ?? SPACE, mix(SPARK_DARK, SPARK_LIGHTS[Math.floor(random(n, 7) * SPARK_LIGHTS.length)] ?? SPARK_DARK, light ** 2))
  }

  // Рамка: два огня разного цвета бегут по кругу друг напротив друга.
  const total = 2 * (columns + rows) - 4
  const head = (time * 12) % total
  const edge = (index: number): number => {
    const from = (at: number) => {
      const raw = Math.abs(index - (at % total))
      return Math.min(raw, total - raw)
    }
    const one = from(head)
    const two = from(head + total / 2)
    return mix(FRAME, one <= two ? GLOW_ONE : GLOW_TWO, Math.exp(-((Math.min(one, two) / GLOW_SIZE) ** 2)))
  }
  const right = columns - 1
  const bottom = rows - 1
  for (let x = 1; x < right; x++) {
    put(x, 0, code('─'), edge(x))
    put(x, bottom, code('─'), edge(right + bottom + (right - x)))
  }
  for (let y = 1; y < bottom; y++) {
    put(right, y, code('│'), edge(right + y))
    put(0, y, code('│'), edge(total - y))
  }
  put(0, 0, code('╭'), edge(0))
  put(right, 0, code('╮'), edge(right))
  put(right, bottom, code('╯'), edge(right + bottom))
  put(0, bottom, code('╰'), edge(2 * right + bottom))
  return cells
}

// Claude Code ждёт little-endian u32 в base64.
export function encode(cells: Uint32Array): string {
  const bytes = new Uint8Array(cells.length * 4)
  const view = new DataView(bytes.buffer)
  cells.forEach((value, i) => view.setUint32(i * 4, value, true))
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}
