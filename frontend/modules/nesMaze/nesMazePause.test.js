/**
 * Pause in the maze (⚖ the maintainer 2026-12-26, 6a3f81b5, d019cca8): the walk or the recording Loops plays stops at the next step,
 * Resume goes on from there, and no step is paid twice. "Pausing…" until the player stands. Real: as in `nesMazeReplay.test.js`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { queueButtons } from '../loops/queueButtons.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { closeRigs, makeRig, plain } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const TWO = [['A', 'B'], ['B', 'D']], KEYS = 'N E E S E E E E E E E E E E E E E E';
const VIEWS = ['js', 'nes'], KINDS = ['bot', 'playback'];
const EACH = VIEWS.flatMap((view) => KINDS.map((kind) => [view, kind]));

/** The queue A > B > D, every block on `kind`, begun anew in `view`. */
async function playing(view, kind, path = TWO, mana = 1e6, rules = plain) {
    const r = await makeRig(rules, { view: kind === 'bot' ? view : 'js' });
    r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'pause' };
    await r.enter('A');
    if (kind === 'bot') r.queue(path, 'bot', { mana });
    else {
        r.queue(TWO, 'record');
        await r.run(400);
        for (const k of KEYS.split(' ')) await r.key(k);
        await r.run(800);
        r.view = view;
        r.setMana(mana);
        r.snap.checkedLocations.length = 0;
        r.ls.restartFromStart({ autoStart: true });
        r.log.length = 0;
    }
    return Object.assign(r, {
        state: () => r.ls.getProcessingState(),
        button: () => { const { pause, step } = queueButtons({ loopMode: true, state: r.state(), length: r.ls.getActionQueue().length, index: r.ls.currentActionIndex, pool: 'mana' }); return `${pause.text}${pause.disabled ? ' grey' : ''}, ${step.text}${step.disabled ? ' grey' : ''}`; },
        pays: () => r.log.filter((l) => l.startsWith('PAY')).length,
        /** Until `n` steps are paid. */
        steps: async (n) => { for (let t = 0; t < 20000 && r.pays() < n; t += 20) await r.run(20); expect(r.pays()).toBe(n); },
        /** Pause, and until the player stands. */
        pause: async () => { r.ls.setPaused(true); for (let t = 0; t < 3000 && r.state() !== 'paused'; t += 20) await r.run(20); expect(r.state()).toBe('paused'); },
        resume: () => r.ls.setPaused(false),
        still: async (ms = 3000) => { const at = [r.where(), r.pays()]; await r.run(ms); expect([r.where(), r.pays()]).toEqual(at); },
    });
}

describe.each(EACH)('%s view, %s', (view, kind) => {
    it('stands after the step, goes on from there, and pays what a run without a pause pays', async () => {
        const free = await playing(view, kind);
        await free.run(20000);
        const want = free.outcome();
        expect(want.end[0]).toBe('D');
        free.close();
        _testOnly_clearAll();
        const r = await playing(view, kind);
        for (const n of [2, 4]) {
            await r.steps(n);
            expect(r.button()).toBe('Pause, Step grey');
            await r.pause();
            expect(r.button()).toBe('Resume, Step');
            expect(r.pays()).toBeLessThanOrEqual(n + 1);
            await r.still();
            r.resume();
            expect(r.state()).toBe('running');
        }
        await r.run(20000);
        expect(r.outcome()).toEqual(want);
    });
    it('in the second room it goes on there, not at the start of the loop', async () => {
        const r = await playing(view, kind);
        for (let t = 0; t < 20000 && r.gs.getCurrentRegion() !== 'B'; t += 20) await r.run(20);
        await r.steps(r.pays() + 2);
        await r.pause();
        expect(r.where()[0]).toBe('B');
        r.resume();
        await r.run(9000);
        expect([r.gs.getCurrentRegion(), r.log.filter((l) => /reset|NEW/.test(l))]).toEqual(['D', []]);
    });
    it('held: keys, Reset Player, the bar and the Bot move nobody', async () => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        const at = [r.where(), r.pays()], c = r.p.getPlaybackController();
        for (const k of 'ESN') await r.key(k);
        r.p._onResetPlayerClick();
        r.p._playByHand('play');
        r.p._playByHand('step');
        c.play(); c.step(); c.instant(); c.stop();
        c.walkTo({ kind: 'tile', x: 6, y: 3 });
        await r.run(2000);
        expect([r.where(), r.pays()]).toEqual(at);
        r.resume();
        await r.run(20000);
        expect(r.gs.getCurrentRegion()).toBe('D');
    });
    it.each([
        ['Clear Queue', (r) => { r.ls.isPaused = false; r.ls.clearQueue(); }],
        ['Restart', (r) => r.ls.restartFromStart({ autoStart: false })],
        ['Loop mode off', (r) => r.gs.setLoopModeActive(false)],
        ['new rules', (r) => r.ls.resetForNewRules()],
        ['another queue', (r) => r.gs.setPath([{ type: 'regionMove', sourceRegion: 'A', destinationRegion: 'C', exitUsed: 'A -> C', instanceNumber: 1 }])],
    ])('%s ends what is held', async (_what, end) => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        end(r);
        await r.run(3000);
        expect([r.ls._hold, r.p._heldByLoops(), r.p._loopsDrivenAction, r.p._replayDriver, r.state() === 'pausing', r.errors]).toEqual([null, false, null, null, false, []]);
        await r.still();
    });
    it.each([
        ['into the room the queue wants', (r) => r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: null })],
        ['into another room', (r) => r.move({ sourceRegion: 'A', targetRegion: 'C', exitName: null })],
        ['nowhere, but its way out is taken off the queue', (r) => r.gs.removeMoveAt(r.ls.getActionQueue()[0].pathIndex)],
    ])('something else takes the player %s: nothing is held, and the queue stays paused', async (_what, leave) => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        leave(r);
        await r.run(3000);
        expect([r.ls._hold, r.p._heldByLoops(), r.p._loopsDrivenAction, r.p._replayDriver, r.state()]).toEqual([null, false, null, null, 'paused']);
        await r.still();
    });
    it('Step goes on from there', async () => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        r.ls.step();
        await r.run(9000);
        expect([r.gs.getCurrentRegion(), r.state()]).toEqual(['B', 'paused']);
        await r.still();
        r.ls.step();
        await r.run(9000);
        expect([r.gs.getCurrentRegion(), r.state()]).toEqual(['D', kind === 'bot' ? 'completed' : 'idle']); // at the end as ever
    });
});

describe.each(EACH)('%s view, %s, held:', (view, kind) => {
    it('Runtime is changed: the next room has it, and the queue plays to its end', async () => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        r.view = view === 'js' ? 'nes' : 'js';
        await r.still();
        expect(!!r.p._nesView).toBe(view === 'nes');
        r.resume();
        await r.run(25000);
        expect([r.gs.getCurrentRegion(), !!r.p._nesView]).toEqual(['D', view === 'js']);
    });
    it('the room is loaded again, as "Edit in Maze Lab" does: the walk begins anew at Resume, and after a recording the room is the player\'s', async () => {
        const r = await playing(view, kind);
        await r.steps(2);
        await r.pause();
        r.p.applyLoadedRegion({ region_id: 'A', world: structuredClone(r.p.world), arrivedFrom: null });
        await r.run(3000);
        expect([r.p._heldByLoops(), r.state()]).toEqual([false, 'paused']);
        r.resume();
        await r.run(20000);
        expect(kind === 'bot' ? r.gs.getCurrentRegion() : r.ls.handPlay()).toBe(kind === 'bot' ? 'D' : 'manual');
    });
    it('the last mana goes with the step under way: the queue stays paused, and Resume plays a new loop', async () => {
        const r = await playing(view, kind, TWO, 20); // a tile costs 7: the third is the last
        await r.steps(2);
        if (view === 'nes') for (let t = 0; t < 3000 && !(r.p._romReplay?.flight || r.p._visualizer._romWalk.flight); t += 4) await r.run(4);
        await r.pause();
        await r.run(1000); // the console follows into the new loop
        await r.still();
        expect([r.state(), r.gs.getCurrentRegion()]).toEqual(['paused', 'A']);
        const paid = r.pays();
        r.resume();
        await r.run(3000);
        expect(r.pays()).toBeGreaterThan(paid);
    });
});

describe('the Bot\'s walk', () => {
    it('js: a room with mana to pick up and two exits to one region: the same way out for the same mana as without a pause', async () => {
        const rules = structuredClone(plain), SECOND = 'A -> B, south'; // the NES view has no mana tiles
        const room = rules.preset_sidecars['1'].A.playable_payload;
        room.exits.push({ exit_id: SECOND, exitName: SECOND, targetRegion: 'B', x: 6, y: 4 });
        room.tiles[4 * 9 + 6] = 0;
        room.manaTiles = [{ x: 3, y: 2, amount: 5 }];
        rules.regions['1'].A.exits.push({ name: SECOND, connected_region: 'B' });
        const seen = [];
        for (const pausedAt of [null, 1, 2, 3, 4]) {
            const r = await playing('js', 'bot', [['A', 'B', SECOND], ['B', 'D']], 1000, rules);
            const took = [], cross = r.p._visualizer._onExitCross;
            r.p._visualizer._onExitCross = function (...args) { took.push(r.where()); return cross.apply(this, args); };
            if (pausedAt !== null) { await r.steps(pausedAt); await r.pause(); await r.still(); r.resume(); }
            await r.run(20000);
            seen.push([took, r.outcome()]);
            r.close();
        }
        expect([seen[0][0].length, seen[0][1].end[0], seen[0][1].errors]).toEqual([2, 'D', []]);
        for (const one of seen.slice(1)) expect(one).toEqual(seen[0]);
    });
    it.each(VIEWS)('%s: it waits for the server on Instant, then Pause: the answer moves nobody, and Resume walks on', async (view) => {
        const r = await playing(view, 'bot');
        await r.steps(2);
        r.p._visualizer.waitForAp();
        r.p.getPlaybackController().instant();
        expect(r.p._visualizer._waiting.instant).toBe(true);
        await r.pause();
        const at = [r.where(), r.pays()]; // before the answer: an Instant would jump within it
        r.p._visualizer.onApSnapshot();
        await r.run(3000);
        expect([r.where(), r.pays()]).toEqual(at);
        expect(r.state()).toBe('paused');
        r.resume();
        await r.run(20000);
        expect(r.gs.getCurrentRegion()).toBe('D');
    });
    it.each(EACH)('%s, %s: held, a target of the Playback Bot is refused by its true cause', async (view, kind) => {
        const r = await playing(view, kind), failed = [];
        const hear = (d) => failed.push(d.reason);
        eventBus.subscribe('playback:walkFailed', hear, 'test');
        await r.steps(2);
        await r.pause();
        const taken = r.p.getPlaybackController().walkTo({ kind: 'exit', name: 'A -> C' });
        await r.still();
        eventBus.unsubscribe('playback:walkFailed', hear, 'test');
        expect([taken, failed]).toEqual([true, ['the queue is paused']]);
        r.resume();
        await r.run(20000);
        expect(r.gs.getCurrentRegion()).toBe('D');
    });
    it.each(VIEWS)('%s: held, an exit is refused as in any pause', async (view) => {
        const r = await playing(view, 'bot');
        const ask = () => r.ls.evaluateActionGate({ kind: 'move', regionName: 'A', data: { sourceRegion: 'A', targetRegion: 'C', exitName: 'A -> C' } });
        await r.steps(2);
        await r.pause();
        expect(ask()).toMatchObject({ allowed: false, reason: 'paused' });
    });
    it.each(VIEWS)('%s: held on its way to a check that another player gives meanwhile: as without a pause', async (view) => {
        const logs = [];
        for (const held of [false, true]) {
            const r = await playing(view, 'bot', [{ check: 'Spot in A', in: 'A' }, ...TWO]);
            await r.steps(1);
            if (held) await r.pause();
            r.snap.checkedLocations.push('Spot in A');
            eventBus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(r.snap) }, 'test');
            if (held) { await r.still(); r.resume(); }
            await r.run(20000);
            expect(r.gs.getCurrentRegion()).toBe('D');
            logs.push(r.log);
            r.close();
        }
        expect(logs[1]).toEqual(logs[0]);
    });
    it.each(VIEWS)('%s: the block is on Manual at Resume: the walk is over, and the room is the player\'s', async (view) => {
        const r = await playing(view, 'bot');
        await r.steps(2);
        await r.pause();
        r.ls.setBlockMode('A', 1, 'manual');
        r.resume();
        await r.run(3000);
        expect([r.p._loopsDrivenAction, r.ls.handPlay(), r.gs.getCurrentRegion()]).toEqual([null, 'manual', 'A']);
        const at = r.where();
        await r.key('E');
        expect(r.where()).not.toBe(at);
    });
    it.each(VIEWS)('%s: the entry it walks for is taken out: the walk is over, and Resume goes on with the next', async (view) => {
        const r = await playing(view, 'bot', [{ check: 'Spot in A', in: 'A' }, ...TWO]);
        await r.steps(1);
        await r.pause();
        const { pathIndex } = r.ls.getActionQueue()[0];
        r.gs.removePathEntry(pathIndex);
        expect([r.p._loopsDrivenAction, r.ls._hold, r.state()]).toEqual([null, null, 'paused']);
        await r.still();
        r.resume();
        await r.run(20000);
        expect([r.gs.getCurrentRegion(), r.log.filter((l) => l.startsWith('CHECK'))]).toEqual(['D', []]);
    });
    it.each(VIEWS)('%s: Stop of the maze first, then Pause: it stands at once, and Resume walks on', async (view) => {
        const r = await playing(view, 'bot');
        await r.steps(2);
        r.p._stopWalk();
        await r.run(500);
        r.ls.setPaused(true);
        expect(r.state()).toBe('paused');
        r.resume();
        await r.run(20000);
        expect(r.gs.getCurrentRegion()).toBe('D');
    });
});

describe('the NES view', () => {
    it.each(KINDS)('%s: "Pausing…" until the step has ended', async (kind) => {
        const r = await playing('nes', kind);
        await r.steps(2);
        const flight = () => (kind === 'bot' ? r.p._visualizer._romWalk.flight : r.p._romReplay?.flight);
        for (let t = 0; t < 3000 && !flight(); t += 4) await r.run(4);
        expect(!!flight()).toBe(true);
        r.ls.setPaused(true);
        expect(r.button()).toBe('Pausing… grey, Step grey');
        for (let t = 0; t < 3000 && r.state() !== 'paused'; t += 4) await r.run(4);
        expect([r.button(), !!flight()]).toEqual(['Resume, Step', false]);
        await r.still();
        expect(!!(kind === 'bot' ? r.p._visualizer._romWalk : r.p._romReplay).drive).toBe(true); // the pad stays the walk's
    });
    it.each(KINDS)('%s: the console is on Pause in the middle of the step: it runs until the step has ended', async (kind) => {
        const r = await playing('nes', kind);
        await r.steps(2);
        for (let t = 0; t < 3000 && !(r.p._romReplay?.flight || r.p._visualizer._romWalk.flight); t += 4) await r.run(4);
        r.p._nesView.stop();
        await r.pause();
        await r.still();
    });
    it.each([['Reset', (n) => n.reset()], ['Load state', (n) => n.loadState()]])('%s while a recording is held: it says so at Resume, and the room is the player\'s', async (_what, press) => {
        const r = await playing('nes', 'playback');
        await r.steps(1);
        r.p._nesView.saveState();
        await r.steps(2);
        await r.pause();
        press(r.p._nesView);
        await r.run(500);
        expect(r.state()).toBe('paused');
        r.resume();
        await r.run(3000);
        expect([r.p._replayDriver, r.ls.handPlay(), r.p.message.includes('you pressed Reset or Load state')]).toEqual([null, 'manual', true]);
    });
});
