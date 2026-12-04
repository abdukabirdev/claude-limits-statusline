// Status line: model (animated gradient), effort, folder, git, clock, context,
// 5-hour usage with history and forecast, weekly usage with a daily budget.
// Claude Code passes the session state as JSON on stdin; rate_limits is
// present for claude.ai subscribers after the first API response.
// Runs every second (statusLine.refreshInterval = 1) - keep it fast.
// Language: --lang=en / --lang=ru, else STATUSLINE_LANG, else the system locale.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';

const HOME = join(homedir(), '.claude');
const GIT_CACHE = join(HOME, 'statusline-git-cache.json');
const HISTORY = join(HOME, 'usage-history.json');

// ---------- language

const TEXT = {
    en: {
        days: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
        d: 'd',
        h: 'h',
        m: 'm',
        now: 'now',
        context: 'context',
        compactSoon: '⚠ compaction soon',
        fiveHours: '5h',
        in: 'in',
        runsOut: '⚠ runs out ~',
        na: 'n/a',
        week: 'week',
        perDay: '%/day',
    },
    ru: {
        days: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
        d: 'д',
        h: 'ч',
        m: 'м',
        now: 'сейчас',
        context: 'контекст',
        compactSoon: '⚠ скоро сжатие',
        fiveHours: '5ч',
        in: 'через',
        runsOut: '⚠ кончится ~',
        na: 'н/д',
        week: 'неделя',
        perDay: '%/день',
    },
};

const pickLang = () => {
    const arg = process.argv.find((a) => a.startsWith('--lang='));
    const wanted = (arg && arg.slice(7)) || process.env.STATUSLINE_LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
    return wanted.toLowerCase().startsWith('ru') ? 'ru' : 'en';
};

const t = TEXT[pickLang()];

const ESC = '\x1b[';
const RESET = `${ESC}0m`;
const paint = (r, g, b, s) => `${ESC}38;2;${r};${g};${b}m${s}${RESET}`;
const rgb = (r, g, b) => (s) => paint(r, g, b, s);
const bold = (s) => `${ESC}1m${s}${ESC}22m`;

const c = {
    dir: rgb(137, 180, 250),
    git: rgb(166, 227, 161),
    dirty: rgb(249, 226, 175),
    add: rgb(166, 227, 161),
    del: rgb(243, 139, 168),
    time: rgb(148, 226, 213),
    clock: rgb(245, 194, 231),
    dim: rgb(108, 112, 134),
    track: rgb(69, 71, 90),
    label: rgb(186, 194, 222),
    green: rgb(166, 227, 161),
    yellow: rgb(249, 226, 175),
    orange: rgb(250, 179, 135),
    red: rgb(243, 139, 168),
};

const SEP = c.dim(' │ ');
const now = Math.floor(Date.now() / 1000);
const tick = now;

// ---------- helpers

const hsl = (h, s, l) => {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
    return [f(0), f(8), f(4)];
};

// Text whose colours flow along the letters a bit every second.
const gradient = (text, speed = 18, spread = 22) =>
    [...text].map((ch, i) => paint(...hsl((tick * speed + i * spread) % 360, 0.85, 0.75), ch)).join('');

const levelColor = (pct) => (pct < 50 ? c.green : pct < 75 ? c.yellow : pct < 90 ? c.orange : c.red);

const bar = (pct, width = 8) => {
    const p = Math.max(0, Math.min(100, pct));
    const full = Math.round((p / 100) * width);
    return levelColor(p)('━'.repeat(full)) + c.track('━'.repeat(width - full));
};

const pctText = (pct) => levelColor(pct)(bold(`${Math.round(pct)}%`));

const SPARK = '▁▂▃▄▅▆▇█';
const sparkline = (values) =>
    values
        .map((v) => {
            const p = Math.max(0, Math.min(100, v));
            return levelColor(p)(SPARK[Math.min(SPARK.length - 1, Math.floor((p / 100) * SPARK.length))]);
        })
        .join('');

const hhmm = (d) => d.toTimeString().slice(0, 5);

const left = (sec) => {
    if (sec <= 0) return t.now;
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}${t.d} ${h}${t.h}`;
    if (h > 0) return `${h}${t.h} ${m}${t.m}`;
    return `${m}${t.m}`;
};

const duration = (ms) => {
    const min = Math.floor(ms / 60000);
    const h = Math.floor(min / 60);
    return h > 0 ? `${h}${t.h} ${min % 60}${t.m}` : `${min}${t.m}`;
};

// Clock face that matches the time: 🕐 … 🕛 and the half hours 🕜 … 🕧.
const clockFace = (d) => {
    const h = d.getHours() % 12 || 12;
    const half = d.getMinutes() >= 30;
    return String.fromCodePoint((half ? 0x1f55c : 0x1f550) + h - 1);
};

const readJson = (file) => {
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
        return null;
    }
};

const writeJson = (file, data) => {
    try {
        writeFileSync(file, JSON.stringify(data));
    } catch {
        /* not important */
    }
};

const runGit = (cwd, args) => {
    try {
        return execFileSync('git', args, { cwd, timeout: 1500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
    } catch {
        return null;
    }
};

// Git is asked at most every 5 seconds per folder - the line itself redraws every second.
const gitInfo = (cwd) => {
    const cache = readJson(GIT_CACHE) || {};
    const hit = cache[cwd];
    if (hit && now - hit.at < 5) return hit;
    const branch = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const status = branch ? runGit(cwd, ['status', '--porcelain']) || '' : '';
    const info = { at: now, branch, changed: status ? status.split('\n').filter(Boolean).length : 0 };
    cache[cwd] = info;
    writeJson(GIT_CACHE, cache);
    return info;
};

// 5-hour usage samples of the current window, one every 10 minutes at most.
const history = (five) => {
    let h = readJson(HISTORY);
    if (!h || h.resets_at !== five.resets_at) h = { resets_at: five.resets_at, samples: [] };
    const last = h.samples[h.samples.length - 1];
    if (!last || now - last.t >= 600) {
        h.samples.push({ t: now, pct: five.used_percentage });
        h.samples = h.samples.slice(-30);
        writeJson(HISTORY, h);
    } else if (five.used_percentage > last.pct) {
        last.pct = five.used_percentage;
        writeJson(HISTORY, h);
    }
    return h.samples.map((s) => s.pct);
};

// ---------- main

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (raw += chunk));
process.stdin.on('end', () => {
    let input = {};
    try {
        input = JSON.parse(raw);
    } catch {
        /* nothing to show */
    }

    const five = input?.rate_limits?.five_hour;
    const week = input?.rate_limits?.seven_day;
    const date = new Date();

    // ---- line 1: model, folder, git, lines changed, session time, clock
    const top = [];
    const model = input?.model?.display_name || input?.model?.id;
    if (model) top.push(bold(gradient(`◆ ${model}`)));

    // effort level of the current session (low / medium / high / xhigh / max)
    const effort = input?.effort?.level;
    if (effort) {
        const effortColor = { low: c.dim, medium: c.time, high: c.dirty, xhigh: c.del, max: c.del }[effort] || c.time;
        top.push(effortColor(`⚡ ${effort}`));
    }

    const cwd = input?.workspace?.current_dir || input?.cwd || process.cwd();
    top.push(c.dir(`📁 ${basename(cwd) || cwd}`));

    const g = gitInfo(cwd);
    if (g.branch) top.push(c.git(`⎇ ${g.branch}`) + (g.changed ? c.dirty(` ●${g.changed}`) : c.green(' ✓')));

    const added = input?.cost?.total_lines_added;
    const removed = input?.cost?.total_lines_removed;
    if (added || removed) top.push(c.add(`+${added || 0}`) + ' ' + c.del(`−${removed || 0}`));

    const ms = input?.cost?.total_duration_ms;
    if (ms) top.push(c.time(`⏱ ${duration(ms)}`));

    top.push(c.clock(`${clockFace(date)} ${hhmm(date)}`));

    // ---- line 2: context, 5 hours, week
    const bottom = [];

    const cw = input?.context_window;
    let ctxPct = typeof cw?.used_percentage === 'number' ? cw.used_percentage : null;
    if (ctxPct === null && cw?.context_window_size && cw?.current_usage) {
        const u = cw.current_usage;
        const used = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.output_tokens || 0);
        ctxPct = (used / cw.context_window_size) * 100;
    }
    if (ctxPct !== null) {
        let s = `${c.label(t.context)} ${bar(ctxPct)} ${pctText(ctxPct)}`;
        // Nearly full: a warning that blinks every second.
        if (ctxPct >= 80) s += tick % 2 ? c.red(bold(` ${t.compactSoon}`)) : c.orange(` ${t.compactSoon}`);
        bottom.push(s);
    }

    if (five && typeof five.used_percentage === 'number') {
        const pct = five.used_percentage;
        let s = `${c.label(t.fiveHours)} ${bar(pct)} ${pctText(pct)}`;

        if (five.resets_at) {
            const samples = history(five);
            if (samples.length >= 2) s += ' ' + sparkline(samples.slice(-8));

            s += c.dim(` ⟳ ${hhmm(new Date(five.resets_at * 1000))} (${t.in} ${left(five.resets_at - now)})`);

            // Forecast at the current pace, once 15 minutes of the window have passed.
            const elapsed = now - (five.resets_at - 5 * 3600);
            if (elapsed >= 900 && pct > 0) {
                const rate = pct / elapsed;
                const atReset = pct + rate * (five.resets_at - now);
                if (atReset >= 100) {
                    const hit = new Date((now + (100 - pct) / rate) * 1000);
                    s += ' ' + c.red(bold(`${t.runsOut}${hhmm(hit)}`));
                } else {
                    s += ' ' + levelColor(atReset)(`→ ~${Math.round(atReset)}%`);
                }
            }
        }
        bottom.push(s);
    } else {
        bottom.push(`${c.label(t.fiveHours)} ${c.dim(t.na)}`);
    }

    if (week && typeof week.used_percentage === 'number') {
        const pct = week.used_percentage;
        let s = `${c.label(t.week)} ${bar(pct)} ${pctText(pct)}`;
        if (week.resets_at) {
            const d = new Date(week.resets_at * 1000);
            const secLeft = week.resets_at - now;
            s += c.dim(` ⟳ ${t.days[d.getDay()]} ${hhmm(d)} (${t.in} ${left(secLeft)})`);
            // How much may be spent per day so the week lasts.
            if (secLeft >= 86400) {
                const perDay = Math.max(0, 100 - pct) / (secLeft / 86400);
                s += ' ' + levelColor(100 - Math.min(100, perDay * 5))(`≈${Math.round(perDay)}${t.perDay}`);
            }
        }
        bottom.push(s);
    }

    process.stdout.write(top.join(SEP) + '\n' + bottom.join(SEP));
});
