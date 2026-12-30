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

    it('Reset in Loop mode makes no move, so no step without an exit is in the path after the switch', async () => {
        const r = await running([['A', 'B'], ['B', 'D']], 'manual');
        await r.run(300);
        r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
        await r.run(1500);
        const told = r.log.filter((l) => l.startsWith('MOVE')).length;
        if (view === 'nes') r.p._nesView.reset(); else r.p._onResetPlayerClick();
        await r.run(1500);
        expect(r.log.filter((l) => l.startsWith('MOVE')).length).toBe(told);
        r.gs.setLoopModeActive(false);
        expect(way(r)).toBe('A>B');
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
        for (const [walk, next] of [[['A', 'B'], 'D'], [['A', 'B', 'D'], 'B']]) {
            const r = await makeRig(plain, { view });
            await r.enter('A');
            r.gs.setLoopModeActive(false); // the rig begins with it on
            const steps = walk.slice(1).map((to, i) => [walk[i], to]);
            for (const [from, to] of steps) { r.move({ sourceRegion: from, targetRegion: to, exitName: `${from} -> ${to}` }); await r.run(1500); }
            const walked = steps.map((x) => x.join('>')).join(' ');
            expect(way(r)).toBe(walked);
            r.gs.setLoopModeActive(true);
            r.gs.updatePath(next, `${walk.at(-1)} -> ${next}`, walk.at(-1));
            r.gs.setLoopModeActive(false);
            expect(way(r)).toBe(walked);
            valid(r);
            r.close();
        }
    });

    it('the queue has stopped by the time the path is cut, and what went is counted after the cut, though it was asked before', async () => {
        const r = await running();
        await until(r, () => r.gs.getCurrentRegion() === 'B');
        expect(r.ls.isProcessing).toBe(true);
        const seen = [];
        const cut = r.gs._cutToPlayer.bind(r.gs);
        r.gs._cutToPlayer = () => { seen.push(r.ls.isProcessing, r.ls.leftBehind()); cut(); }; // the panel may be drawn right here
        r.gs.setLoopModeActive(false);
        expect([seen, r.ls.leftBehind()]).toEqual([[false, 0], 3]);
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

    it('Loop mode on again in the room that is still recorded: the queue goes on when the player leaves, by hand, by the queue, or not at a new loop', async () => {
        const seen = {};
        for (const [how, mode, kept] of [['by hand', 'manual', false], ['by hand', 'manual', true], ['by the queue', 'bot', false], ['by the queue', 'bot', true], ['new loop', 'manual', true]]) {
            clearSaved();
            const r = await makeRig(plain, { view });
            r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'again' };
            await r.enter('A');
            if (kept) { // the control has no recording and no switch
                r.queue([['A', 'B'], ['B', 'D']], 'record');
                await r.run(500);
                await r.key('E');
                r.gs.setLoopModeActive(false);
                expect(r.ls._keptTag).not.toBeNull();
            }
            r.queue([['A', 'B'], ['B', 'D']], mode); // on again, and Start
            await r.run(300);
            if (how === 'new loop') {
                r.ls.restartFromStart({ autoStart: false });
                await r.run(500);
                seen[how] = [r.ls._recordingBlock, r.ls._keptTag, getSavedQueues(r.ls._rulesHash(), 'A', 'maze').length, r.gs.getCurrentRegion()];
            } else {
                if (how === 'by hand') r.move({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
                await until(r, () => r.gs.getCurrentRegion() !== 'A');
                await r.run(300);
                expect([r.ls._keptTag, r.ls.getActionQueue()[0].completed, r.ls.currentActionIndex, r.ls.getBlockMode('A', 1)]).toEqual([null, true, 1, mode]);
                if (mode === 'bot') await until(r, () => r.gs.getCurrentRegion() === 'D');
                else { r.move({ sourceRegion: 'B', targetRegion: 'D', exitName: 'B -> D' }); await r.run(500); }
                await r.run(500);
                const end = [r.ls.getProcessingState(), r.gs.getCurrentRegion(), r.ls.getActionQueue().map((a) => a.completed), way(r)];
                if (kept) expect(end).toEqual(seen[how]); else seen[how] = end;
                expect(end.slice(1)).toEqual(['D', [true, true], 'A>B B>D']);
            }
            expect(r.errors).toEqual([]);
            r.close();
        }
        expect(seen['new loop']).toEqual([null, null, 0, 'A']);
    }, 60000);

    it('a recording that is kept is saved under the door the player came in by, also when the path no longer has the visit', async () => {
        const saved = [];
        for (const other of [false, true]) {
            clearSaved();
            const r = await makeRig(plain, { view });
            r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'door' };
            await r.enter('A');
            r.queue([['A', 'B'], ['B', 'D']], 'record');
            await r.run(500);
            const out = async (room) => { for (let i = 0; i < 14 && r.gs.getCurrentRegion() === room; i++) { await r.key('E'); await r.run(700); } };
            await out('A');
            await r.key('E');
            expect(r.gs.getCurrentRegion()).toBe('B');
            r.gs.setLoopModeActive(false);
            if (other) r.gs.setPath(visits([['A', 'C']]));
            expect(r.ls.taggedBlocks().some((v) => v.name === 'B')).toBe(!other);
            await out('B');
            expect(r.gs.getCurrentRegion()).toBe('D');
            saved.push(getSavedQueues(r.ls._rulesHash(), 'B', 'maze').map((q) => [q.arrivalExitId, q.ordinal, q.leftBy, q.actions]));
            expect(r.errors).toEqual([]);
            r.close();
        }
        expect(saved[0].length).toBe(1);
        expect(saved[1]).toEqual(saved[0]);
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
