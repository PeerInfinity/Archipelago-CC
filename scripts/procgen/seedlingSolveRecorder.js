/**
 * seedlingSolveRecorder — records everything a Seedling solve generates, for `record-seedling-solve.mjs` (node only).
 *
 * NO SOLVER FILE IS EDITED. `installRecorderHooks()` registers a node load hook that appends WRAPPERS to the solver's
 * modules as they are loaded (an exported `function` is a live binding, so its importers call the wrapper too). It must
 * run before the first import of the solver. Nothing in the app loads this file.
 *
 * OBSERVATION ONLY: a wrapper passes the arguments through, returns what the solver returned and rethrows what it threw.
 * `WRAPPED` is the roster. A name in it that the module no longer has THROWS at load, by name: a renamed solver
 * function may not silently drop out of the recording.
 *
 * ── THE FILE (gzip JSONL; read by `frontend/modules/seedlingDemo/solveRecordingModel.js`) ─────────
 *   {k:'header', v, …}                 first line: the schema version, commit, request, room grid, how it was set up
 *   {k:'node', id, parent, kind, name, t, d, u, w, result, why, whyKind, data}   one step, written when it CLOSES
 *   {k:'path', id, n, xy, held}        a previewed route: `xy` = x0,y0 then per-tick deltas, in tenths of a px
 *   {k:'track', id, n, xy}             an enemy's positions over a route, the same coding; one pair = it never moved
 *   {k:'preview', …}                   one previewed route (below), its parent the step that asked for it
 *   {k:'footer', …}                    last line: the answer, the totals, the time not under any recorded step
 * Times are ms since the recording began, with the recorder's own time taken out. `u` is the work units spent before
 * the step and `w` inside it. A repeated route or track is written once and named by id.
 */
import { registerHooks } from 'node:module';
import { createWriteStream } from 'node:fs';
import { createGzip } from 'node:zlib';
import { once } from 'node:events';

export const RECORDING_VERSION = 1;
const GLOBAL = '__SEEDLING_SOLVE_RECORDER__';

/** module file → the functions wrapped in it, each with the recorder method that handles the call. */
export const WRAPPED = Object.freeze({
    'solverBot.js': Object.freeze({ previewWalk: 'preview', planSwordDash: 'dash', deriveStrike: 'span', execHold: 'span',
        execKillByPressOnce: 'span', execKillByChaser: 'span', deriveKillByChaser: 'span', replayOntoFork: 'span' }),
    'botDriverV2.js': Object.freeze({ planWaypoints: 'waypoints' }),
    'mover.js': Object.freeze({ findEarliestArrival: 'mover' }),
    'levelRun.js': Object.freeze({ createLevelRun: 'levelRun' }),
    'jsRuntimeSolver.js': Object.freeze({ solveFromTape: 'pass' }),
    'solveProgress.js': Object.freeze({ progressEnter: 'enter', progressLeave: 'leave', progressRung: 'rung',
        progressRow: 'row', progressSearch: 'search', progressAsked: 'asked', progressFrame: 'frame',
        progressStatesFor: 'states' }),
});

/** The text appended to `file`'s source: one wrapper per roster name. */
export function wrapperSource(file) {
    return Object.entries(WRAPPED[file]).map(([name, via]) => `
if (globalThis.${GLOBAL}) {
    if (typeof ${name} !== 'function') throw new Error('seedlingSolveRecorder: ${file} has no function ${name} to record');
    const inner = ${name};
    // eslint-disable-next-line no-func-assign
    ${name} = function ${name}(...args) { return globalThis.${GLOBAL}.${via}(inner, this, args, '${name}'); };
}`).join('');
}

export function installRecorderHooks(recorder) {
    globalThis[GLOBAL] = recorder;
    const seen = new Set();
    registerHooks({ load(url, context, next) {
        const loaded = next(url, context);
        const file = /\/seedlingDemo\/(\w+\.js)$/.exec(url)?.[1];
        if (!file || !Object.hasOwn(WRAPPED, file)) return loaded;
        seen.add(file);
        return { ...loaded, source: `${loaded.source}\n${wrapperSource(file)}` };
    } });
    return { /** Every roster module must have been loaded through the hook. */
        assertAllWrapped() {
            const missing = Object.keys(WRAPPED).filter((f) => !seen.has(f));
            if (missing.length) throw new Error(`seedlingSolveRecorder: never loaded, so not recorded: ${missing.join(', ')}`);
        } };
}

const tenths = (v) => Math.round(v * 10);

/** `[[x, y], …]` → x0, y0 and per-step deltas, in tenths of a px; `[x, y]` alone when nothing moved. */
export function packTrack(points) {
    const out = [];
    let px = 0; let py = 0; let moved = false;
    points.forEach(([x, y], i) => {
        const a = tenths(x); const b = tenths(y);
        if (i > 0 && (a !== px || b !== py)) moved = true;
        out.push(i === 0 ? a : a - px, i === 0 ? b : b - py);
        px = a; py = b;
    });
    return moved ? out : out.slice(0, 2);
}

const KEY = Object.freeze({ left: 'L', right: 'R', up: 'U', down: 'D', primary: 'P', secondary: 'S' });
/** One string per tick → run-length `[[keys, ticks], …]`. */
export function packHeld(samples) {
    const out = [];
    for (const s of samples) {
        const k = [...(s.held ?? [])].map((h) => KEY[h] ?? `[${h}]`).sort().join('');
        if (out.length && out[out.length - 1][0] === k) out[out.length - 1][1] += 1;
        else out.push([k, 1]);
    }
    return out;
}

const centre = (b) => {
    if (Number.isFinite(b?.x) && Number.isFinite(b?.y) && b.id !== undefined) return [b.x, b.y];
    const r = b?.rect ?? b;
    if (!Number.isFinite(r?.x) || !Number.isFinite(r?.y)) return null;
    return [r.x + (r.w ?? r.width ?? 0) / 2, r.y + (r.h ?? r.height ?? 0) / 2];
};

/** Every body a preview sample carries, as `[id, x, y, hitsPlayer]`. Projectiles have no id: kind and index. */
export function bodiesOf(sample) {
    const out = [];
    const put = (id, b) => { const c = centre(b); if (c) out.push([id, c[0], c[1], b.hitsPlayer === true]); };
    for (const b of sample.chasers ?? []) put(b.id ?? b.tag ?? 'enemy', b);
    for (const b of sample.corridorBodies ?? []) put(b.id ?? b.kind ?? 'enemy', b);
    const sp = sample.spinners;
    (sp?.rects ?? []).forEach((r, i) => put(sp.ids?.[i] ?? `spinner#${i}`, r));
    for (const kind of ['spits', 'arrows', 'grenades']) {
        const list = sample[kind];
        if (Array.isArray(list)) list.forEach((b, i) => put(`${b?.kind ?? kind.slice(0, -1)}#${b?.id ?? i}`, b));
    }
    return out;
}

const CELL = 4;

export class SolveRecorder {
    constructor() {
        this.lines = [];
        this.stack = [];
        this.ids = 0;
        this.units = 0;
        this.self = 0;
        this.started = null;
        this.tables = { path: new Map(), track: new Map() };
        this.top = 0;      // ms under a root step
        this.grids = {};   // level → solid grid
        this.labels = null;
        this.counts = {};
    }

    now() { return Number(process.hrtime.bigint() / 1000n) / 1000; }

    /** ms since the recording began, without the recorder's own time. */
    t() {
        this.started ??= this.now();
        return this.now() - this.started - this.self;
    }

    /** Run `fn` off the clock. A bug in `fn` is kept (`broken`) and fails the save; it is never thrown into the solver.
     *  `open`, `close` and `write` run outside this, so a bug in those does stop the solve. */
    off(fn) {
        const a = this.now();
        try { return fn(); } catch (e) { this.broken ??= e; return undefined; } finally { this.self += this.now() - a; }
    }

    write(line) { this.lines.push(JSON.stringify(line)); this.counts[line.k] = (this.counts[line.k] ?? 0) + 1; }

    open(kind, name, data = null) {
        const node = { id: this.ids += 1, parent: this.stack.at(-1)?.id ?? null, kind, name, t: this.t(), u: this.units, data };
        this.stack.push(node);
        return node;
    }

    /** Close `node` and anything still open above it. */
    close(node, result, { why = null, whyKind = null, data = null } = {}) {
        if (!this.stack.includes(node)) return;
        for (;;) {
            const n = this.stack.pop();
            const mine = n === node;
            const t = this.t();
            const r = n.result ?? result;
            this.write({ k: 'node', id: n.id, parent: n.parent, kind: n.kind, name: n.name, t: round(n.t), d: round(t - n.t),
                u: n.u, w: this.units - n.u, result: r,
                why: n.why ?? (r === 'ok' ? null : why), whyKind: n.whyKind ?? (r === 'ok' ? null : whyKind),
                data: (mine && data) || n.data ? { ...(n.data ?? {}), ...(mine ? data ?? {} : {}) } : null });
            if (n.parent === null) this.top += t - n.t;
            if (mine) return;
        }
    }

    /** `fn` as a step: `ok` when it returns (`verdict(result)` may say otherwise), `threw` when it throws. */
    around(kind, name, data, fn, verdict = () => ({})) {
        const node = this.open(kind, name, data);
        let out;
        try {
            out = fn();
        } catch (e) {
            const whyKind = this.kindOf(e);
            this.close(node, whyKind === 'deadline' ? 'cut' : 'failed', { why: String(e?.message ?? e), whyKind });
            throw e;
        }
        const v = this.off(() => verdict(out)) ?? {};
        this.close(node, v.result ?? 'ok', v);
        return out;
    }

    kindOf(x) { return this.labels ? this.off(() => this.labels.progressKind(x)) ?? null : null; }

    intern(table, value, extra) {
        const map = this.tables[table];
        const key = JSON.stringify(value);
        let id = map.get(key);
        if (id === undefined) {
            id = map.size;
            map.set(key, id);
            this.write({ k: table, id, ...extra, ...value });
        }
        return id;
    }

    // ── the handlers `WRAPPED` names: (inner, self, args, name) ──────────────────

    span(inner, self, args, name) {
        return this.around('work', name, null, () => inner.apply(self, args),
            (r) => (r && r.ok === false ? { result: 'failed', why: r.why ?? r.bound ?? null, whyKind: this.kindOf(r) } : {}));
    }

    pass(inner, self, args) {
        const o = args[0] ?? {};
        return this.around('pass', o.dashMode ?? 'default', o.adds ? { adds: String(o.adds) } : null, () => inner.apply(self, args),
            (r) => ({ data: { ticks: r?.solution?.length ?? null } })); // a pass with no plan throws its refusal
    }

    waypoints(inner, self, args) {
        const [, from, to] = args;
        return this.around('route', 'planWaypoints', { from: pt(from), to: pt(to) }, () => inner.apply(self, args),
            (r) => ({ data: { waypoints: Array.isArray(r) ? r.map(pt) : null } }));
    }

    levelRun(inner, self, args) {
        const run = inner.apply(self, args);
        const own = run?.spinnerForecastWithPress;
        if (typeof own !== 'function') throw new Error('seedlingSolveRecorder: the level run has no spinnerForecastWithPress to record');
        const rec = this;
        run.spinnerForecastWithPress = function spinnerForecastWithPress(...a) {
            if (rec.stack.length === 0) return own.apply(this, a);
            return rec.around('work', 'spinnerForecastWithPress', null, () => own.apply(this, a));
        };
        return run;
    }

    preview(inner, self, args) {
        const [run, wps, tolerance = 0, opts = {}] = args;
        const t = this.t(); const u = this.units;
        let r = null; let threw = null;
        try { r = inner.apply(self, args); return r; } catch (e) { threw = e; throw e; } finally {
            const d = this.t() - t;
            this.off(() => this.writePreview(run, wps, tolerance, opts, r, threw, t, d, u));
        }
    }

    writePreview(run, wps, tolerance, opts, r, threw, t, d, u) {
        this.grid(run);
        const samples = r?.samples ?? [];
        const at = r?.startTick ?? run.ticksCompleted;
        const path = this.intern('path', { xy: packTrack(samples.map((s) => [s.x, s.y])), held: packHeld(samples) }, { n: samples.length });
        const tracks = new Map();
        const hits = [];
        samples.forEach((s, i) => {
            for (const [id, x, y, hit] of bodiesOf(s)) {
                let runs = tracks.get(id);
                if (!runs) tracks.set(id, runs = []);
                let last = runs.at(-1);
                if (!last || last.from + last.pts.length !== i) runs.push(last = { from: i, pts: [] });
                last.pts.push([x, y]);
                if (hit && hits.length < 8) hits.push([id, i]);
            }
        });
        const bodies = [];
        for (const [id, runs] of tracks) for (const { from, pts } of runs) bodies.push([id, from, this.intern('track', { xy: packTrack(pts) }, { n: pts.length })]);
        const p = { k: 'preview', id: this.ids += 1, parent: this.stack.at(-1)?.id ?? null, t: round(t), d: round(d), u, level: run.level, tick: at,
            path, wps: (wps ?? []).map(pt), tolerance, opts: Object.keys(opts).filter((k) => opts[k]),
            end: threw ? 'threw' : r?.truncated?.kind ?? 'arrived', why: threw ? String(threw.message) : r?.truncated?.why ?? null, bodies, hits };
        this.lastPreview = p;
        (this.dashing?.previews ?? []).push(p.id);
        this.write(p);
    }

    dash(inner, self, args) {
        const outer = this.dashing;
        const mine = this.dashing = { previews: [] };
        try {
            return this.around('dash', 'planSwordDash', { waypoints: (args[1] ?? []).map(pt) }, () => inner.apply(self, args), (r) => ({
                result: r?.plan ? 'ok' : r?.why === 'deadline' ? 'cut' : 'failed', why: r?.why ?? null,
                whyKind: r?.plan ? null : this.kindOf({ why: r?.why ?? '' }),
                data: { baseline: r?.baseline ?? null, ticks: r?.ticks ?? null, previews: mine.previews,
                    // the sixth entry only where the solver judged the try on another preview than the next one in order
                    candidates: (r?.candidates ?? []).map((c, i) => [c.at, (c.prefix ?? []).join('.'), c.certified ? 'accepted' : c.kind ?? 'other', c.ticks ?? null, c.certified ? null : c.why ?? null,
                        ...(c.preview !== undefined && c.preview !== i + 1 ? [c.preview] : [])]) } }));
        } finally { this.dashing = outer; }
    }

    /** The mover's A*: each candidate state it asks `forbiddenAt` about, counted per 4 px cell `[tried, forbidden]`. */
    mover(inner, self, args) {
        const o = args[0] ?? {};
        const counts = new Map();
        let tried = 0;
        const asked = typeof o.forbiddenAt !== 'function' ? o : { ...o, forbiddenAt: (tick, x, y) => {
            const bad = o.forbiddenAt(tick, x, y);
            tried += 1;
            const key = Math.floor(x / CELL) * 65536 + Math.floor(y / CELL);
            const c = counts.get(key);
            if (c === undefined) counts.set(key, [1, bad ? 1 : 0]);
            else { c[0] += 1; if (bad) c[1] += 1; }
            return bad;
        } };
        return this.around('search', 'mover', { start: pt(o.start), limits: o.limits ?? null }, () => inner.call(self, asked, ...args.slice(1)), (r) => ({
            result: r?.ok ? 'ok' : /deadline/.test(r?.reason ?? '') ? 'cut' : 'failed', why: r?.ok ? null : `${r?.reason}: ${r?.bound}`,
            whyKind: r?.ok ? null : /exhausted$/.test(r?.reason ?? '') && !/budget/.test(r.reason) ? 'exhausted' : 'bound',
            data: { expansions: r?.expansions ?? null, tried, closest: r?.closest ? pt(r.closest) : null, cell: CELL,
                cells: [...counts].map(([k, v]) => [Math.floor(k / 65536), k % 65536, ...v]) } }));
    }

    // ── the progress stream's own points (`solveProgress.js`) ────────────────────

    asked(inner, self, args) { this.units += 1; return inner.apply(self, args); }

    enter(inner, self, args) {
        const frame = inner.apply(self, args);
        if (frame) frame.recorded = this.open(args[1], args[2]);
        return frame;
    }

    leave(inner, self, args) {
        const [frame, err = null] = args;
        const node = frame?.recorded;
        if (node) {
            const whyKind = err === null ? null : this.kindOf(err);
            this.close(node, err === null ? 'ok' : whyKind === 'deadline' ? 'cut' : 'failed', { why: err === null ? null : String(err?.message ?? err), whyKind });
        }
        return inner.apply(self, args);
    }

    /** The open climb, the option (rung) open in it, and what is open above that. */
    climb() {
        const i = this.stack.findLastIndex((n) => n.kind === 'climb');
        return i < 0 ? null : this.stack[i];
    }

    option(name) {
        const climb = this.climb();
        if (!climb) return null;
        if (climb.option?.name === name && this.stack.includes(climb.option)) return climb.option;
        if (climb.option) this.close(climb.option, 'failed');
        const seen = climb.seen ??= new Map();
        climb.option = this.open('option', name);
        seen.set(name, climb.option);
        return climb.option;
    }

    rung(inner, self, args) { const r = inner.apply(self, args); this.option(args[0]); return r; }

    row(inner, self, args) {
        const [name, refused, extra] = args;
        const r = inner.apply(self, args);
        const climb = this.climb();
        if (!climb) return r;
        if (refused?.rung) {
            const node = climb.seen?.get(refused.rung);
            const why = String(refused.why ?? ''); const whyKind = this.kindOf(refused);
            // The refusal arrives with the NEXT option's row, after that option may have closed: said on its own line.
            if (node) this.write({ k: 'why', id: node.id, why, whyKind });
        }
        const node = this.option(name);
        if (node && extra) node.data = { ...(node.data ?? {}), ...(extra.target ? { target: extra.target } : {}), ...(extra.stance ? { stance: extra.stance } : {}), ...(extra.arm ? { arm: extra.arm } : {}) };
        return r;
    }

    search(inner, self, args) {
        const [phase, r] = args;
        this.off(() => this.write({ k: 'node', id: this.ids += 1, parent: this.stack.at(-1)?.id ?? null, kind: 'search', name: phase, t: round(this.t()), d: 0, u: this.units, w: 0,
            result: r.ok ? 'ok' : r.bound === 'deadline' ? 'cut' : 'failed', why: r.ok ? null : r.why ?? r.bound ?? null, whyKind: r.ok ? null : this.kindOf(r),
            data: { expansions: r.expansions ?? null, ...(this.kept ? { cell: CELL, cells: [...this.kept].map(([k, n]) => [Math.floor(k / 65536), k % 65536, n, 0]) } : {}) } }));
        this.kept = null;
        return inner.apply(self, args);
    }

    /** The space-time searches' kept states, per cell, until the search reports (`search`). */
    states(inner, self, args) {
        const onNode = inner.apply(self, args);
        if (!onNode) return onNode;
        const kept = this.kept = new Map();
        return (state, i) => {
            const key = Math.floor(state.x / CELL) * 65536 + Math.floor(state.y / CELL);
            kept.set(key, (kept.get(key) ?? 0) + 1);
            return onNode(state, i);
        };
    }

    frame(inner, self, args) {
        const d = args[0] ?? {};
        const climb = this.climb();
        this.off(() => {
            if (d.danger && climb) climb.data = { ...(climb.data ?? {}), blockedBy: [...new Set((d.danger.sources ?? []).map((s) => s.id).filter(Boolean))],
                at: pt(d.danger), tick: d.danger.tick ?? null };
        });
        return inner.apply(self, args);
    }

    /** The solid cells of a level, once, 4 px each: `#` solid. */
    grid(run) {
        if (this.grids[run.level]) return;
        const w = run.world; const rows = [];
        for (let y = 0; y < w.height * 16; y += CELL) {
            let row = '';
            for (let x = 0; x < w.width * 16; x += CELL) row += w.collidesSolid({ x: x + 1, y: y + 1, w: 2, h: 2, right: x + 3, bottom: y + 3 }, {}) ? '#' : '.';
            rows.push(row);
        }
        this.grids[run.level] = { cell: CELL, rows };
    }

    /** Write the file: header, the lines, footer. */
    async save(file, header, footer) {
        if (this.broken) throw new Error(`seedlingSolveRecorder: the recording is incomplete, the recorder failed: ${this.broken.stack}`);
        const gz = createGzip();
        const out = gz.pipe(createWriteStream(file));
        const put = async (s) => { if (!gz.write(`${s}\n`)) await once(gz, 'drain'); };
        await put(JSON.stringify({ k: 'header', v: RECORDING_VERSION, ...header, rooms: this.grids }));
        for (const l of this.lines) await put(l);
        await put(JSON.stringify({ k: 'footer', ...footer, recorderMs: round(this.self), lines: this.counts }));
        gz.end();
        await once(out, 'close');
    }
}

const round = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => (p && Number.isFinite(p.x) ? [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100] : null);
