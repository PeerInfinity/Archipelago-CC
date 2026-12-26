/**
 * What ends a "Manual walk-to" on its way over rooms (⚖ the maintainer 2026-12-26, 77c8ce18): the bot's Stop, which can
 * be pressed during it, Play, Step, Loop mode going on, another target source and a new world. The real bot with its real
 * buttons, four rooms A – B – C – D in a row, and a controller that writes down what it is sent.
 *
 * Mutants (red): Stop without the goal in `_syncControlBar`; Play left disabled; `_endSentWalk` taking only a click's walk
 * (one row per ending); `setTargetSource` without the manual walk.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FakeElement } from '../procgenCore/fakeEditorDom.testkit.js';
import { PlaybackBotUI } from './playbackBotUI.js';

class El extends FakeElement {
    classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    insertBefore(c, before) { c.parentNode = this; this.children.splice(this.children.indexOf(before), 0, c); return c; }
    querySelector(selector) { return find(this, selector.slice(1)); }
}
const find = (el, cls) => {
    for (const c of el.children ?? []) {
        const hit = String(c.className).split(' ').includes(cls) ? c : find(c, cls);
        if (hit) return hit;
    }
    return null;
};
beforeEach(() => { vi.useFakeTimers(); globalThis.document = { createElement: (t) => new El(t) }; });
afterEach(() => { vi.useRealTimers(); delete globalThis.document; });

const ROOMS = ['A', 'B', 'C', 'D'];
const LOCATION_OF = { A: 'Loc A', B: 'Loc B', C: 'Loc C', D: 'Loc D' };

function rooms({ goal = 'Loc A', deps = {} } = {}) {
    const w = { here: 'A', checked: [], sent: [], commands: [], loopMode: false };
    const exitsOf = (r) => [-1, 1].map((d) => ROOMS[ROOMS.indexOf(r) + d]).filter(Boolean).map((to) => ({ name: `to ${to}`, connected_region: to }));
    const staticData = { locations: new Map(ROOMS.map((r) => [LOCATION_OF[r], { name: LOCATION_OF[r], id: 1, parent_region: r }])), regions: new Map(ROOMS.map((r) => [r, { locations: [{ name: LOCATION_OF[r] }], exits: exitsOf(r) }])) };
    const command = (name) => () => { w.commands.push(name); };
    const controller = {
        walkTo: (t) => { w.sent.push(t.kind === 'tile' ? `spot ${t.region} ${t.x},${t.y}` : t.name); return true; },
        play: command('play'), stop: command('stop'), step: command('step'), instant: command('instant'), reset: command('reset'),
    };
    const bot = new PlaybackBotUI({
        getSphereData: () => [{ sphereIndex: 0, fractionalIndex: 0, locations: [goal], accessibleLocations: [], accessibleRegions: [] }],
        getStaticData: () => staticData,
        getRulesJson: () => ({}),
        pathFinder: { findPathWithExits: (a, b) => {
            const [i, j] = [ROOMS.indexOf(a), ROOMS.indexOf(b)], d = Math.sign(j - i);
            const steps = [{ region: a, exitUsed: null }];
            for (let k = i; k !== j; k += d) steps.push({ region: ROOMS[k + d], exitUsed: `to ${ROOMS[k + d]}` });
            return { length: steps.length - 1, steps };
        } },
        stateManagerProxy: {
            pingWorker: () => new Promise((r) => { setTimeout(r, 20); }),
            getLatestStateSnapshot: () => ({
                inventory: {}, checkedLocations: [...w.checked],
                regionReachability: Object.fromEntries(ROOMS.map((r) => [r, 'reachable'])),
                locationReachability: Object.fromEntries(Object.values(LOCATION_OF).map((n) => [n, 'reachable'])),
            }),
        },
        getActiveController: () => controller,
        getCurrentRegion: () => w.here,
        isLoopModeActive: () => w.loopMode,
        ...deps,
    });
    bot.onRegionMove({ targetRegion: 'A' });    // the bot has heard where the player is
    const button = (name) => find(bot.getElement(), name);
    /** The real button; one that is disabled can't be pressed. */
    const press = (name) => {
        const b = button(name);
        expect(b.disabled, `${name} can be pressed`).toBeFalsy();
        if (b.onclick) b.onclick(); else b.dispatch('click');
    };
    const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
    return {
        w, bot, press, settle,
        stop: () => button('playback-control-bar-button-stop'), play: () => button('playback-control-bar-button-play'),
        /** The player crosses into `to`, sent by the bot or by hand. */
        cross: async (to) => { const from = w.here; w.here = to; bot.onRegionMove({ sourceRegion: from, targetRegion: to, exitName: `to ${to}` }); await settle(); },
        async go(region, x = 2, y = 3) {
            find(bot.getElement(), 'playback-bot-manual-walkto-region').value = region;
            find(bot.getElement(), 'playback-bot-manual-walkto-x').value = String(x);
            find(bot.getElement(), 'playback-bot-manual-walkto-y').value = String(y);
            press('playback-bot-manual-walkto-go');
            await settle();
        },
    };
}
const STOP = 'playback-control-bar-button-stop', PLAY = 'playback-control-bar-button-play', STEP = 'playback-control-bar-button-step';
/** After the ending: by hand into B and C, and nobody is sent to `D`'s spot or towards it. */
async function expectNoGoal(t) {
    t.w.sent.length = 0;
    await t.cross('B');
    await t.cross('C');
    expect(t.w.sent).toEqual([]);
}

describe('a Manual walk-to on its way over rooms', () => {
    it('Stop can be pressed from Go to the last room, and so can Play', async () => {
        const t = rooms();
        expect(t.stop().disabled).toBe(true);
        await t.go('D');
        for (const room of ['B', 'C']) {
            expect([t.stop().disabled, t.play().disabled]).toEqual([false, false]);
            await t.cross(room);
        }
        expect(t.stop().disabled).toBe(false);
        await t.cross('D');
        expect(t.w.sent).toEqual(['to B', 'to C', 'to D', 'spot D 2,3']);
        expect(t.stop().disabled).toBe(true);
    });

    it('Stop halts the walk in the room and ends it for good', async () => {
        const t = rooms();
        await t.go('D');
        t.w.commands.length = 0;
        t.press(STOP);
        expect(t.w.commands).toEqual(['stop']);
        expect(t.stop().disabled).toBe(true);
        expect(t.bot.getStatusText()).toBeNull();
        await expectNoGoal(t);
    });

    it('Stop between two rooms, before the next walk is sent', async () => {
        const t = rooms();
        await t.go('D');
        t.w.here = 'B';
        t.bot.onRegionMove({ sourceRegion: 'A', targetRegion: 'B', exitName: 'to B' });
        expect(t.w.sent).toEqual(['to B']);
        t.press(STOP);
        await t.settle();
        expect(t.w.sent).toEqual(['to B']);
        await t.cross('C');
        expect(t.w.sent).toEqual(['to B']);
    });

    it('Play takes over: the bot has its own goal only and does not turn round', async () => {
        const t = rooms();
        await t.go('D');
        await t.cross('B');
        await t.cross('C');
        t.w.sent.length = 0;
        t.press(PLAY);
        await t.settle();
        await t.cross('B');
        await t.cross('A');
        expect(t.w.sent).toEqual(['to B', 'to A', 'Loc A']);
        expect(t.play().disabled).toBe(true);
    });

    it('Step takes over', async () => {
        const t = rooms();
        await t.go('D');
        await t.cross('B');
        t.w.sent.length = 0;
        t.press(STEP);
        await t.settle();
        expect(t.w.sent).toEqual(['to A']);
        await t.cross('C');
        expect(t.w.sent).toEqual(['to A']);
    });

    it('Loop mode going on ends it and halts the walk in the room; going off does not', async () => {
        const t = rooms();
        await t.go('D');
        t.bot.onLoopModeChanged(false);
        expect(t.stop().disabled).toBe(false);
        t.w.commands.length = 0;
        t.w.loopMode = true;
        t.bot.onLoopModeChanged(true);
        expect(t.w.commands).toEqual(['stop']);
        expect(t.stop().disabled).toBe(true);
        await expectNoGoal(t);
    });

    it('another target source ends it and halts the walk in the room; the same one again does not', async () => {
        const t = rooms();
        await t.go('D');
        t.bot.setTargetSource(t.bot.getTargetSource());
        expect(t.stop().disabled).toBe(false);
        t.w.commands.length = 0;
        t.bot.setTargetSource('reachable');
        expect(t.w.commands).toEqual(['stop']);
        expect(t.stop().disabled).toBe(true);
        await expectNoGoal(t);
    });

    it('a new world ends it', async () => {
        const t = rooms();
        await t.go('D');
        t.bot.reset();
        expect(t.stop().disabled).toBe(true);
        await expectNoGoal(t);
    });

    it('a Restart that waits for the walk in the room is not taken after Stop, nor after Play', async () => {
        for (const how of [STOP, PLAY]) {
            const restart = vi.fn(() => null);
            const t = rooms({ goal: 'Loc A', deps: { restart } });
            let ended;
            t.bot._getActiveController().settleBeforeRestart = () => new Promise((r) => { ended = r; });
            await t.go('D');
            expect(t.bot._takeRestart('restarting')).toBe(true);
            t.press(how);
            ended({ ended: true });
            await t.settle();
            expect(restart).not.toHaveBeenCalled();
        }
    });
});

describe('as before', () => {
    it('Play pressed in the last stretch: the bot takes its own goal and does not come back to the spot', async () => {
        const t = rooms();
        await t.go('B');
        await t.cross('B');
        expect(t.w.sent).toEqual(['to B', 'spot B 2,3']);
        t.press(PLAY);
        await t.settle();
        await t.cross('A');
        expect(t.w.sent).toEqual(['to B', 'spot B 2,3', 'to A', 'Loc A']);
    });

    it('a new Go replaces the old one', async () => {
        const t = rooms();
        await t.go('D');
        await t.cross('B');
        t.w.sent.length = 0;
        await t.go('A', 5, 6);
        await t.cross('A');
        expect(t.w.sent).toEqual(['to A', 'spot A 5,6']);
        await t.cross('B');
        expect(t.w.sent).toHaveLength(2);
    });

    it('a click\'s walk: Stop and Play can be pressed, and Stop ends it', async () => {
        const t = rooms();
        expect(t.bot.sendByClick({ kind: 'location', name: 'Loc D', regionName: 'D' })).toEqual({ ok: true });
        await t.settle();
        expect([t.stop().disabled, t.play().disabled]).toEqual([false, false]);
        t.press(STOP);
        await expectNoGoal(t);
    });

    it('Go is refused while a run is going, and the run goes on', async () => {
        const t = rooms({ goal: 'Loc D' });
        t.press(PLAY);
        await t.settle();
        expect(t.bot.walkToTile('A', 1, 1)).toMatchObject({ ok: false });
        await t.cross('B');
        expect(t.w.sent).toEqual(['to B', 'to C']);
        expect(t.play().disabled).toBe(true);
    });

    it('Go while the reachable checker runs: taken, the checker goes on, Play stays disabled, and Stop ends both', async () => {
        const checks = [];
        const t = rooms();
        t.bot._checker._d.checkOne = (l) => { checks.push(l.name); };
        t.bot.setTargetSource('reachable');
        t.press(PLAY);
        await t.settle();
        await t.go('D');
        expect(t.w.sent).toEqual(['to B']);
        expect([t.stop().disabled, t.play().disabled]).toEqual([false, true]);
        await t.settle(2000);
        expect(checks.length).toBeGreaterThan(1);
        t.press(STOP);
        checks.length = 0;
        await expectNoGoal(t);
        await t.settle(2000);
        expect(checks).toEqual([]);
    });
});
