/**
 * nes-maze-rom S11: a crossing the app refuses is no step, so the block it pushed is back where it was, out of the sink
 * if it sank (⚖ the maintainer 2026-12-16 59d4df8d). The maze's executor (mazeQueueExecutor.js) does the same when its gate
 * refuses, and is asked here too, beside the rig's own reference. ⚠ It is not evidence of what the app's JS panel does: the
 * panel's question gets past the loop-mode gate today (packedStepper.js, "The answer").
 * A refused EXIT keeps its push: there the panel steps first (romBlocks / romWalks).
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { executeMazeEntry } from '../mazeRoom/mazeQueueExecutor.js';
import { unpackWorld } from './packWorld.js';
import { levelRules } from './sharedWorld.testkit.js';
import { playthroughRules } from './sharedWorld.harness.testkit.js';
import { pushCrossRules } from './openedWorld.testkit.js';
import { walkToPushCross } from './itemWait.testkit.js';
import { NO_CELL } from './dataFormat.js';
import { rel } from './scroll.testkit.js';

const copy = (a) => [...a];

/** Walks to a push that crosses, refuses it, checks the state, then makes the same move again and has it accepted. */
function refuseThenAccept(rules) {
    const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
    const t = unpackWorld(world.built.packed.bytes);
    const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
    rig.boot();
    for (const i of world.built.packed.manifest.items) if (!i.event) for (let k = 0; k < 2; k++) rig.grant(i.id);
    const walk = walkToPushCross(t, rig.model);
    if (!walk) return null;
    for (const pad of walk.path) rig.pad(pad);
    const at = (m) => ({ room: m.room, x: m.x, y: m.y, turn: m.turn, blocks: copy(m.blocks), latched: copy(m.latched) });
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
    expect(after.blocks).not.toEqual(before.blocks);
    return { before, after };
}

describe('a refused crossing puts the block it pushed back', () => {
    it('the maze executor, given a gate that refuses, takes no step', () => {
        const entry = { actionType: 'cross', actionId: 'E', params: { boundary: 'b', sourceRegion: 'A', targetRegion: 'B' } };
        const out = executeMazeEntry({}, {}, entry, { gate: () => false });
        expect(out.next).toBeNull();
        expect(out.reason).toMatch(/gated/);
    });

    for (const sink of [false, true]) {
        it(`a small room${sink ? ': the push sinks the block' : ''}`, () => {
            const r = refuseThenAccept(pushCrossRules({ sink }));
            expect(r).not.toBeNull();
            const gone = (at) => at.blocks.filter((c) => c === NO_CELL).length; // the room's unused places, and the sunk blocks
            expect(gone(r.after) - gone(r.before)).toBe(sink ? 1 : 0);
        }, 60_000);
    }

    // the levels of the playthrough that can do it (counted over every packed level: S11)
    for (const level of ['level_15', 'level_22', 'level_25']) {
        it(level, () => expect(refuseThenAccept(levelRules(playthroughRules(), level))).not.toBeNull(), 120_000);
    }
});
