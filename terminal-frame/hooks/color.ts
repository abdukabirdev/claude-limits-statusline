export type RGB = readonly [number, number, number]

const LEVELS = 24 // ступеней яркости: терминал держит ограниченное число цветов

// Цвет между a и b в виде 0xRRGGBB.
export const mix = (a: RGB, b: RGB, amount: number): number => {
  const k = Math.round(Math.max(0, Math.min(1, amount)) * LEVELS) / LEVELS
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * k)
  return (at(0) << 16) | (at(1) << 8) | at(2)
}

// Постоянное псевдослучайное число от 0 до 1 для частицы номер n.
export const random = (n: number, salt: number): number => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}
