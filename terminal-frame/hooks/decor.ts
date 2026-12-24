// Украшения внутри переписки: волна, светящиеся линии, русские подписи.
// Чистый расчёт, без обращений к Claude Code.

import { mix } from './color'
import type { RGB } from './color'

// ---------- настройки: меняй здесь

const EMERALD: RGB = [94, 230, 168]
const SKY: RGB = [111, 205, 232]
const LILAC: RGB = [183, 162, 255]
const GOLD: RGB = [255, 206, 122]
const FADE: RGB = [24, 32, 32] // во что линия растворяется справа
const ALARM: RGB = [255, 107, 129]
const ALARM_FADE: RGB = [48, 24, 30]

export const WAVE_WIDTH = 36
const MIN_LINE = 64 // в широком окне линия длиннее: LINE_SHARE его ширины
const LINE_SHARE = 0.8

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

// Приветствие под логотипом. Перед праздником считает дни до Нового года.
export const greeting = (date: Date): string => {
  const hour = date.getHours()
  const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер'
  if (date.getMonth() === 0 && date.getDate() <= 3) return `${hello} · с Новым годом`
  if (date.getMonth() !== 11) return hello
  return `${hello} · до Нового года дней: ${32 - date.getDate()}`
}

export type Piece = { text: string; color: string }

const hex = (value: number) => '#' + value.toString(16).padStart(6, '0')

export const spinnerWord = (mode: string, word: string): string => WORDS?.[mode] ?? word

export const backgroundHint = (hint: string): string => hint.replace(/ to run in background\)$/, ' убрать в фон)')

// Линия идёт от from через via и гаснет в to.
const LINES = {
  user: { head: '╰─', glyph: '─', from: SKY, via: EMERALD, to: FADE },
  done: { head: '◆ ', glyph: '━', from: GOLD, via: EMERALD, to: FADE },
  code: { head: '╭─', glyph: '─', from: LILAC, via: SKY, to: FADE },
  codeEnd: { head: '╰─', glyph: '─', from: LILAC, via: SKY, to: FADE },
  welcome: { head: '◆ ', glyph: '━', from: GOLD, via: LILAC, to: FADE },
  error: { head: '╰─', glyph: '─', from: ALARM, via: ALARM, to: ALARM_FADE },
}
export type LineKind = keyof typeof LINES

// Линия, которая загорается слева и гаснет справа. Подпись встаёт сразу после начала.
export function glowLine(kind: LineKind, columns: number, label = ''): Piece[] {
  const { head, glyph, from, via, to } = LINES[kind]
  const start: Piece[] = [{ text: head, color: hex(mix(from, from, 0)) }]
  if (label) start.push({ text: ` ${label} `, color: hex(mix(from, from, 0)) })
  const used = start.reduce((n, piece) => n + piece.text.length, 0)
  const length = Math.min(Math.max(MIN_LINE, Math.floor(columns * LINE_SHARE)), columns - 6) - used
  const pieces = start
  for (let i = 0; i < length; i++) {
    const at = i / Math.max(1, length - 1)
    const color = hex(at < 0.4 ? mix(from, via, at / 0.4) : mix(via, to, (at - 0.4) / 0.6))
    const last = pieces[pieces.length - 1]
    if (last && last.color === color && i > 0) last.text += glyph
    else pieces.push({ text: glyph, color })
  }
  return pieces
}

const BARS = [...'▁▂▃▄▅▆▇'].map(ch => ch.codePointAt(0) ?? 0x20)

// Вдоль волны цвет идёт от голубого через изумруд к сирени, гребни золотые.
const waveColor = (at: number, height: number): number => {
  if (height > 0.62) return mix(EMERALD, GOLD, (height - 0.62) * 4)
  return at < 0.5 ? mix(SKY, EMERALD, at * 2) : mix(EMERALD, LILAC, (at - 0.5) * 2)
}

// Волна под строкой «Думаю…»: высота складывается из трёх синусов.
export function drawWave(time: number): Uint32Array {
  const cells = new Uint32Array(WAVE_WIDTH * 3)
  for (let x = 0; x < WAVE_WIDTH; x++) {
    const sum = Math.sin(x * 0.45 - time * 5) + Math.sin(x * 0.21 + time * 3.1) + Math.sin(x * 0.83 - time * 2.3)
    const fade = Math.sin((Math.PI * (x + 0.5)) / WAVE_WIDTH) // к краям волна стихает
    const height = Math.max(0, Math.min(1, ((sum + 3) / 6) * fade))
    cells[x * 3] = BARS[Math.min(BARS.length - 1, Math.floor(height * BARS.length))] ?? 0x20
    cells[x * 3 + 1] = waveColor(x / (WAVE_WIDTH - 1), height)
    cells[x * 3 + 2] = 0x01000000 // фон терминала
  }
  return cells
}
