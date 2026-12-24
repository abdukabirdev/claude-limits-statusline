// Холст слоя под интерфейсом: сетка символов терминала.

import type { RGB } from './color'

export type Canvas = { columns: number; rows: number; cells: Uint32Array }

const DEFAULT = 0x01000000 // цвет терминала по умолчанию
const SPACE = 0x20
export const pack = (c: RGB): number => (c[0] << 16) | (c[1] << 8) | c[2]

export function createCanvas(columns: number, rows: number): Canvas {
  const cells = new Uint32Array(columns * rows * 3)
  for (let i = 0; i < cells.length; i += 3) {
    cells[i] = SPACE
    cells[i + 1] = DEFAULT
    cells[i + 2] = DEFAULT
  }
  return { columns, rows, cells }
}

export function put(canvas: Canvas, x: number, y: number, glyph: string, color: number, background = DEFAULT): void {
  if (x < 0 || y < 0 || x >= canvas.columns || y >= canvas.rows) return
  const i = (y * canvas.columns + x) * 3
  canvas.cells[i] = glyph.codePointAt(0) ?? SPACE
  canvas.cells[i + 1] = color
  canvas.cells[i + 2] = background
}

// Картинка из пикселей: top считается в пикселях, их два на строку.
export function putPixels(canvas: Canvas, left: number, top: number, pixels: (RGB | null)[][]): void {
  const first = Math.floor(top / 2)
  const last = Math.floor((top + pixels.length - 1) / 2)
  const width = pixels[0]?.length ?? 0
  for (let y = first; y <= last; y++) {
    for (let x = 0; x < width; x++) {
      const upper = pixels[y * 2 - top]?.[x]
      const lower = pixels[y * 2 + 1 - top]?.[x]
      if (upper) put(canvas, left + x, y, '▀', pack(upper), lower ? pack(lower) : undefined)
      else if (lower) put(canvas, left + x, y, '▄', pack(lower))
    }
  }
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
