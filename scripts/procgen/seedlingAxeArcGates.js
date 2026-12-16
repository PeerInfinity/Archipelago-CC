/**
 * ⛓⛓ rules-axe-arc-build — THE SPINNING AXE'S SPIN DIRECTION, PRICED (slice `rules-axe-arc-build`, after the scout
 * `rules-axe-arc-scout`, `CC/docs/cloud-reports/cloud-report-rules-axe-arc-scout.md` §3).
 *
 * ⚖ the maintainer 2026-11-28: the axe "is intended to block travel in that direction … take into account which direction the
 * hammer is spinning, when the path forces the player through its arc … if the player can walk on lava, then they can
 * avoid the hammer." ⚖ "Dash counts": the sword's dash chain (`Player.as:782-789`) is in logic as a way through.
 *
 * THE MODEL (`vendor/seedling/src/Puzzlements/SpinningAxe.as`, read only): one `SpinningAxe(x, y, rate, colortype)` per
 * map object (`Game.as:2358`), hub at the tile CENTRE (`:36`), an 8x8 `"Solid"` hub (`:42-43`), a 32 px blade turning
 * `rate` degrees per update of its OWN counter (`:52-55`), the 12x12 hub rect (`:58`). It never stops, cannot be killed,
 * and no item absorbs it (`Player.hit(null, …)`, `Player.as:1374-1401`). Geometry: `frontend/modules/seedlingDemo/
 * spinningAxe.js` (transcribed verbatim there).
 *
 * THE RULE (general: every input is the map's axes, the ctor's constants, the producer's grid and the engine; no level
 * literal):
 *   1. Z, the SWEEP ZONE: passable cells (the hub cell excluded) on which no standing sample of the player's entity
 *      point is out of the blade's reach (`axeCanReach` on `playerBoxAt`): cells nobody can wait on.
 *   2. SAFE components: passable cells outside Z, 4-connected, under the NO-LAVA item set (every engine item flag but
 *      the Dark Suit's; keys and events permissive: the question is geometric). A TRANSIT is two safe components that
 *      touch one Z component (distinct components are, by construction, not joined without Z).
 *   3. CLOSURE, per direction: corridors through Z (the BFS cell path) are certified one by one; a failed corridor
 *      spawns one ban-set per step of it (Yen-style), until one passes or none is left (`maxCorridors`). ⚠ Load-bearing:
 *      the scout's shortest-corridor-only sketch split L103 and orphaned four derived-table rows.
 *   4. THE CERTIFICATE (`walkCertificate` below): a lead-in from the nearest fully safe cell, a doorstep stall s = 0 …
 *      period−1 (period = 360/|rate| updates), then a greedy cell-centre walk at the engine's walk speed, on `levelRun`
 *      with the axe billed (`CONTACT_FIDELITY.spinningAxePlayerHit`). A member is HITLESS when it reaches the last cell
 *      with no player hit. A direction is BLOCKED when no certified corridor has a hitless member.
 *   5. GATE: a direction is gated only when it is blocked AND the reverse direction passes (the direction is what
 *      decides it). A both-blocked transit is REPORTED and not gated (the walker family is not exhaustive there: L54,
 *      L63's first transit). Each step u→v of a blocked direction's certified corridors sets `v.enter[d]`, except a step
 *      that some passable corridor of the same axe takes the same way. An `open` cell becomes `directional`, because the
 *      analyzer floods `open` cells only (`regionAtlasAnalyzer.findComponents`); its `stepCost` reads `v.enter[dir]`.
 *   6. COST: `null` (never), unless the direction has a hitless member under the sword's DASH CHAIN (a second press
 *      within `slashTimerMax` is `knockback(2)` along the walk, `Player.as:782-789`); then `hasSword | hasGhostSword`.
 *      The analyzer finds any lava/water detour itself (lava cells already cost the Dark Suit).
 *
 * The census is pure over (grid, axes, certify); the engine certificate is `walkCertificate`, injected by the producer
 * (`make-seedling-playthrough-rules.mjs`), so the unit rows (`seedlingAxeArcGates.test.js`) drive the rule on fixtures.
 */
import { axeCanReach } from '../../frontend/modules/seedlingDemo/spinningAxe.js';
import { playerBoxAt } from '../../frontend/modules/seedlingDemo/playerPhysicsV2.js';
import { ITEM_PROPERTIES, PIN_NAMES } from '../../frontend/modules/seedlingDemo/tapeFormat.js';
import { SLASH_TIMER_MAX } from '../../frontend/modules/seedlingDemo/combat.js';

export const AXE_TYPE = 'spinningaxe';
const T = 16;
/** Every engine item flag (the boolean rows of the seam's item table). */
export const ITEM_FLAGS = Object.freeze(Object.values(ITEM_PROPERTIES).filter((p) => p.kind === 'boolean').map((p) => p.property));
/** The flag that makes lava walkable: the detour the rule leaves to the analyzer. */
export const LAVA_FLAG = ITEM_PROPERTIES.darksuit.property;
/** The sword's dash: the double press of `set slashing` needs the Sword or the Ghost Sword (`Player.as:782`). */
export const SWORD_DASH = Object.freeze({ any: Object.freeze([Object.freeze({ flag: 'hasSword' }), Object.freeze({ flag: 'hasGhostSword' })]) });
/**
 * The dash certificate's chain periods (ticks between dash starts). The second press of each chain is 2 ticks after
 * the first, inside `slashTimerMax`; the slowest chain is one dash per `slashTimerMax`. The family the scout measured
 * (`dash-check.mjs`), and a certificate family, not an exhaustive one.
 */
export const DASH_CHAIN_PERIODS = Object.freeze([8, 12, SLASH_TIMER_MAX]);
/** The five standing samples of the player's entity point in a cell (centre and the four inner corners). */
const SAMPLES = [[8, 8], [3, 4], [12, 4], [3, 13], [12, 13]];
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const dirOfStep = (u, v) => (v[0] > u[0] ? 'E' : v[0] < u[0] ? 'W' : v[1] > u[1] ? 'S' : 'N');

/** The axes of one level: hub at the tile centre (`SpinningAxe.as:36`, `_x + Tile.w/2`). */
export function axesOf(level, tile = T) {
    return (level.entities ?? []).filter((e) => e.type === AXE_TYPE).map((e) => ({
        id: `${AXE_TYPE}@${e.x},${e.y}`, cx: Number(e.x) + tile / 2, cy: Number(e.y) + tile / 2,
        rate: Number(e.attrs?.rate), colortype: Number(e.attrs?.colortype ?? 0),
    }));
}

const satisfied = (c, have) => {
    if (c == null || typeof c !== 'object') return true;
    if ('flag' in c) return have.has(c.flag) || !ITEM_FLAGS.includes(c.flag);
    if (Array.isArray(c.any)) return c.any.some((x) => satisfied(x, have));
    if (Array.isArray(c.all)) return c.all.every((x) => satisfied(x, have));
    return true; // keys, events, counts: permissive
};
const cellPassable = (cell, have) => {
    if (!cell || cell.kind === 'wall' || cell.kind === 'sink') return false;
    if (cell.kind === 'gated') return (cell.conditions ?? []).every((c) => satisfied(c, have));
    return true;
};

/**
 * THE CENSUS of one level: every axe's zone, transits, and per-direction verdicts.
 *
 * @param {object} o
 * @param {object} o.level     a map level (`entities` with the axes)
 * @param {object} o.grid      the producer's analyzer grid (atlas tiles; `origin` honoured)
 * @param {Function} o.certify `({axe, cells, dash}) => {clean, members, ...}` — `cells` in ATLAS tiles, the lead-in
 *                              first; `dash` null (walk) or `{every}` (a chain). `clean` = the hitless member count.
 * @param {number} [o.maxCorridors=8] certified corridors per direction before a direction is left `blocked-open`
 * @returns {Array<{level, axe, zone, transits}>}
 */
export function axeArcCensus({ level, grid, certify, maxCorridors = 8, axes = axesOf(level) }) {
    if (!axes.length) return [];
    const W = grid.width, H = grid.height, ox = grid.origin?.x ?? 0, oy = grid.origin?.y ?? 0;
    const idx = (x, y) => y * W + x;
    const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const xy = (k) => [(k % W) + ox, Math.floor(k / W) + oy];
    const noLava = new Set(ITEM_FLAGS.filter((f) => f !== LAVA_FLAG));
    const out = [];
    for (const axe of axes) {
        const reach = (k) => SAMPLES.every(([dx, dy]) => axeCanReach(axe, playerBoxAt(xy(k)[0] * T + dx, xy(k)[1] * T + dy)));
        const fullySafe = (k) => SAMPLES.every(([dx, dy]) => !axeCanReach(axe, playerBoxAt(xy(k)[0] * T + dx, xy(k)[1] * T + dy)));
        const hub = idx(Math.floor((axe.cx - T / 2) / T) - ox, Math.floor((axe.cy - T / 2) / T) - oy);
        const pass = (x, y, have) => inB(x, y) && idx(x, y) !== hub && cellPassable(grid.cells[idx(x, y)], have);
        const Z = new Set();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pass(x, y, noLava) && reach(idx(x, y))) Z.add(idx(x, y));
        const comp = new Map();
        let nc = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (!pass(x, y, noLava) || Z.has(i) || comp.has(i)) continue;
            const q = [[x, y]]; comp.set(i, nc);
            while (q.length) {
                const [a, b] = q.pop();
                for (const [dx, dy] of N4) {
                    const u = a + dx, v = b + dy, j = idx(u, v);
                    if (pass(u, v, noLava) && !Z.has(j) && !comp.has(j)) { comp.set(j, nc); q.push([u, v]); }
                }
            }
            nc++;
        }
        const zc = new Map(); let nz = 0; const zAdj = [];
        for (const i of [...Z].sort((a, b) => a - b)) {
            if (zc.has(i)) continue;
            const q = [i]; zc.set(i, nz); const adj = new Set();
            while (q.length) {
                const k = q.pop(); const a = k % W, b = Math.floor(k / W);
                for (const [dx, dy] of N4) {
                    const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                    if (Z.has(j) && !zc.has(j)) { zc.set(j, nz); q.push(j); } else if (comp.has(j)) adj.add(comp.get(j));
                }
            }
            zAdj.push([...adj].sort((a, b) => a - b)); nz++;
        }
        const row = { level: level.level, axe, zone: [...Z].sort((a, b) => a - b).map(xy), transits: [] };
        const joinedWith = (ca, cb, have) => {
            const start = [...comp].find(([, c]) => c === ca)[0];
            const seen = new Set([start]); const q = [start];
            while (q.length) {
                const k = q.pop(); if (comp.get(k) === cb) return true; const a = k % W, b = Math.floor(k / W);
                for (const [dx, dy] of N4) {
                    const u = a + dx, v = b + dy, j = idx(u, v);
                    if (pass(u, v, have) && !Z.has(j) && !seen.has(j)) { seen.add(j); q.push(j); }
                }
            }
            return false;
        };
        const leadTo = (k0) => {
            const c0 = comp.get(k0); const prev = new Map([[k0, -1]]); const q = [k0];
            while (q.length) {
                const k = q.shift();
                if (fullySafe(k)) { const p = []; for (let j = k; j !== -1; j = prev.get(j)) p.push(j); return p.slice(0, -1); }
                const a = k % W, b = Math.floor(k / W);
                for (const [dx, dy] of N4) {
                    const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                    if (!prev.has(j) && comp.get(j) === c0) { prev.set(j, k); q.push(j); }
                }
            }
            return [];
        };
        const sweepOf = (path) => {
            let sweep = 0;
            for (let s = 1; s < path.length; s++) {
                const [x0, y0] = xy(path[s - 1]), [x1, y1] = xy(path[s]);
                let d = (Math.atan2(y1 * T + 8 - axe.cy, x1 * T + 8 - axe.cx) - Math.atan2(y0 * T + 8 - axe.cy, x0 * T + 8 - axe.cx)) * 180 / Math.PI;
                while (d > 180) d -= 360; while (d < -180) d += 360; sweep += d;
            }
            return Math.round(sweep);
        };
        const blade = -Math.sign(axe.rate); // screen y grows down: a positive rate turns the blade counter-clockwise
        for (let z = 0; z < nz; z++) {
            const adj = zAdj[z];
            for (let p = 0; p < adj.length; p++) for (let r = p + 1; r < adj.length; r++) {
                const [ca, cb] = [adj[p], adj[r]];
                const corridorFrom = (src, dst, banned) => {
                    const prev = new Map(); const q = [];
                    for (const [k, c] of [...comp].sort((a, b) => a[0] - b[0])) if (c === src) {
                        const a = k % W, b = Math.floor(k / W);
                        if (N4.some(([dx, dy]) => inB(a + dx, b + dy) && zc.get(idx(a + dx, b + dy)) === z)) { prev.set(k, -1); q.push(k); }
                    }
                    let end = -1;
                    while (q.length && end < 0) {
                        const k = q.shift(); const a = k % W, b = Math.floor(k / W);
                        for (const [dx, dy] of N4) {
                            const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                            if (prev.has(j) || banned.has(`${k}>${j}`)) continue;
                            if (zc.get(j) === z && (comp.get(k) === src || zc.get(k) === z)) { prev.set(j, k); q.push(j); }
                            else if (comp.get(j) === dst && zc.get(k) === z) { prev.set(j, k); end = j; break; }
                        }
                    }
                    if (end < 0) return null;
                    const path = []; for (let k = end; k !== -1; k = prev.get(k)) path.unshift(k);
                    return path;
                };
                const dirs = {};
                let firstPath = null;
                for (const [name, src, dst] of [['A->B', ca, cb], ['B->A', cb, ca]]) {
                    const corridors = []; let verdict = 'nocorridor'; const seenPaths = new Set();
                    const frontier = [new Set()];
                    let open = false;
                    while (frontier.length) {
                        const banned = frontier.shift();
                        const path = corridorFrom(src, dst, banned);
                        if (!path) continue;
                        const key = path.join('>');
                        if (seenPaths.has(key)) continue;
                        if (corridors.length >= maxCorridors) { open = true; break; }
                        seenPaths.add(key);
                        if (!firstPath) firstPath = path;
                        const sweep = sweepOf(path);
                        const lead = leadTo(path[0]);
                        const walk = certify({ level: level.level, axe, cells: [...lead, ...path].map(xy), dash: null });
                        corridors.push({ cells: path.map(xy), lead: lead.map(xy), sweepDeg: sweep,
                            relative: sweep === 0 ? 'radial' : Math.sign(sweep) === blade ? 'with' : 'against', walk: summary(walk) });
                        if (walk.clean > 0) { verdict = 'passable'; break; }
                        verdict = 'blocked';
                        for (let s = 1; s < path.length; s++) frontier.push(new Set([...banned, `${path[s - 1]}>${path[s]}`]));
                    }
                    if (verdict === 'blocked' && open) verdict = 'blocked-open';
                    dirs[name] = { verdict, corridors };
                }
                if (!firstPath) continue;
                const bypass = [];
                if (joinedWith(ca, cb, new Set(ITEM_FLAGS))) {
                    for (const f of ITEM_FLAGS) if (joinedWith(ca, cb, new Set([...noLava, f]))) bypass.push(f);
                }
                // ⚖ "Dash counts": a direction blocked at walk speed, while the reverse passes, asks the dash chain.
                for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
                    const v = dirs[name];
                    v.dash = null;
                    if (!isBlocked(v.verdict) || dirs[other].verdict !== 'passable') continue;
                    v.dash = { clean: false, members: [] };
                    for (const c of v.corridors) {
                        for (const every of DASH_CHAIN_PERIODS) {
                            const w = certify({ level: level.level, axe, cells: [...c.lead, ...c.cells], dash: { every } });
                            v.dash.members.push({ corridor: c.cells[0], every, ...summary(w) });
                            if (w.clean > 0) { v.dash.clean = true; break; }
                        }
                        if (v.dash.clean) break;
                    }
                }
                row.transits.push({ A: { tile: xy(firstPath[0]) }, B: { tile: xy(firstPath.at(-1)) }, bypass, dirs });
            }
        }
        out.push(row);
    }
    return out;
}
const isBlocked = (verdict) => verdict === 'blocked' || verdict === 'blocked-open';
const summary = (w) => ({ members: w.members, crossed: w.crossed, clean: w.clean, cleanStalls: w.cleanStalls ?? [],
    ...(w.firstClean ? { firstClean: w.firstClean } : {}), ...(w.refused ? { refused: w.refused } : {}) });

/**
 * THE GATES (rule 5–6) off a census: `[{tile, dir, axe, transit, cost}]` (`cost` null = never; else the dash's
 * condition), plus the both-blocked transits REPORTED and not gated.
 */
export function axeArcGatesOf(rows) {
    const gates = [];
    const reported = [];
    for (const row of rows) {
        const passSteps = new Set();
        for (const t of row.transits) for (const v of Object.values(t.dirs)) for (const c of v.corridors) if (c.walk.clean > 0) {
            for (let i = 1; i < c.cells.length; i++) passSteps.add(`${c.cells[i]}|${dirOfStep(c.cells[i - 1], c.cells[i])}`);
        }
        for (const t of row.transits) {
            const transit = `${t.A.tile}<->${t.B.tile}`;
            if (isBlocked(t.dirs['A->B'].verdict) && isBlocked(t.dirs['B->A'].verdict)) {
                reported.push({ level: row.level, axe: row.axe.id, transit, why: 'both directions blocked: not gated' });
                continue;
            }
            for (const [name, other] of [['A->B', 'B->A'], ['B->A', 'A->B']]) {
                const v = t.dirs[name];
                if (!isBlocked(v.verdict) || t.dirs[other].verdict !== 'passable') continue;
                const cost = v.dash?.clean ? SWORD_DASH : null;
                for (const c of v.corridors) for (let i = 1; i < c.cells.length; i++) {
                    const d = dirOfStep(c.cells[i - 1], c.cells[i]);
                    if (passSteps.has(`${c.cells[i]}|${d}`)) continue;
                    gates.push({ tile: c.cells[i], dir: d, axe: row.axe.id, transit: `${transit} ${name}`, cost });
                }
            }
        }
    }
    return { gates, reported };
}

/** Stamp the gates onto a grid: `v.enter[d]`, an `open` cell made `directional`. A gate already `null` stays `null`. */
export function stampAxeArcGates(grid, gates) {
    if (!gates.length) return grid;
    const cells = grid.cells.slice();
    const seen = new Set();
    for (const g of gates) {
        const key = `${g.tile}|${g.dir}|${JSON.stringify(g.cost)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const i = (g.tile[1] - (grid.origin?.y ?? 0)) * grid.width + (g.tile[0] - (grid.origin?.x ?? 0));
        const c = cells[i];
        const prior = c.enter?.[g.dir];
        const enter = g.cost === null || prior === null ? null
            : [...(Array.isArray(prior) ? prior : prior === undefined ? [] : [prior]), g.cost];
        cells[i] = { ...c, kind: c.kind === 'open' ? 'directional' : c.kind, labels: [...(c.labels ?? []), 'axe arc'],
            enter: { ...(c.enter ?? {}), [g.dir]: enter } };
    }
    return { ...grid, cells };
}

/**
 * The items the certificate's staging leaves out. The Dark Suit: the lava detour is the analyzer's (rule 6), and the walk
 * must not stand on lava. The Ghost Sword: it takes the Sword's slot 0 (`Inventory.addItemsFromSave`, transcribed as
 * `tapeFormat.appendInventorySlots`) and reshapes its slash (`Player.as:917-934,1260-1275`), so the dash chain is
 * certified on the Sword, the first arm of the cost (`SWORD_DASH`; the Ghost Sword arrives after it in the item ladder).
 */
export const CERTIFICATE_WITHOUT = Object.freeze([LAVA_FLAG, ITEM_PROPERTIES.ghostsword.property]);

/**
 * THE ENGINE CERTIFICATE (rule 4): every doorstep stall of one corridor, walked on `levelRun` with the axe billed.
 * Deterministic: a fixed staging (`bootStaging`: every engine item but `CERTIFICATE_WITHOUT`, nothing cleared, the build's own
 * rng stream, split so a hit's shake band is indexed rather than refused).
 *
 * @param {object} deps `{ createRunForStaging, bootStaging, levelSource, exhaustive }` (the engine; the producer passes them)
 * @returns {Function} `certify` for `axeArcCensus`
 */
export function walkCertificate({ createRunForStaging, bootStaging, levelSource, exhaustive = false }) {
    const items = Object.fromEntries(ITEM_FLAGS.map((f) => [f, !CERTIFICATE_WITHOUT.includes(f)]));
    const walkOnce = ({ level, cells, s, dash, maxWalk = 600 }) => {
        const staging = bootStaging({ boot: { level, x: cells[0][0] * T, y: cells[0][1] * T }, items, pins: [...PIN_NAMES] });
        staging.rng = { ...staging.rng, seed: 1, split: true };
        const run = createRunForStaging(staging, levelSource);
        let t = 0, wp = 0, wait = s, reached = false, refused = null;
        while (t < s + maxWalk) {
            if (run.level !== level) break;
            const st = run.state;
            const held = new Set();
            if (wait > 0) wait--;
            else {
                const [tx, ty] = cells[wp];
                const dx = tx * T + 8 - st.x, dy = ty * T + 8 - st.y;
                if (Math.abs(dx) <= 1.2 && Math.abs(dy) <= 1.2) {
                    if (wp === cells.length - 1) { reached = true; break; }
                    wp++; continue;
                }
                if (dx > 1) held.add('right'); else if (dx < -1) held.add('left');
                if (dy > 1) held.add('down'); else if (dy < -1) held.add('up');
                // the DASH CHAIN (`Player.as:784-789`): a press, a release, a second press inside `slashTimerMax`.
                if (dash && held.size) { const k = (t - s) % dash.every; if (k === 0 || k === 2) held.add('primary'); }
            }
            try { run.advance(held); } catch (e) { refused = String(e.message).slice(0, 200); break; }
            t++;
            if (run.playerHits.length > 0) break; // a hit decides the member: it is not hitless
        }
        return { s, ticks: t, reached, refused, hits: run.playerHits.length };
    };
    // `exhaustive: false` (the producer's): a corridor stops at its first hitless member, since the verdict reads only
    // whether one exists; `members` then counts the stalls asked. `exhaustive: true` asks every stall (a census report).
    return ({ level, axe, cells, dash }) => {
        const period = Math.round(360 / Math.abs(axe.rate));
        const rows = [];
        for (let s = 0; s < period; s++) {
            const r = walkOnce({ level, cells, s, dash });
            rows.push(r);
            if (!exhaustive && r.reached && r.hits === 0) break;
        }
        const clean = rows.filter((r) => r.reached && r.hits === 0);
        return { members: rows.length, crossed: rows.filter((r) => r.reached).length, clean: clean.length,
            cleanStalls: clean.map((r) => r.s), refused: rows.filter((r) => r.refused).length,
            firstClean: clean[0] ? { s: clean[0].s, ticks: clean[0].ticks } : null };
    };
}
