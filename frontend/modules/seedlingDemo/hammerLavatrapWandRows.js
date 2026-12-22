/**
 * seedlingDemo/hammerLavatrapWandRows — the witnesses of hammer-phase LAVATRAP-WAND (`hammerLavatrapWand.test.js`,
 * `.train.test.js`). Test support only: nothing in the app imports it.
 *   - `askRoom(level, opts)`: the vanilla survey's own boot into a lava trap room (`fixtures/lavatrap-wand/boots.json`)
 *     solved as the page does (`solveAnytime`), with the switch as given; `items` edits what the player holds, `tiles`
 *     replaces tiles of the room (`[x, y, tilesetX]`);
 *   - `playPlan(ask)`: a plan's keys on a FRESH run: hits, deaths, the crossing, the nearest it came to a live trap, and
 *     each trap's landed wand hits and removal tick.
 */
import { readFileSync } from 'node:fs';

import { replayTape, runDigest, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { LAVATRAP_WAND_COUNTS, resetLavaTrapWandCounts, withLavaTrapWand } from './solverBot.js';

const FX = JSON.parse(readFileSync(new URL('./fixtures/lavatrap-wand/boots.json', import.meta.url), 'utf8'));
const base = atlasLevelSource();

/** The tileset column of a wall that stops a shot. */
export const WALL = 48;

function stage(level, { items = {}, tiles = [] } = {}) {
    const staging = structuredClone(FX.staging);
    staging.boot = { ...FX.rooms[level].boot };
    Object.assign(staging.seam.items, items);
    const put = new Map(tiles.map(([x, y, id]) => [`${x},${y}`, id]));
    const levelSource = (n) => {
        const record = base(n);
        if (n !== level || put.size === 0) return record;
        return { ...record, layers: record.layers.map((l) => ({ ...l, tiles: l.tiles.map((t) => (put.has(`${t[0]},${t[1]}`)
            ? [t[0], t[1], put.get(`${t[0]},${t[1]}`), 0] : t)) })) };
    };
    return { staging, levelSource, exit: { ...FX.rooms[level].exit } };
}

/** The room's own run at its first tick. */
export function bootRun(level, opts = {}) {
    const { staging, levelSource } = stage(level, opts);
    return replayTape({ staging, perTick: [], levelSource, scratchPersistence: true, equips: new Map() });
}

export function askRoom(level, { on = true, budgetWork = 640, ...opts } = {}) {
    const { staging, levelSource, exit } = stage(level, opts);
    const live = replayTape({ staging, perTick: [], levelSource, scratchPersistence: true, equips: new Map() });
    resetLavaTrapWandCounts();
    const answer = withLavaTrapWand(on, () => solveAnytime({ staging, perTick: [], levelSource, scratchPersistence: true,
        equips: null, capabilities: null, budgetWork, upgradeWindowWork: 85, name: `ask-${level}`,
        live: { digest: runDigest(live), row: { level, x: live.state.x, y: live.state.y, deaths: 0 } },
        solverGoal: { kind: 'reach-exit', exit } }));
    return { level, answer, rows: LAVATRAP_WAND_COUNTS.rows.map((r) => ({ ...r })), staging, levelSource };
}

export function playPlan({ answer, staging, levelSource }) {
    const run = replayTape({ staging, perTick: [], levelSource, scratchPersistence: true, equips: new Map() });
    const traps = new Map((run.world.combat?.enemies ?? []).filter((e) => e.tag === 'lavatrap')
        .map((e) => [`${e.tag}@${e.x},${e.y}`, { goneAt: null, hits: 0 }]));
    const from = run.level;
    let near = Infinity;
    let crossed = null;
    for (const [i, held] of answer.plan.solution.entries()) {
        const slot = answer.plan.equipsAt?.get(i);
        if (slot !== undefined) run.equipNow(slot);
        const out = run.advance(held);
        if (out?.transition) { crossed = out.transition.to_level; break; }
        const live = (run.world.combat?.enemies ?? []).filter((e) => e.tag === 'lavatrap');
        for (const e of live) near = Math.min(near, Math.hypot(run.state.x - (e.x + 8), run.state.y - (e.y + 8)));
        for (const [id, t] of traps) {
            if (t.goneAt === null && !live.some((e) => `${e.tag}@${e.x},${e.y}` === id)) t.goneAt = i;
        }
        for (const w of run.wandKillLavaTraps ?? []) if (traps.has(w.id)) traps.get(w.id).hits = Math.max(traps.get(w.id).hits, w.hits);
    }
    return { hits: run.playerHits.length, deaths: run.playerDeaths.length, from, crossed, near, traps, shots: run.wandShotHits };
}
