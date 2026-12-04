# claude-limits-statusline

A two-line status line for [Claude Code](https://claude.com/claude-code) that shows how much of your limits is left and how fast you are spending them.

```
◆ Opus 5.5 │ 📁 postix │ ⎇ main ●2 │ ⏱ 0м │ 🕤 09:39
контекст ━━━━━━━━ 4% │ 5ч ━━━━━━━━ 2% ⟳ 14:20 (через 4ч 40м) → ~31% │ неделя ━━━━━━━━ 10% ⟳ чт 18:00 (через 6д 8ч) ≈14%/день
```

## What it shows

**Line 1**
- model name with a slowly moving rainbow gradient
- current folder
- git branch with the number of changed files (`●2`) or `✓` when clean
- lines added / removed in the session
- session time
- clock with an emoji face that matches the hour

**Line 2**
- **context**: how full the context window is; at 80 % a blinking "compaction soon" warning appears
- **5-hour limit**: used %, a sparkline of the current window, reset time and countdown, and a forecast at your current pace (`→ ~31%` at reset, or `⚠ кончится ~13:05` if you will run out before it)
- **weekly limit**: used %, reset day and time, and a daily budget (`≈14%/день`): how much you can spend per day so the week lasts

Bars and numbers go green → yellow → orange → red as usage grows.

## Requirements

- Node.js 18+
- Claude Code with a claude.ai subscription (Pro / Max): the 5-hour and weekly limits only appear after the first answer in a session
- a terminal with true colour (24-bit) support
- `git` in `PATH` (optional, for the branch part)

## Install

1. Copy `usage-statusline.mjs` into `~/.claude/`.
2. Add this to `~/.claude/settings.json`:

```json
{
  "statusLine": {
    "type": "command",
    "command": "node ~/.claude/usage-statusline.mjs",
    "refreshInterval": 1
  }
}
```

On Windows use the full path, for example `node C:/Users/<you>/.claude/usage-statusline.mjs`.

`refreshInterval: 1` redraws the line every second, so the clock, countdowns and gradient stay live. The script is light: git is asked at most once every 5 seconds per folder.

## Files it writes

All in `~/.claude/`, all safe to delete:

- `statusline-git-cache.json`: git branch / status cache
- `usage-history.json`: 5-hour usage samples (one per 10 minutes) for the sparkline
- `five_hour_usage.json`: the latest 5-hour usage, for other scripts to read

## Language

Labels are in Russian for now (`контекст`, `5ч`, `неделя`, `через`, `/день`).

---

## По-русски

Статуслайн для Claude Code в две строки: модель, папка, git, время сессии, часы, а ниже заполненность контекста, 5-часовой и недельный лимиты. Для 5-часового лимита есть график, время сброса и прогноз в текущем темпе. Для недельного показано, сколько процентов в день можно тратить, чтобы хватило до сброса.

Установка: положить `usage-statusline.mjs` в `~/.claude/` и добавить в `~/.claude/settings.json` блок `statusLine`, как выше.
