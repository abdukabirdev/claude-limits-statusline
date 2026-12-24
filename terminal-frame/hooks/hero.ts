// Персонаж: маскот Claude из логотипа Claude Code, только зелёный. Летает позади текста.
// Рисуется половинками символов: один символ = два пикселя по вертикали.

import type { RGB } from './color'

export type Mood = 'calm' | 'work' | 'happy' | 'angry' | 'sleep'

const PALETTE: Record<string, RGB> = {
  G: [78, 205, 146], // тело
  E: [14, 30, 24], // глаза
}

// Форма из логотипа, вдвое крупнее. Глаза накладываются отдельно.
const HEAD = ['...GGGGGGGGGGGG...', '...GGGGGGGGGGGG...', '...GGGGGGGGGGGG...', '...GGGGGGGGGGGG...']
const ARMS = ['.GGGGGGGGGGGGGGGG.', '.GGGGGGGGGGGGGGGG.', '...GGGGGGGGGGGG...', '...GGGGGGGGGGGG...']
const LEGS = ['....G.G....G.G....', '....G.G....G.G....']

const STAND = [...HEAD, ...ARMS, ...LEGS]
const STEP_LEFT = [...HEAD, ...ARMS, '....G.G....G.G....', '......G......G....']
const STEP_RIGHT = [...HEAD, ...ARMS, '....G.G....G.G....', '....G......G......']
// Руки вверх.
const CHEER = [...HEAD.slice(0, 2), '.GGGGGGGGGGGGGGGG.', '.GGGGGGGGGGGGGGGG.', ...HEAD, ...LEGS]

const POSES: Record<Mood, string[][]> = {
  calm: [STAND],
  work: [STEP_LEFT, STEP_RIGHT],
  happy: [CHEER, STAND],
  angry: [STAND],
  sleep: [STAND],
}

// Глаза: строки 2-3, столбцы 4-13. Точка оставляет то, что под ней.
const EYES: Record<Mood, string[]> = {
  calm: ['.E......E.', '.E......E.'],
  work: ['E......E..', 'E......E..'], // смотрит на текст
  happy: ['.E......E.', 'E.E....E.E'],
  angry: ['E........E', '.EE....EE.'],
  sleep: ['..........', 'EEE....EEE'],
}
const BLINK = ['..........', '.E......E.']
const EYES_ROW = 2
const EYES_COLUMN = 4

export const HERO_WIDTH = 18
export const HERO_HEIGHT = 10 // в пикселях, то есть 5 строк

// Пиксели одного кадра: null там, где пусто.
export function heroPixels(mood: Mood, time: number): (RGB | null)[][] {
  const poses = POSES[mood]
  const body = poses[Math.floor(time * 3) % poses.length] ?? STAND
  const isBlink = mood === 'calm' && time % 5 < 0.25
  const eyes = isBlink ? BLINK : EYES[mood]
  return body.map((row, y) =>
    [...row].map((under, x) => {
      const over = eyes[y - EYES_ROW]?.[x - EYES_COLUMN]
      return PALETTE[over !== undefined && over !== '.' ? over : under] ?? null
    }),
  )
}

// ---------- реплики: можно дописывать свои

export const LINES: Record<'start' | 'done' | 'long' | 'error' | 'idle' | 'poke', string[]> = {
  start: ['Начнём.', 'Посмотрим, что выйдет.', 'У меня уже есть план.', 'Смотри внимательно.'],
  done: ['Всё по плану.', 'Я и не сомневался.', 'Готово. Проверяй.', 'Так и было задумано.'],
  long: ['Долго, но красиво.', 'Терпение окупилось.', 'Большое дело сделано.'],
  error: ['Досадно. Но поправимо.', 'Это часть плана… почти.', 'Кто это сломал?'],
  idle: ['Я подожду. Пока.', 'О чём задумался?', 'Тишина мне нравится.'],
  poke: ['Да? Я слушаю.', 'Осторожнее с этим.', 'Мы оба знаем, кто тут главный.'],
}
