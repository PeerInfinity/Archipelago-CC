/**
 * The locks on a ready-made room's doors (⚖ the maintainer 2026-12-23) in the ROM: at each such door of the committed atlas
 * world the ROM, the packed model and the maze refuse the same step without the item and take it with it (nesMazeDiff's rig).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig, runSphereWalk } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { floorBeside } from '../procgenPipeline/librarySlotFit.js';
import { rel } from './scroll.testkit.js';

const url = (p) => new URL(`../../${p}`, import.meta.url);
const RULES = JSON.parse(readFileSync(url('presets/seedling_atlas_sphere/AP_1/AP_1_rules.json'), 'utf8'));
const ATLAS = new Set(JSON.parse(readFileSync(url('atlas-pools/seedling-atlas-pool.json'), 'utf8')).entries.map((e) => e.entry_id));
const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // the rig's inputs 0 up, 1 right, 2 down, 3 left

const DOORS = [...ATLAS].flatMap((name) => {
    const p = RULES.preset_sidecars['1'][name].playable_payload;
    return p.exits.filter((e) => !e.isBackExit).flatMap((e) => {
        const rule = RULES.regions['1'][name].exits.find((x) => x.name === e.exitName)?.access_rule;
        return rule?.rule === 'Has' ? [{ name, p, e, item: rule.args.item_name }] : [];
    });
});

/** The committed world, begun in `name` on the cell `at`. */
function begunIn(name, at) {
    const rules = structuredClone(RULES);
    rules.regions['1'].Menu.exits[0].connected_region = name;
    rules.preset_sidecars['1'][name].playable_payload.entrance = at;
    return rules;
}

describe('the locked doors of real map pieces, on the ROM', () => {
    it('the committed world has some', () => expect(DOORS.length).toBeGreaterThan(1));

    for (const { name, p, e, item } of DOORS) {
        it(`${name} (${e.x},${e.y}): shut without ${item}, open with it, in the ROM and the maze alike`, () => {
            const [x, y] = floorBeside(p, e).map((c) => c.split(',').map(Number))
                .find(([cx, cy]) => !p.exits.some((o) => o.x === cx && o.y === cy));
            const rig = createRig(buildWorld({ engine: rel.engine, layout: rel.layout, rules: begunIn(name, { x, y }) }), { gateMode: 0, exits: 'vanilla-arrive' });
            rig.boot();
            expect(rig.js.room).toBe(name);
            expect(rig.js.state.player_pos).toEqual({ x, y });
            const way = WAYS.findIndex(([dx, dy]) => x + dx === e.x && y + dy === e.y);
            rig.press(way);
            expect(rig.divergences).toEqual([]);
            expect(rig.js.room).toBe(name);
            expect({ x: rig.model.x, y: rig.model.y }).toEqual({ x, y });
            expect(rig.tally.gate_refusals).toBe(1);
            rig.grant(rig.pk.ids.items.get(item));
            rig.press(way);
            expect(rig.divergences).toEqual([]);
            expect(rig.js.room).toBe(e.targetRegion);
        }, 60_000);
    }

    it('the whole world is walked in sphere order to the goal, ROM and maze agreeing at every step', () => {
        const r = runSphereWalk({ engine: rel.engine, layout: rel.layout, rules: RULES });
        expect(r.error).toBeUndefined();
        expect(r.divergences).toEqual([]);
        expect(r.goal).toBe(1);
    }, 120_000);
});
