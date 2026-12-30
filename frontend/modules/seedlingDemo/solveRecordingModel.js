/**
 * solveRecordingModel — reads a Seedling solve recording (`scripts/procgen/record-seedling-solve.mjs`; the line format
 * is in `scripts/procgen/seedlingSolveRecorder.js`) and answers questions about it. Pure: no DOM, no node API.
 * Used by the viewer (`solveRecording.html`) and by `scripts/procgen/ask-seedling-recording.mjs`.
 */

export const RECORDING_VERSION = 1;
export class NotARecording extends Error {}

/** The file's bytes → its text. A gzip file is unpacked; anything else is read as plain text. */
export async function recordingText(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] !== 0x1f || b[1] !== 0x8b) return new TextDecoder().decode(b);
    try {
        return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    } catch {
        throw new NotARecording('This file is damaged or incomplete: it could not be unpacked.');
    }
}

/** x0, y0 and deltas in tenths of a px → `[x, y, x, y, …]` px, `n` points (a single pair never moved). */
export function unpackTrack(xy, n) {
    const out = new Array(n * 2);
    let x = 0; let y = 0;
    for (let i = 0; i < n; i += 1) {
        if (2 * i < xy.length) { x += xy[2 * i]; y += xy[2 * i + 1]; }
        out[2 * i] = x / 10;
        out[2 * i + 1] = y / 10;
    }
    return out;
}

/** What ended a step, in plain words (`solveProgress.REFUSAL_KINDS`). */
export const WHY_WORDS = Object.freeze({ deadline: 'ran out of work allowance', pending: 'needs a first pass', danger: 'an enemy or hazard is in the way',
    bound: 'search limit reached', exhausted: 'tried everything, nothing works', 'does-not-apply': 'does not apply here', precondition: 'not possible in this state',
    'already-true': 'already done', unmodelled: 'the solver does not model this', diverged: 'the run did not do what the plan said', error: 'error',
    'model-limit': 'the solver cannot model this', 'soft-lock': 'would get the game stuck', other: 'does not work here' });

/** A step's plain name. Anything not listed keeps the solver's own word. */
const NAMES = Object.freeze({
    pass: { none: 'Walking only', all: 'Dashes allowed', full: 'Full dashes only' },
    option: { avoid: 'Go round the danger', dodge: 'Wait first, then walk', pull: 'Pull something', time: 'Slip through the gap', bait: 'Lure an enemy into a trap',
        kill: 'Kill an enemy', 'shove-hazard': 'Push an enemy into a hazard', narrow: 'Try a narrower path', detour: 'Take a detour', 'forced-hit': 'Accept a hit',
        'arrow-lane': 'Cross the arrow lane', 'crusher-pass': 'Run past the crusher' },
    arm: { press: 'With sword swings', chaser: 'By luring it', light: 'With light', 'static-sword': 'Standing still with the sword' },
    work: { deriveStrike: 'Find a place to strike from', execHold: 'Stand and hold', execKillByPressOnce: 'Fight with sword swings', execKillByChaser: 'Fight by luring',
        deriveKillByChaser: 'Find a place to fight', replayOntoFork: 'Replay the run so far', spinnerForecastWithPress: 'Predict the spinner after a swing' },
    dash: { planSwordDash: 'Search for dashes' },
    route: { planWaypoints: 'Plan a path' },
    search: { mover: 'Search every movement', approach: 'Search for an approach', fight: 'Search for a fight' },
});

export function stepName(node) {
    const { kind, name, data } = node;
    const plain = NAMES[kind]?.[name];
    const target = data?.target ? `: ${data.target}` : '';
    if (plain) return plain + target;
    if (kind === 'ask') return name[0].toUpperCase() + name.slice(1);
    if (kind === 'goal') return `Goal: ${name}`;
    if (kind === 'walk') return 'Walk there';
    if (kind === 'climb') return 'Route blocked: try the options';
    if (kind === 'verb') return `Deal with an obstacle: ${name}${target}`;
    if (kind === 'search') return `Search: ${name}`;
    return `${name}${target}`;
}

/** How a previewed route ended. */
export const VERDICTS = Object.freeze({ danger: 'meets an enemy or hazard', slow: 'safe, but not faster', ok: 'faster, accepted', reach: 'reaches a door',
    arrive: 'reaches its target', stuck: 'gets stuck', cut: 'dropped early', other: 'ends another way' });
const END_VERDICT = Object.freeze({ crossed: 'reach', arrived: 'arrive', stopped: 'danger', stalled: 'stuck' });
const CANDIDATE_VERDICT = Object.freeze({ accepted: 'ok', 'not-faster': 'slow', 'late-at-corner': 'slow', danger: 'danger' });

/** The step kinds that only hold other steps: their own time is time the recorder could not name. */
const FRAMES = new Set(['ask', 'pass', 'goal', 'walk', 'climb', 'option', 'arm', 'verb', 'segment']);

export function parseRecording(text) {
    const lines = text.split('\n').filter((l) => l.trim());
    let header = null;
    try { header = JSON.parse(lines[0]); } catch { /* named below */ }
    if (header?.k !== 'header' || !header.rooms) throw new NotARecording('This file is not a Seedling solve recording. Record one with record-seedling-solve.mjs.');
    if (header.v !== RECORDING_VERSION) throw new NotARecording(`This recording has format ${header.v}; this page reads format ${RECORDING_VERSION}. Record the solve again.`);
    const raw = { node: [], preview: [], why: [], path: [], track: [], footer: [] };
    lines.slice(1).forEach((l, i) => {
        let o;
        try { o = JSON.parse(l); } catch { throw new NotARecording(`This recording is damaged at line ${i + 2}.`); }
        (raw[o.k] ??= []).push(o);
    });
    const footer = raw.footer[0];
    if (!footer) throw new NotARecording('This recording is incomplete: its last line is missing.');

    const paths = raw.path.map((p) => ({ n: p.n, xy: unpackTrack(p.xy, p.n), held: p.held }));
    const tracks = raw.track.map((p) => ({ n: p.n, moves: p.xy.length > 2, xy: unpackTrack(p.xy, p.n) }));
    const byId = new Map(raw.node.map((n) => [n.id, { ...n, end: n.t + n.d, children: [], previews: [] }]));
    for (const w of raw.why) { const n = byId.get(w.id); if (n) { n.why = w.why; n.whyKind = w.whyKind; } }
    const nodes = [...byId.values()].sort((a, b) => a.t - b.t || a.id - b.id);
    mergeOptions(nodes);
    const roots = [];
    for (const n of nodes) (byId.get(n.parent)?.children ?? roots).push(n);
    const setDepth = (n, d) => { n.depth = d; n.label = stepName(n); n.children.forEach((c) => setDepth(c, d + 1)); };
    roots.forEach((r) => setDepth(r, 0));

    const seen = new Set();
    const previews = raw.preview.sort((a, b) => a.t - b.t).map((p, i) => {
        const key = JSON.stringify([p.level, p.tick, p.path, p.wps, p.tolerance, p.opts, p.end, p.bodies]);
        const repeat = seen.has(key);
        seen.add(key);
        const ticks = paths[p.path]?.n ?? 0;
        const q = { ...p, i, ticks, repeat, verdict: END_VERDICT[p.end] ?? 'other', endIndex: ticks - 1, blocker: null };
        const parent = byId.get(p.parent);
        // An option of a blocked route stops a test at its first danger. Any other step stops one that is no longer useful.
        if (p.end === 'stopped' && parent?.kind !== 'option') q.verdict = 'cut';
        parent?.previews.push(q);
        return q;
    });
    const previewById = new Map(previews.map((p) => [p.id, p]));
    for (const n of nodes) {
        if (n.kind !== 'dash') continue;
        // The first preview is the route without a dash; a candidate has the next one in order, or the one its sixth entry names
        // (two searches, or a try played to a corner first: more previews than candidates).
        const { candidates = [], previews: ids = [] } = n.data ?? {};
        if (ids.length < candidates.length + 1) continue;
        candidates.forEach(([, , verdict, , why, judged], i) => {
            const p = previewById.get(ids[judged ?? i + 1]);
            if (!p) return;
            p.verdict = CANDIDATE_VERDICT[verdict] ?? 'other';
            const at = /at tick (\d+)/.exec(why ?? '');
            if (verdict === 'danger' && at) p.endIndex = Number(at[1]) - p.tick - 1;
        });
    }
    for (const p of previews) if (p.verdict === 'danger') p.blocker = blockerOf(p, paths, tracks);

    const end = Math.max(footer.ms ?? 0, ...nodes.map((n) => n.end));
    for (const n of nodes) n.self = n.d - sum(n.children, (c) => c.d) - sum(n.previews, (p) => p.d);
    return { header, footer, nodes, roots, previews, paths, tracks, rooms: header.rooms, end, byId };
}

/**
 * A climb names an option when it starts it, and may name it again in a row of its own after a later one. An empty
 * second naming is not a second attempt: the first keeps its reason, the empty one is marked `echo` (never listed).
 */
function mergeOptions(nodes) {
    const parents = new Set(nodes.map((n) => n.parent));
    const first = new Map();
    for (const n of nodes) {
        if (n.kind !== 'option') continue;
        const key = `${n.parent} ${n.name}`; const f = first.get(key);
        if (!f) { first.set(key, n); continue; }
        if (f.why === null && n.why !== null && n.result !== 'ok' && n.d < 20 && !parents.has(n.id)) { f.why = n.why; f.whyKind = n.whyKind; n.echo = true; }
    }
}

const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);

/** The enemy that ended a route: the one the forecast says hit the player there, else the nearest (`sure: false`). */
function blockerOf(p, paths, tracks) {
    const i = Math.max(0, Math.min(p.ticks - 1, p.endIndex));
    const hit = p.hits.find(([, at]) => at === i);
    if (hit) return { id: hit[0], sure: true };
    const { xy } = paths[p.path];
    let best = null; let far = 24;
    for (const [id, from, track] of p.bodies) {
        const t = tracks[track]; const k = i - from;
        if (k < 0 || k >= t.n) continue;
        const d = Math.max(Math.abs(t.xy[2 * k] - xy[2 * i]), Math.abs(t.xy[2 * k + 1] - xy[2 * i + 1]));
        if (d < far) { far = d; best = { id, sure: false }; }
    }
    return best;
}

/** `wallflyer@64,80` → `wallflyer`. */
export const enemyKind = (id) => String(id).split(/[@#]/)[0];

/** The step is open at `t`. */
export const openAt = (rec, t) => rec.nodes.filter((n) => n.t <= t && t < n.end);

export function previewsIn(rec, from = 0, to = Infinity) { return rec.previews.filter((p) => p.t >= from && p.t < to); }

/** Time by kind of step, each ms counted once: the innermost step that was running. */
export function timeBySteps(rec, from = 0, to = Infinity) {
    const rows = new Map();
    const add = (label, ms, n, units) => { const r = rows.get(label) ?? { label, ms: 0, count: 0, units: 0 }; r.ms += ms; r.count += n; r.units += units; rows.set(label, r); };
    for (const n of rec.nodes) {
        if (n.t < from || n.t >= to) continue;
        const units = n.w - sum(n.children, (c) => c.w);
        if (FRAMES.has(n.kind)) add('Not recorded in detail', n.self, 0, units);
        else add(n.label.split(':')[0], n.self, 1, units);
    }
    const p = previewsIn(rec, from, to);
    add('Test a route', sum(p, (x) => x.d), p.length, 0);
    return [...rows.values()].filter((r) => r.ms > 0.05 || r.units > 0).sort((a, b) => b.ms - a.ms);
}

/** The same question asked again and answered the same: not a proof that the answer could be reused. */
export function repeats(rec, from = 0, to = Infinity) {
    const p = previewsIn(rec, from, to); const again = p.filter((x) => x.repeat);
    const seen = new Set(); let routes = 0; let routeMs = 0; let allRoutes = 0; let allRouteMs = 0;
    for (const n of rec.nodes) {
        if (n.kind !== 'route') continue;
        const key = JSON.stringify([n.data?.from, n.data?.to, n.data?.waypoints, n.result]);
        const inside = n.t >= from && n.t < to;
        if (inside) { allRoutes += 1; allRouteMs += n.d; if (seen.has(key)) { routes += 1; routeMs += n.d; } }
        seen.add(key);
    }
    return { previews: { count: again.length, of: p.length, ms: sum(again, (x) => x.d), ofMs: sum(p, (x) => x.d) }, paths: { count: routes, of: allRoutes, ms: routeMs, ofMs: allRouteMs } };
}

/** Which enemies ended routes, most first. */
export function blockers(rec, from = 0, to = Infinity) {
    const rows = new Map();
    for (const p of previewsIn(rec, from, to)) {
        if (p.verdict !== 'danger') continue;
        const id = p.blocker?.id ?? 'not known';
        const r = rows.get(id) ?? { id, routes: 0, ms: 0, unsure: 0 };
        r.routes += 1; r.ms += p.d; if (!p.blocker?.sure) r.unsure += 1;
        rows.set(id, r);
    }
    return [...rows.values()].sort((a, b) => b.routes - a.routes);
}

/** Two recordings' time by step, side by side, biggest change first. */
export function compareRecordings(a, b) {
    const A = new Map(timeBySteps(a).map((r) => [r.label, r])); const B = new Map(timeBySteps(b).map((r) => [r.label, r]));
    const none = { ms: 0, count: 0, units: 0 };
    return [...new Set([...A.keys(), ...B.keys()])].map((label) => ({ label, a: A.get(label) ?? none, b: B.get(label) ?? none }))
        .sort((x, y) => Math.abs(y.b.ms - y.a.ms) - Math.abs(x.b.ms - x.a.ms));
}

export const duration = (ms) => (ms >= 999.5 ? `${(ms / 1000).toFixed(1)} s` : ms >= 9.95 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`);
