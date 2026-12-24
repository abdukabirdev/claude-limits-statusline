// Сцены: что падает, мерцает или летит на пустом месте.

import { put } from './canvas'
import type { Canvas } from './canvas'
import { mix, random } from './color'
import type { RGB } from './color'

export type SceneName = 'stars' | 'snow' | 'rain' | 'sakura' | 'fireflies' | 'none'

type Style = {
  title: string
  glow: [RGB, RGB] // два огня на рамке
  density: number // символов на одну частицу: меньше число = гуще
}

export const SCENES: Record<SceneName, Style> = {
  stars: { title: 'звёзды', glow: [[255, 214, 140], [186, 166, 255]], density: 75 },
  snow: { title: 'снег', glow: [[214, 238, 255], [255, 206, 122]], density: 80 },
  rain: { title: 'дождь', glow: [[122, 190, 240], [186, 166, 255]], density: 42 },
  sakura: { title: 'сакура', glow: [[255, 176, 204], [255, 214, 140]], density: 95 },
  fireflies: { title: 'светлячки', glow: [[214, 240, 120], [111, 205, 232]], density: 130 },
  none: { title: 'выкл', glow: [[255, 214, 140], [186, 166, 255]], density: 0 },
}

const DARK: RGB = [28, 38, 40]
const QUIET_ROWS = 11 // внизу, где строка ввода и панель лимитов, погоды нет
const STAR_COLORS: RGB[] = [[84, 160, 130], [84, 160, 130], [104, 176, 200], [150, 134, 214], [214, 176, 108]]
const PETALS: RGB[] = [[230, 150, 180], [250, 190, 210], [196, 120, 160]]
const wrap = (value: number, size: number) => ((value % size) + size) % size
const pick = <T>(list: readonly T[], k: number): T | undefined => list[Math.floor(k * list.length)]

export function drawWeather(canvas: Canvas, scene: SceneName, time: number): void {
  const { columns, rows } = canvas
  const { density } = SCENES[scene]
  if (density === 0) return
  const w = columns - 6
  const h = Math.max(1, rows - QUIET_ROWS)
  const spot = (x: number, y: number, glyph: string, color: number) =>
    put(canvas, 3 + Math.floor(wrap(x, w)), 1 + Math.floor(wrap(y, h)), glyph, color)

  const count = Math.floor((columns * rows) / density)
  for (let n = 0; n < count; n++) {
    const r = (salt: number) => random(n, salt)
    const pulse = (Math.sin(time * (0.5 + r(4)) + r(5) * 6.28) + 1) / 2
    switch (scene) {
      case 'stars':
        spot(r(1) * w, r(2) * h - time * (0.05 + r(3) * 0.15), pick(['·', '∙', '•'], r(6)) ?? '·', mix(DARK, pick(STAR_COLORS, r(7)) ?? DARK, pulse ** 2))
        break
      case 'snow': {
        const near = r(3) // близкие снежинки крупнее, ярче и быстрее
        const x = r(1) * w + Math.sin(time * (0.4 + r(4) * 0.5) + r(5) * 6.28) * (1 + near * 2)
        spot(x, r(2) * h + time * (0.5 + near * 1.3), near > 0.8 ? '*' : near > 0.45 ? '•' : '·', mix(DARK, [226, 240, 252], 0.25 + near * 0.6))
        break
      }
      case 'rain': {
        const speed = 7 + r(3) * 8
        const y = r(2) * h + time * speed
        const x = r(1) * w - time * 1.5
        const color = 0.2 + r(3) * 0.45
        spot(x, y, '│', mix(DARK, [122, 178, 222], color))
        spot(x, y - 1, '╵', mix(DARK, [122, 178, 222], color * 0.6))
        break
      }
      case 'sakura': {
        const x = r(1) * w + time * (0.6 + r(4) * 0.8) + Math.sin(time * 0.9 + r(5) * 6.28) * 3
        spot(x, r(2) * h + time * (0.4 + r(3) * 0.6), pick(['•', '∙', '‚', '’'], wrap(r(6) + time * 0.08, 1)) ?? '•', mix(DARK, pick(PETALS, r(7)) ?? DARK, 0.45 + r(3) * 0.5))
        break
      }
      case 'fireflies': {
        const x = r(1) * w + Math.sin(time * (0.2 + r(3) * 0.3) + r(5) * 6.28) * 8
        const y = r(2) * h + Math.cos(time * (0.25 + r(4) * 0.2) + r(6) * 6.28) * 3
        spot(x, y, pulse > 0.6 ? '•' : '·', mix(DARK, [222, 240, 130], pulse ** 3))
        break
      }
    }
  }
  if (scene === 'stars') drawComet(canvas, time)
}

// Падающая звезда примерно раз в двадцать секунд.
function drawComet(canvas: Canvas, time: number): void {
  const turn = Math.floor(time / 20)
  const age = time - turn * 20
  if (age > 1.6) return
  const x = canvas.columns * (0.35 + random(turn, 11) * 0.5) - age * 26
  const y = 2 + random(turn, 12) * canvas.rows * 0.25 + age * 5
  for (let i = 0; i < 9; i++) {
    const px = Math.round(x + i * 1.6)
    const py = Math.round(y - i * 0.31)
    if (px > 1 && px < canvas.columns - 2 && py > 0 && py < canvas.rows - 1)
      put(canvas, px, py, i === 0 ? '•' : '·', mix([255, 246, 220], DARK, i / 9))
  }
}

export function sceneByDate(date: Date): SceneName {
  const month = date.getMonth() + 1
  if (isHoliday(date) || month === 1 || month === 2) return 'snow'
  if (month === 4) return 'sakura'
  if (month >= 6 && month <= 8) return 'fireflies'
  return 'stars'
}

// Гирлянда на рамке: с 20 декабря по 10 января.
export function isHoliday(date: Date): boolean {
  const month = date.getMonth() + 1
  return (month === 12 && date.getDate() >= 20) || (month === 1 && date.getDate() <= 10)
}

const NAMES: Record<string, SceneName> = {
  звёзды: 'stars', звезды: 'stars', stars: 'stars',
  снег: 'snow', snow: 'snow',
  дождь: 'rain', rain: 'rain',
  сакура: 'sakura', sakura: 'sakura',
  светлячки: 'fireflies', fireflies: 'fireflies',
  выкл: 'none', off: 'none',
}
export const sceneByName = (name: string): SceneName | undefined => (Object.hasOwn(NAMES, name) ? NAMES[name] : undefined)
