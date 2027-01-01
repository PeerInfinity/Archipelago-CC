/**
 * seedlingDemo/tentacleHitlessGrid — ⛓⛓ SEEDLING HAMMER-PHASE 24:3 TENTACLE HIT — **WHEN NO TENTACLED BEAST POLICY
 * VARIANT FIGHTS HITLESS, THE FORK SEARCHES THE VARIANTS' OWN PARAMETER GRID FOR ONE THAT DOES** (`TENTACLE_HITLESS_GRID`,
 * ON since hammer-owl, ⚖ the maintainer 2027-01-01; `SEEDLING_TENTACLE_HITLESS_GRID=0`, `withTentacleHitlessGrid(enabled, fn)`). ⚖ The user, 2026-11-28:
 * *"24:3 tentacle-hit slice"* (`CC/docs/cloud-reports/seedling-hammer-tentacle-243.md`).
 *
 * MEASURED (re-measure-13 A1 24:3 = re-measure-12 A1 24:3, the L57 exit `wasm-exit-57`, arrival `rng.seed` 29896057):
 * the `tentaclebeast` verb's fork plays the five `TENTACLE_BEAST_POLICY_VARIANTS`, and ALL FIVE take a swipe (1, 2, 1,
 * 1, 2 hits). `CONTACT_FIDELITY.tentacleHitlessFirst` then keeps "a hit stays acceptable when no variant is hitless":
 * the fewest-hits variant (3) is committed, both passes bill the hit, the hit-avoid pass's delayed starts replay the
 * same fight (the beast's draws start at its wake, not at the clock), and the plan ships with `t863 tentacle`. The
 * arrival dependence is the room's draw stream: over ±512 draws around that seed, a few states have no hitless
 * variant, and the rest do. The game's clock (`seam.time`) moves nothing (±200 ticks, the same plan).
 *
 * ON, inside `solverBot.execTentacleBeast` (the hitless-first branch only), when `chooseTentacleVariant` answers
 * `fewest-hits` (no variant hitless): the variants' OWN parameter grid — the product of the distinct values each
 * parameter takes in `TENTACLE_BEAST_POLICY_VARIANTS`, in their table order, the listed variants left out — is played
 * on forks, one variant at a time, and the FIRST that opens the mouth with no death and no hit is committed. The search
 * stops at that variant (`TENTACLE_HITLESS_GRID_MAX_TRIES` bounds a fruitless one). No grid variant hitless → the
 * fewest-hits choice stands, exactly as OFF (the hit stays the ladder's to price).
 * ⚖ No-hit logic: the grid only ever REPLACES a hit-taking choice with a hitless one; it never runs after a hitless
 * choice, never makes a hit acceptable, and never refuses.
 * OFF: never asked — byte-identical. No new number: every grid value is one the variant table already holds.
 * ⛓ THE THREAD: `execTentacleBeast` runs inside `solveAnytime`, i.e. the page's SOLVE WORKER (and node); the worker's
 * env channel (`?seedlingSolverEnv=SEEDLING_TENTACLE_HITLESS_GRID=0`) is the whole page wiring.
 */
import { TENTACLE_BEAST_POLICY_VARIANTS } from './tentacleBeastPolicy.js';

export const TENTACLE_HITLESS_GRID = { enabled: globalThis.process?.env?.SEEDLING_TENTACLE_HITLESS_GRID !== '0' };
export const TENTACLE_HITLESS_GRID_DEFAULT = true;
/** The most grid variants one fight's search plays before the fewest-hits choice stands. A search bound. */
export const TENTACLE_HITLESS_GRID_MAX_TRIES = 64;

/** Run `fn` with `TENTACLE_HITLESS_GRID` set to `enabled`, restoring the previous value. */
export function withTentacleHitlessGrid(enabled, fn) {
    const was = TENTACLE_HITLESS_GRID.enabled;
    TENTACLE_HITLESS_GRID.enabled = enabled === true;
    try { return fn(); } finally { TENTACLE_HITLESS_GRID.enabled = was; }
}

const keyOf = (v) => JSON.stringify(Object.keys(v).sort().map((k) => [k, v[k]]));

/**
 * The grid: every combination of the distinct values each parameter takes across `variants` (parameters and values in
 * table order, the first parameter varying slowest), the listed variants themselves left out. Frozen rows.
 */
export function tentacleHitlessGrid(variants = TENTACLE_BEAST_POLICY_VARIANTS) {
    const names = [];
    const values = new Map();
    for (const v of variants) {
        for (const [k, x] of Object.entries(v)) {
            if (!values.has(k)) { names.push(k); values.set(k, []); }
            if (!values.get(k).includes(x)) values.get(k).push(x);
        }
    }
    const listed = new Set(variants.map(keyOf));
    let rows = [{}];
    for (const k of names) rows = rows.flatMap((r) => values.get(k).map((x) => ({ ...r, [k]: x })));
    return Object.freeze(rows.filter((r) => !listed.has(keyOf(r))).map((r) => Object.freeze(r)));
}

/**
 * ON, and only after a `fewest-hits` `choice`: play the grid (`play(params)` → `{ok, hits, spent, why}` on a fresh fork;
 * null = no fork left) and return the first hitless row as `{params, choice, grid}`, or null (OFF, a hitless or absent
 * choice, or no grid variant hitless). `choice` is the verb's own record shape (`rule: 'hitless-grid'`); `grid` counts
 * the search (`tried`, `hitless` 0/1, `found` the grid index or null).
 */
export function tentacleHitlessGridChoice(choice, play, { grid = tentacleHitlessGrid(), maxTries = TENTACLE_HITLESS_GRID_MAX_TRIES } = {}) {
    if (!TENTACLE_HITLESS_GRID.enabled || choice?.rule !== 'fewest-hits' || typeof play !== 'function') return null;
    let tried = 0;
    for (const [i, params] of grid.entries()) {
        if (tried >= maxTries) break;
        const r = play(params);
        if (r === null) break;
        tried += 1;
        if (r.ok && r.hits === 0) {
            return { params, choice: { rule: 'hitless-grid', variant: null, grid: i, hits: 0, tried: choice.tried + tried, hitless: 1 },
                grid: { tried, found: i, spent: r.spent } };
        }
    }
    TENTACLE_HITLESS_GRID_COUNTS.fruitless += 1;
    return null;
}

/** Measurement counters (node): how often the search found nothing. */
export const TENTACLE_HITLESS_GRID_COUNTS = { fruitless: 0 };
