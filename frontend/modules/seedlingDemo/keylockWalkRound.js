/**
 * seedlingDemo/keylockWalkRound — ⛓⛓ SEEDLING HAMMER-PHASE KLWR: the search of `KEYLOCK_WALK_ROUND` (`solverBot.js`).
 *
 * A `BossLock`'s `activate` is a latch (`BossLock.as:62-66`): one touch of its key line starts the fade, and the fade runs
 * on wherever the player is. So a body that only chases, and is SLOWER than the player, doesn't have to be killed first:
 * the player touches the line, walks round the body while the lock fades, and goes through.
 *
 * `beamWalk` looks for such a walk on the run's own forecasts: a node is a previewed player state and a fork of the
 * chaser forecast, a move is one of nine held sets for `move` ticks, and each layer keeps the `width` best nodes of
 * different places. The caller prices a node's danger, ranks it and says when it is done, and certifies the keys on a fork
 * of the run. Nothing here names a level, a position or a class.
 */
export const WALK_ROUND = Object.freeze({
    /** The lattice of the distance flood, px, and the window's half side round the touch point. */
    cell: 4,
    half: 128,
    /** Ticks per move, nodes kept per layer, and the place (px) inside which two nodes count as one. */
    move: 8,
    width: 48,
    place: 6,
    /** The ends of the first walk whose way through is tried, best first. */
    ends: 4,
    /** Ticks beyond the plain walk a search may take. */
    slack: 160,
});

const STEPS = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]);

/** The nine held sets, standing still first. */
export const MOVES = Object.freeze([[0, 0], ...STEPS].map(([dx, dy]) => new Set([
    ...(dx ? [dx > 0 ? 'right' : 'left'] : []), ...(dy ? [dy > 0 ? 'down' : 'up'] : [])])));

/** The lattice window round `at`: `{x0, y0, n, cell, free}`, `free[j * n + i]` read once through `isFree(x, y)`. */
export function latticeWindow(at, isFree, { cell, half } = WALK_ROUND) {
    const n = Math.floor((2 * half) / cell);
    const x0 = Math.floor((at.x - half) / cell) * cell;
    const y0 = Math.floor((at.y - half) / cell) * cell;
    const free = new Uint8Array(n * n);
    for (let j = 0; j < n; j += 1) {
        for (let i = 0; i < n; i += 1) free[j * n + i] = isFree(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) ? 1 : 0;
    }
    return { x0, y0, n, cell, free };
}

/** The lattice index of (x, y), or -1 outside the window. */
export function latticeIndex(w, x, y) {
    const i = Math.floor((x - w.x0) / w.cell);
    const j = Math.floor((y - w.y0) / w.cell);
    return i < 0 || j < 0 || i >= w.n || j >= w.n ? -1 : j * w.n + i;
}

/** The walking distance (px) from every free lattice point of `w` to (x, y), no corner cut; `Infinity` where none leads. */
export function distanceFlood(w, x, y) {
    const dist = new Float64Array(w.n * w.n).fill(Infinity);
    const goal = latticeIndex(w, x, y);
    if (goal < 0) return dist;
    dist[goal] = 0;
    let layer = [goal];
    while (layer.length) {
        const next = [];
        for (const k of layer) {
            const i = k % w.n;
            const j = Math.floor(k / w.n);
            for (const [a, b] of STEPS) {
                const p = i + a;
                const q = j + b;
                if (p < 0 || q < 0 || p >= w.n || q >= w.n || !w.free[q * w.n + p]) continue;
                if (a && b && (!w.free[j * w.n + p] || !w.free[q * w.n + i])) continue;
                const d = dist[k] + (a && b ? Math.SQRT2 : 1) * w.cell;
                if (d < dist[q * w.n + p] - 1e-9) { dist[q * w.n + p] = d; next.push(q * w.n + p); }
            }
        }
        layer = next;
    }
    return dist;
}

/** `dist` at (x, y); a point whose own cell is not free (the player against a wall) reads its nearest neighbour's. */
export function distanceAt(w, dist, x, y) {
    const k = latticeIndex(w, x, y);
    if (k < 0) return Infinity;
    if (Number.isFinite(dist[k])) return dist[k];
    let best = Infinity;
    for (const [a, b] of STEPS) {
        const m = latticeIndex(w, x + a * w.cell, y + b * w.cell);
        if (m >= 0) best = Math.min(best, dist[m] + w.cell);
    }
    return best;
}

/**
 * The beam: from `root` = `{st, bodies}` (a previewed player state, a chaser forecast or null), layers of `move` ticks up
 * to `bound` ticks. `q` = `{step(st, held) -> state | null, safe(node, rows, t) -> bool, mark(node), done(node) -> bool,
 * rank(node) -> number (smaller is better, Infinity drops it), group(node) -> string, asks() -> bool}`: `safe` is asked every tick with the
 * state the tick starts from and the bodies' rows of it, `mark` may write the node's own fields, `group` splits the
 * layer's width, `asks`, asked once a layer, stops the search when true. Answers every done node of the first layer that has one, best first, with
 * its `keys` (one held set per tick); `[]` when there is none.
 */
export function beamWalk(root, bound, q, { move, width, place } = WALK_ROUND) {
    let layer = [{ ...root, t: 0, from: null, held: null }];
    q.mark(layer[0]);
    const keysOf = (node) => {
        const out = [];
        for (let n = node; n.from !== null; n = n.from) for (let i = 0; i < n.ticks; i += 1) out.push(n.held);
        return out.reverse();
    };
    for (let t = 0; t < bound && layer.length; t += move) {
        const next = [];
        const done = [];
        if (q.asks()) return [];
        for (const node of layer) {
            for (const held of MOVES) {
                const n = { ...node, bodies: node.bodies ? node.bodies.fork() : null, from: node, held, ticks: 0 };
                if (node.bodies && !n.bodies) return [];
                let alive = true;
                for (let i = 0; i < move && alive; i += 1) {
                    const rows = n.bodies ? n.bodies.step(n.st, { slashing: false }) : null;
                    alive = q.safe(n, rows, n.t);
                    const st = alive ? q.step(n.st, held) : null;
                    alive = alive && st !== null && !st.transition && !st.fall;
                    if (!alive) break;
                    Object.assign(n, { st, rows, t: n.t + 1, ticks: n.ticks + 1 });
                    q.mark(n);
                    if (q.done(n)) break;
                }
                if (!alive) continue;
                n.rank = q.rank(n);
                if (q.done(n)) done.push(n);
                else if (Number.isFinite(n.rank)) next.push(n);
            }
        }
        const best = (a, b) => a.rank - b.rank;
        if (done.length) return done.sort(best).map((n) => ({ ...n, keys: keysOf(n) }));
        next.sort(best);
        const seen = new Set();
        const taken = new Map();
        const groups = new Set(next.map((n) => q.group(n))).size;
        layer = next.filter((n) => {
            const g = q.group(n);
            const k = [g, Math.floor(n.st.x / place), Math.floor(n.st.y / place),
                ...(n.rows ?? []).map((r) => `${Math.floor(r.x / place)},${Math.floor(r.y / place)}`)].join('|');
            if (seen.has(k) || (taken.get(g) ?? 0) >= width / groups) return false;
            seen.add(k);
            taken.set(g, (taken.get(g) ?? 0) + 1);
            return true;
        });
    }
    return [];
}
