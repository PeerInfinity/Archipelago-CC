/**
 * nes-maze-rom S11 on the Seedling levels this slice adds (derived), what the maintainer was told (⚖ 2026-12-16 9b9100a7,
 * 59d4df8d): around a step or a strike that opens something, no one-frame press is lost, no item is lost, no frame
 * overruns, and no item waits more than 5 frames (the step's and the scroll's 4).
 * Each level starts where an opening can be reached: its own start, else another member region's entrance.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { unpackWorld } from './packWorld.js';
import { levelRules } from './sharedWorld.testkit.js';
import { packS11, playthroughRules, s11Levels } from './sharedWorld.harness.testkit.js';
import { followUp, GAPS, ITEM_FRAMES, MAX_ITEM_WAIT, pressesAround, walkToOpening } from './itemWait.testkit.js';
import { rel } from './scroll.testkit.js';

const rules = playthroughRules();

/** The most of one item a rule of the level asks for (16 Seals at the final door). */
const mostAsked = (own) => Math.max(1, ...[...JSON.stringify(own.preset_sidecars).matchAll(/"count":(\d+)/g)].map((m) => Number(m[1])));

/** A rig one event before an opening, or null: from each start in turn, with one, then five, then as many of every item as a rule asks. */
function atOpening(level) {
    const base = levelRules(rules, level);
    const start = base.regions['1'].Menu.exits[0].connected_region;
    for (const from of [start, ...Object.keys(base.regions['1']).filter((n) => n !== 'Menu' && n !== start)]) {
        const moved = structuredClone(base);
        moved.regions['1'].Menu.exits[0].connected_region = from;
        const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules: moved });
        const t = unpackWorld(world.built.packed.bytes);
        const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
        rig.boot();
        const items = world.built.packed.manifest.items.filter((i) => !i.event);
        for (const copies of [1, 4, Math.max(0, mostAsked(base) - 5)]) {
            for (const i of items) for (let k = 0; k < copies; k++) rig.grant(i.id);
            const walk = walkToOpening(t, rig.model);
            if (!walk) continue;
            for (const pad of walk.path) rig.pad(pad);
            return { world, t, rig, walk, item: items[0].id };
        }
    }
    return null;
}

describe('one-frame presses and an item around an opening, on the Seedling levels', () => {
    const levels = s11Levels().filter((l) => { try { packS11(levelRules(rules, l)); return true; } catch { return false; } });

    it('there are levels to test', () => expect(levels.length).toBeGreaterThan(0));

    for (const level of levels) {
        it(level, () => {
            const s = atOpening(level);
            expect(s, 'no opening reached from any start').not.toBeNull();
            expect(s.rig.divergences).toEqual([]);
            const e = followUp(s.t, s.rig.model, s.walk.pad);
            expect(e).not.toBeNull();
            const r = pressesAround(s.world, s.rig, s.t, rel.layout, { d: s.walk.pad, e, item: s.item, gaps: GAPS, ats: ITEM_FRAMES });
            expect(r.bad).toEqual([]);
            expect(r.stalls).toBe(0);
            expect(Math.max(...r.waits)).toBeLessThanOrEqual(MAX_ITEM_WAIT);
        }, 120_000);
    }
});
