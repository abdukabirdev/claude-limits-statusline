// Персонаж: чиби с длинными чёрными волосами. Летает на облаке позади текста.
// Рисуется половинками символов: один символ = два пикселя по вертикали.

import type { RGB } from './color'

export type Mood = 'calm' | 'work' | 'happy' | 'angry' | 'sleep'

const PALETTE: Record<string, RGB> = {
  H: [46, 46, 76], // волосы
  h: [78, 82, 128], // блик на волосах
  S: [250, 222, 204], // кожа
  s: [226, 178, 162], // тень на коже
  B: [240, 160, 156], // румянец
  E: [52, 34, 84], // глаза
  e: [183, 162, 255], // блик в глазах
  K: [255, 206, 122], // золото
  R: [232, 236, 247], // белый халат
  r: [176, 186, 212], // складки
  G: [70, 176, 134], // изумрудная отделка
  C: [178, 212, 226], // облако
  c: [112, 150, 170], // тень облака
}

// Две фазы: волосы и полы халата качаются на ветру. Глаза и рот накладываются отдельно.
const FRAMES: string[][] = [
  [
    '........KK........',
    '.......KHHK.......',
    '.....HHHHHHHH.....',
    '...HHHhhHHHHHHH...',
    '..HHHhhHHHHHHHHH..',
    '..HHhHHHHHHHHHHH..',
    '..HHHHSHHHHSHHHH..',
    '..HHHSSSHHSSSHHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHHBSSSSSSBHHH..',
    '..HHHHSSSSSSHHHH..',
    '..HHHHGRSSRGHHHH..',
    '.HHHRRRGRRGRRRHHH.',
    '.HHRRRRRGGRRRRRHH.',
    '.HhRRrRRRRRRrRRhH.',
    'HHSRr.KKKKKK.rRSHH',
    'HH....RRrrRR....HH',
    'Hh...RRRrrRRR...hH',
    '.H..GRRrRRrRRG..H.',
    '..CCCCCCCCCCCCCC..',
    '.CCCCcCCCCCCcCCCC.',
    '...cccc.cccc.cc...',
  ],
  [
    '........KK........',
    '.......KHHK.......',
    '.....HHHHHHHH.....',
    '...HHHhhHHHHHHH...',
    '..HHHhhHHHHHHHHH..',
    '..HHhHHHHHHHHHHH..',
    '..HHHHSHHHHSHHHH..',
    '..HHHSSSHHSSSHHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHSSSSSSSSSSHH..',
    '..HHHBSSSSSSBHHH..',
    '..HHHHSSSSSSHHHH..',
    '..HHHHGRSSRGHHHHH.',
    '..HHRRRGRRGRRRHHHH',
    '.HHRRRRRGGRRRRRHHH',
    'HHhRRrRRRRRRrRRhHH',
    'HHSRr.KKKKKK.rRSHH',
    'Hh....RRrrRR...HhH',
    '......RRrrRRR...H.',
    '....GRRrRRrRRG....',
    '..CCCCCCCCCCCCCC..',
    'CCCCcCCCCCCcCCCCC.',
    '..cccc.cccc.cc....',
  ],
]

// Лицо: строки 8-11, столбцы 4-13. Точка оставляет то, что под ней.
const FACES: Record<Mood, string[]> = {
  calm: ['.HHH..HHH.', '.EeE..EeE.', '..E....E..', '.....ss...'],
  work: ['.EEE..EEE.', '.EeE..EeE.', '..EE..EE..', '....ss....'],
  happy: ['..E....E..', '.E.E..E.E.', '..........', '....BB....'],
  angry: ['.HH....HH.', '..HE..EH..', '..Ee..eE..', '....ss....'],
  sleep: ['..........', '..........', '.EEE..EEE.', '....ss....'],
}
const BLINK = ['..........', '..........', '.EEE..EEE.', '....ss....']
const FACE_ROW = 8
const FACE_COLUMN = 4

export const HERO_WIDTH = 18
export const HERO_HEIGHT = 24 // в пикселях, то есть 12 строк

// Пиксели одного кадра: null там, где пусто.
export function heroPixels(mood: Mood, time: number): (RGB | null)[][] {
  const sway = Math.floor(time * (mood === 'work' ? 3 : 1.2)) % 2
  const body = FRAMES[sway] ?? []
  const isBlink = (mood === 'calm' || mood === 'work') && time % 5 < 0.25
  const face = isBlink ? BLINK : FACES[mood]
  return body.map((row, y) =>
    [...row].map((under, x) => {
      const over = face[y - FACE_ROW]?.[x - FACE_COLUMN]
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
