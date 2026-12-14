/**
 * nes-maze-rom S8 (slow tier): the ROM against the packed model and mazeRoom `step`, EXHAUSTIVELY, on every block
 * fixture (blockWorld.testkit.js): `runExhaustivePad` walks every reachable ROM state (by emulator save states) × every
 * pad event × every subset of the world's items, the gate modes alternating by subset. The worst-case room (16 blocks,
 * the cap) is walked from one inventory with a state cap, reported. 0 divergences everywhere; the walk must have done
 * what it is for (pushes, sinks, latches, where the fixture has them).
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, runExhaustivePad } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { blockFixtureRules, twoRoomRules, worstRoomRules } from './blockWorld.testkit.js';

const rel = loadEngineRelease();
const CASES = [
    ...Object.entries(blockFixtureRules()).map(([name, rules]) => ({ name, rules, o: {} })),
    { name: 'two_rooms', rules: twoRoomRules(), o: {} },
    { name: 'worst_room', rules: worstRoomRules(), o: { cap: 3000, subsets: [[1]] } },
];
const WANT = { sink_lane: ['pushes', 'sinks'], latch_shove: ['pushes', 'latches'], hold_shove: ['pushes'], spear_line: ['pushes'],
    gadget: ['pushes', 'sinks', 'latches'], two_in_a_row: ['refused'], two_rooms: ['pushes', 'latches', 'exits'], worst_room: ['pushes', 'sinks', 'latches'] };

describe('the block fixtures on the ROM, exhaustively (every reachable state × pad event × inventory)', () => {
    for (const { name, rules, o } of CASES) {
        it(`${name}: 0 divergences`, () => {
            const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
            const r = runExhaustivePad(world, o);
            console.log(`romBlocksExhaustive ${name}: ${JSON.stringify({ ...r, divergences: r.divergences.length })}`);
            expect(r.divergences).toEqual([]);
            if (!o.cap) expect(r.capped).toBe(0);
            for (const k of WANT[name] ?? []) expect(r[k], k).toBeGreaterThan(0);
        }, 3_600_000);
    }
});
