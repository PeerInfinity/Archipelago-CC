/**
 * nes-maze-rom S12: a refused exit changes nothing (⚖ the maintainer 2026-12-16 691fd225). On the ROM, the packed model
 * and the maze at once (nesMazeDiff's rig): the player's cell, the way they face, the turn count, the pushed block, the
 * pressed button, the opened chest and the location on the exit's own cell are as before the step, and the host passes
 * none of its checks on. When the step also crosses into another region, and the crossing is accepted, only the region
 * is new (⚖ the maintainer 2026-12-17 452d67bc).
 */
import { describe, expect, it } from 'vitest';
import { jsInput } from '../../../scripts/nesrom/jsReference.mjs';
import { MB } from './apnesHost.js';
import { buildWorld, createRig, runStayParkWalk } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { EXIT_CELL, EXIT_NAMES, WAYS, refusedExitRules, worstExitRules } from './refusedExit.testkit.js';
import { DIR_BUTTONS, rel } from './scroll.testkit.js';

const worldOf = (way, o) => buildWorld({ engine: rel.engine, layout: rel.layout, rules: refusedExitRules(way, o) });
const toldBy = (rig) => rig.world.built.packed.manifest.locations.filter((l) => rig.host.checks.has(l.id)).map((l) => l.name).sort();
const at = (m) => ({ x: m.x, y: m.y, turn: m.turn, facing: m.facing, blocks: [...m.blocks], latched: [...m.latched], checked: [...m.locChecked] });

function beside(way, world = worldOf(way)) {
    const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
    rig.boot();
    for (const d of way.walk) rig.press(d);
    expect({ x: rig.model.x, y: rig.model.y }).toEqual(way.from);
    return rig;
}
/** The maze walker's state after the step, on a copy. */
function stepWith(rig, d) {
    const js = { ...structuredClone({ ...rig.js, rooms: null }), rooms: rig.js.rooms };
    jsInput(js, d);
    return js.state;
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

        it(`${way.name}: a block pushed into a sink is out of it again`, () => {
            const rig = beside(way, worldOf(way, { sink: true }));
            const before = at(rig.model);
            const stepped = stepWith(rig, way.step);
            refusing(rig);
            rig.press(way.step);
            expect(rig.divergences).toEqual([]);
            expect(at(rig.model)).toEqual(before);
            expect(toldBy(rig)).toEqual([]);
            rig.exitsPolicy = 'vanilla-arrive';
            rig.press(way.step);
            expect(rig.divergences).toEqual([]);
            expect(rig.js.room).toBe('Out');
            // the step does sink the block: the maze's own step from the same state
            expect(stepped.blocks).toEqual([]);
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

describe('the frame budget of a refused exit: the main loop completes every frame (the mailbox tick moves by 1 a frame)', () => {
    for (const vertical of [false, true]) {
        it(`the fullest room, ${vertical ? 'south' : 'east'}: a push, a scroll, two openings, a location and the exit, an item and a second press on every frame around it`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules: worstExitRules({ vertical }) });
            const rig = createRig(world, { gateMode: 0, exits: 'manual' });
            rig.boot();
            const items = world.built.packed.manifest.items.filter((i) => !i.event);
            for (const i of items) rig.grant(i.id);
            const start = rig.snapshot();
            const tick = () => rig.emu.readMem(rig.H.mailbox_space, rig.H.mailbox_offset + MB.tick);
            const stalls = [];
            let stays = 0;
            for (const at of [-1, 0, 1, 2, 3]) for (const gap of [2, 3, 4, 5]) for (const second of DIR_BUTTONS) {
                rig.restore(start);
                let last = tick();
                for (let f = Math.min(0, at); f < 16; f++) {
                    if (f === at) rig.host.grant(items[0].id);
                    rig.emu.setButtons(f === 0 ? [DIR_BUTTONS[vertical ? 2 : 1]] : f === gap ? [second] : []);
                    rig.emu.frame();
                    rig.host.poll();
                    if (rig.host.pendingExit) { rig.host.stay(); stays += 1; }
                    if (((tick() - last) & 0xFF) !== 1) stalls.push(`item on frame ${at}, ${second} on frame ${gap}: frame ${f}`);
                    last = tick();
                }
            }
            expect(stays).toBeGreaterThan(0);
            expect(stalls).toEqual([]);
        }, 120_000);
    }
});
