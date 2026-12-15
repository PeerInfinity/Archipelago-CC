import { describe, it, expect } from 'vitest';
import { createDungeonsTabFollower, DUNGEONS_PANEL, DUNGEONS_TAB_ACTIONS as A } from './dungeonsTabFollower.js';

const ALTTP = { dungeons: new Map([['Eastern Palace', {}]]) };
const OTHER = { dungeons: new Map() };

function fakeOpener(open = false) {
    const calls = [];
    const o = {
        open, calls,
        hasPanel: (id) => { expect(id).toBe(DUNGEONS_PANEL); return o.open; },
        ensurePanel: async (id, opts) => { calls.push(['ensure', id, opts]); o.open = true; },
        closePanel: async (id) => { calls.push(['close', id]); const was = o.open; o.open = false; return was; },
    };
    return o;
}

function follower({ opener, data, active = true }) {
    const state = { data, active };
    const f = createDungeonsTabFollower({ getOpener: () => opener, getStaticData: () => state.data, isActive: () => state.active });
    return { f, state };
}

describe('dungeonsTabFollower', () => {
    it('opens the tab, without focus, on a world with dungeons', async () => {
        const opener = fakeOpener(false);
        const { f } = follower({ opener, data: ALTTP });
        expect(await f.onRulesLoaded()).toBe(A.OPENED);
        expect(opener.calls).toEqual([['ensure', DUNGEONS_PANEL, { focus: false }]]);
    });

    it('closes it on a world without, and leaves an absent tab alone', async () => {
        const opener = fakeOpener(true);
        const { f } = follower({ opener, data: OTHER });
        expect(await f.onRulesLoaded()).toBe(A.CLOSED);
        expect(await f.onRulesLoaded()).toBe(A.ABSENT);
        expect(opener.calls).toEqual([['close', DUNGEONS_PANEL]]);
    });

    it('ALttP → other → ALttP: open, closed, open again', async () => {
        const opener = fakeOpener(false);
        const { f, state } = follower({ opener, data: ALTTP });
        expect(await f.onRulesLoaded()).toBe(A.OPENED);
        state.data = OTHER;
        expect(await f.onRulesLoaded()).toBe(A.CLOSED);
        state.data = ALTTP;
        expect(await f.onRulesLoaded()).toBe(A.OPENED);
        expect(opener.open).toBe(true);
    });

    it('a tab the user closed on a world with dungeons is not reopened by the next such load', async () => {
        const opener = fakeOpener(false);
        const { f } = follower({ opener, data: ALTTP });
        await f.onRulesLoaded();
        opener.open = false; // the user closes it
        expect(await f.onRulesLoaded()).toBe(A.KEPT);
        expect(opener.open).toBe(false);
        f.reset();
        expect(await f.onRulesLoaded()).toBe(A.OPENED);
    });

    it('does nothing off a small preset (the full layout keeps Dungeons) or with no layout', async () => {
        const opener = fakeOpener(true);
        const { f } = follower({ opener, data: OTHER, active: false });
        expect(await f.onRulesLoaded()).toBe(A.INACTIVE);
        expect(opener.calls).toEqual([]);
        const none = createDungeonsTabFollower({ getOpener: () => null, getStaticData: () => ALTTP, isActive: () => true });
        expect(await none.onRulesLoaded()).toBe(A.NO_LAYOUT);
    });
});
