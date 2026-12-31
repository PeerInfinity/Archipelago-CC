/**
 * A part of a level that is only a doorway (⚖ the maintainer 2026-12-27, 5bb89df1): one step enters the part and lands on its exit.
 * The queue's move into the part ends with that step, and the exit is the next row's: with one the queue goes on, without one the
 * player stays (in the NES view one square in front of the exit: the ROM takes back a step whose exit is not taken).
 *
 * Real: the Loops queue, gameState, the maze panel, the NES view and its ROM (`nesMaze/loopModeRig.testkit.js`).
 *
 * Some queues here have rows from part to part of one level, which the app's Loop mode doesn't keep any more (`keepRowsInsideLevels`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { both, closeRigs, cross, keepRowsInsideLevels, makeRig, paid, withMana } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { staticDataOf } from './botInMaze.testkit.js';
import { crossGateRules } from './crossGateWorld.testkit.js';

keepRowsInsideLevels();

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const VIEWS = ['js', 'nes'];
/** A is entered at (1, 4). Three steps east, and the fourth enters B on its exit to Out, at (5, 4). */
function doorway({ check = false } = {}) {
    const rules = crossGateRules(), p = rules.preset_sidecars['1'].A.playable_payload;
    p.entrance = { x: 1, y: 4 };
    p.shared_world.entrances.A = { x: 1, y: 4 };
    if (check) p.items = p.items.map((i) => ({ ...i, x: 5, y: 4 }));
    return withMana(rules);
}
const world = doorway(), withCheck = doorway({ check: true });
const IN = ['A', 'B'], ON = ['B', 'Out'], BACK = ['B', 'A'], SPOT = { check: 'Spot in B', in: 'B' };
/** Where the player stands when the queue ends in the part. */
const STAYS = { js: 'B 5,4', nes: 'B 4,4' };

async function rig(view, { rules = world, path = [IN, ON], mana = 1e6, mode = 'bot' } = {}) {
    const r = await makeRig(rules, { view });
    r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'doorway' };
    await r.enter('A');
    const answers = [], hear = (d) => answers.push(d.completed);
    eventBus.subscribe('loops:substrateActionCompleted', hear, 'test');
    const { close } = r;
    Object.assign(r, {
        answers, state: () => r.ls.getProcessingState(), sum: () => paid({ way: r.log }).reduce((n, l) => n + Number(l.split(' ')[1]), 0),
        moves: () => r.log.filter((l) => /^(MOVE|NEW)/.test(l)),
        until: async (done, ms = 9000) => { for (let t = 0; t < ms && !done(); t += 20) await r.run(20); expect(!!done()).toBe(true); },
        /** One more row at the end of a queue that has ended; it goes on there. */
        add: async (from, to) => { r.gs.updatePath(to, `${from} -> ${to}`, from); r.ls.resumeProcessing(); await r.run(6000); },
        close: () => { eventBus.unsubscribe('loops:substrateActionCompleted', hear, 'test'); close(); },
    });
    r.queue(path, mode, { mana });
    return r;
}
/** The queue has ended on the doorway. */
async function ended(view, opts) {
    const r = await rig(view, { path: [IN], ...opts });
    await r.run(6000);
    expect([r.where(), r.gs.getCurrentRegion(), r.state()]).toEqual([STAYS[view], 'B', 'completed']);
    return r;
}

describe('the queue goes on', () => {
    it('both views: the exit is the next row\'s, and the one step is paid once', async () => {
        const play = async (r) => { r.queue([IN, ON], 'bot'); await r.run(9000); };
        const [js, nes] = await both(world, play);
        expect(js.way).toEqual(['PAY 7 xp A', 'PAY 7 xp A', 'PAY 7 xp A', 'PAY 20 xp B', 'MOVE A>B', 'MOVE B>Out']);
        // the ROM makes the step again for the exit's row; the one it took back is not paid
        expect(nes.way).toEqual(['PAY 7 xp A', 'PAY 7 xp A', 'PAY 7 xp A', 'MOVE A>B', 'PAY 20 xp B', 'MOVE B>Out']);
        for (const o of [js, nes]) expect([o.end[0], o.end[5], o.errors, o.told]).toEqual(['Out', 'completed', [], []]);
        expect(nes.end).toEqual(js.end);
    });
    it.each(VIEWS)('%s: each row is answered once, and the visit of the level is closed once, with that step in it once', async (view) => {
        const r = await rig(view), saved = [], close = r.p._finalizeVisitOnExit;
        r.p._finalizeVisitOnExit = function (...a) {
            const open = this._visitRecording !== null;
            close.apply(this, a);
            if (open) saved.push(structuredClone(this._lastVisitRecording)); // the NES view asks a second time, and nothing is open then
        };
        await r.until(() => r.gs.getCurrentRegion() === 'Out');
        await r.run(500);
        expect(r.answers).toEqual([true, true]);
        expect(saved.map((s) => [s.regionName, s.departureExitId, s.actions.reduce((n, a) => n + (a.loops ?? 1), 0)])).toEqual([['A', 'B -> Out', 4]]);
    });
    it('what is recorded of the walk plays back in both views, out into the next level', async () => {
        for (const made of VIEWS) {
            const r = await rig(made);
            let rec = null;
            const close = r.p._finalizeVisitOnExit;
            r.p._finalizeVisitOnExit = function (...a) { close.apply(this, a); rec ??= structuredClone(this._lastVisitRecording); };
            await r.run(9000);
            r.close();
            for (const view of VIEWS) {
                const q = await rig(view, { mode: 'manual' });
                await q.run(400);
                expect(q.p._replaySavedActions(rec.actions, { recording: rec })).toBe(true);
                await q.run(9000);
                expect([made, view, q.moves(), q.sum(), q.where().split(' ')[0]]).toEqual([made, view, ['MOVE A>B', 'MOVE B>Out'], 41, 'Out']);
                q.close();
            }
        }
    });
    it('nes: the ROM answers the step long after the crossing: the next row waits for it', async () => {
        const r = await rig('nes'), w = r.p._visualizer._romWalk, answered = w._answered;
        let late = 0;
        w._answered = function (f, how) {
            if (!f.gated) { answered.call(this, f, how); return; }
            late += 1;
            setTimeout(() => { expect([r.answers, r.ls.currentActionIndex]).toEqual([[], 0]); answered.call(this, f, how); }, 300);
        };
        await r.run(9000);
        expect([late, r.answers, r.gs.getCurrentRegion(), r.state()]).toEqual([1, [true, true], 'Out', 'completed']);
    });
    it('nes: Pause while the ROM has not answered that step: "Pausing…" until it has; then Resume', async () => {
        const r = await rig('nes'), w = r.p._visualizer._romWalk, answered = w._answered;
        w._answered = function (f, how) { setTimeout(() => answered.call(this, f, how), f.gated ? 300 : 0); };
        await r.until(() => w.flight?.gated);
        r.ls.setPaused(true);
        await r.run(100);
        expect([r.state(), r.answers]).toEqual(['pausing', []]);
        await r.run(3000);
        expect([r.where(), r.state(), r.answers]).toEqual([STAYS.nes, 'paused', [true]]);
        r.ls.setPaused(false);
        await r.run(6000);
        expect([r.moves(), r.sum(), r.state()]).toEqual([['MOVE A>B', 'MOVE B>Out'], 41, 'completed']);
    });
    it.each(VIEWS)('%s: on Instant too; the queue that ends there stays there', async (view) => {
        for (const [path, at, moves] of [[[IN, ON], 'Out 1,1', ['MOVE A>B', 'MOVE B>Out']], [[IN], STAYS[view], ['MOVE A>B']]]) {
            const r = await rig(view, { path: [] });
            r.ls.stopProcessing();
            r.queue(path, 'bot');
            r.ls.setBlockInstant(r.ls.blockNameOf('A'), 1, true);
            await r.run(6000);
            expect([path.length, r.where(), r.moves(), r.state(), r.errors]).toEqual([path.length, at, moves, 'completed', []]);
            expect(r.sum()).toBe(view === 'nes' && path.length === 1 ? 21 : 41);
            r.close();
        }
    });
    it.each(VIEWS)('%s: Pause between the two rows', async (view) => {
        const r = await rig(view);
        await r.until(() => r.answers.length === 1);
        r.ls.setPaused(true);
        await r.run(3000);
        expect([r.where(), r.state()]).toEqual([STAYS[view], 'paused']);
        r.ls.setPaused(false);
        await r.run(6000);
        expect([r.moves(), r.sum(), r.state()]).toEqual([['MOVE A>B', 'MOVE B>Out'], 41, 'completed']);
    });
    it.each(VIEWS)('%s: Step ends with the level\'s block; a Step for each row where they are two', async (view) => {
        const r = await rig(view);
        r.ls.setPaused(true);
        await r.run(500);
        r.ls.step();
        await r.run(6000);
        const first = [r.gs.getCurrentRegion(), r.state()];
        if (r.gs.getCurrentRegion() === 'B') { r.ls.step(); await r.run(6000); }
        expect(first[1]).toMatch(/paused|completed/);
        expect([r.moves(), r.sum(), r.where().split(' ')[0]]).toEqual([['MOVE A>B', 'MOVE B>Out'], 41, 'Out']);
    });
    it('the last mana on that step: one new loop, and the same place, in both views', async () => {
        const play = async (r) => { r.queue([IN, ON], 'bot', { mana: 41 }); for (let t = 0; t < 9000 && !r.log.includes('NEW LOOP'); t += 20) await r.run(20); r.ls.setPaused(true); await r.run(1500); };
        const [js, nes] = await both(world, play);
        for (const o of [js, nes]) expect([o.way.filter((l) => l === 'NEW LOOP').length, paid(o).slice(0, 4), o.errors]).toEqual([1, ['PAY 7 xp A', 'PAY 7 xp A', 'PAY 7 xp A', 'PAY 20 xp B'], []]);
        for (const o of [js, nes]) expect(o.way).not.toContain('MOVE B>Out');
    });
    it.each(VIEWS)('%s: a check on the doorway\'s cell is given once, and the exit taken', async (view) => {
        for (const path of [[IN, ON], [IN, SPOT, ON]]) {
            const r = await rig(view, { rules: withCheck, path });
            await r.run(9000);
            expect([path.length, r.snap.checkedLocations, r.moves(), r.state()]).toEqual([path.length, ['Spot in B'], ['MOVE A>B', 'MOVE B>Out'], 'completed']);
            r.close();
        }
    });
});

describe('the queue ends with the move into the doorway', () => {
    it.each(VIEWS)('%s: the player stays, and nothing says "Stuck"', async (view) => {
        const r = await ended(view), v = r.p._visualizer.getState();
        expect([r.answers, r.moves(), r.sum(), v.stuck, v.log.filter((e) => e.type === 'blocked')]).toEqual([[true], ['MOVE A>B'], view === 'js' ? 41 : 21, false, []]);
        await r.run(3000);
        expect([r.where(), r.moves()]).toEqual([STAYS[view], ['MOVE A>B']]);
    });
    it.each(VIEWS)('%s: a row for the exit added later goes on, and the step is paid once', async (view) => {
        const r = await ended(view);
        await r.add(...ON);
        expect([r.moves(), r.sum(), r.where().split(' ')[0]]).toEqual([['MOVE A>B', 'MOVE B>Out'], 41, 'Out']);
    });
    it.each(VIEWS)('%s: the next row leads back, or to a check in the part: a walk from there', async (view) => {
        for (const [next, there] of [[BACK, 'A'], [SPOT, 'B']]) {
            // the check is added once the move is made: queued with it, it is where the move leads (below)
            const r = next === BACK ? await rig(view, { path: [IN, next] }) : await ended(view);
            if (next === SPOT) { r.gs.addLocationCheck(SPOT.check, SPOT.in); r.ls.resumeProcessing(); }
            await r.run(9000);
            expect([next, r.answers, r.gs.getCurrentRegion(), r.p.currentRegionId, r.state(), r.errors]).toEqual([next, [true, true], there, there, 'completed', []]);
            // the ROM's player stands on a square of A, and the way to B's other squares goes over A
            const over = next === BACK ? ['MOVE B>A'] : view === 'nes' ? ['MOVE B>A', 'MOVE A>B'] : [];
            expect(r.moves()).toEqual(['MOVE A>B', ...over]);
            expect(r.ls.getActionQueue().length).toBe(2); // those moves add no row
            if (next === SPOT) expect(r.snap.checkedLocations).toEqual(['Spot in B']);
            r.close();
        }
    });
    it.each(VIEWS)('%s: a check in the part queued behind the move: the move leads there, not into the doorway, and its row has nothing left to do', async (view) => {
        const r = await rig(view, { path: [IN, SPOT] });
        await r.run(9000);
        expect([r.answers, r.where(), r.state(), r.errors, r.moves(), r.snap.checkedLocations]).toEqual([[true], 'B 5,3', 'completed', [], ['MOVE A>B'], ['Spot in B']]);
    });
    it.each(VIEWS)('%s: there the move\'s row pays the way and the check, the check\'s row nothing, both as shown', async (view) => {
        const r = await makeRig(world, { view });
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => staticDataOf(world));
        await r.enter('A');
        const { shown, paid: each } = await r.rowPrices(() => r.queue([IN, SPOT], 'bot'));
        expect([shown.length, shown[0] > 0, shown[1], r.snap.checkedLocations]).toEqual([2, true, 0, ['Spot in B']]);
        expect(each).toEqual(shown);
    });
    it.each(VIEWS)('%s: then by hand, Loop mode off: back, on again and out: each move told once', async (view) => {
        const r = await ended(view);
        r.gs.setLoopModeActive(false);
        await r.run(300);
        r.log.length = 0;
        for (const k of ['W', ...(view === 'js' ? [] : ['E']), 'E']) await r.key(k);
        await r.run(1500);
        const moves = r.moves();
        expect(moves.at(-1)).toBe('MOVE B>Out');
        expect(moves.filter((m) => m === 'MOVE B>Out').length).toBe(1);
        // every move begins where the one before it ended
        moves.reduce((at, m) => { const [from, to] = m.slice(5).split('>'); expect([m, from]).toEqual([m, at]); return to; }, 'B');
    });
    it.each(VIEWS)('%s: the view is changed there: the exit\'s row still goes on', async (view) => {
        const r = await ended(view);
        r.view = view === 'js' ? 'nes' : 'js';
        eventBus.registerPublisher('settings:changed', 'test');
        eventBus.publish('settings:changed', { key: '*', value: null }, 'test');
        await r.run(3000);
        await r.add(...ON);
        expect([r.moves().filter((m) => m === 'MOVE B>Out').length, r.where().split(' ')[0]]).toEqual([1, 'Out']);
    });
});

describe('nes: the pad after a walk of the queue (⚖ the maintainer 2026-12-27, 3e27abec)', () => {
    const held = (r) => !!r.session().drive;
    /** The player's keys move the player: back out of the part. */
    async function keysWork(r) {
        r.gs.setLoopModeActive(false);
        await r.run(300);
        const before = r.where();
        for (const k of ['W', 'E', 'S']) { await r.key(k); if (r.where() !== before) return true; }
        return false;
    }
    it('it stays the walk\'s between two rows', async () => {
        const r = await rig('nes'), seen = [], hear = () => seen.push(held(r));
        eventBus.subscribe('loops:substrateActionBegan', hear, 'test');
        await r.run(9000);
        eventBus.unsubscribe('loops:substrateActionBegan', hear, 'test');
        expect([seen.at(-1), r.moves()]).toEqual([true, ['MOVE A>B', 'MOVE B>Out']]);
    });
    it('the queue has ended: it is the player\'s, and a row added later takes it again', async () => {
        const r = await ended('nes');
        expect(held(r)).toBe(false);
        await r.add('B', 'Out');
        expect([r.moves(), r.state(), r.sum()]).toEqual([['MOVE A>B', 'MOVE B>Out'], 'completed', 41]);
        r.close();
        const e = await ended('nes');
        expect(await keysWork(e)).toBe(true);
    });
    it('Step on the last row ends the queue', async () => {
        const r = await rig('nes', { path: [IN] });
        r.ls.setPaused(true);
        await r.run(500);
        r.ls.step();
        await r.run(9000);
        expect([r.where(), held(r), await keysWork(r)]).toEqual([STAYS.nes, false, true]);
    });
    it.each([
        ['over a line', cross, [IN]], ['on the doorway', world, [IN]], ['on a check', cross, [SPOT]], ['out of the level', cross, [IN, ON]],
    ])('a queue that ended %s: the keys work at once, with Loop mode on too, and after the console\'s Reset', async (_where, rules, path) => {
        for (const reset of [false, true]) {
            const r = await rig('nes', { rules, path });
            await r.until(() => r.state() === 'completed');
            await r.run(100);
            expect(held(r)).toBe(false);
            const seen = new Set([r.where()]);
            if (reset) { r.p._nesView.reset(); await r.run(1500); }
            for (const k of 'WWEENS') { await r.key(k); seen.add(r.where()); }
            // with Loop mode on, every step from the square before the doorway goes over a line, and is refused as in the JS view
            if (rules !== world) expect(seen.size).toBeGreaterThan(1);
            expect(await keysWork(r)).toBe(true);
            r.close();
        }
    });
    const second = (r, mode) => {
        r.queue([IN, ON, ['Out', 'B'], BACK], 'bot');
        r.gs.getPath().slice(2).forEach((e) => { e.instanceNumber = 2; });
        r.ls.setBlockMode(r.ls.blockNameOf('B'), 2, mode);
    };
    it.each([
        ['the next row can\'t be done', (r) => r.queue([IN, { check: 'nowhere', in: 'B' }], 'bot'), 'idle'],
        ['the next row doesn\'t fit where the player stands', (r) => { r.queue([IN, ['Out', 'B']], 'bot'); r.gs.getPath()[1].sourceInstance = 1; }, 'idle'],
        ['the next row is an Explore with nothing to explore', (r) => r.queue([IN, { explore: 'B' }], 'bot'), 'completed'],
        ['the mana goes on the way', (r) => r.queue([IN, ON], 'bot', { mana: 28 }), 'idle'],
        ['the level\'s second visit is on Manual', (r) => second(r, 'manual'), 'idle'],
        ['the level\'s second visit is on Record', (r) => second(r, 'record'), 'idle'],
    ])('after a move over a line %s: the keys work, Loop mode still on', async (_what, queue, state) => {
        const r = await makeRig(cross, { view: 'nes' });
        await r.enter('A');
        queue(r);
        await r.run(9000);
        const seen = new Set([r.where()]);
        for (const k of 'EENSW') { await r.key(k); seen.add(r.where()); }
        expect([r.ls.getProcessingState(), held(r), seen.size > 1, r.errors]).toEqual([state, false, true, []]);
    });
    it('a Step that ends between two rows: it stays the walk\'s', async () => {
        const r = await rig('nes', { rules: cross, path: [IN, BACK, IN] });
        r.ls.setPaused(true);
        await r.run(500);
        r.ls.step();
        await r.until(() => r.answers.length === 1);
        r.ls.setPaused(true);
        await r.run(500);
        expect([r.state(), held(r)]).toEqual(['paused', true]);
    });
    it('an ordinary crossing: it stays the walk\'s between two rows, and while the queue is paused there', async () => {
        const r = await rig('nes', { rules: cross });
        await r.until(() => r.answers.length === 1);
        r.ls.setPaused(true);
        await r.run(1000);
        const at = r.where();
        await r.key('W');
        expect([r.state(), held(r), r.where()]).toEqual(['paused', true, at]);
        const seen = [], hear = () => seen.push(held(r));
        eventBus.subscribe('loops:substrateActionBegan', hear, 'test');
        r.ls.setPaused(false);
        await r.run(9000);
        eventBus.unsubscribe('loops:substrateActionBegan', hear, 'test');
        expect([seen, r.state(), r.moves()]).toEqual([[true], 'completed', ['MOVE A>B', 'MOVE B>Out']]);
    });
    it.each([
        ['between two rows, at the doorway', world, (r) => r.answers.length === 1],
        ['between two rows, over a line', cross, (r) => r.answers.length === 1],
        ['on its way to the doorway', world, (r) => r.where() === 'A 2,4'],
        ['on its way over a line', cross, (r) => r.where() === 'A 2,1'],
    ])('paused %s, then Loop mode off: nothing is held any more, and the keys work', async (_where, rules, there) => {
        const r = await rig('nes', { rules });
        await r.until(() => there(r));
        r.ls.setPaused(true);
        await r.run(1500);
        expect([r.state(), held(r)]).toEqual(['paused', true]);
        expect(await keysWork(r)).toBe(true);
        expect([held(r), r.p._visualizer.isHeld()]).toEqual([false, false]);
    });
    it('Pause on that step: the queue has ended after Resume, and it is the player\'s', async () => {
        const r = await rig('nes', { path: [IN] });
        await r.until(() => r.p._visualizer._romWalk.flight?.gated);
        r.ls.setPaused(true);
        await r.run(3000);
        r.ls.setPaused(false);
        await r.run(3000);
        expect([r.state(), held(r)]).toEqual(['completed', false]);
    });
    it.each([
        ['Clear Queue', (r) => r.ls.clearQueue()],
        ['Loop mode off', (r) => r.gs.setLoopModeActive(false)],
        ['the runner\'s stop', (r) => { r.gs.setLoopModeActive(false); r.p.getPlaybackController().stop(); }],
    ])('stopped between the rows, then %s: it is the player\'s', async (_name, stop) => {
        const r = await rig('nes');
        await r.until(() => r.answers.length === 1);
        r.ls.setPaused(true);
        await r.run(500);
        stop(r);
        await r.run(1500);
        expect([held(r), await keysWork(r)]).toEqual([false, true]);
    });
});

describe('the exit that was left is taken without a step only by a player who has not moved', () => {
    it.each([
        ['a step by hand', async (r) => { r.gs.setLoopModeActive(false); await r.key('W'); expect(r.where()).toBe('A 4,4'); }],
        ['Reset Player', (r) => r.p._onResetPlayerClick()],
        ['Clear Queue', (r) => r.ls.clearQueue()],
        ['a new loop', (r) => r.ls.restartFromStart({ autoStart: false })],
        ['the room is loaded again', (r) => r.p.applyLoadedRegion({ region_id: 'B', world: structuredClone(r.p.world), arrivedFrom: null })],
        ['another room', (r) => r.move({ sourceRegion: 'B', targetRegion: 'Out', exitName: null })],
        ['a new session', (r) => r.p._visualizer.freshStart()],
    ])('%s: forgotten', async (_what, act) => {
        const r = await ended('js');
        await act(r);
        await r.run(500);
        r.log.length = 0;
        expect([r.p._visualizer.takeLeftExit({ x: 5, y: 4 }), r.moves()]).toEqual([false, []]);
    });
    it('off the exit and on it again, by hand: the steps count, and the exit is not taken without one', async () => {
        const r = await ended('js'), v = r.p._visualizer, at = v._state;
        r.p._agreedRoom = null;
        v._state = { ...at, turn: at.turn + 2 }; // the same square, two steps later
        expect([v.takeLeftExit({ x: 5, y: 4 }), r.moves()]).toEqual([false, ['MOVE A>B']]);
    });
    it('↺ and a wait by hand leave the player there: the exit\'s row takes it', async () => {
        const r = await ended('js');
        r.p._onPlaybackResetClick();
        await r.add(...ON);
        expect([r.moves(), r.sum()]).toEqual([['MOVE A>B', 'MOVE B>Out'], 41]);
    });
    it('js: another walk there is refused by the gate as ever, and says so', async () => {
        const r = await ended('js'), v = r.p._visualizer;
        v.walkToTile({ x: 5, y: 4 });
        expect([v.isStuck(), v.getState().log.at(-1).reason, r.moves()]).toEqual([true, 'gated', ['MOVE A>B']]);
    });
    it('js: it is taken once', async () => {
        const r = await rig('js'), took = vi.spyOn(r.p._visualizer, '_onExitCross');
        await r.run(9000);
        expect([took.mock.calls.length, r.p._visualizer.takeLeftExit({ x: 5, y: 4 })]).toEqual([1, false]);
    });
});
