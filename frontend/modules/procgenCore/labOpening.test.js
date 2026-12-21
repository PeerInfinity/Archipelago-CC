/** procgenCore/labOpening: the page's keeper by itself. The whole round trip is `procgenLab/labOpeningRoundTrip.test.js`. */
import { describe, expect, it } from 'vitest';

import { createOpeningKeeper } from './labOpening.js';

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
