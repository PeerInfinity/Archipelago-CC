/**
 * In Loop mode a map's route click writes the Loops queue and moves nobody: the player goes when the queue runs, and pays
 * (⚖ the maintainer 2026-12-27, fc4584eb). A real GameState and LoopState over a bus that delivers; the clicks go through
 * `runClickActions`, as both maps' do. The way is Menu > A > B > C > D; leaving a room costs 1, leaving Menu nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameState } from '../gameState/state.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { LoopState } from '../loops/loopState.js';
import { levelBlocksOf } from '../loops/levelBlocks.js';
import { dialogs, newLoopQuestion } from '../loops/askNewLoop.js';
import { BY_HAND_QUESTION } from './regionActions.js';
import { installRafShim, uninstallRafShim, makeStubStateManager } from '../loops/testHarness.js';
import { getSavedQueues } from '../loops/savedQueueStore.js';
import { hashRulesData } from '../shared/rulesHash.js';
import { ORDER, clickStatusOf, registerClickAction, resetClickActionsForTests, runClickActions, setLoopRules } from './clickActions.js';

const LINE = ['Menu', 'A', 'B', 'C', 'D'];
const RULES = { regions: { 1: LINE } };
let question, yes, no, late, gs, ls, h, games, clock, sent, news, asked, answer, ran;

beforeEach(() => {
    installRafShim();
    resetClickActionsForTests();
    substrateRegistry.clear();
    centralRegistry.publicFunctions.clear();
    question = yes = no = late = null;
    [games, clock, sent, news, asked, answer, ran] = [new Set(), 1000, [], 0, 0, true, []];
    const subs = new Map();
    const bus = { subscribe: (n, cb) => { subs.set(n, [...(subs.get(n) ?? []), cb]); return () => {}; },
        publish: (n, d) => { if (n === 'gameState:loopReset') news += 1; for (const cb of subs.get(n) ?? []) cb(d); } };
    gs = new GameState(bus);
    ls = new LoopState();
    const move = ({ targetRegion, updatePath: _, ...d }) => gs.setCurrentRegion(targetRegion, Object.fromEntries(Object.entries(d).filter(([, v]) => v)));
    const api = { getState: () => gs, getQueueEndRegion: () => gs.getLastRegionInPath() };
    for (const f of ['getPath', 'getCurrentRegion', 'getCurrentMana', 'getMaxMana', 'refillMana', 'clearPath', 'removePathEntry', 'addLocationCheck']) api[f] = (...a) => gs[f](...a);
    ls.setDependencies({ eventBus: bus, stateManager: makeStubStateManager(), gameState: api,
        dispatcher: { publish: (n, d) => { if (n === 'user:regionMove') move(d); }, publishToNextModule: () => {} } });
    ls.costDataManager = { isLoaded: () => true, getRegionCost: () => 1, getLocationCost: () => 1, getRegionXpEffect: () => null, getRegionXpGainScale: () => 1 };
    ls._resolveLoopStartRegion = () => 'Menu';
    ls._cachedRulesData = RULES;
    substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
        loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true } });
    centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (games.has(r) ? { substrate: 'game', manaEnabled: true } : null));
    centralRegistry.registerPublicFunction('loops', 'editFromMap', (edit) => ls.editFromMap(edit));
    centralRegistry.registerPublicFunction('loops', 'isPlayedByHand', () => ls.isPlayedByHand());
    centralRegistry.registerPublicFunction('loops', 'askNewLoop', (...args) => ls.askNewLoop(...args));
    vi.spyOn(dialogs, 'open').mockImplementation((text, onAnswer) => {
        [asked, question, yes, no] = [asked + 1, text, () => onAnswer(true), () => onAnswer(false)];
        return { close: () => { yes = no = null; } };
    });
    gs.setQueueStartRule({ start: () => 'Menu', end: () => ls.queueRouteEnd() });
    gs.setStartRegions(['Menu']);
    gs.setCurrentRegion('Menu');
    gs.setLoopModeActive(true);
    gs.maxMana = gs.currentMana = 1000;
    ls.defaultBlockMode = 'manual';
    const stateManager = { getStartRegions: () => ['Menu'], getStaticData: () => ({ regions: new Map() }), getLatestStateSnapshot: () => ({}) };
    h = { onAnswered: (run) => { late = run; }, gameState: gs, stateManager, dispatcher: { publish: (n, d) => { sent.push(d.targetRegion); move(d); } }, beforePathExecute: () => ran.push('show all off'),
        pathFinder: { stateManager, buildAccessibilityMap: () => ({}), findExitBetweenRegions: (a, b) => `${a}>${b}`,
            findPath: (a, b) => { const [i, j] = [LINE.indexOf(a), LINE.indexOf(b)]; return i < 0 || j < i ? null : { steps: LINE.slice(i, j + 1), length: j - i }; } } };
    for (const [id, order] of [['x.before', ORDER.select], ['x.after', ORDER.panel]]) {
        registerClickAction({ id, owner: 'x', label: id, target: 'region', kind: 'toggle', order, run: () => { ran.push(id); return { ok: true }; } });
    }
});
afterEach(() => { ls.stopProcessing(); substrateRegistry.clear(); centralRegistry.publicFunctions.clear(); resetClickActionsForTests(); uninstallRafShim(); vi.restoreAllMocks(); });

const add = (...to) => to.forEach((t) => { const from = LINE[LINE.indexOf(t) - 1]; gs.updatePath(t, `${from}>${t}`, from); });
const play = (until = () => false) => { for (let i = 0; i < 2000 && ls.isProcessing && !until(); i += 1) { clock += 100; ls._processFrame(clock); } };
const leaveBy = (to) => { gs.setCurrentRegion(to, { exitName: `${gs.getCurrentRegion()}>${to}` }); play(); };
const settings = (from, on = {}) => ({ enabled: true, region: { 'path.route': { from }, ...on }, location: { 'path.check': 'addToPath' } });
/** The click, and the player's answer once the window is open: → what the click did in the end. */
const answered = (run) => { late = null; if (answer) yes?.(); else no?.(); yes = no = null; return late ?? run; };
const click = (from, to = 'D', on = {}) => answered(runClickActions('regionMap', 'region', { regionName: to }, settings(from, on), h));
const clickSpot = (from, regionName = 'D') => answered(runClickActions('regionMap', 'location', { regionName, locationName: 'spot' }, settings(from), h));
const queue = () => gs.getPath().map((e) => e.destinationRegion ?? e.locationName).join(' ');
const paid = () => Math.round((1000 - gs.currentMana) * 1000) / 1000;
const now = () => [gs.getCurrentRegion(), ls.getProcessingState(), paid()];
const facts = () => JSON.stringify([now(), gs.getPath(), ls.currentActionIndex, ls.getActionQueue().map((e) => [e.completed, e.progress]), gs.loopResetCount, ls._manualActionEntered]);

/** The queue's states; each leaves the player where its name says. */
const STATES = {
    empty: () => {},
    'not begun': () => add('A', 'B'),
    'running in A': () => { add('A', 'B', 'C'); ls.startProcessing(); play(() => gs.getCurrentRegion() === 'A'); },
    'paused in A': () => { STATES['running in A'](); ls.setPaused(true); },
    'ended in B': () => { add('A', 'B'); ls.startProcessing(); play(); },
    'by hand in the start room': () => { games.add('Menu'); STATES['running in A'](); play(); },
    'by hand in A': () => { games.add('A'); STATES['running in A'](); play(); },
    'off the plan in X': () => { STATES['by hand in A'](); games.add('X'); leaveBy('X'); },
};

it.each([['pathEnd', 'A D'], ['start', 'D']])('a way the target\'s game shortens goes into the queue shortened: %s', (from, want) => {
    add('A');
    gs.setQueueStartRule({ ...gs.queueStartRule, shortWay: (steps) => steps.slice(-1) });
    click(from);
    expect(queue()).toBe(want);
});

describe('"Extend the path from its end"', () => {
    const byHand = (name) => /by hand|off the plan/.test(name);
    it.each(Object.keys(STATES).filter((n) => !byHand(n)))('%s: the way is queued; the player stays, nothing is paid, no question and no new loop', (name) => {
        STATES[name]();
        const before = now();
        expect(click('pathEnd').results[0].result).toMatchObject({ ok: true, kind: 'path' });
        expect([now(), queue(), sent, news, asked]).toEqual([before, 'A B C D', [], 0, 0]);
    });
    it('a queue that runs goes on to what was added, and every room left is paid', () => {
        STATES['running in A']();
        click('pathEnd');
        play();
        expect(now()).toEqual(['D', 'completed', 3]);
    });
    it('paused: Resume goes on where it stood; not begun: Start runs it all', () => {
        STATES['paused in A']();
        click('pathEnd');
        ls.setPaused(false);
        play();
        expect(now()).toEqual(['D', 'completed', 3]);
    });
    describe.each(Object.keys(STATES).filter(byHand))('%s', (name) => {
        beforeEach(() => { STATES[name](); news = 0; });
        it('asked once, in its own words; the way is added, and one new loop runs the queue from its first entry', () => {
            expect(click('pathEnd').results[0].result).toMatchObject({ ok: true, kind: 'path' });
            expect([asked, question === newLoopQuestion({ first: BY_HAND_QUESTION }), news, queue(), sent]).toEqual([1, true, 1, 'A B C D', []]);
            expect([now(), ls.getActionQueue().some((e) => e.completed)]).toEqual([['Menu', 'running', 0], false]);
            games.clear();
            play();
            expect([now(), news]).toEqual([['D', 'completed', 3], 1]);
        });
        it('Cancel: nothing of the click happens, the queue is not extended', () => {
            const before = facts();
            answer = false;
            expect(click('pathEnd', 'D', { 'x.before': true, 'x.after': true }).reason).toBe('asked');
            expect([facts(), ran, asked]).toEqual([before, [], 1]);
        });
        it('a room without a way, or the queue\'s last room: nothing is asked, no loop begins', () => {
            const before = facts();
            click('pathEnd', 'Nowhere');
            click('pathEnd', gs.getLastRegionInPath());
            expect([facts(), asked]).toEqual([before, 0]);
        });
    });
    it('the room played by hand is in the queue still: the new loop stops there again', () => {
        STATES['by hand in A']();
        click('pathEnd');
        play();
        expect([ls.livePlayRegion(), queue()]).toEqual(['A', 'A B C D']);
        leaveBy('B');
        expect(now()).toEqual(['D', 'completed', 3]);
    });
    it.each(['by hand in A', 'off the plan in X'])('%s, paused: it stays paused, nothing is asked', (name) => {
        STATES[name]();
        ls.setPaused(true);
        const before = now();
        click('pathEnd');
        expect([now(), queue(), asked, news]).toEqual([before, 'A B C D', 0, 0]);
    });
    it('an ended queue waits: Step goes on with what was added', () => {
        STATES['ended in B']();
        click('pathEnd');
        play();
        expect(now()).toEqual(['B', 'completed', 1]);
        ls.step();
        play();
        expect(now()).toEqual(['C', 'paused', 2]);
    });
});

describe('"Restart the path from the start"', () => {
    const MADE = { 'running in A': 'running', 'paused in A': 'paused', 'ended in B': 'idle', 'by hand in the start room': 'running', 'by hand in A': 'running', 'off the plan in X': 'running' };
    it.each(Object.entries(MADE))('%s: asked once; one new loop, the player at its start, the queue is the new way (%s)', (name, state) => {
        STATES[name]();
        news = 0;
        expect(click('start').results[0].result).toMatchObject({ ok: true, dispatched: 4 });
        expect([asked, news, now(), queue(), sent]).toEqual([1, 1, ['Menu', state, 0], 'A B C D', []]);
        expect(ls.getActionQueue().some((e) => e.completed)).toBe(false);
    });
    it('a queue that ran runs the new way from its first entry', () => {
        STATES['running in A']();
        click('start');
        play();
        expect([now(), news]).toEqual([['D', 'completed', 3], 1]);
    });
    it.each(['empty', 'not begun'])('%s: no move is made, so nothing is asked and no loop begins', (name) => {
        STATES[name]();
        const before = now();
        click('start');
        expect([now(), queue(), asked, news, sent]).toEqual([before, 'A B C D', 0, 0, []]);
    });
    it.each(Object.keys(MADE))('%s, Cancel: nothing of the click happens, before or after the route', (name) => {
        STATES[name]();
        const before = facts();
        answer = false;
        const run = click('start', 'D', { 'x.before': true, 'x.after': true });
        expect(run).toMatchObject({ ran: false, reason: 'asked', results: [] });
        expect([facts(), ran, asked, clickStatusOf(run, { regionName: 'D' }, settings('start'))]).toEqual([before, [], 1, null]);
        answer = true;
        click('start', 'D', { 'x.before': true, 'x.after': true });
        expect(ran).toEqual(['x.before', 'show all off', 'x.after']);
    });
    it('a room without a way: nothing is asked and the queue stays', () => {
        STATES['running in A']();
        const before = facts();
        expect(click('start', 'Nowhere').results[0].result).toEqual({ ok: false, reason: 'no-path', from: 'Menu' });
        expect([facts(), asked]).toEqual([before, 0]);
    });
    it('the loop begins behind the world\'s start region: the way begins there too, and plays', () => {
        ls._resolveLoopStartRegion = () => 'A';
        gs.setQueueStartRule({ start: () => 'A', end: () => ls.queueRouteEnd() });
        centralRegistry.registerPublicFunction('loops', 'getLoopStartRegion', () => ls._resolveLoopStartRegion());
        gs.setCurrentRegion('A');
        add('B', 'C');
        ls.startProcessing();
        play(() => gs.getCurrentRegion() === 'B');
        click('start');
        expect([asked, queue(), gs.getCurrentRegion()]).toEqual([1, 'B C D', 'A']);
        play();
        expect(now()).toEqual(['D', 'completed', 3]);
    });
    it('the start room itself: the queue is empty, after the question', () => {
        STATES['paused in A']();
        click('start', 'Menu');
        expect([asked, news, queue(), gs.getCurrentRegion()]).toEqual([1, 1, '', 'Menu']);
    });
    it('checks done in the start room, none of the moves: the new way begins undone, in the start room', () => {
        gs.addLocationCheck('one', 'Menu');
        gs.addLocationCheck('two', 'Menu');
        add('A');
        ls.startProcessing();
        play(() => ls.currentActionIndex === 1);
        click('start');
        expect(ls.getActionQueue().map((e) => !!e.completed)).toEqual([false, false, false, false]);
        const seen = [];
        ls.eventBus.subscribe('gameState:regionChanged', ({ newRegion }) => seen.push(newRegion));
        play();
        expect([seen, asked, news]).toEqual([['A', 'B', 'C', 'D'], 0, 0]);
    });
});

describe('the window is open', () => {
    const open = (from) => runClickActions('regionMap', 'region', { regionName: 'D' }, settings(from, { 'x.after': true }), h);
    it.each(['pathEnd', 'start'])('route %s: nothing of the click is done before the yes, all of it after', (from) => {
        STATES['by hand in A']();
        const before = facts();
        expect(open(from).reason).toBe('asked');
        expect([facts(), ran]).toEqual([before, []]);
        yes();
        expect([queue(), ran, late.ran]).toEqual(['A B C D', ['show all off', 'x.after'], true]);
    });
    it('from the start, a queue that runs: it runs on, and the yes holds for where it is then', () => {
        STATES['running in A']();
        open('start');
        play();
        expect(gs.getCurrentRegion()).toBe('C');
        yes();
        expect([queue(), gs.getCurrentRegion(), news]).toEqual(['A B C D', 'Menu', 1]);
    });
    it('the room is no longer played by hand at the yes: the way is only added', () => {
        STATES['by hand in A']();
        open('pathEnd');
        ls.setPaused(true);
        yes();
        expect([queue(), now()[1], news]).toEqual(['A B C D', 'paused', 0]);
    });
    it.each([['the player leaves the room', () => leaveBy('B')], ['the player presses Restart', () => ls.restartFromStart({ autoStart: true })]])('by hand, %s: the window closes, and nothing of the click is done', (_what, act) => {
        STATES['by hand in A']();
        open('pathEnd');
        act();
        expect([yes, queue(), ran]).toEqual([null, 'A B C', []]);
    });
    it('by hand, a late window is told where the player is (a resync, no move): the question stays', () => {
        STATES['by hand in A']();
        open('pathEnd');
        ls.eventBus.publish('gameState:regionChanged', { oldRegion: 'A', newRegion: 'A', resync: true });
        yes?.();
        expect(queue()).toBe('A B C D');
    });
    it('without Loops there is nobody to ask', () => {
        STATES['not begun']();
        centralRegistry.publicFunctions.clear();
        expect(open('start').ran).toBe(true);
        expect(queue()).toBe('A B C D');
    });
});

describe('a location click, "Add the check to the path"', () => {
    it.each(['pathEnd', 'start'])('route %s: the way and the check are queued, nobody is moved', (from) => {
        STATES['running in A']();
        clickSpot(from);
        expect([queue(), sent, asked, gs.getCurrentRegion()]).toEqual(['A B C D spot', [], from === 'start' ? 1 : 0, from === 'start' ? 'Menu' : 'A']);
        play();
        expect(gs.getCurrentRegion()).toBe('D');
    });
    it.each([['D', 'A B C D spot'], ['C', 'A B C spot']])('by hand, a check in %s: asked once, one new loop, the way and the check stand', (to, all) => {
        STATES['by hand in A']();
        news = 0;
        clickSpot('pathEnd', to);
        expect([queue(), asked, news, gs.getCurrentRegion(), sent]).toEqual([all, 1, 1, 'Menu', []]);
    });
    it('Cancel: neither the way nor the check', () => {
        STATES['running in A']();
        const before = facts();
        answer = false;
        expect(clickSpot('start').reason).toBe('asked');
        expect(facts()).toBe(before);
    });
    it.each(['pathEnd', 'start'])('route %s, no way there: the check is not queued either', (from) => {
        STATES['running in A']();
        const before = facts();
        const run = clickSpot(from, 'Nowhere');
        expect(run.results[0].result).toMatchObject({ ok: false, reason: 'no-path' });
        expect(clickStatusOf(run, { regionName: 'Nowhere' }, settings(from))?.text).toMatch(/Nowhere/);
        expect([facts(), asked]).toEqual([before, 0]);
    });
    it('"Check it now" asks nothing, whatever the route', () => {
        STATES['running in A']();
        runClickActions('regionMap', 'location', { regionName: 'D', locationName: 'spot' }, { ...settings('start'), location: { 'path.check': 'now' } }, h);
        expect(asked).toBe(0);
    });
});

describe('a recording is being made', () => {
    const saved = () => getSavedQueues(hashRulesData(RULES), 'A', 'game').length;
    let had;
    beforeEach(() => {
        ls.defaultBlockMode = 'record';
        STATES['by hand in A']();
        had = saved();
        ls.observeParkedLiveAction({ type: 'locationCheck', locationName: 'spot', regionName: 'A' });
        expect(ls._recordingBlock).toMatchObject({ region: 'A' });
    });
    it.each(['pathEnd', 'start'])('route %s: it is discarded, and nothing of it is saved', (from) => {
        const end = vi.spyOn(ls, '_finalizeRecordBlock');
        click(from);
        expect([end.mock.calls.length, saved(), ls._recordingBlock]).toEqual([0, had, null]);
        expect(question).toContain('The recording of this room is not saved.');
    });
    it.each(['pathEnd', 'start'])('route %s, Cancel: it goes on', (from) => {
        answer = false;
        click(from);
        expect(ls._recordingBlock).toMatchObject({ region: 'A' });
    });
});

describe('a level of several rooms (A and B)', () => {
    beforeEach(() => {
        const keyOf = (r) => (r === 'A' || r === 'B' ? 'L' : r);
        ls._setLevels({ groups: new Map([['L', ['A', 'B']]]), keyOf, poolKeyOf: keyOf, partsOf: (k) => (k === 'L' ? ['A', 'B'] : [k]), endsBlock: () => false });
        games.add('A').add('B');
        add('A', 'B', 'C');
        ls.startProcessing();
        play();
        leaveBy('B');
    });
    it.each(['pathEnd', 'start'])('route %s: one new loop, and the level is played again from its first part', (from) => {
        news = 0;
        click(from);
        play();
        expect([news, asked, gs.getCurrentRegion(), ls.livePlayRegion(), queue()]).toEqual([1, 1, 'A', 'A', 'A B C D']);
    });
});

it('the path put in place at once is the one that is built move by move, with a room visited twice', () => {
    const moves = [['Menu', 'A'], ['A', 'B'], ['B', 'A']].map(([a, b]) => ({ sourceRegion: a, targetRegion: b, exitName: `${a}>${b}` }));
    for (const m of moves) gs.updatePath(m.targetRegion, m.exitName, m.sourceRegion);
    const built = structuredClone(gs.getPath());
    gs.replacePath(moves);
    expect(gs.getPath()).toEqual(built);
});

describe('Loop mode off', () => {
    beforeEach(() => gs.setLoopModeActive(false));
    it('"from the start": nothing is asked, and the player is carried along, as ever', () => {
        add('A', 'B');
        gs.setCurrentRegion('B');
        click('start');
        expect([sent, gs.getCurrentRegion(), queue(), asked, news]).toEqual([['A', 'B', 'C', 'D'], 'D', 'A B C D', 0, 0]);
    });
    it('"from its end": the player is carried along, as ever', () => {
        add('A');
        click('pathEnd');
        expect([sent, gs.getCurrentRegion(), queue()]).toEqual([['B', 'C', 'D'], 'D', 'A B C D']);
    });
    it('switched off while a room is played by hand: nothing is asked', () => {
        gs.setLoopModeActive(true);
        STATES['by hand in A']();
        gs.setLoopModeActive(false);
        click('pathEnd');
        expect([asked, gs.getCurrentRegion()]).toEqual([0, 'D']);
    });
});

it('a check that goes into the queue as an action of its game: the map asks nothing, Loops asks once the game has answered', () => {
    add('A', 'B');
    ls.startProcessing();
    play(() => gs.getCurrentRegion() === 'B');
    answer = false; // the queue stays as it is: the next click would be asked again
    clickSpot('start', 'C');
    expect(asked).toBe(1);
    const asActions = [];
    setLoopRules({ isOn: () => true, checksAreActions: () => true, queueCheck: (c) => { asActions.push(c.how); return { ok: false, text: 'no' }; } });
    clickSpot('start', 'C');
    clickSpot('pathEnd', 'C');
    expect([asked, asActions]).toEqual([1, ['start', 'append']]);
    setLoopRules(null);
});

it('⚖ the maintainer 2026-12-30, 986eaa73: where only an exit that nobody can walk to leads on there is no way, and the queue stays', () => {
    substrateRegistry.clear();
    substrateRegistry.register({ id: 'game', label: 'Game', panelComponentType: 'p', loadRegionEvent: 'x:load', captureShape: 'coarse',
        loopSupport: { queueActions: ['regionMove', 'locationCheck'], manual: true, record: true, playback: true, exitShut: (_, { exitUsed }) => (exitUsed === 'B>C' ? 'shut' : null) } });
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => new Map([['B', { substrate: 'game', world: {} }]]));
    const ways = new Map([['B', [{ region: 'C', exitName: 'B>C' }]]]); // as the real PathFinder makes it
    h.pathFinder.buildAccessibilityMap = () => ways;
    const path = () => JSON.stringify(gs.getPath()), before = path();
    click('start');
    expect(path()).toBe(before);
    ways.get('B').push({ region: 'C', exitName: 'B too' });
    click('start');
    expect(gs.getPath().filter((e) => e.sourceRegion === 'B').map((e) => e.exitUsed)).toEqual(['B too']);
});

describe.each([['a level', { oneBlockPerSharedWorld: true }], ['an Action Nodes place', { oneBlockPerDisplayRegion: true }]])('%s of several parts (B and C): the queue has no step between them (⚖ the maintainer 2026-12-30, 8c2c707a)', (_what, loopSupport) => {
    const registry = { get: () => ({ compositeMap: { displayRegionOf: (_, sidecar) => sidecar.shared_world }, loopSupport }) };
    const place = (...parts) => {
        const sidecars = Object.fromEntries(parts.map((p) => [p, { substrate: 's', shared_world: 'L' }]));
        ls._setLevels(levelBlocksOf({ rules: { preset_sidecars: { 1: sidecars } }, registry }));
        expect(ls.levels().hasSubregions('L')).toBe(loopSupport.oneBlockPerDisplayRegion === true);
        gs.setQueueStartRule({ ...gs.queueStartRule, inner: (e) => ls.isInnerMove(e), levels: () => ls.levels() });
    };
    const said = (run, from, regionName) => clickStatusOf(run, { regionName }, settings(from))?.text ?? null;
    beforeEach(() => place('B', 'C'));
    it('the queue ends in one part, the click is on another: nothing is added, asked or said', () => {
        STATES['by hand in A']();
        const before = facts();
        const run = click('pathEnd', 'C');
        expect(run.results[0].result).toEqual({ ok: false, reason: 'already-there', from: 'B' });
        expect([facts(), asked, said(run, 'pathEnd', 'C')]).toEqual([before, 0, null]);
    });
    it('a way that leads through the place: the line counts what the queue got', () => {
        add('A');
        expect(said(click('pathEnd'), 'pathEnd', 'D')).toBe('Added 2 region(s) to path');
        expect(queue()).toBe('A B D');
        expect(said(click('start'), 'start', 'D')).toBe('Created path: Menu → D (3 steps)');
        expect(queue()).toBe('A B D');
    });
    it('"from the start", the click is on another part of the start\'s own place: as on the start room, asked and then empty', () => {
        place('Menu', 'A');
        add('B', 'C');
        ls.startProcessing();
        play(() => gs.getCurrentRegion() === 'B');
        news = 0;
        const run = click('start', 'A');
        expect([asked, news, queue(), said(run, 'start', 'A')]).toEqual([1, 1, '', null]);
    });
    it.each([['not begun', 0], ['by hand in A', 1]])('a check in the other part is added all the same (%s)', (name, questions) => {
        STATES[name]();
        const run = clickSpot('pathEnd', 'C');
        expect([queue(), asked, said(run, 'pathEnd', 'C')]).toEqual(['A B spot', questions, null]);
    });
    it('Loop mode off: the path has every step, and the line counts them', () => {
        gs.setLoopModeActive(false);
        add('A', 'B');
        expect(said(click('pathEnd', 'C'), 'pathEnd', 'C')).toBe('Added 1 region(s) to path');
        expect(queue()).toBe('A B C');
    });
});
