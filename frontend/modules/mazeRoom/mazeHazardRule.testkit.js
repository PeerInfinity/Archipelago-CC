/**
 * mazeHazardRule — **NEVER LOOSER, OVER THE CORPUS** (⛓ CONTENT SETS HAZ-EXPORT-1): the sweep both tiers run,
 * `mazeHazardRule.slow.test.js` over a part and `mazeHazardRule.train.test.js` over more.
 *
 * Every committed maze room without priced things and with at most `HAZARD_LAW_MAX_AXIS` items on its axis, with two
 * generated placements each: one under the generator's reserved tiles, one without them (a hand room may put a hazard
 * on an entry or a target, where the stomps, head-on refusals and teleports at arrival live). For each placement the
 * hazard rule is derived from EVERY entry (the entrance and each exit: a superset of any set's arrivals), and:
 *
 *   1. it verifies against its own oracle (`verifyHazardRules`: empty);
 *   2. wherever it holds, an INDEPENDENT search — the autopather's time-expanded `findPath` (`hazards` + `allowWait`)
 *      — reaches the target from every entry. The autopather is blind in two named places, measured in Phase 0 to
 *      disagree WITHOUT hazards too: an entry on a non-floor tile (it will not start there) and a room with pulls (it
 *      does not model them; such a room refuses the export anyway). Those pairs are counted apart, never hidden.
 *
 * ⛓ A room with a lock the law can't read (a region to reach, two of an item, a game's helper) is asked as the export asks it:
 * each such condition is an item (`conditionItems`). Of these rooms only the ones with at most `mostWithConditions`
 * items are swept, for the time it takes; every room left out is counted under its reason.
 *
 * ⛔ A LOOSER pair is a defect of the rule, the oracle, or the runtime model: the row lists it.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { findPath } from './mazeAutopather.js';
import { HAZARD_ROOM_SKIPS, conditionItems, hazardLawAxis, hazardLawContext } from './mazeHazardLaw.js';
import { worldIsPriced } from './mazeDerivationStatus.js';
import { hazardReservedTiles } from './mazeHazardsGen.js';
import { generateHazards } from '../shared/procgen/contentModules/hazardPathGen.js';
import { evaluateRuleAgainstInventory } from '../shared/procgen/library.js';
import { hazardReachRule, verifyHazardRules } from './mazeHazardRule.js';
import { TILE_FLOOR } from '../shared/procgen/mazeAlgorithms/gridTiles.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

function mulberry32(a) {
    return { next() { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; } };
}

function corpusPayloads() {
    const out = [];
    for (const game of readdirSync(PRESETS).sort()) {
        const g = join(PRESETS, game);
        if (!statSync(g).isDirectory()) continue;
        for (const seed of readdirSync(g).sort()) {
            const f = join(g, seed, `${seed}_rules.json`);
            if (!existsSync(f)) continue;
            const rules = JSON.parse(readFileSync(f, 'utf8'));
            for (const sidecars of Object.values(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate === 'maze' && entry.playable_payload !== undefined) out.push({ where: `${game}/${seed}/${region}`, payload: entry.playable_payload });
                }
            }
        }
    }
    return out;
}

/** Sweeps the corpus, and expects no looser pair and no silent shrink. `mostWithConditions`: see the head. */
export function expectNeverLooser(mostWithConditions) {
    const tally = { rooms: 0, placements: 0, refused: 0, pairs: 0, held: 0, looser: [], blind: 0, unverified: [], withConditions: 0, leftOut: { priced: 0, tooManyItems: 0, conditionsAndItems: 0 } };
    const seen = new Set();
    for (const { where, payload } of corpusPayloads()) {
        const sig = JSON.stringify(payload);
        if (seen.has(sig)) continue;
        seen.add(sig);
        const own = deserializeMazeWorld(payload);
        if (worldIsPriced(own)) { tally.leftOut.priced++; continue; }
        const conditions = hazardLawAxis(own).skip === HAZARD_ROOM_SKIPS.axisUnreadable;
        const world = conditions ? conditionItems().swapIn(own) : own;
        const { items } = hazardLawAxis(world);
        if (!items) { tally.leftOut.tooManyItems++; continue; }
        if (conditions && items.length > mostWithConditions) { tally.leftOut.conditionsAndItems++; continue; }
        const ctx = hazardLawContext(world);
        tally.rooms++;
        if (conditions) tally.withConditions++;
        const origins = ctx.ends.entries;
        const blindRoom = (world.pulls?.length ?? 0) > 0;
        for (let k = 0; k < 2; k++) {
            const rng = mulberry32(tally.rooms * 104729 + k * 7919);
            const reserved = k === 0 ? hazardReservedTiles(world) : [];
            const { hazards } = generateHazards(world, { count: 1 + k, maxConsecutiveFails: 20, initialReservedTiles: reserved }, rng);
            if (hazards.length === 0) continue;
            tally.placements++;
            const w = { ...world, hazards: hazards.map((h) => ({ ...h, phase: 0 })) };
            const h = hazardReachRule(w, { origins });
            if (h.refusal) { tally.refused++; continue; }
            const exported = [...h.rules].map(([t, rule]) => [t, rule, `${where} target ${t}`]);
            const failures = verifyHazardRules(h, exported);
            if (failures.length > 0) tally.unverified.push(`${where}: ${failures[0]}`);
            for (const [t, rule] of h.rules) {
                const [tx, ty] = t.split(',').map(Number);
                h.inventories.forEach((inv) => {
                    tally.pairs++;
                    if (!evaluateRuleAgainstInventory(rule, inv)) return;
                    tally.held++;
                    for (const from of [world.entrance, ...origins]) {
                        if (from.x === tx && from.y === ty) continue;
                        const found = findPath(w, from, { kind: 'tile', x: tx, y: ty }, {
                            inventory: inv, obstacleLib: w.obstacleLib ?? undefined, excludeOtherExits: true, hazards: w.hazards, allowWait: true,
                        });
                        if (found) continue;
                        if (blindRoom || w.tiles[from.y * w.width + from.x] !== TILE_FLOOR) { tally.blind++; continue; }
                        tally.looser.push(`${where} [${from.x},${from.y}] → ${t} under {${[...inv].join(', ')}}`);
                    }
                });
            }
        }
    }
    console.log(`[hazard rule sweep] ${JSON.stringify({ ...tally, looser: tally.looser.length, unverified: tally.unverified.length })}`);
    expect(tally.looser.slice(0, 10)).toEqual([]);
    expect(tally.unverified.slice(0, 10)).toEqual([]);
    expect(tally.refused).toBe(0);
    // every room is swept or left out for one of the named reasons, and both kinds of lock are in the sweep
    expect(tally.rooms + Object.values(tally.leftOut).reduce((a, b) => a + b, 0)).toBe(seen.size);
    expect(tally.withConditions).toBeGreaterThan(0);
    expect(tally.withConditions).toBeLessThan(tally.rooms);
    // ⛓ the corpus and the draws are what they were measured as (a silent shrink would pass every row above)
    expect(tally.rooms).toBeGreaterThan(500);
    expect(tally.placements).toBeGreaterThan(1000);
    expect(tally.held).toBeGreaterThan(3_000); // measured 3,262 at the slice's base (pairs 5,229)
}
