/**
 * nes-maze-rom S23: the ROM's own list of counts (the debug mirror: the NES view and the tests read it) is written when a count
 * changes, not every frame, and the switches' tokens are worked out only when a button or a lock moved. Here is where neither
 * may be left behind: memory full of rubbish at power-on, Reset, a loaded state, another room, two buttons for one token.
 * After every press and grant the rig compares the whole list with the model (nesMazeDiff `rig.compare`).
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { blockPayload, twoRoomRules } from './blockWorld.testkit.js';
import { oneRoomRules } from './itemActionWorld.testkit.js';
import { worstExitRules } from './refusedExit.testkit.js';

const rel = loadEngineRelease();
const [E, S, W] = [1, 2, 3];
const INV = Number(rel.layout.debug_mirror.fields.inventory), DBG = Number(rel.layout.debug_mirror.offset);
const MEMORIES = [[0, 0x800], [1, 0x2000]]; // the console's own and the cartridge's: a Reset keeps both

/** The latch room (S8) with an exit to a room whose own button nobody stands on. */
function latchWorld() {
    const rules = twoRoomRules(undefined, 'mirror');
    const hall = blockPayload(['#######', '#P..h.#', '#.k.G.#', '#######']);
    hall.exits = [{ exit_id: 'to_room', x: 2, y: 1, exitName: 'to_room', targetRegion: 'room' }];
    rules.preset_sidecars['1'].hall.playable_payload = { ...hall, items: [], itemLib: {} };
    return buildWorld({ engine: rel.engine, layout: rel.layout, rules });
}
const THROUGH_THE_LATCH = [S, S, E, E, E, E]; // the block over the latch, the door it opens, the exit
const tokens = (rig) => Array.from({ length: rig.t.tokenCount }, (_, i) => rig.emu.readMem(1, DBG + INV + rig.t.itemCount + 1 + i));
// until the boot has cleared them, the memories say what they said before
const pastBoot = (rig) => { for (let i = 0; i < 20; i++) rig.emu.frame(); };
const go = (rig, moves) => { for (const m of moves) expect(rig.press(m)).not.toBeNull(); };
const clean = (rig) => expect(rig.divergences).toEqual([]);

describe('the list of counts stays right', () => {
    const world = latchWorld();

    for (const vanilla of [false, true]) {
        const who = vanilla ? 'no host' : 'with a host';
        it(`power-on with rubbish in both memories, ${who}`, () => {
            for (const rubbish of [0xFF, 0xA5, 0x01]) {
                const rig = createRig(world, { vanilla });
                for (const [space, size] of MEMORIES) for (let i = 0; i < size; i++) rig.emu.writeMem(space, i, rubbish);
                pastBoot(rig);
                rig.boot();
                for (let i = 0; i < 256; i++) expect(rig.emu.readMem(1, DBG + INV + i)).toBe(0);
                go(rig, THROUGH_THE_LATCH);
                clean(rig);
            }
        });

        it(`Reset with a token held: the list begins empty again, ${who}`, () => {
            const before = createRig(world, { vanilla });
            before.boot();
            go(before, THROUGH_THE_LATCH.slice(0, 2));
            expect(tokens(before).some((v) => v)).toBe(true);
            const rig = createRig(world, { vanilla });
            for (const [space, size] of MEMORIES) for (let i = 0; i < size; i++) rig.emu.writeMem(space, i, before.emu.readMem(space, i));
            pastBoot(rig);
            rig.boot();
            expect(tokens(rig).every((v) => !v)).toBe(true);
            go(rig, THROUGH_THE_LATCH);
            clean(rig);
        });

        it(`another room does not keep the last one's token, nor does coming back, ${who}`, () => {
            const rig = createRig(world, { vanilla });
            rig.boot();
            const home = rig.model.room;
            go(rig, THROUGH_THE_LATCH.slice(0, -1));
            expect(tokens(rig).some((v) => v)).toBe(true);
            go(rig, THROUGH_THE_LATCH.slice(-1));
            expect(rig.model.room).not.toBe(home);
            expect(tokens(rig).every((v) => !v)).toBe(true);
            go(rig, [E, W]); // off the exit's cell and onto it
            expect(rig.model.room).toBe(home);
            expect(tokens(rig).every((v) => !v)).toBe(true);
            clean(rig);
        });

        it(`a loaded state brings its own list and tokens back, ${who}`, () => {
            const rig = createRig(world, { vanilla });
            rig.boot();
            const start = rig.snapshot();
            go(rig, THROUGH_THE_LATCH.slice(0, 3));
            const latched = rig.snapshot();
            go(rig, THROUGH_THE_LATCH.slice(3));
            for (const [s, held, rest] of [[latched, true, THROUGH_THE_LATCH.slice(3)], [start, false, THROUGH_THE_LATCH], [latched, true, [W]]]) {
                rig.restore(s);
                rig.compare('loaded');
                expect(tokens(rig).some((v) => v)).toBe(held);
                go(rig, rest);
                clean(rig);
            }
        });
    }

    it('two buttons for one token: from one onto the other it stays, off both it goes', () => {
        const rules = oneRoomRules(blockPayload(['#########', '#P.oo.o.#', '#......X#', '#########']), { isPayload: true, game: 'Mirror two buttons', room: 'room' });
        const rig = createRig(buildWorld({ engine: rel.engine, layout: rel.layout, rules }), {});
        rig.boot();
        const seen = [E, E, E, E, E, E, W, W, W, W].map((m) => { go(rig, [m]); return tokens(rig).join(); });
        expect(seen).toEqual(['0', '1', '1', '0', '1', '0', '1', '0', '1', '1']);
        clean(rig);
    });

    it('a refused step takes back the lock it opened, token and all, and the same step opens it again', () => {
        const rules = worstExitRules({ vertical: false });
        for (const payload of [rules.preset_sidecars['1'].room.playable_payload]) { payload.blocks = []; payload.buttons = []; } // the lock alone moves
        const rig = createRig(buildWorld({ engine: rel.engine, layout: rel.layout, rules }), { exits: 'cycle' });
        rig.exitCycle = 1; // STAY first
        rig.boot();
        for (const it of rig.world.built.manifest.items) if (!it.event && it.id !== rig.t.goalItem) rig.grant(it.id);
        const at = [rig.model.room, rig.model.x, rig.model.y];
        expect(tokens(rig).every((v) => !v)).toBe(true);
        go(rig, [E]);
        expect([rig.tally.stays, rig.model.room, rig.model.x, rig.model.y]).toEqual([1, ...at]);
        expect(tokens(rig).every((v) => !v)).toBe(true);
        clean(rig);
        rig.exitCycle = 0; // now ARRIVE
        go(rig, [E]);
        expect(rig.model.room).not.toBe(at[0]);
        clean(rig);
    });
});
