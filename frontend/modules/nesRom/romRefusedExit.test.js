/**
 * nes-maze-rom S12: a refused exit changes nothing (⚖ the maintainer 2026-12-16 691fd225). On the ROM, the packed model
 * and the maze at once (nesMazeDiff's rig): the player's cell, the way they face, the turn count, the pushed block, the
 * pressed button, the opened chest and the location on the exit's own cell are as before the step, and the host passes
 * none of its checks on. When the step also crosses into another region, and the crossing is accepted, only the region
 * is new (⚖ the maintainer 2026-12-17 452d67bc).
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig, runStayParkWalk } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { EXIT_CELL, EXIT_NAMES, WAYS, refusedExitRules } from './refusedExit.testkit.js';
import { rel } from './scroll.testkit.js';

const worldOf = (way) => buildWorld({ engine: rel.engine, layout: rel.layout, rules: refusedExitRules(way) });
const toldBy = (rig) => rig.world.built.packed.manifest.locations.filter((l) => rig.host.checks.has(l.id)).map((l) => l.name).sort();
const at = (m) => ({ x: m.x, y: m.y, turn: m.turn, facing: m.facing, blocks: [...m.blocks], latched: [...m.latched], checked: [...m.locChecked] });

function beside(way, world = worldOf(way)) {
    const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
    rig.boot();
    for (const d of way.walk) rig.press(d);
    expect({ x: rig.model.x, y: rig.model.y }).toEqual(way.from);
    return rig;
}
const refusing = (rig) => { rig.exitsPolicy = 'cycle'; rig.exitCycle = 1; rig.crossCycle = 0; }; // the crossing ARRIVE, the exit STAY

describe('a refused exit changes nothing', () => {
    for (const way of WAYS) {
        it(`${way.name}: refused twice, then accepted: the same step does all of it, once`, () => {
            const rig = beside(way);
            const before = at(rig.model), room = rig.js.room;
            for (let i = 0; i < 2; i++) {
                refusing(rig);
                rig.press(way.step);
                expect(rig.divergences).toEqual([]);
                expect(at(rig.model)).toEqual(before);
                expect(rig.js.room).toBe('B');
                expect(room).toBe(way.crosses ? 'A' : 'B');
                expect(toldBy(rig)).toEqual([]);
            }
            rig.exitsPolicy = 'vanilla-arrive';
            rig.press(way.step);
            expect(rig.divergences).toEqual([]);
            expect(rig.js.room).toBe('Out');
            expect(toldBy(rig)).toEqual([...EXIT_NAMES].sort());
        }, 60_000);

        it(`${way.name}: a check made before the step is not taken back`, () => {
            const rig = beside(way);
            rig.press(way.step); // accepted: every check is made, the player is in Out
            expect(rig.js.room).toBe('Out');
            for (const d of [1, 3]) rig.press(d); // a step off its exit, and back onto it: in B again, on the exit's cell
            expect(rig.js.room).toBe('B');
            expect({ x: rig.model.x, y: rig.model.y }).toEqual(EXIT_CELL);
            rig.press(1);
            const checked = at(rig.model).checked;
            expect(checked.some((b) => b !== 0)).toBe(true);
            refusing(rig);
            const stays = rig.tally.stays;
            rig.press(3);
            expect(rig.tally.stays).toBe(stays + 1);
            expect(rig.divergences).toEqual([]);
            expect(at(rig.model).checked).toEqual(checked);
            expect(toldBy(rig)).toEqual([...EXIT_NAMES].sort());
        }, 60_000);

        it(`${way.name}: random walks, the answers ARRIVE, STAY and PARK in turn`, () => {
            const world = worldOf(way);
            let stays = 0, parks = 0;
            for (let seed = 1; seed <= 4; seed++) {
                const r = runStayParkWalk({ world, seed, moves: 250 });
                expect(r.divergences, `seed ${seed}`).toEqual([]);
                stays += r.stays;
                parks += r.parks;
            }
            expect(stays).toBeGreaterThan(0);
            expect(parks).toBeGreaterThan(0);
        }, 120_000);
    }
});
