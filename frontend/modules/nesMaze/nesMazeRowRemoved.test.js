/**
 * The ✕ of the Loops row that the NES view walks, while a press is under way: the ROM may still make that step. The console and the app
 * agree on it then, whatever it leads to: a plain cell, a check, the line between two parts of a level, an exit; and nothing walks on.
 * `mazeRoom/mazeRowAcrossLevel.test.js` has the ✕ between two steps, in both views.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSavedQueues, _testOnly_clearAll as clearSaved } from '../loops/savedQueueStore.js';
import { crossGateRules } from '../mazeRoom/crossGateWorld.testkit.js';
import { closeRigs, makeRig, rooms, withMana } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); clearSaved(); vi.restoreAllMocks(); });

const plain = withMana(rooms()), onExit = withMana(rooms({ onExit: true })), level = crossGateRules();
Object.assign(level.preset_sidecars['1'].A.playable_payload, { manaEnabled: true, longestShortestPath: 10 });
const IN_A = { check: 'Spot in A', in: 'A' };
const steps = (R) => R.p._visualizer._log.filter((l) => l.type === 'step').length;
const pays = (R) => R.log.filter((l) => l.startsWith('PAY')).length;

/** The queue `path`, and the ✕ of its first row `late` ms into press number `n`; null when that press is over by then. */
async function cut(rules, path, n, late, { view = 'nes', fog = false } = {}) {
    const R = await makeRig(rules, { view });
    for (const f of ['removeMoveAt', 'removePathEntry']) R.ls.gameState[f] = (...a) => R.gs[f](...a); // the app's gameState has them
    if (fog) R.p.fogEnabled = true;
    await R.enter('A');
    R.queue(path, 'bot');
    const flight = () => view === 'js' || !!R.p._visualizer._romWalk.flight;
    for (let t = 0; t < 4000 && !(flight() && steps(R) === n - 1); t++) await R.run(1);
    await R.run(late);
    if (!flight()) { R.close(); return null; }
    const paid = pays(R) >= n;
    R.ls.removeEntry(0);
    await R.run(2000);
    return Object.assign(R, { paidBefore: paid });
}
/** The console, the panel and the game state have the player at one place, and nothing walks. */
function stands(R) {
    const { x, y } = R.p.state.player_pos;
    expect([R.where(), R.gs.getCurrentRegion(), !!R.p._loopsDrivenAction, R.p._visualizer.isWalking(), !!R.session()?.drive?.pressing, R.ls.getProcessingState() === 'running', R.errors])
        .toEqual([`${R.p.currentRegionId} ${x},${y}`, R.p.currentRegionId, false, false, false, false, []]);
}

describe('the ✕ in the middle of a press', () => {
    it.each([0, 4, 8, 12])('onto a plain cell, %i ms into it: that step is made, and it is the last', async (late) => {
        for (const n of [1, 2, 3]) {
            const R = await cut(plain, [['A', 'B']], n, late);
            if (!R) continue;
            stands(R);
            expect([R.where(), steps(R), R.p._visitRecording.rom.length, R.p._visitRecording.incomplete === true]).toEqual([`A ${n + 1},2`, n, n, false]);
            R.close();
        }
    }, 60000);

    it.each([0, 4, 8, 12])('onto a check, %i ms into it: it is given in both', async (late) => {
        const R = await cut(plain, [IN_A], 3, late);
        if (!R) return;
        stands(R);
        expect([R.where(), R.snap.checkedLocations, steps(R)]).toEqual(['A 3,1', ['Spot in A'], 3]);
    }, 60000);

    it.each([
        ['an exit', plain, ['A', 'B'], 7, []], ['an exit with a check on it', onExit, ['A', 'B'], 7, ['Spot in A']], ['an exit in the other part of the level', level, ['B', 'Out'], 7, []],
        ['a check over the line', level, { check: 'Spot in B', in: 'B' }, 6, ['Spot in B']],
    ])('onto %s: made whole and paid, or not at all', async (_name, rules, row, n, checks) => {
        const seen = new Set();
        for (let late = 0; late < 40; late += 4) {
            const R = await cut(rules, [row], n, late);
            if (!R) break;
            stands(R);
            expect([pays(R), R.snap.checkedLocations, R.log.some((l) => l.startsWith('MOVE'))]).toEqual(R.paidBefore ? [n, checks, true] : [n - 1, [], false]);
            seen.add(R.paidBefore);
            R.close();
        }
        expect(seen.has(false)).toBe(true);
    }, 60000);
});

describe.each(['js', 'nes'])('%s view', (view) => {
    const entry = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: `${from} -> ${to}`, instanceNumber: 1 });

    /** The queue A > B (> D), recorded by hand and played back; two steps of the recording are made. */
    async function replaying(path) {
        const R = await makeRig(plain, { view: 'js' });
        for (const f of ['removeMoveAt', 'removePathEntry']) R.ls.gameState[f] = (...a) => R.gs[f](...a);
        R.ls._cachedRulesData = R.p._cachedRulesData = { regions: { 1: {} }, seed: 'removed' };
        await R.enter('A');
        R.queue([['A', 'B'], ['B', 'D']], 'record');
        await R.run(400);
        for (const k of 'N E E S E E E E E E E E E E E E E E'.split(' ')) await R.key(k);
        await R.run(800);
        R.view = view;
        if (path === 1) R.ls.removeEntry(1);
        R.setMana(1e6);
        R.snap.checkedLocations.length = 0;
        R.ls.restartFromStart({ autoStart: true });
        R.log.length = 0;
        for (let t = 0; t < 20000 && pays(R) < 2; t += 20) await R.run(20);
        expect([R.gs.getCurrentRegion(), !!R.p._replayDriver]).toEqual(['A', true]);
        return R;
    }
    it.each([['the only row', 1], ['the last row of its block', 2]])('the ✕ of a recording that plays, %s: it ends there, and the room is the player\'s', async (_name, rows) => {
        const R = await replaying(rows);
        R.ls.removeEntry(0);
        await R.run(400);
        const at = [R.where(), pays(R)];
        await R.run(4000);
        expect([R.p.currentRegionId, R.gs.getCurrentRegion(), R.ls.getProcessingState(), R.errors]).toEqual(['A', 'A', 'idle', []]);
        expect([[R.where(), pays(R)], !!R.p._replayDriver, R.ls.handPlay(), R.gs.getPath().length, R.log.filter((l) => /MOVE|BANNER/.test(l))]).toEqual([at, false, 'manual', rows - 1, []]);
        await R.key('E');
        expect(R.where()).not.toBe(at[0]);
    }, 60000);

    it('after the ✕ of a recording the player walks out by hand: the same is kept of the visit as after Pause and the ✕', async () => {
        const seen = [];
        for (const pause of [false, true]) {
            const R = await replaying(2), kept = () => ['A', 'B'].map((r) => getSavedQueues(R.ls._rulesHash(), r, 'maze').map((q) => [q.arrivalExitId, q.leftBy, (q.actions ?? []).length]));
            const before = JSON.stringify(kept());
            if (pause) { R.ls.setPaused(true); await R.run(600); }
            R.ls.removeEntry(0);
            await R.run(600);
            if (pause) { R.ls.setPaused(false); await R.run(100); }
            for (const k of 'E E S E E E E E E'.split(' ')) if (R.gs.getCurrentRegion() === 'A') await R.key(k);
            await R.run(800);
            const v = R.p._endedVisit;
            seen.push([R.gs.getCurrentRegion(), kept(), JSON.stringify(kept()) === before, v?.incomplete === true, (v?.rom ?? []).map((e) => e.actionId), R.log.filter((l) => /REFUSED|BANNER|AGAIN/.test(l)), R.errors]);
            R.close();
            clearSaved();
        }
        expect(seen[0]).toEqual(seen[1]);
        expect([seen[0][0], seen[0][3], view === 'js' || seen[0][4].join('')]).toEqual(['B', false, view === 'js' || 'NEEESEEEE']); // each step once
    }, 60000);

    it('the only row again after its ✕, and Start: the player leaves', async () => {
        const R = await cut(plain, [['A', 'B']], 3, 0, { view });
        stands(R);
        R.gs.setPath([entry('A', 'B')]);
        R.ls.startProcessing();
        await R.run(6000);
        expect([R.gs.getCurrentRegion(), R.ls.getProcessingState(), R.errors]).toEqual(['B', 'completed', []]);
    }, 60000);

    it('another queue whose first row begins elsewhere: the old exit is not taken', async () => {
        const R = await makeRig(plain, { view });
        await R.enter('A');
        R.queue([['A', 'B']], 'bot');
        for (let t = 0; t < 4000 && steps(R) < 2; t += 20) await R.run(20);
        R.gs.setPath([entry('B', 'D')]);
        await R.run(400);
        const now = steps(R);
        await R.run(4000);
        expect([R.gs.getCurrentRegion(), steps(R), !!R.p._loopsDrivenAction, R.log.some((l) => l.startsWith('MOVE A>B')), R.errors]).toEqual(['A', now, false, false, []]);
    }, 60000);

    it('the path goes with its world while a row is walked: nobody is walked on, and Loops stands still', async () => {
        const R = await makeRig(plain, { view });
        await R.enter('A');
        R.queue([['A', 'B']], 'bot');
        for (let t = 0; t < 4000 && steps(R) < 2; t += 20) await R.run(20);
        R.gs.reset();
        expect(R.ls.getProcessingState()).toBe('idle');
        await R.run(400);
        const now = steps(R);
        await R.run(4000);
        stands(R);
        expect([R.gs.getCurrentRegion(), steps(R)]).toEqual(['A', now]);
    }, 60000);

    it('the steps of the walk stand once in the visit, and the player\'s own come behind them', async () => {
        const seen = [];
        for (const pause of [false, true]) {
            const R = await makeRig(plain, { view });
            for (const f of ['removeMoveAt', 'removePathEntry']) R.ls.gameState[f] = (...a) => R.gs[f](...a);
            await R.enter('A');
            R.queue([['A', 'B']], 'bot');
            for (let t = 0; t < 4000 && steps(R) < 2; t += 20) await R.run(20);
            if (pause) { R.ls.setPaused(true); await R.run(400); }
            R.ls.removeEntry(0);
            await R.run(400);
            if (pause) R.ls.setPaused(false);
            for (const k of ['E', 'E']) await R.key(k);
            const v = R.p._visitRecording, own = R.p._mazeQueue.snapshot();
            seen.push([R.where(), v.incomplete === true, (view === 'nes' ? v.rom : own.entries.slice(v.actionsAtStart, own.cursor)).map((e) => e.actionId)]);
            R.close();
        }
        expect(seen[0]).toEqual(seen[1]);
        expect(seen[0]).toEqual(['A 5,2', false, ['E', 'E', 'E', 'E']]);
    }, 60000);
});

it.each(['js', 'nes'])('%s view: the ✕ of an Explore under way ends its walk', async (view) => {
    const R = await cut(plain, [{ explore: 'A' }], 2, 0, { view, fog: true }), now = steps(R);
    stands(R);
    await R.run(3000);
    expect(steps(R)).toBe(now);
    expect(R.snap.checkedLocations).toEqual([]);
}, 60000);
