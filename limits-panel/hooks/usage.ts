// Чистые расчёты: история пятичасового окна, файл для ограничителя, строки правок.

export type SavedUsage = { pct: number; resets_at?: number; written_at: number } // время в секундах
export type History = { resetsAt: number; samples: { t: number; pct: number }[] } // время в мс

const SAMPLE_MS = 600_000 // новая точка не чаще раза в 10 минут
const MAX_SAMPLES = 30
const SAME_WINDOW_MS = 60_000 // время сброса одного окна может отличаться на секунды

export function addSample(was: History | undefined, pct: number, resetsAt: number, now: number): History {
  if (!was || Math.abs(was.resetsAt - resetsAt) > SAME_WINDOW_MS) {
    // Сессия, которая давно не отвечала, ещё помнит прошлое окно.
    if (was && was.resetsAt > resetsAt) return was
    return { resetsAt, samples: [{ t: now, pct }] }
  }
  const last = was.samples[was.samples.length - 1]
  if (!last || now - last.t >= SAMPLE_MS)
    return { ...was, samples: [...was.samples, { t: now, pct: Math.max(pct, last?.pct ?? 0) }].slice(-MAX_SAMPLES) }
  if (pct > last.pct) return { ...was, samples: [...was.samples.slice(0, -1), { ...last, pct }] }
  return was
}

// Первая запись после запуска: в файле уже может быть более свежая цифра другой сессии.
export function isStale(next: SavedUsage, file: string): boolean {
  try {
    const was = JSON.parse(file) as Partial<SavedUsage>
    if (typeof was.pct !== 'number' || was.resets_at === undefined || next.resets_at === undefined) return false
    const newer = was.resets_at - next.resets_at
    return Math.abs(newer) <= SAME_WINDOW_MS / 1000 ? was.pct > next.pct : newer > 0
  } catch {
    return false
  }
}

export function countLines(result: unknown): { added: number; removed: number } {
  const { structuredPatch = [], type, content } = (result ?? {}) as {
    structuredPatch?: { lines: string[] }[]
    type?: string
    content?: string
  }
  if (type === 'create' && content) return { added: content.replace(/\n$/, '').split('\n').length, removed: 0 }
  const all = structuredPatch.flatMap(hunk => hunk.lines)
  return { added: all.filter(l => l.startsWith('+')).length, removed: all.filter(l => l.startsWith('-')).length }
}
