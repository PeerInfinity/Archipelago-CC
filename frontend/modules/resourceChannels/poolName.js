/**
 * resourceChannels/poolName — **WHAT THE SHARED POOL IS CALLED IN THE LOADED WORLD** (ActionNodes AN-TIME-2, design §4).
 *
 * The pool is gameState's mana. A substrate whose world names it differently ("Time", unit "h") declares
 * `loopSupport.pool() → {name, unit, amount?} | null` on its registry entry (AN-UNITS-1: `amount(n)`, optional, the
 * world's own printer of an amount, e.g. clock time "1 h 30 min"; this module never knows what the unit means); the Loops and Resources panels read it through the
 * loaded world's substrates (procgenPlayer's warehouse, as the Resources panel always has) and fall back to "Mana".
 * A substrate may also declare `loopSupport.clockLine(mana) → {now, left, leftText, ends} | null`: the Resources panel's
 * Time line ("Time: 11:00 · 6 h left · the day ends 17:00").
 *
 * No world declares it → every text is exactly the old "Mana" / "mana" one. The name is data, never a literal here.
 */

import { centralRegistry } from '../../app/core/centralRegistry.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';

/** The pool's name when no substrate of the loaded world names one. */
export const DEFAULT_POOL = Object.freeze({ name: 'Mana', unit: '' });

/**
 * How far under a whole number the progress line's amount done may sit and still count as that number: float residue of
 * the (progress / 100) × cost round trip, ~1e-16 × cost (the same 1e-9 as loopState's PROGRESS_EPSILON, in units here).
 */
export const DONE_EPSILON = 1e-9;

/** The substrate ids of the loaded world (procgenPlayer's warehouse), or none. */
export function loadedWorldSubstrates() {
    try {
        const warehouse = centralRegistry.getPublicFunction?.('procgenPlayer', 'getWarehouse')?.();
        if (!warehouse) return [];
        return [...new Set([...warehouse.values()].map((w) => w?.substrate).filter(Boolean))].sort();
    } catch {
        return [];
    }
}

/**
 * The substrates to ask: the loaded world's, else every registered one. A substrate's `pool()` / `clockLine()` answers
 * only for ITS loaded world (null otherwise), so asking all of them is safe when the warehouse names none (a world
 * loaded in memory, before procgenPlayer has filled its warehouse).
 */
function candidatesOf(substrates, registry) {
    if (substrates.length) return substrates;
    try {
        return (registry.getAll?.() ?? []).map((e) => e?.id).filter(Boolean).sort();
    } catch {
        return [];
    }
}

/**
 * The pool of a world whose regions are of `substrates`: the first (sorted) substrate whose entry names one.
 * @param {string[]} [substrates]
 * @param {object} [registry]
 * @returns {{name: string, unit: string}}
 */
export function poolOfWorld(substrates = loadedWorldSubstrates(), registry = substrateRegistry) {
    for (const id of candidatesOf(substrates, registry)) {
        try {
            const p = registry.get(id)?.loopSupport?.pool?.();
            if (p && typeof p.name === 'string' && p.name) {
                const pool = { name: p.name, unit: typeof p.unit === 'string' ? p.unit : '' };
                if (typeof p.amount === 'function') pool.amount = p.amount;
                return pool;
            }
        } catch { /* a substrate's hook must not break a label */ }
    }
    return { ...DEFAULT_POOL };
}

/**
 * The Loops panel's progress sentence, "Progress: <done> of <total>", on the queue row and the current-action label
 * (AN-PROGRESS-1, ⚖ Robert 2026-12-07 "Both as time", 2026-12-08 "Same as the queue line"): `soFar` and `cost` are the action's raw amounts of the pool. The total is `poolAmount` of the cost (to one
 * decimal, as before). The amount done is floored to a whole unit and, when the pool names a unit, printed through the
 * SAME `poolAmount` — so a clocked world reads "Progress: 30 min of 1 h" / "Progress: 1 h of 2 h" — and is the bare
 * count otherwise ("Progress: 1 of 2 mana", byte-unchanged). Takes the raw numbers so any caller prints the same line.
 *
 * AN-PROGRESS-2 (⚖ Robert 2026-12-08, "Yes, small slice"): both callers rebuild `soFar` as (progress / 100) × cost, and
 * that round trip lands a hair UNDER a whole step (1 of 3 → progress 33.33333333333333 → 0.9999999999999998), which a
 * bare floor turns into one step short ("0 h of 1 h 30 min", "0 of 3 mana"). The floor is taken after lifting by
 * `DONE_EPSILON`: only a value within 1e-9 below a whole number moves; a step genuinely part-done (0.5, 0.999) still
 * floors down.
 */
export function queueProgressText(soFar, cost, pool = poolOfWorld()) {
    const done = Math.floor(soFar + DONE_EPSILON);
    return `Progress: ${pool.unit ? poolAmount(done, pool) : done} of ${poolAmount(parseFloat(cost.toFixed(1)), pool)}`;
}

/** The clock line of the loaded world (the first substrate that has one), or null. */
export function clockLineOfWorld(mana, substrates = loadedWorldSubstrates(), registry = substrateRegistry) {
    for (const id of candidatesOf(substrates, registry)) {
        try {
            const line = registry.get(id)?.loopSupport?.clockLine?.(mana);
            if (line) return line;
        } catch { /* ignore */ }
    }
    return null;
}

/**
 * AN-REGIONS-1: the "where you are" line of the loaded world (the first substrate whose `loopSupport.placeLine()`
 * answers `{text}`), or null — every world whose substrates declare no such hook, or answer null.
 */
export function placeLineOfWorld(substrates = loadedWorldSubstrates(), registry = substrateRegistry) {
    for (const id of candidatesOf(substrates, registry)) {
        try {
            const line = registry.get(id)?.loopSupport?.placeLine?.();
            if (line && typeof line.text === 'string' && line.text) return line;
        } catch { /* ignore */ }
    }
    return null;
}

/** The pool's name inside a sentence ("mana", "time"). */
export function poolWord(pool = poolOfWorld()) {
    return pool.name.toLowerCase();
}

/**
 * An amount of the pool in a sentence: the world's own `amount(n)` when its pool names one (AN-UNITS-1: "30 min"),
 * else "2 h" with a unit, else "2 mana".
 */
export function poolAmount(n, pool = poolOfWorld()) {
    if (typeof pool.amount === 'function') {
        try {
            const text = pool.amount(n);
            if (typeof text === 'string' && text) return text;
        } catch { /* a substrate's hook must not break a label */ }
    }
    return pool.unit ? `${n} ${pool.unit}` : `${n} ${poolWord(pool)}`;
}
