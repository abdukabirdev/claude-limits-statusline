// Украшения внутри переписки: волна, светящиеся линии, русские подписи.
// Чистый расчёт, без обращений к Claude Code.

import { mix } from './color'
import type { RGB } from './color'

// ---------- настройки: меняй здесь

const LIGHT: RGB = [176, 255, 220]
const ACCENT: RGB = [94, 230, 168]
const FADE: RGB = [20, 38, 30] // во что линия растворяется справа
const ALARM: RGB = [255, 107, 129]
const ALARM_FADE: RGB = [48, 24, 30]

export const WAVE_WIDTH = 36
const LINE_WIDTH = 64

// Слова рядом со значком, пока Claude работает. Чтобы вернуть английские, поставь null.
const WORDS: Record<string, string> | null = {
  requesting: 'Отправляю запрос',
  thinking: 'Думаю',
  responding: 'Отвечаю',
  'tool-input': 'Готовлю действие',
  'tool-use': 'Работаю',
}

export const PLACEHOLDER = 'Напиши, что сделать'

// ---------- расчёт

export type Piece = { text: string; color: string }

const hex = (value: number) => '#' + value.toString(16).padStart(6, '0')

export const spinnerWord = (mode: string, word: string): string => WORDS?.[mode] ?? word

export const backgroundHint = (hint: string): string => hint.replace(/ to run in background\)$/, ' убрать в фон)')

const LINES = {
  user: { head: '╰─', glyph: '─', from: ACCENT, to: FADE },
  done: { head: '◆ ', glyph: '━', from: LIGHT, to: FADE },
  code: { head: '╭─', glyph: '─', from: ACCENT, to: FADE },
  codeEnd: { head: '╰─', glyph: '─', from: ACCENT, to: FADE },
  welcome: { head: '◆ ', glyph: '━', from: LIGHT, to: FADE },
  error: { head: '╰─', glyph: '─', from: ALARM, to: ALARM_FADE },
}
export type LineKind = keyof typeof LINES

// Линия, которая загорается слева и гаснет справа. Подпись встаёт сразу после начала.
export function glowLine(kind: LineKind, columns: number, label = ''): Piece[] {
  const { head, glyph, from, to } = LINES[kind]
  const start: Piece[] = [{ text: head, color: hex(mix(from, to, 0)) }]
  if (label) start.push({ text: ` ${label} `, color: hex(mix(from, LIGHT, 0.5)) })
  const used = start.reduce((n, piece) => n + piece.text.length, 0)
  const length = Math.min(LINE_WIDTH, columns - 6) - used
  const pieces = start
  for (let i = 0; i < length; i++) {
    const color = hex(mix(from, to, i / Math.max(1, length - 1)))
    const last = pieces[pieces.length - 1]
    if (last && last.color === color && i > 0) last.text += glyph
    else pieces.push({ text: glyph, color })
  }
  return pieces
}

const BARS = [...'▁▂▃▄▅▆▇'].map(ch => ch.codePointAt(0) ?? 0x20)

// Волна под строкой «Думаю…»: высота складывается из трёх синусов.
export function drawWave(time: number): Uint32Array {
  const cells = new Uint32Array(WAVE_WIDTH * 3)
  for (let x = 0; x < WAVE_WIDTH; x++) {
    const sum = Math.sin(x * 0.45 - time * 5) + Math.sin(x * 0.21 + time * 3.1) + Math.sin(x * 0.83 - time * 2.3)
    const fade = Math.sin((Math.PI * (x + 0.5)) / WAVE_WIDTH) // к краям волна стихает
    const height = Math.max(0, Math.min(1, ((sum + 3) / 6) * fade))
    cells[x * 3] = BARS[Math.min(BARS.length - 1, Math.floor(height * BARS.length))] ?? 0x20
    cells[x * 3 + 1] = height < 0.5 ? mix(FADE, ACCENT, 0.25 + height * 1.5) : mix(ACCENT, LIGHT, (height - 0.5) * 2)
    cells[x * 3 + 2] = 0x01000000 // фон терминала
  }
  return cells
}
