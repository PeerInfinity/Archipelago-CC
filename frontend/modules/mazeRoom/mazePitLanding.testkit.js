/**
 * The pit of Level 83 that lands on one of the nine pits of Level 84 (⚖ the maintainer 2026-12-30, 7118a745, 4db32134): the names, and the
 * rows for one view, `T.R` being the rig that the panels' dispatcher moves (`mazePitLandingJs.test.js` and `mazePitLandingNes.test.js`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { pressPause, pressStep, queueButtonsNow } from '../loops/queueButtons.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { closeRigs, makeRig, withMana } from '../nesMaze/loopModeRig.testkit.js';
import { TARGET_SOURCES } from '../playbackBot/playbackBotUI.js';
import { addToPath } from '../regionView/regionActions.js';
import { goThroughExit } from '../regions/goThroughExit.js';
import { PathFinder } from '../shared/pathfinder.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { allItems, botInMaze } from './botInMaze.testkit.js';
import { STATIC, WAREHOUSE } from './mazeWalkForecast.testkit.js';
import { PARTS, doorInto, everyone, regions, rules } from './playthroughMaze.testkit.js';

export const ABOVE = 'level_83', HOLE = 'level_84__r2c4', BELOW = 'level_85', NEXT = regions[BELOW].exits.find((e) => e.connected_region !== HOLE);
export const IN = `${ABOVE} -> ${HOLE}`, FALL = `${HOLE} -> ${BELOW} #2`;
export const PITS = PARTS.filter((r) => r.startsWith('level_84')).flatMap((r) => regions[r].exits.filter((e) => e.connected_region === BELOW).map((e) => ({ region: r, name: e.name })));
export const OTHERS = PITS.filter((p) => p.name !== FALL);
export const FELL = [`MOVE ${ABOVE}>${HOLE}`, `MOVE ${HOLE}>${BELOW}`], ON = `MOVE ${BELOW}>${NEXT.connected_region}`;
export const asMove = (p) => ({ sourceRegion: p.region, destinationRegion: BELOW, exitUsed: p.name });

const moves = (R) => R.log.filter((l) => /^(MOVE|BANNER|NEW)/.test(l));
const path = (R) => R.gs.getPath().filter((e) => e.type === 'regionMove').map((e) => e.exitUsed);
const rows = (R) => R.ls.getActionQueue().map((a) => a.completed === true);
const over = async (R) => { for (let t = 0; t < 40000 && R.ls.getProcessingState() === 'running'; t += 200) await R.run(200); await R.run(2000); };
/** Everybody (panel, walker, and in the NES view the console) stands where the pit under the landing leads. */
const landed = (R) => expect([R.gs.getCurrentRegion(), ...new Set(everyone(R))]).toEqual([BELOW, `${BELOW} 3,4`]);

export function rowsOfTheFall(view, T) {
    afterEach(() => { closeRigs(); _testOnly_clearAll(); vi.restoreAllMocks(); });
    async function at(region = ABOVE, given = rules) {
        const R = T.R = await makeRig(given, { view, start: region, held: allItems() });
        R.ls.stateManager.getStaticData = () => STATIC;
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
        Object.assign(R.ls, { _cachedRulesData: { ...given, seed: 'pit' } });
        Object.assign(R.p, { _cachedRulesData: given, _cachedRulesPlayer: '1' });
        await R.enter(region);
        return R;
    }
    /** From the start of Level 83 the pit is one step up. */
    const intoThePit = async (R) => { await R.key('N'); await R.run(2500); };
    const Q = (down) => [[ABOVE, HOLE], [down.region, BELOW, down.name], [BELOW, NEXT.connected_region, NEXT.name]];
    const queued = async (R, q, mode = 'bot') => { R.queue(q, mode); await R.run(400); };

    it('by hand: Level 84 gives no step, the path names the pit that was fallen through', async () => {
        const R = await at();
        await intoThePit(R);
        landed(R);
        expect([moves(R), path(R), R.errors]).toEqual([FELL, [IN, FALL], []]);
        await R.key('S');
        await R.run(500);
        expect([R.gs.getCurrentRegion(), R.where()]).toEqual([BELOW, `${BELOW} 3,5`]);
    }, 60000);

    it('a queue that names any of the pits plays through, falls by the same one, and pays nothing in Level 84', async () => {
        for (const p of PITS) {
            const R = await at(ABOVE, withMana(rules)), { paid } = await R.rowPrices(() => R.queue(Q(p), 'bot'));
            await over(R);
            expect([p.name, moves(R), rows(R), R.ls.getProcessingState(), R.errors]).toEqual([p.name, [...FELL, ON], [true, true, true], 'completed', []]);
            expect([paid[0] > 0, paid[1], paid[2] > 0]).toEqual([true, 0, true]);
            R.close();
        }
    }, 240000);

    it('a queue that ends with the move into Level 84 ends below; the next row of Level 85 goes on; an Explore there is done', async () => {
        for (const [q, way] of [[[[ABOVE, HOLE]], FELL], [[[ABOVE, HOLE], [BELOW, NEXT.connected_region, NEXT.name]], [...FELL, ON]],
            [[[ABOVE, HOLE], { explore: HOLE }, ...Q({ region: HOLE, name: FALL }).slice(1)], [...FELL, ON]]]) {
            const R = await at();
            await queued(R, q);
            await over(R);
            expect([moves(R), rows(R).every(Boolean), R.ls.getProcessingState(), R.errors]).toEqual([way, true, 'completed', []]);
            if (way === FELL) landed(R);
            R.close();
        }
    }, 120000);

    // the NES view has a Reset of its own, which starts the world over
    it.runIf(view === 'js')('Reset Player after the fall and a step: where the fall landed, not at the entrance, and no other fall', async () => {
        const R = await at();
        await intoThePit(R);
        await R.key('N');
        await R.run(1000);
        expect(everyone(R)).toContain(`${BELOW} 3,3`); // the view that is played has gone a step
        R.p._onResetPlayerClick();
        await R.run(4000);
        landed(R);
        expect(WAREHOUSE.get(BELOW).world.entrance).not.toEqual({ x: 3, y: 4 });
        expect([moves(R), path(R), R.errors]).toEqual([FELL, [IN, FALL], []]);
    }, 60000);

    it.runIf(view === 'js')('in Loop mode too: a Record block below starts over where the fall landed, and stays parked', async () => {
        const R = await at();
        await queued(R, Q({ region: HOLE, name: FALL }), 'record');
        await intoThePit(R);
        landed(R);
        await R.key('N');
        await R.run(1000);
        expect(everyone(R)).toContain(`${BELOW} 3,3`);
        const now = () => [rows(R), R.ls.currentActionIndex, R.ls._manualActionEntered, path(R), moves(R)], before = now();
        R.p._onResetPlayerClick();
        await R.run(4000);
        landed(R);
        expect([now(), R.p.getPlaybackController().visitCutWhy(), R.p._visitRecording.startPos, R.errors]).toEqual([before, null, { x: 3, y: 4 }, []]);
    }, 60000);

    it('one press of Step does the row into Level 84 and the one out of it; the next press, the next room', async () => {
        for (const last of [false, true]) {
            const R = await at(), q = Q({ region: HOLE, name: FALL }).slice(0, last ? 2 : 3);
            R.queue(q, 'bot');
            R.ls.setPaused(true);
            R.ls.step();
            await R.run(15000);
            landed(R);
            expect([moves(R), rows(R)]).toEqual([FELL, [true, true, false].slice(0, q.length)]);
            if (last) expect(R.ls.getProcessingState()).toBe('completed');
            else {
                expect(R.ls.getProcessingState()).toBe('paused');
                R.ls.step();
                await R.run(15000);
                expect([moves(R), rows(R), R.ls.getProcessingState()]).toEqual([[...FELL, ON], [true, true, true], 'completed']);
            }
            expect(R.errors).toEqual([]);
            R.close();
        }
    }, 120000);

    it.each([['Step', false], ['Step', true], ['Start', false], ['Start', true]])('the fall is the last row, %s, auto-restart %s: the queue ends as after any last row', async (how, auto) => {
        const R = await at(), buttons = () => { const b = queueButtonsNow(R.ls, true, 'mana'); return [R.ls.getProcessingState(), b.pause.text, b.step.text]; };
        R.ls.autoRestartQueue = auto;
        R.queue(Q({ region: HOLE, name: FALL }).slice(0, 2), 'bot');
        if (how === 'Step') { R.ls.setPaused(true); R.ls.step(); }
        for (let t = 0; t < 20000 && !(auto ? R.gs.loopResetCount > (how === 'Step' ? 0 : 2) : R.ls.getProcessingState() === 'completed'); t += 100) await R.run(100);
        if (how === 'Step') await R.run(3000);
        if (auto) { // a new loop: at once, or after a Step paused at its start
            expect([R.ls.getProcessingState(), R.errors]).toEqual([how === 'Step' ? 'paused' : 'running', []]);
            if (how === 'Step') expect([rows(R), R.gs.getCurrentRegion(), R.gs.loopResetCount]).toEqual([[false, false], ABOVE, 1]);
            return;
        }
        await R.run(2000);
        landed(R);
        expect([buttons(), rows(R)]).toEqual([['completed', 'Restart', 'Reset'], [true, true]]);
        pressStep(R.ls);
        await R.run(3000);
        expect([buttons(), rows(R), R.gs.getCurrentRegion(), R.gs.loopResetCount, R.errors]).toEqual([['paused', 'Resume', 'Step'], [false, false], ABOVE, 1, []]);
        pressPause(R.ls); // and from there it plays again
        await over(R);
        landed(R);
        expect(R.ls.getProcessingState()).toBe('completed');
        R.gs.setPath([...R.gs.getPath(), { type: 'regionMove', sourceRegion: BELOW, destinationRegion: NEXT.connected_region, exitUsed: NEXT.name, instanceNumber: 1 }]);
        pressStep(R.ls); // a row added at the end is the next
        await R.run(15000);
        expect([moves(R).at(-1), rows(R), R.gs.loopResetCount, R.errors]).toEqual([ON, [true, true, true], 1, []]);
    }, 120000);

    it('a walk or a block that is under way is not finished as the queue\'s next row', async () => {
        const R = await at(), fell = { oldRegion: HOLE, newRegion: BELOW, fell: true };
        for (const under of ['_manualActionEntered', '_botExecutedAction', '_delegatedAction']) {
            R.queue([[HOLE, BELOW, FALL], [BELOW, NEXT.connected_region, NEXT.name]], 'bot');
            Object.assign(R.ls, { isPaused: true, isProcessing: false, currentActionIndex: 0, currentAction: R.ls.getActionQueue()[0], [under]: true });
            expect([under, R.ls._fellOn(fell), rows(R)]).toEqual([under, false, [false, false]]);
            R.ls[under] = under === '_manualActionEntered' ? false : null;
            expect([under, R.ls._fellOn(fell), rows(R)]).toEqual([under, true, [true, false]]);
        }
    });

    it('a Step that ends in Level 85 before a row that starts elsewhere: off the queue there, as after any way out', async () => {
        const R = await at(), after = regions[NEXT.connected_region].exits.find((e) => e.connected_region !== BELOW);
        R.queue([...Q({ region: HOLE, name: FALL }).slice(0, 2), [NEXT.connected_region, after.connected_region, after.name]], 'bot');
        R.ls.setPaused(true);
        R.ls.step();
        await R.run(15000);
        landed(R);
        expect([rows(R), R.ls._offQueue?.region, R.ls._offQueue?.after, R.errors]).toEqual([[true, true, false], BELOW, 1, []]);
    }, 60000);

    it('the mana that is out on the step into the pit begins a new loop and no fall; with one more there is the fall', async () => {
        const mana = withMana(rules), way = [[ABOVE, HOLE]];
        const P = await at(ABOVE, mana), { paid: [need] } = await P.rowPrices(() => P.queue(way, 'bot'));
        P.close();
        for (const more of [0, 1]) {
            const R = await at(ABOVE, mana);
            R.queue(way, 'bot', { mana: need + more });
            for (let t = 0; t < 20000 && R.gs.loopResetCount === 0 && R.ls.getProcessingState() === 'running'; t += 50) await R.run(50);
            await R.run(200);
            expect([R.gs.loopResetCount > 0, moves(R).includes(FELL[1])]).toEqual([more === 0, more === 1]);
            R.close();
        }
    }, 120000);

    it('a first move that is refused: no fall; a fall that is refused: the player stays in Level 84', async () => {
        for (const [refused, there, gone] of [[HOLE, ABOVE, []], [BELOW, HOLE, FELL.slice(0, 1)]]) {
            const R = await at();
            R.refuse = (d) => d.targetRegion === refused;
            await intoThePit(R);
            expect([R.gs.getCurrentRegion(), moves(R).filter((m) => !m.endsWith(' REFUSED')), R.errors]).toEqual([there, gone, []]);
            R.close();
        }
    }, 60000);

    it('a recording of the way into the pit plays back; Level 84 itself has none', async () => {
        const R = await at(), recorded = (b) => R.ls._lookupBoundRecording(b, 1)?.departureExitId ?? null;
        await queued(R, Q({ region: HOLE, name: FALL }), 'record');
        await intoThePit(R);
        expect([moves(R), recorded(ABOVE), recorded('level_84')]).toEqual([FELL, IN, null]);
        for (const [block, mode] of [[ABOVE, 'playback'], ['level_84', 'playback'], [BELOW, 'bot']]) R.ls.setBlockMode(block, 1, mode);
        R.log.length = 0;
        R.setMana(1e6);
        R.ls.restartFromStart({ autoStart: true });
        await R.run(1000);
        await over(R);
        expect([moves(R).slice(-3), rows(R), R.errors]).toEqual([[...FELL, ON], [true, true, true], []]);
    }, 60000);

    describe('a click with Loop mode off', () => {
        async function clicked(click) {
            const R = await at();
            vi.spyOn(stateManager, 'getLatestStateSnapshot').mockImplementation(() => ({ ...R.snap, regionReachability: Object.fromEntries(Object.keys(regions).map((r) => [r, 'reachable'])) }));
            stateManager.getEffectiveBidirectionalSetting = () => ({ assumeBidirectional: false });
            R.gs.setLoopModeActive(false);
            const said = click({ gameState: R.gs, stateManager, dispatcher: { publish: (_e, d) => R.move(d) }, pathFinder: new PathFinder(stateManager) });
            await R.run(4000);
            return { R, said };
        }
        it('on the map: to Level 84, to 85 and past it, by the pit under the landing, each move told once', async () => {
            for (const [to, way] of [[HOLE, FELL], [BELOW, FELL], [NEXT.connected_region, [...FELL, ON]]]) {
                const { R, said } = await clicked((h) => addToPath(h, to, { source: 'test' }));
                expect([said.ok, moves(R), path(R).slice(0, 2), R.errors]).toEqual([true, way, [IN, FALL], []]);
                if (way === FELL) landed(R);
                R.close();
            }
        }, 120000);
        it('on a pit of Level 84: the walk there, and down by the same one', async () => {
            for (const p of PITS.filter((q) => q.region === HOLE)) {
                const { R, said } = await clicked(() => goThroughExit({ name: p.name, region: p.region, connected_region: BELOW }, { source: 'test' }));
                expect([p.name, said.ok, moves(R), path(R), R.errors]).toEqual([p.name, true, FELL, [IN, FALL], []]);
                landed(R);
                R.close();
            }
        }, 120000);
    });

    it.each([['the spheres', null], ['Discovery', TARGET_SOURCES.discovery]])('the Bot by %s falls through and gets to the check beyond', async (_name, source) => {
        const goal = 'Level 071 - Chest', before = doorInto(ABOVE), found = new Set([before.sourceRegion, ABOVE]);
        const state = { isRegionDiscovered: (r) => found.has(r), isExitDiscovered: (r) => found.has(r), isLocationDiscovered: () => found.has(NEXT.connected_region) };
        const R = await botInMaze({ view, start: before.sourceRegion, goals: [goal], held: allItems(), discovery: { isActive: () => true, ruleHolds: () => true, contentSettings: () => ({}), state: () => state } });
        const see = (d) => found.add(d.newRegion);
        eventBus.subscribe('gameState:regionChanged', see, 'test');
        try {
            if (source) R.bot.setTargetSource(source);
            R.bot.onRegionMove(before); // the door back counts as taken
            await R.come(before);
            void R.bot.play(20);
            await R.until(() => R.has(goal) || /^(error|blocked|finished)/.test(R.bot.getStatus()));
        } finally { eventBus.unsubscribe('gameState:regionChanged', see, 'test'); }
        expect([R.has(goal), R.way().slice(0, 3), R.errors]).toEqual([true, [...FELL, ON], []]);
        if (source) expect(PARTS.filter((p) => p.startsWith('level_84')).flatMap((p) => R.bot._discoveryView().exitsOf(p)).filter((e) => PITS.some((p) => p.name === e.name)).map((e) => e.name)).toEqual([FALL]); // it would wait for the others for ever
        expect(R.sent.filter((s) => PITS.some((p) => s === `exit ${p.name}`))).toEqual([]);
    }, 60000);
}
