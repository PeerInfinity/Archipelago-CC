/** procgenCore/labOpening: the page's keeper by itself. The whole round trip is `procgenLab/labOpeningRoundTrip.test.js`. */
import { describe, expect, it } from 'vitest';

import { plainSeedlingSet, roomOf } from '../mazeRoom/setRooms.testkit.js';
import { createOpeningKeeper, isOpeningReport } from './labOpening.js';
import { followNumbers } from './setEditorCore.js';

/** A keeper whose opening of room 2 is open. */
const opened = () => {
    const keeper = createOpeningKeeper();
    keeper.begin({ id: 'mine', room: 2 });
    keeper.roomOpened(2);
    return keeper;
};

describe('labOpening — a page counts its document as saved only when another panel really got it', () => {
    it('CLOSE while the panel waits', () => {
        const keeper = opened();
        expect(keeper.savedByClose()).toBe(false);
        keeper.roomEnded({ closed: true });
        expect(keeper.savedByClose()).toBe(true);
    });

    it.each([
        ['the room was left, opened again in the lab and closed there', (k) => { k.roomEnded(); k.roomOpened(2); }],
        ['the panel is gone', (k) => k.release('mine')],
        ['nobody asked for this document', (k) => { k.begin(null); k.roomOpened(2); }],
    ])('not when %s, and then CLOSE', (_what, happens) => {
        const keeper = opened();
        happens(keeper);
        const before = keeper.report();
        keeper.roomEnded({ closed: true });
        expect(keeper.savedByClose()).toBe(false);
        expect(keeper.report()).toEqual(before);
    });

    it('a later room of the lab\'s own does not take the save back', () => {
        const keeper = opened();
        keeper.roomEnded({ closed: true });
        keeper.roomOpened(2);
        keeper.roomEnded();
        expect(keeper.report()).toEqual({ id: 'mine', state: 'closed' });
    });
});

describe('labOpening — whose room and whose word it is', () => {
    it('another room opened first is the lab\'s own: the panel still waits for the one it asked for', () => {
        const keeper = createOpeningKeeper();
        keeper.begin({ id: 'mine', room: 2 });
        keeper.roomOpened(1);
        keeper.roomEnded({ closed: true });
        expect(keeper.report()).toEqual({ id: 'mine', state: 'held' });
        keeper.roomOpened(2);
        expect(keeper.report()).toEqual({ id: 'mine', state: 'open' });
    });

    it('only the panel that waits can stop waiting', () => {
        const keeper = opened();
        keeper.release('somebody-else');
        expect(keeper.waits()).toBe(true);
        keeper.release('mine');
        expect(keeper.waits()).toBe(false);
    });
});

/** ⚖ the maintainer 2026-12-21. ⛔ MUTANTS: the numbers read after the room ended; a gone room told as unmoved; `follow` ignored by `roomOpened`. */
describe('labOpening — the rooms move while a panel waits for one', () => {
    /** Room 2 of three is handed over and open; `numbers` is what the page's list did. */
    const following = (numbers) => {
        const list = { numbers };
        const keeper = createOpeningKeeper();
        keeper.follow(() => list.numbers);
        keeper.begin({ id: 'mine', room: 2 });
        keeper.roomOpened(numbers[2]);
        return { keeper, list };
    };

    it('nothing moved: the reports are what they were', () => {
        const { keeper } = following([0, 1, 2]);
        expect(keeper.report()).toEqual({ id: 'mine', state: 'open' });
        keeper.roomEnded({ closed: true });
        expect(keeper.report()).toEqual({ id: 'mine', state: 'closed' });
    });

    it('CLOSE says the numbers of that moment, whatever the list does later', () => {
        const { keeper, list } = following([0, 1, 2]);
        list.numbers = [null, 0, 1];
        expect(keeper.waitingRoom()).toBe(1);
        keeper.roomEnded({ closed: true, leftOut: [{ kind: 'exit', tile: { tx: 3, ty: 4 }, name: 'r0' }] });
        list.numbers = [0, 1, 2];
        expect(keeper.report()).toEqual({
            id: 'mine', state: 'closed', numbers: [null, 0, 1], leftOut: [{ kind: 'exit', tile: { tx: 3, ty: 4 }, name: 'r0' }],
        });
        expect(keeper.savedByClose()).toBe(true);
    });

    it('CLOSE says which tiles hold another item than before; leaving without a CLOSE, or no such tile, says nothing', () => {
        const placed = [{ tile: { tx: 3, ty: 4 }, id: 'key_red' }];
        const after = (how) => { const { keeper } = following([0, 1, 2]); keeper.roomEnded(how); return keeper.report(); };
        expect(after({ closed: true, placed })).toEqual({ id: 'mine', state: 'closed', placed });
        expect(isOpeningReport(after({ closed: true, placed }))).toBe(true);
        expect(after({ closed: true, placed: [] })).toEqual({ id: 'mine', state: 'closed' });
        expect(after({ placed })).toEqual({ id: 'mine', state: 'left' });
        expect(isOpeningReport({ ...after({ closed: true }), placed: 'a list' })).toBe(false);
    });

    it('the room itself removed: it says so while it is open, takes it back after an UNDO, and says it when it ends', () => {
        const { keeper, list } = following([0, 1, 2]);
        list.numbers = [0, 1, null];
        expect(keeper.report()).toEqual({ id: 'mine', state: 'open', numbers: [0, 1, null], gone: true });
        expect(keeper.waitingRoom()).toBe(null);
        expect(keeper.waits()).toBe(true);
        list.numbers = [0, 1, 2];
        expect(keeper.report()).toEqual({ id: 'mine', state: 'open' });
        list.numbers = [0, 1, null];
        keeper.roomEnded();
        expect(keeper.report()).toEqual({ id: 'mine', state: 'left', numbers: [0, 1, null], gone: true });
        expect(isOpeningReport(keeper.report())).toBe(true);
    });

    it('moved before it was opened: the room at its number of now is the one that was asked for', () => {
        const list = { numbers: [0, 1, 2] };
        const keeper = createOpeningKeeper();
        keeper.follow(() => list.numbers);
        keeper.begin({ id: 'mine', room: 1 });
        list.numbers = [0, 2, 1];
        keeper.roomOpened(1);
        expect(keeper.report().state).toBe('held');
        keeper.roomOpened(keeper.numberNow(1));
        expect(keeper.report().state).toBe('open');
    });
});

describe('followNumbers', () => {
    it('a removed last room is gone, also when an ADD gives its number away', () => {
        const { session, adapter } = plainSeedlingSet([roomOf(), roomOf(), roomOf()]);
        const numbers = followNumbers(session, adapter);
        expect(numbers()).toEqual([0, 1, 2]);
        session.apply({ op: 'remove-room', room: 2 });
        session.apply({ op: 'add-room', record: roomOf(), name: 'new' });
        expect(numbers()).toEqual([0, 1, null]);
        session.undo();
        session.undo();
        expect(numbers()).toEqual([0, 1, 2]);
    });
});
