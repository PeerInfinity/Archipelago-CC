/**
 * Loop mode off with a queue that isn't done (⚖ the maintainer 2026-12-30, b870473e): the queue and its walk stop, and the path ends
 * where the player is. The real Loops queue, gameState and maze panel, in both views.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { closeRigs, cross, makeRig, plain } from './loopModeRig.testkit.js';
import { getSavedQueues, _testOnly_clearAll as clearSaved } from '../loops/savedQueueStore.js';
import { crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';

const VIEWS = ['js', 'nes'];
const exitsOf = (rules) => (name) => rules.regions['1'][name].exits;
const moves = (r) => r.gs.getPath().filter((e) => e.type === 'regionMove');
const way = (r) => moves(r).map((e) => `${e.sourceRegion}>${e.destinationRegion}`).join(' ');
/** Every step is an exit of the region before it, and the player is in the last one. */
function valid(r, rules = plain, start = 'A') {
    let at = start;
    for (const e of moves(r)) {
        expect(e.sourceRegion).toBe(at);
        expect(exitsOf(rules)(at).some((x) => x.name === e.exitUsed && x.connected_region === e.destinationRegion)).toBe(true);
        at = e.destinationRegion;
    }
    expect([r.gs.getCurrentRegion(), r.p.currentRegionId]).toEqual([at, at]);
}
const until = async (r, done) => { for (let i = 0; i < 400 && !done(); i++) await r.run(50); expect(done()).toBe(true); };
const QUEUE = [['A', 'B'], ['B', 'D'], ['D', 'B'], ['B', 'D']];
const visits = (path) => { const n = {}; return path.map((e) => ({ type: 'regionMove', sourceRegion: e[0], destinationRegion: e[1], exitUsed: `${e[0]} -> ${e[1]}`, instanceNumber: (n[e[1]] = (n[e[1]] ?? 0) + 1) })); };

afterEach(() => closeRigs());

describe.each(VIEWS)('%s: Loop mode off', (view) => {
    async function running(path = QUEUE, mode = 'bot', rules = plain) {
        const r = await makeRig(rules, { view });
        await r.enter('A');
        r.queue(path, mode);
        return r;
    }

    it('in the middle of a walk: the walk ends there, and the path with it', async () => {
        const r = await running();
        await until(r, () => r.gs.getCurrentRegion() === 'B' && r.where() !== 'B 1,2');
        r.gs.setLoopModeActive(false);
        await r.run(300);
        const at = r.where();
        expect(way(r)).toBe('A>B');
        valid(r);
        await r.run(8000);
        expect([r.where(), way(r), r.errors]).toEqual([at, 'A>B', []]);
        expect(r.ls.leftBehind()).toEqual(3);
        await r.key('W');
        expect(r.where()).not.toBe(at); // the keys are the player's
    });

    it('with "restart the queue" ticked: no new loop begins after the switch', async () => {
        const r = await running();
        r.ls.autoRestartQueue = true;
        await until(r, () => r.gs.getCurrentRegion() === 'B');
        const loops = r.gs.loopResetCount;
        r.gs.setLoopModeActive(false);
        expect([r.ls.isProcessing, r.ls.getProcessingState()]).toEqual([false, 'idle']);
        await r.run(8000);
        expect([r.gs.loopResetCount, r.gs.getCurrentRegion(), way(r)]).toEqual([loops, 'B', 'A>B']);
    });

    it('checks in the room the player is in: a done one stays, one that wasn\'t done goes', async () => {
        const SPOT = { check: 'Spot in A', in: 'A' };
        const what = (r) => r.gs.getPath().map((e) => e.locationName ?? `>${e.destinationRegion}`);
        const undone = await running([SPOT, ['A', 'B']], 'manual');
        await undone.run(300);
        undone.gs.setLoopModeActive(false);
        expect([what(undone), undone.ls.leftBehind()]).toEqual([[], 2]);
        undone.close();
        const done = await running([SPOT, ['A', 'B']]);
        await until(done, () => done.ls.getActionQueue()[0]?.completed);
        expect(done.gs.getCurrentRegion()).toBe('A');
        done.gs.setQueueStartRule({ start: () => 'A', end: () => null, done: (i) => done.ls.isEntryDone(i) }); // as `loops/index.js` does
        done.gs.setLoopModeActive(false);
        expect([what(done), done.ls.leftBehind()]).toEqual([['Spot in A'], 1]);
    });

    it('a region twice in the queue: cut at the visit that is played', async () => {
        const r = await running();
        r.ls.stopProcessing();
        r.gs.setPath(visits(QUEUE));
        for (const n of [1, 2]) for (const b of ['B', 'D']) r.ls.setBlockMode(b, n, 'bot');
        r.ls.startProcessing();
        await until(r, () => r.log.filter((l) => l.startsWith('MOVE')).length === 3);
        r.gs.setLoopModeActive(false);
        await r.run(3000);
        expect(way(r)).toBe('A>B B>D D>B');
        valid(r);
    });

    it('nothing done yet: the path is empty, and an entry that is gone counts', async () => {
        const r = await running([['A', 'B']], 'manual');
        await r.run(300);
        r.gs.setLoopModeActive(false);
        expect([way(r), r.ls.leftBehind(), r.ls.getProcessingState()]).toEqual(['', 1, 'idle']);
        valid(r);
    });

    it('the queue is done: nothing changes', async () => {
        const r = await running([['A', 'B'], ['B', 'D']]);
        await until(r, () => r.ls.getProcessingState() === 'completed');
        const before = r.gs.getPath();
        r.gs.setLoopModeActive(false);
        expect(r.gs.getPath()).toEqual(before);
        expect(r.ls.leftBehind()).toEqual(0);
        valid(r);
    });

    it('left by another exit than the queue\'s, then on by hand: the path is the way really made', async () => {
        const r = await running([['A', 'B'], ['B', 'D']], 'manual');
        await r.run(300);
        r.move({ sourceRegion: 'A', targetRegion: 'C', exitName: 'A -> C' });
        await r.run(500);
        r.gs.setLoopModeActive(false);
        expect(way(r)).toBe('A>C');
        valid(r);
        r.move({ sourceRegion: 'C', targetRegion: 'A', exitName: 'C -> A' });
        await r.run(500);
        valid(r);
    });

    it('a new loop has begun: only what was walked since then counts', async () => {
        const r = await running();
        await until(r, () => r.gs.getCurrentRegion() === 'D');
        r.ls.restartFromStart({ autoStart: false });
        await r.run(500);
        r.gs.setLoopModeActive(false);
        expect(way(r)).toBe('');
        valid(r);
    });

    it('switched on after walking and never started: the way walked stays, what was queued behind it goes', async () => {
        const r = await makeRig(plain, { view });
        await r.enter('A');
        r.gs.setLoopModeActive(false); // the rig begins with it on
        r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
        await r.run(1500);
        expect(way(r)).toBe('A>B');
        r.gs.setLoopModeActive(true);
        r.gs.updatePath('D', 'B -> D', 'B');
        r.gs.setLoopModeActive(false);
        expect(way(r)).toBe('A>B');
        valid(r);
    });

    it('a visit that is being recorded is saved as with Loop mode on, and no queue goes on', async () => {
        const saved = [];
        for (const off of [null, 'A', 'B']) { // never, in the first room, in the second
            clearSaved();
            const r = await makeRig(plain, { view });
            r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'kept' };
            await r.enter('A');
            r.queue([['A', 'B'], ['B', 'D']], 'record');
            await r.run(500);
            const walk = async (n) => { for (let i = 0; i < n; i++) await r.key('E'); await r.run(700); };
            const out = async (room) => {
                await walk(2);
                if (off === room) r.gs.setLoopModeActive(false);
                for (let i = 0; i < 12 && r.gs.getCurrentRegion() === room; i++) await walk(1);
            };
            await out('A'); await out('B');
            if (off) { valid(r); expect([way(r), r.ls.getProcessingState(), r.ls._manualActionEntered]).toEqual(['A>B B>D', 'idle', false]); }
            saved.push(['A', 'B'].map((n) => getSavedQueues(r.ls._rulesHash(), n, 'maze').map((q) => [q.arrivalExitId, q.leftBy, q.actions, q.annotations])));
            expect(r.errors).toEqual([]);
            r.close();
        }
        const [never, inA, inB] = saved;
        expect(never.map((q) => q.length)).toEqual([1, 1]);
        expect(inA).toEqual([never[0], []]); // the next room is not recorded: no queue plays there
        expect(inB).toEqual(never);
    }, 60000);

    it('a recording that is kept ends without being saved when the player is put elsewhere', async () => {
        const r = await running([['A', 'B'], ['B', 'D']], 'record');
        await r.run(300);
        r.gs.setLoopModeActive(false);
        r.move({ sourceRegion: 'A', targetRegion: 'D', exitName: null, fromReset: true, updatePath: false });
        expect([r.ls._recordingBlock, r.ls._keptTag]).toEqual([null, null]);
    });

    it('a world is loaded: no line, and the path is the new world\'s', async () => {
        const r = await running();
        await until(r, () => r.gs.getCurrentRegion() === 'B');
        r.gs.reset(); // as `stateManager:rulesLoaded` does, before Loops hears of it
        r.ls.resetForNewRules();
        r.gs.setLoopModeActive(false);
        expect([r.gs.getPath(), r.ls.leftBehind()]).toEqual([[], 0]);
    });

    it('a world is loaded after the switch: the old world\'s line goes', async () => {
        const r = await running();
        r.gs.setLoopModeActive(false);
        expect(r.ls.leftBehind()).toBeGreaterThan(0);
        r.gs.reset();
        r.ls.resetForNewRules();
        expect(r.ls.leftBehind()).toBe(0);
    });
});

it('parts of one level: a step between them is in the path, whether the queue names it or not', async () => {
    const rules = crossGateRules();
    const r = await makeRig(cross, { view: 'js' });
    await r.enter('A');
    r.queue([['B', 'Out']], 'manual'); // a queue without the move from part to part
    await r.run(300);
    r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
    r.move({ sourceRegion: 'B', targetRegion: 'Out', exitName: 'B -> Out' });
    await r.run(500);
    r.gs.setLoopModeActive(false);
    expect(way(r)).toBe('A>B B>Out');
    valid(r, rules);
});
