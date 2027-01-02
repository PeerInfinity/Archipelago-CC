/** recordedLevelSet: a recording keeps its label while no room it names has changed, and loses it when one has. */
import { describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { l25Sets, recordedL25Ids } from './fidelityL25ApItem.js';
import { levelsOfTrace, recordedSetIds, roomsApart } from './recordedLevelSet.js';
import { PATCH_L110_FALL_NORTH_OF_STAIRS, SEEDLING_SET_PATCHES, SET_PATCHES_BEFORE_L110_LANDING } from './seedlingSetPatches.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const now = l25Sets(ROOT);
const before = l25Sets(ROOT, { patches: SET_PATCHES_BEFORE_L110_LANDING });
const expected = recordedL25Ids(ROOT);
/** A trace in the probes' drained shape: `[t, level, x, y]`. */
const playedIn = (...levels) => levels.map((level, t) => [t, level, 64, 64]);

describe('recordedLevelSet', () => {
    it('the L110 landing changes one room of each set', () => {
        for (const which of ['vanilla', 'delivered']) {
            expect(before[which].set_id).not.toBe(now[which].set_id);
            expect([...roomsApart(before[which], now[which])], which).toEqual([PATCH_L110_FALL_NORTH_OF_STAIRS.level]);
        }
    });
    it('today\'s set, and the set before it for a recording that never names the changed room', () => {
        for (const which of ['vanilla', 'delivered']) {
            expect(expected(which, now[which].set_id, playedIn(110, 0))).toBe(now[which].set_id);
            expect(expected(which, before[which].set_id, playedIn(40, 0))).toBe(before[which].set_id);
        }
    });
    it('⛔ an older set is refused for a recording that boots in, or passes, the changed room', () => {
        expect(expected('vanilla', before.vanilla.set_id, playedIn(110))).toBe(now.vanilla.set_id);
        expect(expected('vanilla', before.vanilla.set_id, playedIn(101, 110))).toBe(now.vanilla.set_id);
    });
    it('⛔ an id that no state of the table gives is refused, and so is the other set\'s', () => {
        expect(expected('vanilla', 'seedling-vanilla-record-00000000', playedIn(40))).toBe(now.vanilla.set_id);
        expect(expected('vanilla', now.delivered.set_id, playedIn(40))).toBe(now.vanilla.set_id);
    });
    it('a staged set is judged by its own staging', () => {
        const stage = (set) => ({ ...set, set_id: `${set.set_id}-staged` });
        expect(expected('vanilla', `${before.vanilla.set_id}-staged`, playedIn(40), stage)).toBe(`${before.vanilla.set_id}-staged`);
        expect(expected('vanilla', before.vanilla.set_id, playedIn(40), stage)).toBe(`${now.vanilla.set_id}-staged`);
    });
    it('the newest state of the table that has the id is the one compared', () => {
        const built = [];
        recordedSetIds((patches) => { built.push(patches.length); return { set_id: String(patches.length), rooms: [] }; })(
            String(SEEDLING_SET_PATCHES.length - 1), playedIn(40));
        expect(built).toEqual([SEEDLING_SET_PATCHES.length, SEEDLING_SET_PATCHES.length - 1]);
    });
    it('⛔ a recording without a level for every row is refused', () => {
        for (const trace of [undefined, [], [[0]], [[0, 40, 8, 8], [1, 40.5, 8, 8]], [{ x: 8 }]]) {
            expect(levelsOfTrace(trace)).toBeNull();
            expect(expected('vanilla', before.vanilla.set_id, trace)).toBe(now.vanilla.set_id);
        }
        expect([...levelsOfTrace([[0, 40, 8, 8], [1, 110, 8, 8]])]).toEqual([40, 110]);
        expect([...levelsOfTrace([{ level: 40 }, { level: 2 }])]).toEqual([40, 2]);
    });
    it('⛔ a set that differs outside its rooms is refused, and any attribute of a room counts as the room', () => {
        const n = SEEDLING_SET_PATCHES.length;
        const room = (attr) => ({ id: 40, source: { record: { entities: [{ type: 'control', attrs: { attr } }] } } });
        const build = (older, newer) => (patches) => ({ set_id: `s${patches.length}`, ...(patches.length === n ? newer : older) });
        const ask = (older, newer) => recordedSetIds(build(older, newer))(`s${n - 1}`, playedIn(40));
        const base = { start: { level: 0 }, rooms: [room(1)] };
        expect(ask(base, base)).toBe(`s${n - 1}`);
        expect(ask(base, { ...base, start: { level: 1 } })).toBe(`s${n}`);
        expect(ask(base, { ...base, rooms: [room(2)] })).toBe(`s${n}`);
    });
});
