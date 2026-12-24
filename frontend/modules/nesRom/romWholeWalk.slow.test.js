/**
 * nes-maze-rom S23, the slow tier: the whole Seedling maze world, with the page's remembered places as the page builds it,
 * walked from the start to the goal on the ROM by a way found here (wholeRoute.testkit.js). ROM = packed model = maze `step`
 * after every press, through rooms of many banks and every room art set; the host gives each check's item.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { IN_TURN, IN_USE } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { markedPlaythroughRules } from './sharedWorld.harness.testkit.js';
import { routeToGoal } from './wholeRoute.testkit.js';

const rel = loadEngineRelease();

describe('the whole Seedling maze world, played', () => {
    const rules = markedPlaythroughRules(), world = buildWorld({ engine: rel.engine, layout: rel.layout, rules }), t = unpackWorld(world.built.packed.bytes);
    let route = null;

    it('there is a way to the goal', () => {
        route = routeToGoal(t);
        expect(route.goal).toBe(true);
    }, 180_000);

    it('the ROM plays it to the goal, the same as the maze after every press', () => {
        const rig = createRig(world, {}), ids = world.built.packed.ids, itemAt = new Map();
        for (const r of Object.values(rules.regions['1'])) for (const l of r.locations ?? []) itemAt.set(ids.locations.get(l.name), ids.items.get(l.item?.name));
        rig.boot();
        const banks = new Set(), sets = new Set();
        let changes = 0;
        for (const input of route.inputs) {
            const from = t.rooms[rig.model.room - 1];
            let r;
            if (input >= IN_USE) {
                const name = from.actions[input - IN_USE].name;
                for (let k = 0; rig.model.sel !== name && k < 9; k++) rig.pad({ select: true });
                r = rig.pad({ a: true });
            } else r = input >= IN_TURN ? rig.pad({ dir: input - IN_TURN, bHeld: true }) : rig.press(input);
            expect(r).not.toBeNull();
            for (const l of rig.host.takeChecks()) { const item = t.checkItem[l] || itemAt.get(l); if (item) rig.grant(item); }
            expect(rig.divergences).toEqual([]);
            const to = t.rooms[rig.model.room - 1];
            banks.add(to.bank);
            sets.add(to.artSet);
            if (from.bank !== to.bank) changes += 1;
        }
        expect(rig.model.goal).toBe(1);
        expect(rig.goalFrame).not.toBeNull();
        expect(sets).toEqual(new Set(t.rooms.map((r) => r.artSet)));
        expect(banks.size).toBeGreaterThan(world.built.packed.sizes.banks / 2);
        expect(changes).toBeGreaterThan(banks.size);
    }, 240_000);
});
