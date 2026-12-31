import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ANSWER_WAIT_MS, LoopModeRunner, heldState } from './loopModeRunner.js';

// Menu --GameStart--> Overworld (Gate)
function makeGame({ costsLoaded = true, loopMode = true, substrate = () => false } = {}) {
    const handlers = new Map();
    const game = {
        exits: new Set(),
        locations: new Set(),
        checked: new Set(),
        paths: [],
        statuses: [],
        repeat: new Map(),
        loopState: {
            autoRestartQueue: true,
            costDataManager: { isLoaded: () => costsLoaded },
            setAutoRestartQueue(v) { this.autoRestartQueue = v; },
            restartFromStart: vi.fn(),
            stopProcessing: vi.fn(),
            setRepeatExplore: (r, v) => game.repeat.set(r, v),
            getRepeatExplore: (r) => game.repeat.get(r) ?? false,
            _calculateActionCost: () => 10,
        },
        gameState: { isLoopModeActive: loopMode, getMaxMana: () => 100, setPath: (p) => game.paths.push(p) },
        publish(event, data = {}) { for (const h of [...(handlers.get(event) ?? [])]) h(data); },
        publishData(event, data) { for (const h of [...(handlers.get(event) ?? [])]) h(data); },
        listeners: (event) => handlers.get(event)?.size ?? 0,
    };
    const runner = new LoopModeRunner({
        getLoopState: () => game.loopState,
        getGameState: () => game.gameState,
        getStartRegion: () => 'Menu',
        nextTarget: () => (game.checked.has('Gate') ? null : { locationName: 'Gate', regionName: 'Overworld' }),
        exitsOf: (r) => (r === 'Menu' ? [{ name: 'GameStart', to: 'Overworld' }] : []),
        locationsOf: (r) => (r === 'Overworld' ? ['Gate'] : []),
        isLocationCheckable: (l) => !game.checked.has(l),
        discovery: {
            isExitDiscovered: (r, e) => game.exits.has(`${r}:${e}`),
            isLocationDiscovered: (l) => game.locations.has(l),
        },
        isDiscoveryActive: () => true,
        isSubstrateRegion: substrate,
        subscribe: (event, h) => {
            if (!handlers.has(event)) handlers.set(event, new Set());
            handlers.get(event).add(h);
            return () => handlers.get(event).delete(h);
        },
        onStatus: (t) => game.statuses.push(t),
        onFinished: vi.fn(),
    });
    return { game, runner };
}

const kinds = (path) => path.map((e) => (e.type === 'regionMove' ? `move:${e.destinationRegion}`
    : e.type === 'customAction' ? `explore:${e.sourceRegion}` : `check:${e.locationName}`));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('LoopModeRunner', () => {
    it('without costs it waits, saying Generate Costs first, and retries', () => {
        const { game, runner } = makeGame({ costsLoaded: false });
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/Generate Costs first/);
        expect(game.loopState.restartFromStart).not.toHaveBeenCalled();
        game.loopState.costDataManager.isLoaded = () => true;
        vi.advanceTimersByTime(1000);
        expect(game.loopState.restartFromStart).toHaveBeenCalledTimes(1);
    });

    it('each loop empties the queue, writes its path without moving anybody, and restarts', () => {
        const { game, runner } = makeGame();
        const order = [];
        game.loopState.clearQueue = (opts) => order.push(`clear ${JSON.stringify(opts)}`);
        const setPath = game.gameState.setPath;
        game.gameState.setPath = (...a) => { order.push(`setPath ${a.length}`); setPath(...a); };
        game.loopState.restartFromStart = () => order.push('restart');
        runner.start();
        // setPath with a second argument would move the player silently
        expect(order).toEqual(['clear {"newLoop":false}', 'setPath 1', 'restart']);
    });

    it('a region whose queue takes no explore counts as discovered: the loop checks instead of exploring there', () => {
        const { game, runner } = makeGame();
        game.exits.add('Menu:GameStart');
        runner._d.supportsQueueAction = (region, type) => !(region === 'Overworld' && type === 'explore');
        runner._d.regionOfLocation = (l) => (l === 'Gate' ? 'Overworld' : null);
        runner.start();
        expect(kinds(game.paths.at(-1))).toEqual(['move:Overworld', 'check:Gate']);
    });

    it('another part of a planned level is no way off the plan, and a pause there is noted', () => {
        const { game, runner } = makeGame();
        game.loopState.blockNameOf = (r) => (/^Overworld/.test(r) ? 'Overworld (level)' : r);
        game.exits.add('Menu:GameStart');
        runner.start();
        expect(game.statuses.join()).toContain('explore Overworld (level)');
        game.publishData('gameState:regionChanged', { newRegion: 'Overworld part 2' });
        expect(game.loopState.stopProcessing).not.toHaveBeenCalled();
        game.publishData('gameState:regionChanged', { newRegion: 'Elsewhere' });
        expect(game.loopState.stopProcessing).toHaveBeenCalled();
    });

    it('a loop that reaches a region it never planned is ended and planned again', () => {
        const { game, runner } = makeGame();
        game.exits.add('Menu:GameStart');
        runner.start();
        expect(kinds(game.paths.at(-1))).toEqual(['move:Overworld', 'explore:Overworld']);
        game.publish('gameState:regionChanged', { newRegion: 'Overworld' });          // planned: fine
        expect(game.loopState.stopProcessing).not.toHaveBeenCalled();
        game.publishData('gameState:regionChanged', { newRegion: 'Elsewhere' });
        expect(game.loopState.stopProcessing).toHaveBeenCalled();
        expect(game.statuses.some((t) => /left the plan for Elsewhere/.test(t))).toBe(true);
    });

    it('waits while loop mode is off', () => {
        const { game, runner } = makeGame({ loopMode: false });
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/loop mode is off/);
    });

    it('plays explore loops until the target is found, then a check loop, then finishes', () => {
        const { game, runner } = makeGame();
        runner.start();
        expect(game.loopState.autoRestartQueue).toBe(false);
        expect(kinds(game.paths.at(-1))).toEqual(['explore:Menu']);
        expect(game.repeat.get('Menu')).toBe(true);
        expect(game.loopState.restartFromStart).toHaveBeenCalledWith({ autoStart: true, newLoop: true });

        // The loop runs out of mana having found the exit.
        game.exits.add('Menu:GameStart');
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(0);
        expect(kinds(game.paths.at(-1))).toEqual(['move:Overworld', 'explore:Overworld']);

        game.locations.add('Gate');
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(0);
        expect(kinds(game.paths.at(-1))).toEqual(['move:Overworld', 'check:Gate']);

        game.checked.add('Gate');
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(game.statuses.at(-1)).toMatch(/^finished — 3 loops/);
        expect(runner.isActive()).toBe(false);
        expect(game.loopState.autoRestartQueue).toBe(true);     // the user's choice is back
        expect(game.repeat.get('Menu')).toBe(false);
        expect(game.repeat.get('Overworld')).toBe(false);
    });

    it('a loop never ends twice: the listeners go when it ends', () => {
        const { game, runner } = makeGame();
        runner.start();
        expect(game.listeners('loopState:loopReset')).toBe(1);
        game.publish('loopState:queueCompleted');
        expect(game.listeners('loopState:loopReset')).toBe(0);
        vi.advanceTimersByTime(0);
        expect(game.listeners('loopState:loopReset')).toBe(1);
        expect(game.paths).toHaveLength(2);
    });

    it('however a loop ended, the next one starts by the one Restart and by no reset of the runner\'s own', () => {
        const { game, runner } = makeGame();
        game.gameState.triggerLoopReset = vi.fn();
        runner.start();
        game.publish('loopState:loopReset');                                 // mana-out
        vi.advanceTimersByTime(0);
        game.publish('loopState:queueCompleted');                            // the queue ran out first
        vi.advanceTimersByTime(0);
        game.exits.add('Menu:GameStart');                                    // ended early (explored)
        game.publish('loopState:actionCompleted');
        vi.advanceTimersByTime(0);
        expect([game.paths.length, game.loopState.restartFromStart.mock.calls.length]).toEqual([4, 4]);
        expect(game.gameState.triggerLoopReset).not.toHaveBeenCalled();
    });

    it.each([[false, 'nothing done', false], [true, 'a free action done', true]])(
        'a refused walk: the next try begins a new loop only when something was played (%s: %s)', (acted, _what, newLoop) => {
            const { game, runner } = makeGame();
            Object.assign(game.gameState, { currentMana: 100, getCurrentRegion: () => 'Menu' });
            runner.start();
            if (acted) game.publish('loopState:actionCompleted');
            game.publish('loopState:botWalkFailed', { region: 'Overworld', reason: 'no walk' });
            vi.advanceTimersByTime(1000);
            expect(game.loopState.restartFromStart.mock.calls.map(([o]) => o.newLoop)).toEqual([true, newLoop]);
            expect(game.statuses).toContain('waiting: the Bot block in Overworld stopped — no walk');
        });

    it.each([[{}, false], [{ retry: true }, false], [{ retry: false }, true]])('a refused walk with %j: trying again cannot help only at `retry: false`, and then the run ends by name', (more, ends) => {
        const { game, runner } = makeGame();
        const failed = runner._d.onFailed = vi.fn();
        runner.start();
        game.publish('loopState:botWalkFailed', { region: 'Overworld', reason: 'no legs', ...more });
        vi.advanceTimersByTime(10000);
        expect([runner.isActive(), game.loopState.restartFromStart.mock.calls.length]).toEqual([!ends, ends ? 1 : 2]);
        expect(game.statuses.includes('stopped — the Bot block in Overworld: no legs')).toBe(ends);
        expect(game.statuses.includes('waiting: the Bot block in Overworld stopped — no legs')).toBe(!ends);
        expect(failed.mock.calls).toEqual(ends ? [[{ kind: 'failed', reason: 'no legs' }]] : []);
        expect(runner._d.onFinished).not.toHaveBeenCalled();
    });

    it('a game\'s own mana-out ends the loop once: at `loopState:loopReset`, not at the reset before the move', () => {
        const { game, runner } = makeGame();
        runner.start();
        game.publish('gameState:loopReset');
        vi.advanceTimersByTime(0);
        expect(game.paths).toHaveLength(1);
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(0);
        expect(game.paths).toHaveLength(2);
    });

    it('ends an explore loop as soon as its region hides nothing more', () => {
        const { game, runner } = makeGame();
        runner.start();
        expect(kinds(game.paths.at(-1))).toEqual(['explore:Menu']);
        game.publish('loopState:actionCompleted');          // still hidden: keeps going
        expect(game.loopState.stopProcessing).not.toHaveBeenCalled();
        game.exits.add('Menu:GameStart');                   // the explore found the exit
        game.publish('loopState:actionCompleted');
        expect(game.loopState.stopProcessing).toHaveBeenCalled();
        vi.advanceTimersByTime(0);
        expect(kinds(game.paths.at(-1))).toEqual(['move:Overworld', 'explore:Overworld']);
        expect(game.statuses.some((t) => /ended early \(explored\)/.test(t))).toBe(true);
    });

    it('Explores that walk no step, as after a search that gave up, end all the same: each finds one thing, and none is asked for once nothing is hidden', () => {
        const { game, runner } = makeGame(), hidden = [() => game.exits.add('Menu:GameStart'), () => game.locations.add('Gate')];
        let explores = 0;
        runner.start();
        for (let n = 0; n < 50 && runner.isActive(); n += 1) {
            if (kinds(game.paths.at(-1)).at(-1).startsWith('explore:')) {
                explores += 1;
                hidden.shift()?.();
                game.publish('loopState:actionCompleted'); // no mana spent
            } else {
                game.checked.add('Gate');
                game.publish('loopState:queueCompleted');
            }
            vi.advanceTimersByTime(0);
        }
        expect([explores, runner.isActive(), game.statuses.at(-1)]).toEqual([2, false, expect.stringMatching(/^finished/)]);
    });

    it('a loop whose actions spend no mana is ended after the free-spin limit', () => {
        const { game, runner } = makeGame();
        game.gameState.currentMana = 100;
        runner.start();
        for (let i = 0; i < 200; i += 1) game.publish('loopState:actionCompleted');
        expect(game.loopState.stopProcessing).toHaveBeenCalled();
        expect(game.statuses.some((t) => /200 actions spent no mana/.test(t))).toBe(true);
    });

    it('once plays exactly one loop', () => {
        const { game, runner } = makeGame();
        runner.start({ once: true });
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(5000);
        expect(game.paths).toHaveLength(1);
        expect(runner.isActive()).toBe(false);
        // The bot's panel re-reads its control bar on onFinished: a stepped loop ends with it too.
        expect(runner._d.onFinished).toHaveBeenCalledTimes(1);
    });

    it('stop pauses the queue and restores the settings', () => {
        const { game, runner } = makeGame();
        runner.start();
        runner.stop();
        expect(game.loopState.stopProcessing).toHaveBeenCalled();
        expect(game.loopState.autoRestartQueue).toBe(true);
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(5000);
        expect(game.paths).toHaveLength(1);
    });

    it('a substrate region the queue cannot play (no coarse shape, no Bot solver) waits and names it', () => {
        const { game, runner } = makeGame({ substrate: (r) => r === 'Overworld' });
        game.exits.add('Menu:GameStart');
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/Overworld is a substrate region the Loops queue cannot play yet/);
        expect(game.loopState.restartFromStart).not.toHaveBeenCalled();
    });

    it('sets Bot on solver regions and Playback on coarse ones, and puts the user\'s modes back on stop', () => {
        const { game, runner } = makeGame({ substrate: (r) => r === 'Overworld' || r === 'Menu' });
        game.exits.add('Menu:GameStart');
        const modes = new Map([['Menu#1', 'manual']]);
        Object.assign(game.loopState, {
            getRegionCaptureShape: (r) => (r === 'Menu' ? 'coarse' : 'fine'),
            regionSolver: (r) => (r === 'Overworld' ? 'delegation' : null),
            blockModeStates: modes,
            setBlockMode: (r, i, m) => modes.set(`${r}#${i}`, m),
        });
        runner._d.queueBlocks = () => [{ name: 'Menu', instance: 1 }, { name: 'Overworld', instance: 1 }];
        runner.start();
        expect(modes.get('Menu#1')).toBe('playback');
        expect(modes.get('Overworld#1')).toBe('bot');
        runner.stop();
        expect(modes.get('Menu#1')).toBe('manual');
        expect(modes.has('Overworld#1')).toBe(false);
    });

    it('a coarse region WITH a Bot solver (Seedling) gets Bot, not Playback', () => {
        const { game, runner } = makeGame({ substrate: (r) => r === 'Menu' });
        const modes = new Map();
        Object.assign(game.loopState, {
            getRegionCaptureShape: () => 'coarse',
            regionSolver: () => 'walkTo',
            blockModeStates: modes,
            setBlockMode: (r, i, m) => modes.set(`${r}#${i}`, m),
        });
        runner._d.queueBlocks = () => [{ name: 'Menu', instance: 1 }];
        runner.start();
        expect(modes.get('Menu#1')).toBe('bot');
    });
    it('a running loop says its live progress, and its words change only when the action or the mana moves', () => {
        const { game, runner } = makeGame();
        game.gameState.currentMana = 100;
        game.loopState.currentActionIndex = 0;
        game.loopState.getActionQueue = () => game.paths.at(-1) ?? [];
        game.exits.add('Menu:GameStart');
        game.locations.add('Gate');
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/^loop 1: .*\(action 1 of 2, mana 100 left\)$/);
        const count = () => game.statuses.length;
        const before = count();

        // Nothing moves: the clock alone never changes the line (a stuck loop stays word for word the same).
        vi.advanceTimersByTime(60000);
        expect(count()).toBe(before);
        // A fraction of a mana is not motion either.
        game.gameState.currentMana = 99.8;
        vi.advanceTimersByTime(2000);
        expect(count()).toBe(before);

        // The game spends: the line follows.
        game.gameState.currentMana = 87.4;
        vi.advanceTimersByTime(2000);
        expect(game.statuses.at(-1)).toMatch(/\(action 1 of 2, mana 87 left\)$/);
        game.loopState.currentActionIndex = 1;
        vi.advanceTimersByTime(2000);
        expect(game.statuses.at(-1)).toMatch(/\(action 2 of 2, mana 87 left\)$/);

        // The loop ends: no refresh outlives it.
        runner.stop();
        const after = count();
        game.gameState.currentMana = 10;
        vi.advanceTimersByTime(10000);
        expect(count()).toBe(after);
    });
});

// ⛓ AN-3a: a substrate's own loop plan (`loopBot.planLoop`, via `deps.substrateLoopPlanner`).
describe('LoopModeRunner — a substrate that plans its own loops', () => {
    const PATH = [
        { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Overworld', exitUsed: 'GameStart', instanceNumber: 1 },
        { type: 'customAction', actionName: 'act', params: { nodeId: 'Overworld' }, sourceRegion: 'Overworld', instanceNumber: 1 },
    ];

    it('asks the substrate planner for the whole loop, writes its path, and hands its reasoning lines on', () => {
        const { game, runner } = makeGame({ substrate: () => true });
        const contexts = [];
        const reasoning = [];
        runner._d.substrateLoopPlanner = () => ({
            substrateId: 'fake',
            planLoop: (ctx) => { contexts.push(ctx); return { kind: 'checks', path: PATH, reason: 'Chose: act', lines: ['Chose: act', '  other: short'], key: 'k' }; },
        });
        runner._d.getSnapshot = () => ({ inventory: { Boost: 1 }, checkedLocations: ['A'] });
        runner._d.onReasoning = (lines) => reasoning.push(...lines);
        game.gameState.getRegionXP = (r) => (r === 'Overworld' ? { level: 1, xp: 5 } : { level: 0, xp: 0 });
        runner.start();
        expect(game.paths.at(-1)).toEqual(PATH);
        expect(game.loopState.restartFromStart).toHaveBeenCalledTimes(1);
        // a substrate region with no Bot / Playback mode is NOT "unplayable" for its own plan
        expect(game.statuses.at(-1)).toMatch(/^loop 1: Chose: act/);
        expect(reasoning).toEqual(['loop 1: Chose: act', 'loop 1:   other: short']);
        expect(contexts[0]).toMatchObject({ startRegion: 'Menu', maxMana: 100, inventory: { Boost: 1 }, checkedLocations: ['A'] });
        // total XP: level 1 takes 100, plus 5 of progress
        expect(contexts[0].regionXp('Overworld')).toBe(105);
        expect(contexts[0].regionXp('Menu')).toBe(0);
    });

    it('its done finishes the run; its unreachable waits and retries', () => {
        const { game, runner } = makeGame();
        let kind = 'unreachable';
        runner._d.substrateLoopPlanner = () => ({ substrateId: 'fake', planLoop: () => ({ kind, path: [], reason: 'nothing open', lines: [] }) });
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/waiting: nothing open/);
        kind = 'done';
        vi.advanceTimersByTime(1000);
        expect(game.statuses.at(-1)).toMatch(/^finished/);
        expect(runner.isActive()).toBe(false);
    });

    it('AN-MYST-3: its failed ENDS the run by name — not finished, not a wait; onFailed is told, onFinished is not', () => {
        const { game, runner } = makeGame();
        const told = [];
        runner._d.onFailed = (plan) => told.push(['failed', plan.reason]);
        runner._d.onFinished = () => told.push(['finished']);
        let kind = 'unreachable';
        runner._d.substrateLoopPlanner = () => ({ substrateId: 'fake', planLoop: () => ({ kind, path: [], reason: kind === 'failed' ? 'the page failed on "Q": why' : 'nothing open', lines: [] }) });
        runner.start();
        // The waiting `unreachable` stays non-final: retried, still active.
        expect(game.statuses.at(-1)).toMatch(/waiting: nothing open/);
        vi.advanceTimersByTime(3000);
        expect(runner.isActive()).toBe(true);
        kind = 'failed';
        vi.advanceTimersByTime(1000);
        expect(game.statuses.at(-1)).toBe('failed — the page failed on "Q": why');
        expect(game.statuses.at(-1)).not.toMatch(/^finished/);
        expect(runner.isActive()).toBe(false);
        expect(told).toEqual([['failed', 'the page failed on "Q": why']]);
        // Ended: no retry is left running.
        const n = game.statuses.length;
        vi.advanceTimersByTime(5000);
        expect(game.statuses.length).toBe(n);
    });

    it('a planner that throws is a named wait, not a crash', () => {
        const { game, runner } = makeGame();
        runner._d.substrateLoopPlanner = () => ({ substrateId: 'fake', planLoop: () => { throw new Error('boom'); } });
        runner.start();
        expect(game.statuses.at(-1)).toMatch(/the fake loop plan failed — boom/);
    });

    it('AN-MYST-2: stop() calls the planner\'s onStop once when it was running, never when idle, and a throwing hook is caught', () => {
        const { runner } = makeGame();
        const calls = [];
        runner._d.substrateLoopPlanner = () => ({ substrateId: 'fake', planLoop: () => ({ kind: 'unreachable', path: [], reason: 'x', lines: [] }), onStop: () => calls.push('stop') });
        runner.stop();
        expect(calls).toEqual([]);
        runner.start();
        runner.stop();
        expect(calls).toEqual(['stop']);
        runner._d.substrateLoopPlanner = () => ({ substrateId: 'fake', planLoop: () => ({ kind: 'unreachable', path: [], reason: 'x', lines: [] }), onStop: () => { throw new Error('bad hook'); } });
        runner.start();
        expect(() => runner.stop()).not.toThrow();
        expect(runner.isActive()).toBe(false);
    });

    // MYSTERY-BOT-WAITS (⚖ the maintainer 2026-12-22, 71e1527d): the page's answer that came as a loop ended won the case.
    describe('⛓ an answer owed (owesAnswer): the next plan waits for it, ANSWER_WAIT_MS at most', () => {
        const rigOwes = () => {
            const { game, runner } = makeGame();
            const snap = { inventory: {}, checkedLocations: [] };
            const asked = [];
            let plans = 0;
            runner._d.getSnapshot = () => snap;
            runner._d.substrateLoopPlanner = () => ({
                substrateId: 'fake',
                planLoop: (ctx) => {
                    plans += 1;
                    return ctx.checkedLocations.includes('Goal') ? { kind: 'done', path: [], reason: 'won', lines: [] }
                        : { kind: 'checks', path: PATH, reason: 'Chose: act', lines: [], key: `k${plans}` };
                },
                owesAnswer: (ctx) => { asked.push([...ctx.checkedLocations]); return owing && !ctx.checkedLocations.includes('Goal'); },
            });
            let owing = true;
            return { game, runner, snap, asked, plans: () => plans, setOwing: (v) => { owing = v; } };
        };

        it('the answer arrives during the wait: the next plan sees it, and no second loop is played', () => {
            const t = rigOwes();
            t.runner.start();
            expect(t.plans()).toBe(1);
            t.game.publish('loopState:loopReset');                    // the loop ends (its mana spent)
            vi.advanceTimersByTime(1000);
            expect(t.plans()).toBe(1);                                // still owed: not planned yet
            expect(t.asked.length).toBeGreaterThan(1);                // asked again while waiting
            t.snap.checkedLocations = ['Goal'];                       // the page's answer: the goal is checked
            vi.advanceTimersByTime(200);
            expect(t.plans()).toBe(2);
            expect(t.game.statuses.at(-1)).toMatch(/^finished/);
            expect(t.game.loopState.restartFromStart).toHaveBeenCalledTimes(1);
        });

        it('owed past ANSWER_WAIT_MS: it plans as before, the answer still owed', () => {
            const t = rigOwes();
            t.runner.start();
            t.game.publish('loopState:loopReset');
            vi.advanceTimersByTime(ANSWER_WAIT_MS - 200);
            expect(t.plans()).toBe(1);
            vi.advanceTimersByTime(400);
            expect(t.plans()).toBe(2);
            expect(t.game.loopState.restartFromStart).toHaveBeenCalledTimes(2);
        });

        it('nothing owed: the next plan comes at once, as without the hook', () => {
            const t = rigOwes();
            t.setOwing(false);
            t.runner.start();
            t.game.publish('loopState:loopReset');
            vi.advanceTimersByTime(0);
            expect(t.plans()).toBe(2);
        });

        it('a stop during the wait ends it: nothing is planned after', () => {
            const t = rigOwes();
            t.runner.start();
            t.game.publish('loopState:loopReset');
            vi.advanceTimersByTime(300);
            t.runner.stop();
            vi.advanceTimersByTime(ANSWER_WAIT_MS * 2);
            expect(t.plans()).toBe(1);
        });
    });

    // BOT-STOP-START (⚖ the maintainer 2026-12-23, bd61fad4): a step deferred behind a flush belongs to the run that made it.
    describe('⛓ a Stop and a new Start while a flush is pending: one plan chain, never two', () => {
        const rigFlush = ({ owes = () => false } = {}) => {
            const { game, runner } = makeGame();
            const flushes = [];
            let plans = 0;
            runner._d.getSnapshot = () => ({ inventory: {}, checkedLocations: [] });
            runner._d.flush = () => new Promise((resolve) => flushes.push(resolve));
            runner._d.substrateLoopPlanner = () => ({
                substrateId: 'fake',
                planLoop: () => { plans += 1; return { kind: 'checks', path: PATH, reason: 'Chose: act', lines: [], key: `k${plans}` }; },
                owesAnswer: owes,
            });
            return { game, runner, flushes, plans: () => plans };
        };

        it('the old run\'s end-of-loop flush answers after Stop + Start: it plans nothing', async () => {
            const t = rigFlush();
            t.runner.start();
            expect(t.plans()).toBe(1);
            t.game.publish('loopState:loopReset');           // loop 1 ends: its flush is pending
            expect(t.flushes).toHaveLength(1);
            t.runner.stop();
            t.runner.start();                                 // the new run plans its first loop
            expect(t.plans()).toBe(2);
            t.flushes[0]();                                   // the OLD flush answers
            await vi.advanceTimersByTimeAsync(10);
            expect(t.plans()).toBe(2);
            // The new run's own loop end still plans.
            t.game.publish('loopState:loopReset');
            t.flushes.at(-1)();
            await vi.advanceTimersByTimeAsync(10);
            expect(t.plans()).toBe(3);
        });

        it('the old run\'s answer wait (owesAnswer) does not go on in the new run', async () => {
            let owing = true;
            const t = rigFlush({ owes: () => owing });
            t.runner.start();
            t.game.publish('loopState:loopReset');
            t.flushes[0]();
            await vi.advanceTimersByTimeAsync(150);           // waiting: an answer is owed (a poll flush pending)
            expect(t.plans()).toBe(1);
            t.runner.stop();
            owing = false;
            t.runner.start();
            expect(t.plans()).toBe(2);
            for (const f of t.flushes) f();
            await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS * 2);
            expect(t.plans()).toBe(2);
        });

        it('the old run\'s mid-loop replan flush (queue completed) changes nothing in the new run', async () => {
            const t = rigFlush();
            t.game.gameState.currentMana = 50;
            t.runner.start();
            t.game.publish('loopState:queueCompleted');      // the decide waits on its flush
            t.runner.stop();
            t.runner.start();
            expect(t.plans()).toBe(2);
            t.flushes[0]();
            await vi.advanceTimersByTimeAsync(10);
            // The old decide would end "its" loop: a flush of its own, then a plan in the new run.
            for (const f of t.flushes.slice(1)) f();
            await vi.advanceTimersByTimeAsync(10);
            expect(t.flushes).toHaveLength(1);
            expect(t.plans()).toBe(2);
        });
    });

    it('⛓ with no substrate planner (null) the plan is planNextLoop\'s, exactly as before', () => {
        const a = makeGame();
        a.runner._d.substrateLoopPlanner = () => null;
        a.runner.start();
        const b = makeGame();
        b.runner.start();
        expect(a.game.paths).toEqual(b.game.paths);
        expect(a.game.statuses).toEqual(b.game.statuses);
    });
});

// ⛓ AN-3b, limit (b): the mid-loop replan of a substrate plan whose state diverged (an item arrived during the loop).
describe('LoopModeRunner — the mid-loop replan (AN-3b)', () => {
    const PATH = [
        { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Overworld', exitUsed: 'GameStart', instanceNumber: 1 },
        { type: 'customAction', actionName: 'act', params: { nodeId: 'Overworld' }, sourceRegion: 'Overworld', instanceNumber: 1 },
    ];
    const REST = [
        { type: 'regionMove', sourceRegion: 'Overworld', destinationRegion: 'Cave', exitUsed: 'In', instanceNumber: 1 },
        { type: 'customAction', actionName: 'act', params: { nodeId: 'Cave' }, sourceRegion: 'Cave', instanceNumber: 1 },
    ];
    /** A runner on a fake substrate; `inventory` is what the snapshot holds now. */
    function setUp({ mana = 40 } = {}) {
        const { game, runner } = makeGame({ substrate: () => true });
        const contexts = [];
        const state = { inventory: {}, path: [] };
        runner._d.substrateLoopPlanner = () => ({
            substrateId: 'fake',
            planLoop: (ctx) => {
                contexts.push(ctx);
                return ctx.continueFrom
                    ? { kind: 'checks', path: REST, reason: 'Chose: cave', lines: ['Chose: cave'], key: 'k2' }
                    : { kind: 'checks', path: PATH, reason: 'Chose: act', lines: ['Chose: act'], key: 'k1' };
            },
        });
        runner._d.getSnapshot = () => ({ inventory: { ...state.inventory }, checkedLocations: [] });
        game.gameState.currentMana = mana;
        game.gameState.getCurrentRegion = () => 'Overworld';
        game.gameState.getPath = () => state.path;
        const setPath = game.gameState.setPath;
        game.gameState.setPath = (p) => { state.path = p; setPath(p); };
        game.gameState.appendToPath = (rest) => { state.path = [...state.path, ...rest]; };
        game.loopState.resumeProcessing = vi.fn();
        return { game, runner, contexts, state };
    }

    it('an item arrived during the loop and mana is left: plan the rest from the player\'s region, append it, resume — no new loop', () => {
        const { game, runner, contexts, state } = setUp();
        runner.start();
        expect(runner.getLoopCount()).toBe(1);
        state.inventory = { Boost: 1 };
        game.publish('loopState:queueCompleted');
        expect(contexts).toHaveLength(2);
        expect(contexts[1].continueFrom).toEqual({ region: 'Overworld', mana: 40 });
        expect(contexts[1].inventory).toEqual({ Boost: 1 });
        expect(state.path.map((e) => e.destinationRegion ?? e.sourceRegion)).toEqual(['Overworld', 'Overworld', 'Cave', 'Cave']);
        expect(game.loopState.resumeProcessing).toHaveBeenCalledTimes(1);
        expect(game.loopState.restartFromStart).toHaveBeenCalledTimes(1);
        expect(runner.getLoopCount()).toBe(1);
        expect(runner.getReplanCount()).toBe(1);
        expect(game.paths).toHaveLength(1); // the queue is added to, not written anew
        expect(runner.getLastPlan().reason).toMatch(/replanned mid-loop/);
        // the continuation's own end, nothing new received: the loop ends, the next one is planned
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(runner.getLoopCount()).toBe(2);
        expect(contexts.at(-1).continueFrom).toBeUndefined();
    });

    it('nothing received: the queue\'s end ends the loop exactly as before (no replan)', () => {
        const { game, runner, contexts } = setUp();
        runner.start();
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(contexts.filter((c) => c.continueFrom)).toHaveLength(0);
        expect(game.loopState.resumeProcessing).not.toHaveBeenCalled();
        expect(runner.getLoopCount()).toBe(2);
    });

    it('no mana left: no replan', () => {
        const { game, runner, contexts, state } = setUp({ mana: 0 });
        runner.start();
        state.inventory = { Boost: 1 };
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(contexts.filter((c) => c.continueFrom)).toHaveLength(0);
        expect(runner.getLoopCount()).toBe(2);
    });

    it('⛓ a non-substrate world never replans: its queue\'s end ends the loop as before', () => {
        const { game, runner } = makeGame();
        game.loopState.resumeProcessing = vi.fn();
        runner._d.substrateLoopPlanner = () => null;
        runner._d.getSnapshot = () => ({ inventory: { Anything: 5 } });
        runner.start();
        const before = game.paths.length;
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(game.loopState.resumeProcessing).not.toHaveBeenCalled();
        expect(game.paths.length).toBe(before + 1); // a NEW loop's path, not an appended one
        expect(runner.getReplanCount()).toBe(0);
    });
});

describe('⚖ the maintainer 2026-12-27, 0b3baa54: walks paid by the step are priced before the bot decides', () => {
    /** `prices`: what the whole path costs, null as long as its walks aren't planned. */
    function waiting(cost = 20) {
        const { game, runner } = makeGame();
        const asked = [];
        let ready = null, planned = false;
        game.exits.add('Menu:GameStart');
        game.locations.add('Gate');
        game.loopState.costOfPath = (path) => { asked.push(kinds(path)); return planned ? cost : null; };
        game.loopState.whenPathPlanned = vi.fn(() => new Promise((r) => { ready = r; }));
        return { game, runner, asked, plan: async () => { planned = true; ready(); await vi.advanceTimersByTimeAsync(0); } };
    }

    it('it waits, says nothing about it, and then plays by the new price', async () => {
        const { game, runner, plan } = waiting();
        runner.start();
        await vi.advanceTimersByTimeAsync(5000);
        expect([game.statuses, game.paths, runner.isActive(), game.loopState.whenPathPlanned.mock.calls.map(([p]) => kinds(p))])
            .toEqual([[], [], true, [['move:Overworld', 'check:Gate']]]);
        await plan();
        expect(game.paths.map(kinds)).toEqual([['move:Overworld', 'check:Gate']]);
        expect(runner.getLastPlan()).toMatchObject({ cost: 20, affordable: true });
    });
    it('`nextPlan`, for who asks without a run: a promise until the prices are there, then the plan; any other error comes through', async () => {
        const { game, runner, plan } = waiting();
        const first = runner.nextPlan();
        expect([Object.keys(first), typeof first.wait.then, runner.isActive()]).toEqual([['wait'], 'function', false]);
        await plan();
        await first.wait;
        expect(runner.nextPlan().plan).toMatchObject({ kind: 'check', cost: 20 });
        expect(runner.nextPlan({ target: null }).plan.kind).toBe('done');
        expect([game.paths, game.statuses]).toEqual([[], []]);
        expect(() => runner.nextPlan({ costOfPath: () => { throw new Error('no'); } })).toThrow('no');
        game.loopState.costOfPath = () => null;
        expect(() => runner._view().costOfPath([])).toThrow(/no price yet/); // a stray one names itself
    });
    it('the price decides whether the loop fits', async () => {
        const { game, runner, plan } = waiting(150); // over the pool of 100; `_calculateActionCost` says 20
        runner.start();
        await plan();
        expect([runner.getLastPlan().affordable, game.statuses.at(-1)]).toEqual([false, expect.stringContaining('costs 150')]);
    });
    it('stopped while it waits: it stays stopped, and a new start waits for itself', async () => {
        const { game, runner, plan } = waiting();
        runner.start();
        runner.stop();
        await plan();
        expect(game.paths).toEqual([]);
        runner.start();
        expect(game.paths.length).toBe(1);
    });
    it('a random task is drawn once, though it is planned twice', async () => {
        const { game, runner, asked, plan } = waiting();
        const drawn = vi.fn().mockReturnValueOnce(0.9).mockReturnValue(0);
        runner._d.getStrategy = () => 'random';
        runner._d.random = drawn;
        runner._d.isLocationCheckable = () => true;
        runner._d.locationsOf = (r) => (r === 'Overworld' ? ['Gate', 'Gate2'] : []);
        game.locations.add('Gate2');
        runner.start();
        await plan();
        expect([drawn.mock.calls.length, asked, kinds(game.paths[0]).at(-1)]).toEqual([1, [asked[0], asked[0]], 'check:Gate2']);
    });
});

describe('⚖ the maintainer 2026-12-30, 3b634186: an exit that a walk found no way to is put aside', () => {
    // Menu has two exits to the place of the target; Side has a check of its own
    function twoWays({ exits = { Menu: [{ name: 'Near', to: 'Overworld' }, { name: 'Far', to: 'Overworld' }] }, locations = { Overworld: ['Gate'] }, hidden = [] } = {}) {
        const { game, runner } = makeGame();
        game.snapshot = { inventory: {}, checkedLocations: [], events: [] };
        Object.assign(runner._d, {
            exitsOf: (r) => exits[r] ?? [], locationsOf: (r) => locations[r] ?? [], getSnapshot: () => game.snapshot,
            discovery: { isExitDiscovered: () => true, isLocationDiscovered: (l) => !hidden.includes(l) },
        });
        const refuse = (more = {}) => {
            game.publish('loopState:botWalkFailed', { region: 'Menu', action: game.paths.at(-1).find((e) => e.type === 'regionMove'), reason: 'no way', retry: false, noWay: 'none', ...more });
            vi.advanceTimersByTime(0);
        };
        const exitsNamed = () => game.paths.map((p) => p.filter((e) => e.type === 'regionMove').map((e) => e.exitUsed).join());
        return { game, runner, refuse, exitsNamed };
    }

    it('the next loop takes the other exit; with none left the run finishes and names both, once each', () => {
        const { game, runner, refuse, exitsNamed } = twoWays();
        runner.start();
        refuse();
        expect(exitsNamed()).toEqual(['Near', 'Far']);
        refuse({ noWay: 'gaveUp' });
        expect(exitsNamed()).toEqual(['Near', 'Far']);
        expect(game.statuses.at(-1)).toBe('finished — 2 loops; put aside: Near and Far');
        expect([runner.isActive(), runner._d.onFinished.mock.calls.length]).toEqual([false, 1]);
    });
    it('put aside too when the answer has no reason, as for the only exit to a place: told in the words of any failed walk', () => {
        const { game, runner, refuse, exitsNamed } = twoWays({ exits: { Menu: [{ name: 'Near', to: 'Overworld' }] } });
        runner.start();
        refuse({ reason: undefined, retry: undefined });
        expect([exitsNamed(), runner.isActive()]).toEqual([['Near'], false]);
        expect(game.statuses.slice(-2)).toEqual([expect.stringMatching(/^loop 1 ended early \(its walk failed\): /), 'finished — 1 loop; put aside: Near']);
    });
    it('it comes back when an item or an event has come, and in no state twice', () => {
        const { game, runner, refuse, exitsNamed } = twoWays();
        const newLoop = () => { game.publish('loopState:loopReset'); vi.advanceTimersByTime(0); };
        runner.start();
        refuse();
        game.snapshot = { ...game.snapshot, inventory: { Key: 1 } };
        newLoop();
        expect(exitsNamed()).toEqual(['Near', 'Far', 'Near']);
        refuse();
        game.snapshot = { ...game.snapshot, events: ['broken'] };
        newLoop();
        refuse();
        newLoop();
        expect(exitsNamed().slice(3)).toEqual(['Far', 'Near', 'Far', 'Far']);
        const tried = runner.getPutAside().map(({ name, state }) => `${name} ${state}`);
        expect(new Set(tried).size).toBe(tried.length);
    });
    it('the only exit there is taken as soon as it opens: an item, an event, a place opened without one; no other loop tries it', () => {
        const opens = { item: (g) => { g.snapshot = { ...g.snapshot, inventory: { Key: 1 } }; }, event: (g) => { g.snapshot = { ...g.snapshot, events: ['broken'] }; }, rock: (g) => { g.opened = 1; } };
        for (const open of Object.values(opens)) {
            const { game, runner, refuse, exitsNamed } = twoWays({ exits: { Menu: [{ name: 'Near', to: 'Overworld' }, { name: 'Door', to: 'Side' }] }, locations: { Overworld: ['Gate'], Side: ['Chest', 'Vase'] } });
            runner._d.openedIn = (region) => (region === 'Menu' ? game.opened : 0);
            const newLoop = () => { game.publish('loopState:loopReset'); vi.advanceTimersByTime(0); };
            runner.start();
            refuse();
            newLoop();
            expect(exitsNamed()).toEqual(['Near', 'Door', 'Door']);
            open(game);
            newLoop();
            expect([exitsNamed().at(-1), runner.isActive()]).toEqual(['Near', true]);
            runner.stop();
        }
    });
    it('its state is the items held and the events met: not the checks, nor an item with none left', () => {
        const of = (more) => heldState({ inventory: { B: 1, A: 2 }, events: ['e'], checkedLocations: [], ...more });
        expect([of({ checkedLocations: ['x'] }), of({ inventory: { A: 2, B: 1, C: 0 } })]).toEqual([of(), of()]);
        expect(new Set([of(), of({ inventory: { A: 1, B: 1 } }), of({ events: [] }), of({ flags: ['f'] })]).size).toBe(4);
    });
    it('no way to the target: another open check first, then what is hidden, then the end', () => {
        const { game, runner, refuse } = twoWays({ exits: { Menu: [{ name: 'Near', to: 'Overworld' }, { name: 'Door', to: 'Side' }] }, locations: { Overworld: ['Gate'], Side: ['Chest', 'Vase'] }, hidden: ['Vase'] });
        runner.start();
        refuse();
        expect(kinds(game.paths.at(-1))).toEqual(['move:Side', 'check:Chest']);
        game.checked.add('Chest');
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(kinds(game.paths.at(-1))).toEqual(['move:Side', 'explore:Side']);
        runner._d.discovery.isLocationDiscovered = () => true;
        game.checked.add('Vase');
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(0);
        expect(game.statuses.at(-1)).toBe('finished — 3 loops; put aside: Near');
    });
    it('an exit to a place that something else leads to is not named at the end', () => {
        const { game, runner, refuse } = twoWays();
        runner.start();
        refuse();
        game.checked.add('Gate');
        game.publish('loopState:queueCompleted');
        vi.advanceTimersByTime(0);
        expect(game.statuses.at(-1)).toBe('finished — 2 loops');
    });
    it('forgotten at Stop and at Play, not at a new loop nor between two Steps', () => {
        const { game, runner, refuse, exitsNamed } = twoWays();
        runner.start();
        refuse();
        game.publish('loopState:loopReset');
        vi.advanceTimersByTime(0);
        expect(exitsNamed()).toEqual(['Near', 'Far', 'Far']);
        runner.stop();
        runner.start({ once: true });
        refuse();
        runner.start({ once: true });
        expect(exitsNamed().slice(3)).toEqual(['Near', 'Far']);
        refuse();
        runner.start();
        expect(exitsNamed().at(-1)).toBe('Near');
    });
    it('any other refusal ends the run, and a walk to something else puts nothing aside', () => {
        for (const more of [{ noWay: undefined }, { action: { type: 'locationCheck', locationName: 'Gate' } }, { action: { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: 'Overworld' } }]) {
            const { game, runner, refuse } = twoWays();
            runner.start();
            refuse(more);
            expect([game.statuses.at(-1), runner.getPutAside(), runner.isActive()]).toEqual(['stopped — the Bot block in Menu: no way', [], false]);
        }
    });
});

describe('a level of several parts', () => {
    const inner = (e) => e.type === 'regionMove' && e.sourceRegion !== 'Menu';
    it('hides something while any part in reach does', () => {
        const { game, runner } = makeGame();
        game.loopState.partsInReach = (r) => (r === 'Hall' ? ['Hall', 'Overworld'] : [r]);
        expect(runner._view().hasHidden('Hall')).toBe(true);
        game.locations.add('Gate');
        expect(runner._view().hasHidden('Hall')).toBe(false);
    });
    it.each([['a check', { type: 'locationCheck', locationName: 'Gate', sourceRegion: 'Overworld' }], ['an Explore', { type: 'customAction', actionName: 'explore', sourceRegion: 'Overworld' }]])(
        'the price is asked with the moves between its parts, before %s', (_, goal) => {
            const { game, runner } = makeGame();
            const move = (from, to) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to }), path = [move('Menu', 'Hall'), move('Hall', 'Overworld'), goal];
            game.loopState.isInnerMove = (e) => e.type === 'regionMove' && e.sourceRegion !== 'Menu';
            game.loopState.costOfPath = vi.fn(() => 7);
            expect(runner._view().costOfPath(path)).toBe(7);
            expect(game.loopState.costOfPath.mock.calls).toEqual([[path]]);
        });
});
