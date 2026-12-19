/**
 * nes-maze-rom S11: a crossing the app refuses is no step, so the block it pushed is back where it was, out of the sink
 * if it sank, and the player faces as before (⚖ the maintainer 2026-12-16 59d4df8d, f0db5ddb). The maze's executor (mazeQueueExecutor.js) does the same when its gate
 * refuses, and is asked here too, beside the rig's own reference. The app's JS panel asks that
 * gate with the crossing's exit name; its own tests are mazeRoom/mazeCrossGate.test.js.
 * A refused EXIT changes nothing either (⚖ the maintainer 2026-12-16 691fd225): romRefusedExit.test.js.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { executeMazeEntry } from '../mazeRoom/mazeQueueExecutor.js';
import { createState, deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { unpackWorld } from './packWorld.js';
import { levelRules } from './sharedWorld.testkit.js';
import { playthroughRules } from './sharedWorld.harness.testkit.js';
import { pushCrossRules } from './openedWorld.testkit.js';
import { walkTo, walkToPushCross } from './itemWait.testkit.js';
import { NO_CELL } from './dataFormat.js';
import { NO_FACING } from './packedStepper.js';
import { rel } from './scroll.testkit.js';

const copy = (a) => [...a];

/** Walks to a push that crosses, refuses it, checks the state, then makes the same move again and has it accepted. */
function refuseThenAccept(rules, findWalk = walkToPushCross) {
    const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
    const t = unpackWorld(world.built.packed.bytes);
    const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
    rig.boot();
    for (const i of world.built.packed.manifest.items) if (!i.event) for (let k = 0; k < 2; k++) rig.grant(i.id);
    const walk = findWalk(t, rig.model);
    if (!walk) return null;
    for (const pad of walk.path) rig.pad(pad);
    const at = (m) => ({ room: m.room, x: m.x, y: m.y, turn: m.turn, facing: m.facing, blocks: copy(m.blocks), latched: copy(m.latched) });
    const before = at(rig.model);
    const jsBefore = structuredClone({ ...rig.js.state, inventory: null });
    rig.exitsPolicy = 'cycle';
    rig.crossCycle = 1; // the next crossing is answered STAY
    rig.pad(walk.pad);
    expect(rig.divergences).toEqual([]); // the ROM's state against the model's and the maze's, blocks on screen included
    expect(at(rig.model)).toEqual(before);
    expect(rig.js.state.blocks).toEqual(jsBefore.blocks);
    rig.exitsPolicy = 'vanilla-arrive';
    rig.pad(walk.pad);
    expect(rig.divergences).toEqual([]);
    const after = at(rig.model);
    expect(after.room).not.toBe(before.room);
    return { before, after };
}

describe('a refused crossing puts the block it pushed back', () => {
    it('the maze executor, given a gate that refuses, takes no step: the same move is taken when the gate accepts', () => {
        const world = deserializeMazeWorld(pushCrossRules({ sink: true }).preset_sidecars['1'].A.playable_payload);
        const state = { ...createState(world), player_pos: { x: 4, y: 1 } }; // beside the block on the region border
        const before = structuredClone(state);
        const entry = { actionType: 'cross', actionId: 'E', params: { boundary: 'b', sourceRegion: 'A', targetRegion: 'B' } };
        const refused = executeMazeEntry(world, state, entry, { gate: () => false });
        expect(refused.next).toBeNull();
        expect(refused.gated).toBe(true);
        expect(refused.reason).toMatch(/gated/);
        expect(state).toEqual(before);
        const accepted = executeMazeEntry(world, state, entry, { gate: () => true });
        expect(accepted.next.player_pos).toEqual({ x: 5, y: 1 });
        expect(accepted.next.blocks).not.toEqual(before.blocks); // the block was pushed (into the sink)
    });

    for (const sink of [false, true]) {
        it(`a small room${sink ? ': the push sinks the block' : ''}`, () => {
            const r = refuseThenAccept(pushCrossRules({ sink }));
            expect(r).not.toBeNull();
            expect(r.after.blocks).not.toEqual(r.before.blocks);
            const gone = (at) => at.blocks.filter((c) => c === NO_CELL).length; // the room's unused places, and the sunk blocks
            expect(gone(r.after) - gone(r.before)).toBe(sink ? 1 : 0);
        }, 60_000);
    }

    // the levels of the playthrough that can do it (counted over every packed level: S11)
    for (const level of ['level_15', 'level_22', 'level_25']) {
        it(level, () => {
            const r = refuseThenAccept(levelRules(playthroughRules(), level));
            expect(r).not.toBeNull();
            expect(r.after.blocks).not.toEqual(r.before.blocks);
        }, 120_000);
    }

    // rooms with item actions, where the facing decides what a strike hits: a crossing that turns the player
    it('the player faces as before a refused crossing, and the way they went after an accepted one', () => {
        const turns = (t, model) => walkTo(t, model, (r, before, after) => r.cross !== 0 && !r.exit && before.facing !== after.facing);
        for (const level of ['level_15', 'level_73', 'level_0']) {
            const r = refuseThenAccept(levelRules(playthroughRules(), level), turns);
            expect(r, level).not.toBeNull();
            expect(r.before.facing, level).not.toBe(NO_FACING);
            expect(r.after.facing, level).not.toBe(r.before.facing);
        }
    }, 120_000);
});
