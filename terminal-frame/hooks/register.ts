// terminal-frame: изумрудное оформление Claude Code.
//
// Правило мода: родные строки Claude Code остаются целиком (`next(e)`), украшения
// добавляются рядом. Диалоги разрешений и вопросов мод не трогает.

import type { Register } from 'claude-code'
import { encode } from './canvas'
import { PLACEHOLDER, WAVE_WIDTH, backgroundHint, drawWave, glowLine, greeting, spinnerWord } from './decor'
import { LINES } from './hero'
import type { Mood } from './hero'
import { countTool, createPulse, drawPulse, span } from './pulse'
import { ALARM_SECONDS, FIREWORK_SECONDS, drawScene } from './scene'
import type { World } from './scene'
import { SCENES, isHoliday, sceneByDate, sceneByName } from './weather'

// ---------- настройки: меняй здесь

const TICK_MS = 200 // кадр, пока Claude работает или идёт эффект
const IDLE_EVERY = 5 // в покое рисуем раз в секунду: терминал VS Code без ускорения иначе греет процессор
const SLEEP_AFTER = 180 // через столько секунд тишины персонаж засыпает
const SLEEP_EVERY = 10 // и кадры идут раз в две секунды
const FIREWORK_FROM_MS = 20_000 // фейерверк за ответ не короче 20 секунд
const NOTIFY_FROM_MS = 120_000 // уведомление за ответ не короче двух минут
const WAVE_MS = 120
const WAVE_RETRY = 8 // сколько кадров ждать, если волны нет на экране

const SCENE = 'scene'
const WAVE = 'wave'
const PULSE = 'pulse'

// ---------- состояние

let size = { columns: 0, rows: 0 }
let tick = 0
let isWorking = false
let quietSince = 0
let isAutoScene = true
let hasEffects = true
let moodUntil = 0
let isPulseOpen = false
const pulse = createPulse()
const world: World = {
  time: 0,
  phase: 0,
  scene: 'stars',
  hasBulbs: false,
  alarmAt: -Infinity,
  fireworksAt: -Infinity,
  hero: { mood: 'calm', text: '', textAt: -Infinity },
}
let waveSite: string | undefined
let waveTime = 0
let waveWait = 0

const say = (kind: keyof typeof LINES, mood: Mood) => {
  if (!world.hero) return
  const list = LINES[kind]
  world.hero = { mood, text: list[Math.floor(Math.random() * list.length)] ?? '', textAt: world.time }
  moodUntil = world.time + 5
}

// Строка с ошибкой рисуется много раз, считаем её один раз. Старые ошибки при открытии переписки не в счёт.
const seenErrors = new Set<string>()
const noteError = (id: string | undefined) => {
  if (id === undefined || seenErrors.has(id)) return
  seenErrors.add(id)
  if (!isWorking) return
  pulse.errors += 1
  if (hasEffects) world.alarmAt = world.time
  say('error', 'angry')
}

const wake = () => {
  quietSince = world.time
}

// Настроение между событиями: работает, скучает или спит.
const settleMood = () => {
  if (!world.hero || world.time < moodUntil) return
  const isAsleep = !isWorking && world.time - quietSince > SLEEP_AFTER
  world.hero = { ...world.hero, mood: isWorking ? 'work' : isAsleep ? 'sleep' : 'calm' }
}

const frame = () => encode(drawScene(size.columns, size.rows, world))

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)

    const today = new Date(await $.clock.now())
    world.hasBulbs = isHoliday(today)
    world.scene = sceneByDate(today)
    try {
      const saved = await $.store.get('scene')
      const scene = typeof saved === 'string' ? sceneByName(saved) : undefined
      if (scene) {
        world.scene = scene
        isAutoScene = false
      }
      hasEffects = (await $.store.get('effects')) !== false
      if ((await $.store.get('hero')) === false) world.hero = undefined
    } catch {
      // Сохранённых настроек нет: остаются обычные.
    }
    say('start', 'happy')

    try {
      await $.command.register({ name: 'scene', description: 'Сменить фон: снег, звёзды, дождь, сакура, светлячки', argumentHint: 'снег | звёзды | дождь | сакура | светлячки | авто | выкл', immediate: true })
      await $.command.register({ name: 'hero', description: 'Позвать или отпустить персонажа', argumentHint: 'вкл | выкл', immediate: true })
      await $.command.register({ name: 'effects', description: 'Фейерверк и вспышка рамки при ошибке', argumentHint: 'вкл | выкл', immediate: true })
      await $.command.register({ name: PULSE, description: 'Показать, чем Claude занимался в этой сессии', immediate: true })
    } catch {
      // Имя занято другим модом: оформление работает и без команд.
    }

    let isSceneBusy = false
    $.clock.every(TICK_MS, async () => {
      tick += 1
      if (isSceneBusy || size.columns === 0) return
      const hasEffect = world.time - world.fireworksAt < FIREWORK_SECONDS || world.time - world.alarmAt < ALARM_SECONDS
      const every = isWorking || hasEffect ? 1 : world.hero?.mood === 'sleep' ? SLEEP_EVERY : IDLE_EVERY
      if (tick % every !== 0) return
      isSceneBusy = true
      try {
        const seconds = (TICK_MS / 1000) * every
        world.time += seconds
        world.phase += seconds * (isWorking ? 24 : 10)
        settleMood()
        // Перекрашивает только этот слой, остальной интерфейс не перерисовывается.
        await $.ui.blit({ requestId: 'site:underlay', key: SCENE, ...size, cells: frame() })
      } catch {
        // Слоя сейчас нет на экране: рисовать нечего.
      } finally {
        isSceneBusy = false
      }
    })

    let isWaveBusy = false
    $.clock.every(WAVE_MS, async () => {
      if (isWaveBusy || waveSite === undefined || !isWorking) return
      if (waveWait > 0) {
        waveWait -= 1
        return
      }
      isWaveBusy = true
      try {
        waveTime += WAVE_MS / 1000
        const { deny } = await $.ui.blit({ requestId: waveSite, key: WAVE, cells: encode(drawWave(waveTime)) })
        if (deny !== undefined) waveWait = WAVE_RETRY
      } catch {
        waveWait = WAVE_RETRY
      } finally {
        isWaveBusy = false
      }
    })
    return started
  })

  // ---------- события: персонаж и рамка на них реагируют

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      isWorking = true
      wake()
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined) return done // ответы вспомогательных агентов не считаем
    isWorking = false
    wake()
    pulse.turns.push(e.durationMs)
    if (isPulseOpen) $.ui.invalidate('ui.render')
    if (e.reason === 'error' || e.reason === 'refusal') {
      if (hasEffects) world.alarmAt = world.time
      say('error', 'angry')
    } else if (e.reason === 'answer') {
      const isLong = e.durationMs >= FIREWORK_FROM_MS
      if (hasEffects && isLong) world.fireworksAt = world.time
      say(e.durationMs >= NOTIFY_FROM_MS ? 'long' : 'done', 'happy')
      if (e.durationMs >= NOTIFY_FROM_MS) {
        // Дойдёт, если в Claude Code включён канал уведомлений.
        void $.ui.notify(`Готово за ${span(e.durationMs)}`, { title: 'Claude Code' }).catch(() => undefined)
      }
    }
    return done
  })

  // События classic.* Claude Code пользовательским модам не отдаёт, поэтому действия берём из ответа модели.
  on('turn.step', async function* ($, e, next) {
    const step = yield* next(e)
    for (const call of step.toolUses) countTool(pulse, call.name, call.input)
    if (isPulseOpen && step.toolUses.length) $.ui.invalidate('ui.render')
    return step
  })

  // ---------- команды

  on('command.run', { command: 'scene' }, async ($, e) => {
    const name = e.args.trim().toLowerCase()
    const titles = Object.values(SCENES).map(s => s.title).join(', ')
    if (name === 'авто' || name === 'auto') {
      isAutoScene = true
      world.scene = sceneByDate(new Date(await $.clock.now()))
      await $.store.set('scene', 'auto').catch(() => undefined)
      return { text: `Фон меняется сам по сезону. Сейчас: ${SCENES[world.scene].title}.`, isTextDisplayOnly: true }
    }
    const scene = sceneByName(name)
    if (!scene) {
      return { text: `Сейчас: ${SCENES[world.scene].title}${isAutoScene ? ' (авто)' : ''}. Можно: ${titles}, авто.`, isTextDisplayOnly: true }
    }
    world.scene = scene
    isAutoScene = false
    await $.store.set('scene', scene).catch(() => undefined)
    return { text: `Фон: ${SCENES[scene].title}.`, isTextDisplayOnly: true }
  })

  on('command.run', { command: 'hero' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const isOn = word === 'вкл' || word === 'on' ? true : word === 'выкл' || word === 'off' ? false : !world.hero
    await $.store.set('hero', isOn).catch(() => undefined)
    world.hero = isOn ? { mood: 'calm', text: '', textAt: -Infinity } : undefined
    wake()
    say('poke', 'calm')
    return { text: isOn ? 'Персонаж вернулся.' : 'Персонаж улетел. Позвать обратно: /hero', isTextDisplayOnly: true }
  })

  on('command.run', { command: 'effects' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    hasEffects = word === 'вкл' || word === 'on' ? true : word === 'выкл' || word === 'off' ? false : !hasEffects
    await $.store.set('effects', hasEffects).catch(() => undefined)
    if (hasEffects) world.fireworksAt = world.time
    return { text: hasEffects ? 'Эффекты включены.' : 'Эффекты выключены.', isTextDisplayOnly: true }
  })

  on('command.run', { command: 'pulse' }, async $ => {
    const opened = await $.ui.open({ id: PULSE, title: 'Пульс сессии', focus: true, closeOnEscape: true })
    isPulseOpen = opened.isPlaced
    return opened.isPlaced ? {} : { text: 'Панель не поместилась. Расширь окно и попробуй ещё раз.', isTextDisplayOnly: true }
  })

  on('ui.close', { id: PULSE }, async ($, e, next) => {
    const closed = await next(e)
    isPulseOpen = false
    return closed
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PULSE) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const rows = drawPulse(pulse, e.props.bodyColumns)
    return Box({
      flexDirection: 'column',
      children: rows.map(row =>
        Text({
          wrap: 'truncate',
          children: row.length ? row.map(p => Text({ color: p.color, bold: p.bold ?? false, children: [p.text] })) : [' '],
        }),
      ),
    })
  })

  // ---------- слой под интерфейсом

  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    isWorking = e.props.isWorking
    // Больше 512 x 256 ячеек Raster не принимает.
    size = { columns: Math.min(512, e.props.columns), rows: Math.min(256, e.props.rows) }
    const { Box, Raster } = $.ui.resolve(e)
    return Box({ children: [Raster({ key: SCENE, ...size, cells: frame() })] })
  })

  // ---------- переписка на два символа правее, чтобы не рвать рамку

  on('ui.render', { component: ['UserMessage', 'AssistantMessage', 'ToolUse', 'ToolResult', 'ToolProgress', 'ToolGroup', 'CommandOutput', 'InfoNotice', 'TurnDuration', 'Welcome', 'Spinner'] }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const own = await next(e)
    const { Box } = $.ui.resolve(e)
    return Box({ paddingLeft: 2, paddingRight: 2, children: [own] })
  })

  // ---------- «Думаю… (1m 37s · ↓ 10.8k tokens)» и волна под ней

  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const own = await next({ ...e, props: { ...e.props, word: spinnerWord(e.props.mode, e.props.word) } })
    waveSite = e.requestId
    waveWait = 0
    const { Box, Raster } = $.ui.resolve(e)
    return Box({
      flexDirection: 'column',
      children: [
        own,
        Box({ marginLeft: 2, children: [Raster({ key: WAVE, columns: WAVE_WIDTH, rows: 1, cells: encode(drawWave(waveTime)) })] }),
      ],
    })
  })

  // ---------- линии под строками переписки

  // Конец ответа: «Cooked for 1h 26m».
  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.waitingFor) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('done', e.viewport?.columns ?? 80)
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Твоё сообщение. Уведомления и сообщения других агентов остаются как есть.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const kind = e.props.origin.kind
    if (e.surface !== 'terminal' || (kind !== 'composer' && kind !== 'bridge')) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('user', e.viewport?.columns ?? 80)
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Блок кода: язык сверху, линия снизу. По бокам пусто, чтобы код копировался чистым.
  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isClosed) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? 80
    const top = glowLine('code', columns, e.props.language.slice(0, 20) || 'код')
    const bottom = glowLine('codeEnd', columns)
    return Box({
      flexDirection: 'column',
      children: [
        Text({ wrap: 'truncate', children: top.map(p => Text({ color: p.color, children: [p.text] })) }),
        own,
        Text({ wrap: 'truncate', children: bottom.map(p => Text({ color: p.color, children: [p.text] })) }),
      ],
    })
  })

  // Действие с ошибкой: красная линия, чтобы его было видно при прокрутке.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isErrored || e.props.isInterrupted) return next(e)
    noteError(e.props.tool_use_id)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('error', e.viewport?.columns ?? 80, 'ошибка')
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // Команды, свёрнутые в одну строку: ошибка внутри группы тоже считается.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    for (const call of e.props.calls) if (call.isErrored && !call.isInterrupted) noteError(call.tool_use_id)
    return next(e)
  })

  // Приветствие при запуске.
  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    if (!e.props.isLive) return next(e)
    const own = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const line = glowLine('welcome', e.viewport?.columns ?? 80, greeting(new Date(await $.clock.now())))
    return Box({
      flexDirection: 'column',
      children: [own, Text({ wrap: 'truncate', children: line.map(p => Text({ color: p.color, children: [p.text] })) })],
    })
  })

  // ---------- подписи

  on('ui.render', { component: 'ToolProgress' }, async ($, e, next) =>
    next({ ...e, props: { ...e.props, hint: backgroundHint(e.props.hint) } }),
  )

  on('ui.render', { component: 'Placeholder' }, async ($, e, next) =>
    next({ ...e, props: { ...e.props, text: PLACEHOLDER } }),
  )
}
