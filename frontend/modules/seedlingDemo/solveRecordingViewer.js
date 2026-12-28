/**
 * solveRecordingViewer — the page that shows one Seedling solve recording (`solveRecording.html`). Everything it knows
 * comes from the file through `solveRecordingModel.js`. A file's text only ever reaches the page as text
 * (`textContent`, canvas `fillText`), never as markup. `?recording=<path>` opens a file from this site.
 */
import { VERDICTS, WHY_WORDS, NotARecording, blockers, compareRecordings, duration, enemyKind, openAt, parseRecording, previewsIn, recordingText,
    repeats, timeBySteps } from './solveRecordingModel.js';
import { createLifetime } from './watchLifetime.js';

const $ = (id) => document.getElementById(id);
/** The page has one arm, so its listeners live as long as the document. */
const page = createLifetime('solve-recording');
const COLOR = { danger: '#cf4436', slow: '#d99a1c', ok: '#2c9c5a', reach: '#4a86cf', arrive: '#2f9aa0', stuck: '#8b95a0', cut: '#b08968', other: '#7a6fb0' };
const RESULT = { ok: { word: 'worked', color: '#2c9c5a' }, failed: { word: 'failed', color: '#b0483d' }, cut: { word: 'cut off', color: '#c08a1a' } };
const ENEMY = '#8a3fc4';
const ROW = 20;
const PREVIEW_ROW = 44;

const ui = { rec: null, other: null, t: 0, from: 0, to: 1, picked: null, playing: false, last: 0, hidden: new Set(), folded: new Set(), cache: null, shown: [] };

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function table(head, rows) {
    return el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { textContent: h })))),
        el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: c }))))));
}

function sized(canvas, height) {
    const ratio = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    canvas.width = w * ratio; canvas.height = height * ratio; canvas.style.height = `${height}px`;
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.font = '12px system-ui, sans-serif';
    return { g, w, h: height };
}

// ── opening a file ───────────────────────────────────────────────────

function say(text, bad = false) { $('message').textContent = text; $('message').classList.toggle('bad', bad); }

async function open(bytes, name, asOther = false) {
    say(`Reading ${name}…`);
    let rec;
    try {
        rec = parseRecording(await recordingText(bytes));
    } catch (e) {
        if (!(e instanceof NotARecording)) console.error(e);
        say(`${name}: ${e instanceof NotARecording ? e.message : `this file could not be read (${e.message})`}`, true);
        return;
    }
    say('');
    if (asOther) { ui.other = rec; showComparison(); return; }
    ui.other = null;
    show(rec);
}

const GOAL = { 'reach-exit': 'to the door', 'collect-placement': 'to the item', 'reach-pit': 'to the pit' };
const goalText = (g) => { const at = g?.exit ?? g?.placement ?? g?.pit; return `${GOAL[g?.kind] ?? g?.kind ?? 'goal'}${at ? ` at (${at.x}, ${at.y})` : ''}`; };
const titleOf = ({ header: h }) => `Level ${h.level}, ${goalText(h.goal)}${h.strip ? `, without ${h.strip}` : ''}`;

function show(rec) {
    stop();
    Object.assign(ui, { rec, picked: null, from: 0, to: rec.end, t: 0, cache: null, folded: new Set() });
    const { header: h, footer } = rec;
    $('title').textContent = titleOf(rec);
    document.title = $('title').textContent;
    $('facts').textContent = [`${duration(rec.end)} of solving, ${rec.previews.length} routes tested, ended: ${footer.end}.`,
        h.setUp ? `Set up by hand: the player came from ${/,/.test(h.setUp.from) ? `(${h.setUp.from})` : `level ${h.setUp.from}`} and the solver was asked after ${h.setUp.arrivalTicks} ticks. A real visit may differ.` : `From a recorded game (${h.source?.id}).`,
        h.faithful === false ? 'The room did not match the recorded moment exactly.' : '', `Recorded ${String(h.recordedAt ?? '').slice(0, 10)} on ${String(h.commit ?? '').slice(0, 10)}.`].filter(Boolean).join(' ');
    $('main').hidden = false; $('compare-label').hidden = false; $('compare').hidden = true;
    keyButtons(); tree(); dashes(); asks($('asks'), rec, rec.end); tables();
    draw();
}

function keyButtons() {
    const present = new Set(ui.rec.previews.map((p) => p.verdict));
    $('key').replaceChildren(...Object.keys(VERDICTS).filter((v) => present.has(v)).map((v) => {
        const swatch = el('i'); swatch.style.background = COLOR[v];
        const b = el('button', { type: 'button' }, swatch, VERDICTS[v]);
        b.setAttribute('aria-pressed', String(!ui.hidden.has(v)));
        b.onclick = () => { if (!ui.hidden.delete(v)) ui.hidden.add(v); b.setAttribute('aria-pressed', String(!ui.hidden.has(v))); ui.cache = null; draw(); };
        return b;
    }));
}

// ── the tree ──────────────────────────────────────────────────────────

const ATTEMPT = new Set(['ask', 'pass', 'goal', 'walk', 'climb', 'option', 'arm', 'verb', 'segment']);
function listed(n) {
    if (n.kind === 'goal' || n.echo) return false; // one goal per ask: the title says it
    if ($('small').checked) return true;
    return ATTEMPT.has(n.kind) || n.kind === 'dash' || n.d > ui.rec.end / 100;
}

function tree() {
    const box = $('tree');
    const rows = [];
    ui.shown = [];
    const walk = (n, level) => {
        const on = listed(n);
        const next = on ? level + 1 : level;
        if (on) { n.row = level; ui.shown.push(n); rows.push(stepRow(n, level)); }
        if (on && ui.folded.has(n.id)) { const bury = (c) => { if (listed(c)) { c.row = null; } c.children.forEach(bury); }; n.children.forEach(bury); return; }
        n.children.forEach((c) => walk(c, next));
    };
    ui.rec.nodes.forEach((n) => { n.row = null; });
    ui.rec.roots.forEach((r) => walk(r, 0));
    box.replaceChildren(...rows);
}

const hasListed = (n) => n.children.some((c) => listed(c) || hasListed(c));

function stepRow(n, level) {
    const { word, color } = RESULT[n.result] ?? { word: n.result, color: COLOR.other };
    const why = n.result === 'ok' ? '' : n.kind === 'dash' ? `: ${dashCounts(n)}` : n.whyKind ? `: ${WHY_WORDS[n.whyKind] ?? n.whyKind}` : n.kind === 'option' && n.d < 20 ? `: ${WHY_WORDS['does-not-apply']}` : '';
    const name = el('span'); name.style.paddingLeft = `${level * 13}px`;
    if (hasListed(n)) {
        const fold = el('button', { type: 'button', className: 'fold', textContent: ui.folded.has(n.id) ? '▸' : '▾', title: ui.folded.has(n.id) ? 'Open' : 'Close' });
        fold.onclick = (e) => { e.stopPropagation(); if (!ui.folded.delete(n.id)) ui.folded.add(n.id); tree(); draw(); };
        name.append(fold);
    } else { const gap = el('span', { className: 'fold' }); name.append(gap); }
    const sub = el('small', { textContent: `${word}${why}`, className: n.result === 'ok' ? 'ok' : '' });
    sub.style.paddingLeft = '18px';
    name.append(el('span', { className: 'name', textContent: n.label }), sub);
    const mark = el('i'); mark.style.left = `${n.t / ui.rec.end * 100}%`; mark.style.width = `${n.d / ui.rec.end * 100}%`; mark.style.background = color;
    const row = el('div', { className: 'step', tabIndex: 0 }, name, el('span', { className: 'took', textContent: duration(n.d) }), el('span', { className: 'bar' }, mark));
    row.setAttribute('role', 'treeitem'); row.setAttribute('aria-level', String(level + 1));
    row.onclick = () => pick(n);
    row.onkeydown = (e) => { if (e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(n); } };
    n.element = row;
    return row;
}

const dashCounts = (n) => {
    const by = {}; for (const c of n.data?.candidates ?? []) by[c[2]] = (by[c[2]] ?? 0) + 1;
    const total = n.data?.candidates?.length ?? 0;
    return total ? `${total} tried, ${by.accepted ?? 0} accepted` : 'no work allowance left';
};

function pick(n) {
    ui.picked = ui.picked === n ? null : n;
    ui.cache = null;
    if (ui.picked) { const pad = Math.max(n.d * 0.01, 0.5); ui.from = Math.max(0, n.t - pad); ui.to = Math.min(ui.rec.end, n.end + pad); ui.t = n.t; } else { ui.from = 0; ui.to = ui.rec.end; }
    $('words').textContent = ui.picked && n.why ? `The solver's own words: ${n.why}` : '';
    tables(); draw();
}

// ── the timeline ──────────────────────────────────────────────────────

function drawTimeline() {
    const { rec, from, to, t } = ui;
    const rows = Math.max(1, ...ui.shown.map((n) => n.row + 1));
    const { g, w } = sized($('timeline'), rows * ROW + PREVIEW_ROW + 28);
    const X = (v) => (v - from) / (to - from) * w;
    for (const n of ui.shown) {
        if (n.end < from || n.t > to) continue;
        const a = Math.max(0, X(n.t)); const b = Math.min(w, X(n.end)); const y = n.row * ROW;
        g.fillStyle = (RESULT[n.result] ?? RESULT.failed).color;
        g.globalAlpha = n === ui.picked ? 1 : 0.85;
        g.fillRect(a, y, Math.max(1, b - a - 1), ROW - 2);
        g.globalAlpha = 1;
        const text = `${n.label}  ${duration(n.d)}`;
        g.fillStyle = '#fff';
        if (g.measureText(text).width < b - a - 8) g.fillText(text, a + 5, y + 13);
    }
    const y = rows * ROW + 4;
    for (const p of rec.previews) {
        if (p.t + p.d < from || p.t > to || ui.hidden.has(p.verdict)) continue;
        const width = X(p.t + p.d) - X(p.t);
        g.fillStyle = COLOR[p.verdict];
        g.fillRect(X(p.t), y, Math.max(0.6, width > 4 ? width - 1 : width), PREVIEW_ROW);
        if (p.repeat) { g.fillStyle = css('--bg'); g.globalAlpha = 0.6; g.fillRect(X(p.t), y + PREVIEW_ROW / 2, Math.max(0.6, width), PREVIEW_ROW / 2); g.globalAlpha = 1; }
    }
    const span = to - from;
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 60000].find((s) => span / s < Math.max(3, w / 100)) ?? 300000;
    g.fillStyle = css('--quiet');
    for (let s = Math.ceil(from / step) * step; s <= to; s += step) g.fillText(`${(s / 1000).toFixed(step < 10 ? 3 : step < 1000 ? 2 : 0)} s`, X(s) + 1, y + PREVIEW_ROW + 16);
    g.fillStyle = css('--fg');
    if (t >= from && t <= to) g.fillRect(Math.min(X(t), w - 2), 0, 2, y + PREVIEW_ROW);
    $('range').textContent = span < rec.end - 1 ? `Showing ${(from / 1000).toFixed(2)} s to ${(to / 1000).toFixed(2)} s` : '';
}

// ── the room ──────────────────────────────────────────────────────────

/** The last route that had begun at `t`, or null. */
function routeAt(t) {
    const list = ui.rec.previews; let lo = 0; let hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) lo = m + 1; else hi = m; }
    return lo > 0 ? list[lo - 1] : null;
}
const visible = () => previewsIn(ui.rec, ui.from, ui.to + 0.001).filter((p) => !ui.hidden.has(p.verdict));

/** The part of the level drawn: all of it, or the tested routes with a margin. */
function frameOf(grid, level) {
    const full = { x: 0, y: 0, size: Math.max(grid.rows[0].length, grid.rows.length) * grid.cell };
    if (!$('close-up').checked || full.size <= 220) return full;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const used = new Set(previewsIn(ui.rec, ui.from, ui.to + 0.001).filter((p) => p.level === level).map((p) => p.path));
    for (const id of used) { const { xy } = ui.rec.paths[id]; for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); } }
    if (x0 > x1) return full;
    const size = Math.min(full.size, Math.max(x1 - x0, y1 - y0, 160) + 48);
    return { x: (x0 + x1 - size) / 2, y: (y0 + y1 - size) / 2, size };
}

function drawFloor(g, grid) {
    const { cell, rows } = grid;
    g.fillStyle = css('--floor'); g.fillRect(0, 0, rows[0].length * cell, rows.length * cell);
    g.fillStyle = css('--wall');
    rows.forEach((row, y) => { for (let x = 0; x < row.length; x += 1) { if (row[x] !== '#') continue; let e = x; while (row[e + 1] === '#') e += 1; g.fillRect(x * cell, y * cell, (e - x + 1) * cell + 0.3, cell + 0.3); x = e; } });
}

function strokeRoute(g, xy, color, alpha, width) {
    g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = width; g.beginPath();
    for (let i = 0; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
    g.stroke(); g.globalAlpha = 1;
}

/** The enemies of route `p` at its tick `i`, their tracks, and a ring round the one that ended it. `u` = 1 screen px. */
function drawEnemies(g, p, i, u) {
    const near = p.bodies.length > 6;
    for (const [id, from, track] of p.bodies) {
        const t = ui.rec.tracks[track]; const k = Math.max(0, Math.min(t.n - 1, i - from));
        const x = t.xy[2 * k]; const y = t.xy[2 * k + 1]; const ended = p.blocker?.id === id;
        if (i < from && !ended) continue;
        if (t.moves) strokeRoute(g, t.xy, ENEMY, 0.35, 2 * u);
        g.fillStyle = ENEMY; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.fill();
        if (ended) { g.strokeStyle = COLOR.danger; g.lineWidth = 3 * u; if (!p.blocker.sure) g.setLineDash([5 * u, 4 * u]); g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke(); g.setLineDash([]); }
        if (!near || ended) { g.fillStyle = css('--fg'); g.font = `${12 * u}px system-ui, sans-serif`; g.fillText(enemyKind(id), x + 8, y - 6); }
    }
}

function drawCells(g, nodes) {
    const all = new Map();
    for (const n of nodes) for (const [x, y, tried] of n.data.cells) { const k = `${x},${y}`; all.set(k, (all.get(k) ?? 0) + tried); }
    heat(g, all, nodes[0]?.data.cell ?? 4);
}
function heat(g, cells, size) {
    const most = Math.log(1 + Math.max(1, ...cells.values()));
    for (const [k, n] of cells) { const [x, y] = k.split(',').map(Number); const f = Math.log(1 + n) / most; g.fillStyle = `hsl(${215 - f * 200} 80% ${58 - f * 8}%)`; g.globalAlpha = 0.35 + 0.65 * f; g.fillRect(x * size, y * size, size, size); }
    g.globalAlpha = 1;
}
const searchesIn = () => ui.rec.nodes.filter((n) => n.data?.cells?.length && n.end > ui.from && n.t < ui.to);

function drawRoom() {
    const { rec, t } = ui;
    const mode = $('mode').value;
    const now = routeAt(t) ?? rec.previews[0] ?? null;
    const level = now?.level ?? rec.header.level;
    const grid = rec.rooms[level];
    $('fade-label').style.visibility = mode === 'one' ? '' : 'hidden';
    const canvas = $('room');
    const side = Math.min(canvas.parentElement.clientWidth, 500);
    const { g, w } = sized(canvas, side);
    if (!grid) { $('room-note').textContent = 'No route was tested, so there is no room to draw.'; return; }
    if (ui.frame?.key !== `${ui.from},${ui.to},${level},${$('close-up').checked}`) ui.frame = { key: `${ui.from},${ui.to},${level},${$('close-up').checked}`, ...frameOf(grid, level) };
    const { x, y, size } = ui.frame;
    const scale = side / size; const u = 1 / scale;
    const place = (c) => { c.translate((w - side) / 2, 0); c.beginPath(); c.rect(0, 0, side, side); c.clip(); c.scale(scale, scale); c.translate(-x, -y); };
    const open = openAt(rec, t).filter((n) => n.row !== null || n.data?.cells);
    if (mode === 'one') {
        place(g); drawFloor(g, grid);
        const fade = Number($('fade').value);
        if (fade) for (let i = (now?.i ?? 0) - 1; i >= 0 && t - rec.previews[i].t < fade && rec.previews[i].t >= ui.from; i -= 1) {
            const p = rec.previews[i];
            if (p.level === level && !ui.hidden.has(p.verdict)) strokeRoute(g, rec.paths[p.path].xy, COLOR[p.verdict], fade === Infinity ? 0.1 : 0.35 * (1 - (t - p.t) / fade), 1.5 * u);
        }
        const search = open.find((n) => n.data?.cells?.length);
        const idle = now ? t - now.t - now.d : Infinity;
        if (search) drawCells(g, [search]);
        if (now && now.t <= t) {
            const { xy, n } = rec.paths[now.path];
            const i = Math.round(Math.min(1, (t - now.t) / Math.max(now.d, 0.01)) * (n - 1));
            strokeRoute(g, xy, COLOR[now.verdict], idle > 20 ? 0.25 : 1, 3 * u);
            if (!search) drawEnemies(g, now, i, u);
            if (n && !search) { g.fillStyle = css('--fg'); g.beginPath(); g.arc(xy[2 * i], xy[2 * i + 1], 6 * u, 0, 7); g.fill(); }
        }
        $('room-note').textContent = search ? `${search.label}: ${search.data.tried ?? search.data.expansions} movements looked at over ${duration(search.d)}. Red: most.`
            : idle > 50 ? `No route is being tested here. ${now && now.t <= t ? `The last one ended ${duration(idle)} ago.` : ''}`
                : 'The ring marks the enemy that ended the route; a dashed ring is a guess from the nearest enemy.';
    } else {
        const key = [mode, w, side, ui.frame.key, [...ui.hidden].join()].join('|');
        if (ui.cache?.key !== key) ui.cache = { key, ...drawAll(mode, level, grid, canvas, place, u) };
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ui.cache.canvas, 0, 0); g.restore();
        $('room-note').textContent = ui.cache.note;
    }
    $('moment').replaceChildren(...moment(now, open));
}

function drawAll(mode, level, grid, like, place, u) {
    const canvas = el('canvas', { width: like.width, height: like.height });
    const g = canvas.getContext('2d');
    const ratio = window.devicePixelRatio || 1;
    g.scale(ratio, ratio); place(g); drawFloor(g, grid);
    if (mode === 'search') { const s = searchesIn(); if (s.length) drawCells(g, s); return { canvas, note: s.length ? `${s.length} movement searches in the part shown on the timeline. Red: looked at most.` : 'No movement search ran in the part shown on the timeline.' }; }
    const list = visible().filter((p) => p.level === level);
    const tracks = new Set(list.flatMap((p) => p.bodies.map((b) => b[2])));
    for (const id of [...tracks].slice(0, 3000)) if (ui.rec.tracks[id].moves) strokeRoute(g, ui.rec.tracks[id].xy, ENEMY, 0.05, 2 * u);
    if (mode === 'routes') for (const p of list) strokeRoute(g, ui.rec.paths[p.path].xy, COLOR[p.verdict], Math.max(0.05, Math.min(0.6, 12 / list.length)), 1.6 * u);
    if (mode === 'positions') {
        const cells = new Map();
        for (const p of list) { const { xy } = ui.rec.paths[p.path]; const mine = new Set(); for (let i = 0; i < xy.length; i += 2) mine.add(`${Math.floor(xy[i] / 4)},${Math.floor(xy[i + 1] / 4)}`); for (const k of mine) cells.set(k, (cells.get(k) ?? 0) + 1); }
        heat(g, cells, 4);
    }
    if (mode === 'actions') for (const p of list) {
        const { xy, held } = ui.rec.paths[p.path]; let i = 0;
        for (const [keys, n] of held) {
            if (/[PS]/.test(keys)) { const a = xy[2 * i]; const b = xy[2 * i + 1]; const r = 4 * u; g.strokeStyle = COLOR[p.verdict]; g.globalAlpha = 0.35; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(a - r, b - r); g.lineTo(a + r, b + r); g.moveTo(a + r, b - r); g.lineTo(a - r, b + r); g.stroke(); } else if (keys === '' && n > 1) { g.fillStyle = '#d99a1c'; g.globalAlpha = 0.12; g.beginPath(); g.arc(xy[2 * i], xy[2 * i + 1], 5 * u, 0, 7); g.fill(); }
            i += n;
        }
    }
    g.globalAlpha = 1;
    if (list[0]) drawEnemies(g, { ...list[0], blocker: null }, 0, u);
    const how = { routes: 'Color: how each route ended.', positions: 'Blue: few routes passed here. Red: many.', actions: 'Crosses: swings, dashes and items, colored by how the route ended. Amber dots: standing still.' }[mode];
    return { canvas, note: `${list.length} routes from the part shown on the timeline. ${how} Purple: the enemies and where they go.` };
}

function moment(p, open) {
    const lines = [`${(ui.t / 1000).toFixed(2)} s of ${duration(ui.rec.end)}`, open.filter((n) => n.row !== null).map((n) => n.label).join('  >  ')];
    if (p && p.t <= ui.t) {
        lines.push(`Route ${p.i + 1} of ${ui.rec.previews.length}: ${VERDICTS[p.verdict]}${p.blocker ? ` (${p.blocker.id}${p.blocker.sure ? '' : ', probably'})` : ''}, ${p.ticks} ticks long`);
        if (p.repeat) lines.push('An exact repeat of an earlier route');
    }
    return lines.map((textContent) => el('p', { textContent }));
}

// ── the tables ─────────────────────────────────────────────────────────

function tables() {
    const { rec } = ui; const [from, to] = ui.picked ? [ui.picked.t, ui.picked.end] : [0, Infinity];
    $('steps-scope').textContent = ui.picked ? `In the selected step: ${ui.picked.label}.` : 'In the whole solve.';
    $('steps').replaceChildren(table(['Step', 'Time', 'Times', 'Work units'], timeBySteps(rec, from, to).map((r) => [r.label, duration(r.ms), r.count || '', r.units || ''])));
    const b = blockers(rec, from, to);
    $('blockers').replaceChildren(b.length ? table(['Enemy', 'Routes ended', 'Time on them'], b.slice(0, 12).map((r) => [r.id + (r.unsure === r.routes && r.id !== 'not known' ? ' (probably)' : ''), r.routes, duration(r.ms)])) : el('p', { textContent: 'None.' }));
    const r = repeats(rec, from, to);
    $('repeats').textContent = `${r.previews.count} of ${r.previews.of} tested routes (${duration(r.previews.ms)} of ${duration(r.previews.ofMs)}) and ${r.paths.count} of ${r.paths.of} planned paths (${duration(r.paths.ms)} of ${duration(r.paths.ofMs)}) asked an earlier question again and got the same answer. That does not prove the answer could be reused.`;
}

function dashes() {
    const list = ui.rec.nodes.filter((n) => n.kind === 'dash' && n.data?.candidates?.length);
    $('dash-section').hidden = list.length === 0;
    $('dashes').replaceChildren();
    for (const n of list) {
        const c = {}; for (const r of n.data.candidates) { const k = r[2] === 'late-at-corner' ? 'not-faster' : r[2]; c[k] = (c[k] ?? 0) + 1; }
        const other = n.data.candidates.length - (c.accepted ?? 0) - (c['not-faster'] ?? 0) - (c.danger ?? 0);
        const ask = ui.rec.roots.find((r) => r.t <= n.t && n.t < r.end);
        const canvas = el('canvas');
        $('dashes').append(el('p', { textContent: `${ask?.label ?? ''}, at ${(n.t / 1000).toFixed(1)} s: ${n.data.candidates.length} tried in ${duration(n.d)}. ${c['not-faster'] ?? 0} not faster, ${c.danger ?? 0} met an enemy, ${other ? `${other} failed another way, ` : ''}${c.accepted ?? 0} accepted.` }), canvas);
        const patterns = [...new Set(n.data.candidates.map((r) => r[1]))];
        const { g, w } = sized(canvas, patterns.length * 10 + 2);
        const wide = w / Math.max(n.data.baseline ?? 0, ...n.data.candidates.map((r) => r[0] + 1));
        for (const [at, pattern, verdict] of n.data.candidates) { g.fillStyle = COLOR[{ accepted: 'ok', 'not-faster': 'slow', 'late-at-corner': 'slow', danger: 'danger' }[verdict] ?? 'other']; g.fillRect(at * wide, patterns.indexOf(pattern) * 10, Math.max(1, wide - 0.5), 9); }
    }
}

function asks(box, rec, longest) {
    box.replaceChildren();
    for (const a of rec.roots) {
        const inside = previewsIn(rec, a.t, a.end); const total = (f) => inside.filter(f).reduce((s, p) => s + p.d, 0);
        const fresh = total((p) => !p.repeat); const again = total((p) => p.repeat);
        const canvas = el('canvas');
        const out = a.result === 'ok' ? `found a route of ${a.data?.ticks} ticks` : `${RESULT[a.result]?.word ?? a.result}`;
        box.append(canvas, el('p', { textContent: `${a.label}: ${duration(a.d)}, ${a.w} of ${a.data?.budget ?? '?'} work units, ${out}. Blue: routes tested ${duration(fresh)}. Amber: repeated routes ${duration(again)}. Gray: everything else ${duration(a.d - fresh - again)}.` }));
        const { g, w } = sized(canvas, 22); let x = 0;
        for (const [ms, color] of [[fresh, '#5b7594'], [again, '#d99a1c'], [a.d - fresh - again, '#8b95a0']]) { const wide = ms / longest * w; g.fillStyle = color; g.fillRect(x, 0, wide, 22); x += wide; }
    }
}

function showComparison() {
    const a = ui.rec; const b = ui.other;
    $('compare').hidden = false;
    $('compare-facts').textContent = `A: ${titleOf(a)}, ${duration(a.end)} (${a.header.name}). B: ${titleOf(b)}, ${duration(b.end)} (${b.header.name}). Times depend on how busy the computer was; work units do not.`;
    const longest = Math.max(...[...a.roots, ...b.roots].map((r) => r.d));
    const A = el('div'); const B = el('div');
    $('compare-asks').replaceChildren(el('p', { textContent: 'A' }), A, el('p', { textContent: 'B' }), B);
    asks(A, a, longest); asks(B, b, longest);
    $('compare-steps').replaceChildren(table(['Step', 'A time', 'B time', 'A times', 'B times', 'A units', 'B units'], compareRecordings(a, b).map((r) => [r.label, duration(r.a.ms), duration(r.b.ms), r.a.count || '', r.b.count || '', r.a.units || '', r.b.units || ''])));
    $('compare').scrollIntoView({ block: 'start' });
}

// ── moving through time ─────────────────────────────────────────────────

function draw() {
    if (!ui.rec) return;
    drawTimeline(); drawRoom();
    const open = new Set(openAt(ui.rec, ui.t));
    for (const n of ui.shown) { n.element.classList.toggle('picked', n === ui.picked); n.element.classList.toggle('now', open.has(n)); }
}
function stop() { ui.playing = false; $('play').textContent = 'Play'; }
function frame(now) {
    if (!ui.playing) return;
    ui.t += Math.max(0, now - ui.last) * Number($('speed').value); ui.last = now;
    if (ui.t >= ui.to) { ui.t = ui.to; stop(); }
    draw();
    if (ui.playing) requestAnimationFrame(frame);
}
$('play').onclick = () => {
    if (ui.playing) { stop(); return; }
    if (ui.t >= ui.to - 1 || ui.t < ui.from) ui.t = ui.from;
    ui.playing = true; ui.last = performance.now(); $('play').textContent = 'Pause'; requestAnimationFrame(frame);
};
const line = $('timeline');
const seek = (e) => { ui.t = Math.max(ui.from, Math.min(ui.to, ui.from + e.offsetX / line.clientWidth * (ui.to - ui.from))); draw(); };
line.onpointerdown = (e) => { line.setPointerCapture(e.pointerId); seek(e); };
line.onpointermove = (e) => { if (e.buttons) seek(e); };
page.on(line, 'wheel', (e) => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 0.8 : 1.25; const at = ui.from + e.offsetX / line.clientWidth * (ui.to - ui.from);
    ui.from = Math.max(0, at - (at - ui.from) * f); ui.to = Math.min(ui.rec.end, Math.max(ui.from + 2, at + (ui.to - at) * f));
    draw();
}, { passive: false });
line.onkeydown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const p = ui.rec.previews[Math.max(0, Math.min(ui.rec.previews.length - 1, (routeAt(ui.t)?.i ?? -1) + step))];
    if (p) { ui.t = p.t + p.d * 0.999; if (ui.t < ui.from || ui.t > ui.to) { ui.from = 0; ui.to = ui.rec.end; } draw(); }
};
$('whole').onclick = () => { ui.picked = null; ui.from = 0; ui.to = ui.rec.end; $('words').textContent = ''; tables(); draw(); };
for (const id of ['mode', 'fade', 'close-up']) $(id).onchange = draw;
$('small').onchange = () => { tree(); draw(); };
let resizing = 0;
page.on(window, 'resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { if (!ui.rec) return; dashes(); asks($('asks'), ui.rec, ui.rec.end); draw(); if (ui.other) { const y = window.scrollY; showComparison(); window.scrollTo(0, y); } }); });

const readFile = async (input, asOther) => { const f = input.files[0]; if (f) await open(await f.arrayBuffer(), f.name, asOther); input.value = ''; };
$('file').onchange = (e) => readFile(e.target, false);
$('compare-file').onchange = (e) => readFile(e.target, true);
page.on(window, 'dragover', (e) => { e.preventDefault(); document.body.classList.add('dropping'); });
page.on(window, 'dragleave', () => document.body.classList.remove('dropping'));
page.on(window, 'drop', async (e) => { e.preventDefault(); document.body.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (f) await open(await f.arrayBuffer(), f.name); });

const asked = new URLSearchParams(location.search).get('recording');
if (asked) {
    const url = new URL(asked, location.href);
    if (url.origin !== location.origin) say('This page only opens recordings from its own site. Download the file and open it here.', true);
    else {
        const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
        if (r?.ok) await open(await r.arrayBuffer(), url.pathname.split('/').pop()); else say(`No recording at ${url.pathname}.`, true);
    }
}
document.documentElement.dataset.ready = 'true';
