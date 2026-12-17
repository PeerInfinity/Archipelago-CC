/**
 * nes-maze-rom S11, the one-frame wait (⚖ the maintainer 2026-12-16 9b9100a7: an item that arrives on a step may wait one
 * frame). In rooms that fit the frame no press is dropped: a one-frame press of a step, and a second one on each frame
 * around it, with an item sent on each frame around both. The end state is the packed model's, each step counted once,
 * the item held once, and the main loop completes every frame. The Seedling levels: romItemWait.slow.test.js.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { unpackWorld } from './packWorld.js';
import { worstOpeningRules } from './openedWorld.testkit.js';
import { followUp, GAPS, ITEM_FRAMES, MAX_ITEM_WAIT, padModel, pressesAround } from './itemWait.testkit.js';
import { engineApplyItem } from './packedStepper.js';
import { rel } from './scroll.testkit.js';

const E = 1, S = 2;

function setup(vertical, locks) {
    const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules: worstOpeningRules({ vertical, locks }) });
    const t = unpackWorld(world.built.packed.bytes);
    const rig = createRig(world, { gateMode: 0, exits: 'vanilla-arrive' });
    rig.boot();
    const items = world.built.packed.manifest.items.filter((i) => !i.event);
    const { ids } = world.built.packed;
    for (const i of items) rig.grant(i.id);
    expect(rig.divergences).toEqual([]);
    const d = { dir: vertical ? S : E };
    return { world, t, rig, d, item: ids.items.get(items[0].name) };
}

describe('one-frame presses and an item around a step that pushes, scrolls and opens', () => {
    for (const vertical of [false, true]) {
        it(`${vertical ? 'down' : 'right'}, one lock: no press lost, no item lost, no frame overrun; the wait is bounded`, () => {
            const s = setup(vertical, 1);
            const r = pressesAround(s.world, s.rig, s.t, rel.layout, { d: s.d, e: followUp(s.t, s.rig.model, s.d), item: s.item, gaps: GAPS, ats: ITEM_FRAMES });
            expect(r.bad).toEqual([]);
            expect(r.stalls).toBe(0);
            expect(Math.max(...r.waits)).toBeLessThanOrEqual(MAX_ITEM_WAIT);
        }, 120_000);
    }

    // Accepted (⚖ 9b9100a7): where one step opens several locks the frame runs long, and a one-frame press can be missed.
    // Nothing else may go wrong: every bad round is the second press missed, with the item held and the rest right.
    it('several locks: the frame may overrun; only a press can be missed, never an item or an opening', () => {
        const s = setup(false, 6);
        const e = followUp(s.t, s.rig.model, s.d);
        const m = structuredClone(s.rig.model);
        padModel(s.t, m, s.d);
        engineApplyItem(s.t, m, s.item);
        const r = pressesAround(s.world, s.rig, s.t, rel.layout, { d: s.d, e, item: s.item, gaps: GAPS, ats: ITEM_FRAMES });
        for (const b of r.bad) expect(JSON.parse(b.got)).toMatchObject({ x: m.x, y: m.y, turn: m.turn, latched: [...m.latched], held: m.counts[s.item] });
        expect(r.waits.every(Number.isFinite)).toBe(true);
    }, 120_000);
});
