/**
 * Tests for the walkTo SOLVER path in loopState (loops-mode rework
 * Phase 4; re-homed onto the Bot radio in M6).
 *
 * Substrates whose loopSupport declares executeVia: 'solver' (bounce)
 * get their regionMove / locationCheck queue actions executed by the
 * substrate's playback bot: the queue parks, walkTo is dispatched, and
 * the resulting locationCheck / regionChanged event completes the action.
 *
 * M6: the ONE trigger is a block set to 'bot' — hence the explicit
 * setBlockMode in the fixture. Before M6 these actions ran from an
 * unconditional fall-through at the end of the frame dispatch, which is
 * why the suite used to pin defaultBlockMode instead. The Bot-branch
 * dispatch matrix and the mode plumbing live in blockModes.test.js;
 * this suite covers the walkTo mechanics themselves.
 */
import {
    describe,
    it,
    expect,
    beforeEach,
    beforeAll,
    afterAll,
    vi,
} from 'vitest';
import {
    installRafShim,
    uninstallRafShim,
    makeTicker,
    makeStubStateManager,
} from './testHarness.js';
import { LoopState } from './loopState.js';
import { GameState } from '../gameState/state.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { NO_LEVELS } from './levelBlocks.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { Noiz2saBotProxy } from '../noiz2saSubstrate/noiz2saBotProxy.js';

beforeAll(installRafShim);
afterAll(uninstallRafShim);

function makeFunctionalBus() {
    const subs = new Map();
    const events = [];
    return {
        events,
        subscribe: (name, cb) => {
            if (!subs.has(name)) subs.set(name, []);
            subs.get(name).push(cb);
            return () => {
                const list = subs.get(name);
                if (!list) return;
                const i = list.indexOf(cb);
                if (i !== -1) list.splice(i, 1);
            };
        },
        unsubscribe: (name, cb) => {
            const list = subs.get(name);
            if (!list) return;
            const i = list.indexOf(cb);
            if (i !== -1) list.splice(i, 1);
        },
        publish: (name, data) => {
            events.push({ name, data });
            (subs.get(name) ?? []).slice().forEach((cb) => cb(data));
        },
    };
}

describe('Bot-backed queue execution (loopSupport.executeVia = solver)', () => {
    let loopState, gs, bus;
    let tick;
    let dispatcherPublishes, checked;
    const walkToCalls = [];
    const stopCalls = [];
    let controller;

    beforeEach(() => {
        const dispatcher = {
            publish: (eventName, eventData, opts) => {
                dispatcherPublishes.push({ method: 'publish', eventName, eventData, opts });
            },
            publishToNextModule: (moduleName, eventName, eventData, opts) => {
                dispatcherPublishes.push({ method: 'publishToNextModule', eventName, eventData, opts });
            },
        };
        dispatcherPublishes = [];
        checked = [];
        bus = makeFunctionalBus();
        gs = new GameState(bus);
        loopState = new LoopState();
        loopState.setDependencies({
            eventBus: bus,
            stateManager: makeStubStateManager({ checkedLocations: checked }),
            dispatcher,
            gameState: {
                getState: () => gs,
                getPath: () => gs.getPath(),
                getCurrentRegion: () => gs.getCurrentRegion(),
                getCurrentMana: () => gs.getCurrentMana(),
                getMaxMana: () => gs.getMaxMana(),
                refillMana: () => gs.refillMana(),
                clearPath: () => gs.clearPath(),
                addLocationCheck: (l, r, sd) => gs.addLocationCheck(l, r, sd),
                addCustomAction: (a, p) => gs.addCustomAction(a, p),
                removePathEntry: (idx) => gs.removePathEntry(idx),
                trimPath: (r, i) => gs.trimPath(r, i),
            },
        });
        gs.setStartRegions(['Menu']);
        gs.setCurrentRegion('Menu');
        // Blocks outside the one under test resolve from the default; keep
        // it off Record so no unrelated block parks for hand-play.
        loopState.defaultBlockMode = 'playback';
        tick = makeTicker();
        walkToCalls.length = 0;
        stopCalls.length = 0;
        controller = {
            walkTo: (target) => walkToCalls.push(target),
            stop: () => stopCalls.push('stop'),
        };

        try { substrateRegistry.clear?.(); } catch { /* ignore */ }
        substrateRegistry.register?.({
            id: 'bounce_test',
            label: 'Bounce Test',
            panelComponentType: 'bounceTestPanel',
            loadRegionEvent: 'bounceTest:loadRegion',
            getPlaybackController: () => controller,
            loopSupport: {
                queueActions: ['regionMove', 'locationCheck'],
                executeVia: 'solver',
                manual: true,
            },
        });
        try { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getRegionInfo'); } catch { /* ignore */ }
        centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (region) => {
            if (region === 'bounceRegion') {
                return { substrate: 'bounce_test', label: 'Bounce Test', manaEnabled: false };
            }
            return null;
        });

        // Deterministic costs: region moves 10, location checks 20.
        loopState.setCostDataManager({
            isLoaded: () => true,
            getRegionCost: () => 10,
            getLocationCost: () => 20,
            getRegionXpEffect: () => 'cost',
        });
    });

    // Queue: regionMove(Menu→bounceRegion) [0], locationCheck 'Coin' [1],
    // regionMove(bounceRegion→after) [2]. Park the cursor on entry 1.
    // Entries 1 and 2 are the bounceRegion#1 block (the leaving move is
    // rendered inside its SOURCE block), which M6 needs set to 'bot' for
    // the solver to be dispatched at all. Pass mode=null to leave the
    // block on whatever the default/legacy state resolves to.
    function setupBounceQueue(cursorIndex = 1, mode = 'bot') {
        gs.updatePath('bounceRegion', 'go', 'Menu');
        gs.addLocationCheck('Coin', 'bounceRegion');
        gs.updatePath('after', 'bounceRegion__east', 'bounceRegion');
        if (mode) loopState.setBlockMode('bounceRegion', 1, mode);
        loopState.currentActionIndex = cursorIndex;
        loopState.currentAction = loopState.getActionQueue()[cursorIndex];
        loopState.isProcessing = true;
    }

    // `one-explore1`: the row under way is taken out (✕, "Trim Path", another queue). This game cannot hold its walk (`hold`), so it is stopped.
    describe('the row under way is removed', () => {
        const state = () => [loopState.getProcessingState(), loopState._botExecutedAction, stopCalls.length, gs.getPath().length];

        /** The queue is `Coin`, the only row, in the start region `region`; it runs, one frame in. */
        function onlyRow(region, mode) {
            gs.setStartRegions([region]);
            gs.setCurrentRegion(region);
            gs.setLoopModeActive(true); // a check may stand first in the queue
            gs.clearPath();
            gs.addLocationCheck('Coin', region);
            loopState.setBlockMode(region, 1, mode);
            loopState.startProcessing();
            tick(loopState);
            expect(loopState.getProcessingState()).toBe('running');
        }

        it('the only one: the game is stopped once, Loops stands still, and a new row with Start is played', () => {
            onlyRow('bounceRegion', 'bot');
            expect(walkToCalls).toHaveLength(1);
            gs.removePathEntry(0);
            expect(state()).toEqual(['idle', null, 1, 0]);
            const mana = gs.getCurrentMana();
            for (let i = 0; i < 5; i++) tick(loopState);
            expect([...state(), gs.getCurrentMana(), walkToCalls.length]).toEqual(['idle', null, 1, 0, mana, 1]);
            gs.addLocationCheck('Gem', 'bounceRegion');
            loopState.startProcessing();
            tick(loopState);
            expect(walkToCalls.map((t) => t.name)).toEqual(['Coin', 'Gem']);
            loopState._handleBotWake_locationCheck('Gem');
            expect(gs.getCurrentMana()).toBe(mana - 20);
        });

        it('the last one of its block, with a row left before it: the game is stopped, and nothing is walked', () => {
            onlyRow('bounceRegion', 'bot');
            gs.addLocationCheck('Gem', 'bounceRegion');
            loopState._handleBotWake_locationCheck('Coin');
            tick(loopState);
            expect(walkToCalls.map((t) => t.name)).toEqual(['Coin', 'Gem']);
            const stops = stopCalls.length, mana = gs.getCurrentMana();
            gs.removePathEntry(1);
            for (let i = 0; i < 5; i++) tick(loopState);
            expect([loopState._botExecutedAction, stopCalls.length, gs.getPath().length, loopState.getProcessingState() === 'running']).toEqual([null, stops + 1, 1, false]);
            expect([walkToCalls.length, gs.getCurrentMana()]).toEqual([2, mana]);
        });

        it('one that only the timer plays, the only one: Loops stands still, and nothing more is paid', () => {
            onlyRow('Menu', 'playback');
            gs.removePathEntry(0);
            const mana = gs.getCurrentMana();
            expect(state()).toEqual(['idle', null, 0, 0]);
            for (let i = 0; i < 50; i++) tick(loopState);
            expect([...state(), gs.getCurrentMana(), walkToCalls.length]).toEqual(['idle', null, 0, 0, mana, 0]);
            expect(dispatcherPublishes.filter((d) => /locationCheck/.test(d.eventName))).toEqual([]);
        });
    });

    it('parks on a locationCheck and dispatches walkTo for the location', () => {
        setupBounceQueue(1);
        tick(loopState);
        expect(walkToCalls).toEqual([{ kind: 'location', name: 'Coin' }]);
        expect(loopState._botExecutedAction).not.toBeNull();
        // Parked, not stopped: isProcessing stays true, no RAF runs.
        expect(loopState.isProcessing).toBe(true);
        expect(loopState._animationFrameId).toBeNull();
    });

    it('parks on a regionMove and dispatches walkTo for the exit', () => {
        setupBounceQueue(2);
        tick(loopState);
        expect(walkToCalls).toEqual([{ kind: 'exit', name: 'bounceRegion__east' }]);
    });

    // loop-mode-bot — the NAMED STOP: a refusal (sync false, or a late
    // playback:walkFailed) must never leave the block parked forever.
    it('a walkTo that answers false is a named stop with the controller\'s reason', () => {
        controller.walkTo = (target) => { walkToCalls.push(target); return false; };
        controller.lastRefusal = 'only the JS runtime has feet';
        setupBounceQueue(1);
        tick(loopState);
        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState.isProcessing).toBe(false);
        expect(loopState.isPaused).toBe(true);
        const failed = bus.events.filter((e) => e.name === 'loopState:botWalkFailed');
        expect(failed).toHaveLength(1);
        expect(failed[0].data).toMatchObject({ region: 'bounceRegion', reason: 'only the JS runtime has feet' });
    });

    it('a late playback:walkFailed for the parked walk is the same named stop', () => {
        setupBounceQueue(1);
        tick(loopState);
        expect(loopState._botExecutedAction).not.toBeNull();
        bus.publish('playback:walkFailed', { substrate: 'bounce_test', target: { kind: 'location', name: 'Coin' }, reason: 'gave up' });
        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState.isPaused).toBe(true);
        expect(stopCalls).toEqual(['stop']);
        expect(bus.events.find((e) => e.name === 'loopState:botWalkFailed')?.data.reason).toBe('gave up');
    });

    it('a walkFailed for another substrate or target leaves the park alone', () => {
        setupBounceQueue(1);
        tick(loopState);
        bus.publish('playback:walkFailed', { substrate: 'maze', target: { kind: 'location', name: 'Coin' }, reason: 'x' });
        bus.publish('playback:walkFailed', { substrate: 'bounce_test', target: { kind: 'location', name: 'Other' }, reason: 'x' });
        expect(loopState._botExecutedAction).not.toBeNull();
        expect(bus.events.some((e) => e.name === 'loopState:botWalkFailed')).toBe(false);
    });

    it('listens for walkFailed only while a walk is parked', () => {
        const listening = () => !!loopState._botWalkFailedListener;
        expect(listening()).toBe(false);
        setupBounceQueue(1);
        tick(loopState);
        expect(listening()).toBe(true);
        loopState._handleBotWake_locationCheck('Coin');
        expect(listening()).toBe(false);
    });

    it('a walkFailed with no walk parked is ignored', () => {
        bus.publish('playback:walkFailed', { substrate: 'bounce_test', reason: 'x' });
        expect(bus.events.some((e) => e.name === 'loopState:botWalkFailed')).toBe(false);
    });

    it('completes the locationCheck when its check event arrives, charging the fallback cost', () => {
        setupBounceQueue(1);
        tick(loopState);
        const manaBefore = gs.getCurrentMana();
        const xpBefore = loopState.getRegionXP('bounceRegion').xp;

        loopState._handleBotWake_locationCheck('Coin');

        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(true);
        expect(gs.getCurrentMana()).toBe(manaBefore - 20);
        // M6: the spend routes through _chargeLiveAction, so it awards region
        // XP 1:1 like every other spend. The direct deductMana it replaced
        // awarded none — a bot could grind a region forever without it
        // getting any cheaper.
        expect(loopState.getRegionXP('bounceRegion').xp).toBe(xpBefore + 20);
        // Cursor advanced to the leaving regionMove.
        expect(loopState.currentActionIndex).toBe(2);
    });

    // An event the game reports to the state manager itself: only the snapshot shows it, no `user:locationCheck` comes.
    describe('a check that only the snapshot shows', () => {
        const told = async (...names) => { checked.push(...names); bus.publish('stateManager:snapshotUpdated', {}); await null; };
        const done = () => bus.events.filter((e) => e.name === 'loopState:actionCompleted').map((e) => e.data.action.locationName ?? e.data.action.exitUsed);

        it('finishes the parked entry once, at the price of any check, and the queue goes on', async () => {
            setupBounceQueue(1);
            tick(loopState);
            const mana = gs.getCurrentMana();
            await told('Coin');
            await told();
            loopState._handleBotWake_locationCheck('Coin');
            expect(done()).toEqual(['Coin']);
            expect(gs.getCurrentMana()).toBe(mana - 20);
            expect(loopState.currentActionIndex).toBe(2);
            expect(dispatcherPublishes).toEqual([]); // the state manager has it: it is not sent again
            tick(loopState);
            expect(walkToCalls).toEqual([{ kind: 'location', name: 'Coin' }, { kind: 'exit', name: 'bounceRegion__east' }]);
        });

        // The check may be somebody else's, the Bot still on its way.
        it.each([
            ['the way out follows: its walk takes the place of this one', { way: true, stops: 0 }],
            ['the queue ends here: the Bot stops', { stops: 1 }],
            ['an explore follows, which the player does by hand: the Bot stops', { explore: true, stops: 1 }],
            ['a Step ends here: the Bot stops', { way: true, step: true, stops: 1 }],
            ['a check in another part of the level follows: its walk takes the place of this one', { part: true, stops: 0 }],
        ])('%s', async (_, { way, explore, step, part, stops }) => {
            if (part) {
                loopState._levels = { ...NO_LEVELS, groups: new Map([['bounceRegion', ['bounceRegion', 'bouncePart']]]), keyOf: (r) => (r === 'bouncePart' ? 'bounceRegion' : r), partsOf: (k) => (k === 'bounceRegion' ? ['bounceRegion', 'bouncePart'] : [k]) };
                centralRegistry.registerPublicFunction('procgenPlayer', 'getRegionInfo', (r) => (r?.startsWith('bounce') ? { substrate: 'bounce_test', label: 'Bounce Test', manaEnabled: false } : null));
            }
            gs.updatePath('bounceRegion', 'go', 'Menu');
            gs.addLocationCheck('Coin', 'bounceRegion');
            if (explore) gs.addCustomAction('explore', { regionName: 'bounceRegion' });
            if (part) gs.addLocationCheck('Second coin', 'bouncePart');
            if (way) gs.updatePath('after', 'bounceRegion__east', 'bounceRegion');
            loopState.setBlockMode('bounceRegion', 1, 'bot');
            loopState.currentActionIndex = 1;
            loopState.currentAction = loopState.getActionQueue()[1];
            loopState.isProcessing = true;
            tick(loopState);
            loopState._stepMode = step === true;
            await told('Coin');
            expect(done()).toEqual(['Coin']);
            expect(stopCalls).toHaveLength(stops);
        });

        it('the walk it replaced can neither finish nor fail the next entry (Noiz2sa\'s own controller)', async () => {
            controller = new Noiz2saBotProxy({ eventBus: bus, controlEvent: 'test:control', botOptions: () => ({ speed: 1 }) });
            const sent = () => bus.events.filter((e) => e.name === 'test:control').map((e) => [e.data.method, e.data.args?.[0]?.name].filter(Boolean).join(' '))
                .filter((m) => /^(walkTo|stop)/.test(m));
            setupBounceQueue(1);
            tick(loopState);
            await told('Coin');
            const late = () => {
                bus.publish('playback:walkFailed', { substrate: 'bounce_test', target: { kind: 'location', name: 'Coin' }, reason: 'late' });
                loopState._handleBotWake_locationCheck('Coin');
            };
            late(); // before the next walk begins
            tick(loopState);
            late(); // and while it is under way
            expect(loopState._botExecutedAction?.exitUsed).toBe('bounceRegion__east');
            expect([loopState.isProcessing, done()]).toEqual([true, ['Coin']]);
            expect(sent()).toEqual(['walkTo Coin', 'walkTo bounceRegion__east']);
        });

        it('another location\'s check, or a snapshot without news, leaves the walk alone', async () => {
            setupBounceQueue(1);
            tick(loopState);
            await told();
            await told('Other');
            expect(done()).toEqual([]);
            expect(loopState._botExecutedAction?.locationName).toBe('Coin');
        });

        it('one that comes while another entry runs finishes nothing; its own turn passes it over, with no walk and no price', async () => {
            gs.updatePath('bounceRegion', 'go', 'Menu');
            gs.addLocationCheck('First', 'bounceRegion');
            gs.addLocationCheck('Coin', 'bounceRegion');
            gs.updatePath('after', 'bounceRegion__east', 'bounceRegion');
            loopState.setBlockMode('bounceRegion', 1, 'bot');
            loopState.currentActionIndex = 1;
            loopState.currentAction = loopState.getActionQueue()[1];
            loopState.isProcessing = true;
            tick(loopState);
            const mana = gs.getCurrentMana();
            await told('Coin');
            expect(done()).toEqual([]);
            await told('First');
            expect(done()).toEqual(['First']);
            expect(loopState.currentActionIndex).toBe(3);
            tick(loopState);
            expect(walkToCalls.map((t) => t.name)).toEqual(['First', 'bounceRegion__east']);
            expect(gs.getCurrentMana()).toBe(mana - 20);
        });

        it('one that is there when the queue begins with it: passed over as well', async () => {
            setupBounceQueue(1);
            checked.push('Coin');
            loopState._stepMode = true; // a Step goes on to what there is to do
            vi.spyOn(loopState, '_resumeFrameLoopIfProcessing');
            const mana = gs.getCurrentMana();
            tick(loopState);
            expect(loopState._resumeFrameLoopIfProcessing).toHaveBeenCalledTimes(1); // the next entry's turn is asked for
            expect(loopState.currentActionIndex).toBe(2);
            expect(loopState.isProcessing).toBe(true);
            expect(gs.getCurrentMana()).toBe(mana);
            expect([done(), dispatcherPublishes]).toEqual([[], []]);
            tick(loopState);
            expect(walkToCalls.map((t) => t.name)).toEqual(['bounceRegion__east']);
        });

        it('one a Bot that acts at once finds checked: finished once at the normal price, a late report changes nothing', () => {
            const entry = substrateRegistry.get('bounce_test');
            substrateRegistry.clear();
            substrateRegistry.register({ ...entry, loopSupport: { ...entry.loopSupport, botActsAtOnce: true } });
            setupBounceQueue(1);
            checked.push('Coin');
            const mana = gs.getCurrentMana();
            tick(loopState);
            loopState._handleBotWake_locationCheck('Coin');
            expect(done()).toEqual(['Coin']);
            expect(gs.getCurrentMana()).toBe(mana - 20);
            expect(loopState.currentActionIndex).toBe(2);
            tick(loopState);
            expect(walkToCalls.map((t) => t.name)).toEqual(['bounceRegion__east']);
            expect(dispatcherPublishes).toEqual([]);
        });

        it('Auto-restart: a queue of nothing else ends its pass free, and rests', () => {
            gs.setStartRegions(['bounceRegion']);
            gs.setCurrentRegion('bounceRegion');
            gs.setLoopModeActive(true); // a check may stand first in the queue
            gs.clearPath();
            gs.addLocationCheck('Coin', 'bounceRegion');
            loopState.setBlockMode('bounceRegion', 1, 'bot');
            loopState.setAutoRestartQueue(true);
            checked.push('Coin');
            const mana = gs.getCurrentMana();
            loopState.startProcessing();
            for (let i = 0; i < 5; i++) tick(loopState);
            expect(loopState.getProcessingState()).toBe('completed');
            expect(bus.events.filter((e) => e.name === 'loopState:queueCompleted').map((e) => e.data.reason)).toEqual(['zeroCostPass']);
            expect(bus.events.some((e) => e.name === 'loopState:loopReset')).toBe(false);
            expect([walkToCalls, gs.getCurrentMana()]).toEqual([[], mana]);
        });

        it('during a pause it finishes nothing; Resume passes it over', async () => {
            setupBounceQueue(1);
            tick(loopState);
            loopState.stopProcessing();
            await told('Coin');
            expect(done()).toEqual([]);
            loopState.resumeProcessing();
            tick(loopState);
            expect(loopState.currentActionIndex).toBe(2);
            expect(walkToCalls).toHaveLength(1);
        });

        it('whoever stops the queue on the same snapshot is first: nothing is finished', async () => {
            setupBounceQueue(1);
            tick(loopState);
            bus.subscribe('stateManager:snapshotUpdated', () => loopState.stopProcessing());
            await told('Coin');
            expect(done()).toEqual([]);
            expect(loopState.currentActionIndex).toBe(1);
        });
    });

    it('ignores checks for other locations while parked', () => {
        setupBounceQueue(1);
        tick(loopState);
        loopState._handleBotWake_locationCheck('Some Other Loc');
        expect(loopState._botExecutedAction).not.toBeNull();
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(false);
    });

    it('completes the regionMove on arrival WITHOUT re-dispatching user:regionMove', () => {
        setupBounceQueue(2);
        tick(loopState);
        const manaBefore = gs.getCurrentMana();

        bus.publish('gameState:regionChanged', { newRegion: 'after' });

        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState.actionQueueManager.isCompleted(2)).toBe(true);
        expect(gs.getCurrentMana()).toBe(manaBefore - 10);
        // The bridge already moved the player — the duplicate dispatch
        // is suppressed (same as substrate delegation).
        const regionMoves = dispatcherPublishes.filter(
            (p) => p.eventName === 'user:regionMove',
        );
        expect(regionMoves).toEqual([]);
        // loop:moveCompleted still fires for discovery.
        expect(dispatcherPublishes.some((p) => p.eventName === 'loop:moveCompleted')).toBe(true);
    });

    it('a walk that always ends in another room can\'t go round by itself, though it costs nothing: each one more needs the player to come back', () => {
        setupBounceQueue(2);
        loopState._calculateActionCost = () => 0;
        const seen = [];
        for (let back = 0; back < 3; back += 1) {
            tick(loopState);
            bus.publish('gameState:regionChanged', { newRegion: 'elsewhere', oldRegion: 'bounceRegion', exitName: 'west' });
            for (let i = 0; i < 50; i += 1) tick(loopState);
            seen.push([walkToCalls.length, loopState.isOffQueue(), loopState.isProcessing, loopState._botExecutedAction]);
            bus.publish('gameState:regionChanged', { newRegion: 'bounceRegion', oldRegion: 'elsewhere', exitName: 'back' });
        }
        expect(seen).toEqual([[1, true, false, null], [2, true, false, null], [3, true, false, null]]);
        expect([loopState.currentActionIndex, loopState.isOffQueue()]).toEqual([2, false]);
    });

    it.each(['east', 'west'])('the walk to `bounceRegion__east` ended in the wanted region by the exit its room calls %s: done', (exitName) => {
        setupBounceQueue(2);
        tick(loopState);
        bus.publish('gameState:regionChanged', { newRegion: 'after', oldRegion: 'bounceRegion', exitName });
        expect([loopState.actionQueueManager.isCompleted(2), loopState.isOffQueue()]).toEqual([true, false]);
    });

    it('unexpected region during a bot walk stops the bot; no later entry fits, so the player is off the queue', () => {
        setupBounceQueue(2);
        tick(loopState);
        const paused = [];
        bus.subscribe('loopState:queueLeftPlan', (data) => paused.push(data));

        bus.publish('gameState:regionChanged', { newRegion: 'somewhereElse' });

        expect(stopCalls).toEqual(['stop']);
        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState._offQueue !== null).toBe(true);
        expect(paused[0]).toMatchObject({
            actualRegion: 'somewhereElse',
            expectedRegion: 'after',
            reason: 'botUnexpectedRegion',
        });
        expect(loopState.actionQueueManager.isCompleted(2)).toBe(false);
    });

    it('a loop-reset teleport releases the bot park WITHOUT pausing, and resumes the loop', () => {
        // M6 5d: the fix for the fromReset/bot-wake gap. A fork-propagated loop
        // reset teleports the player to the start region mid-walk; that is the
        // reset flow owning queue state, NOT a wrong exit. The park is released
        // and the frame loop resumes so the queue re-drives (the generic
        // queue-restart retry) — without this the bot left the plan on every
        // reset that teleported off the region it was walking.
        setupBounceQueue(2);
        tick(loopState);
        expect(loopState._botExecutedAction).not.toBeNull();
        const paused = [];
        bus.subscribe('loopState:queueLeftPlan', (d) => paused.push(d));

        bus.publish('gameState:regionChanged', { newRegion: 'Menu', fromReset: true });

        // Released cleanly: the bot stopped, no hard pause, no unexpected-region event.
        expect(stopCalls).toEqual(['stop']);
        expect(loopState._botExecutedAction).toBeNull();
        expect(loopState._offQueue !== null).toBe(false);
        expect(paused).toEqual([]);
        // The dormant frame loop (a bot park leaves _animationFrameId null, and
        // the fork-propagated reset schedules nothing) was resumed...
        expect(loopState._animationFrameId).not.toBeNull();
        // ...so the next frame re-parks the bot and re-dispatches walkTo.
        tick(loopState);
        expect(walkToCalls).toHaveLength(2);
        expect(loopState._botExecutedAction).not.toBeNull();
    });

    it('a reset teleport onto the destination still retries, never falsely completes', () => {
        // fromReset is checked BEFORE the destination-match, so a reset that
        // happens to target the walk's destination retries the interrupted
        // walk rather than reading as a successful arrival.
        setupBounceQueue(2); // destinationRegion is 'after'
        tick(loopState);
        const manaBefore = gs.getCurrentMana();

        bus.publish('gameState:regionChanged', { newRegion: 'after', fromReset: true });

        expect(loopState._botExecutedAction).toBeNull();       // released
        expect(stopCalls).toEqual(['stop']);
        expect(loopState.actionQueueManager.isCompleted(2)).toBe(false); // NOT completed
        expect(gs.getCurrentMana()).toBe(manaBefore);          // and not charged
    });

    it('a NON-reset unexpected region still leaves the plan (the guard is intact)', () => {
        // The fromReset exemption must not soften the real wrong-exit guard.
        setupBounceQueue(2);
        tick(loopState);
        bus.publish('gameState:regionChanged', { newRegion: 'somewhereElse' });
        expect(loopState._offQueue !== null).toBe(true);
        expect(loopState._botExecutedAction).toBeNull();
    });

    it('stopProcessing stops an in-flight bot walk; resume re-dispatches walkTo', () => {
        setupBounceQueue(1);
        tick(loopState);
        expect(walkToCalls).toHaveLength(1);

        loopState.stopProcessing();
        expect(stopCalls).toEqual(['stop']);
        expect(loopState._botExecutedAction).toBeNull();

        // Resume: the cursor is still on the same action, so the next
        // frame re-dispatches walkTo from wherever the player is.
        loopState.isProcessing = true;
        tick(loopState);
        expect(walkToCalls).toHaveLength(2);
        expect(walkToCalls[1]).toEqual({ kind: 'location', name: 'Coin' });
    });

    it('_resetLoop stops an in-flight bot walk', () => {
        setupBounceQueue(1);
        tick(loopState);
        loopState._resetLoop();
        expect(stopCalls).toContain('stop');
        expect(loopState._botExecutedAction).toBeNull();
    });

    it('falls back to generic execution when no controller is mounted', () => {
        controller = null;
        setupBounceQueue(1);
        expect(loopState._shouldBotExecuteCurrentAction()).toBe(false);
    });

    it('does not bot-execute actions in regions of other substrates', () => {
        gs.updatePath('plainRegion', 'go', 'Menu');
        gs.addLocationCheck('Loc P', 'plainRegion');
        loopState.currentActionIndex = 1;
        loopState.currentAction = loopState.getActionQueue()[1];
        expect(loopState._shouldBotExecuteCurrentAction()).toBe(false);
    });

    it('the manual checkbox wins over bot execution', () => {
        // No explicit block mode: the legacy region checkbox resolves the
        // block to Manual, and Manual parks before the Bot branch is reached.
        setupBounceQueue(1, null);
        loopState.setManualRegion('bounceRegion', true);
        const entered = [];
        bus.subscribe('loopState:manualEntered', (data) => entered.push(data));
        tick(loopState);
        // Parked manually — no bot dispatch.
        expect(walkToCalls).toEqual([]);
        expect(entered).toHaveLength(1);
        expect(loopState._manualRegionName).toBe('bounceRegion');
    });

    it('a non-Bot block never reaches the solver (M6: Bot is the only trigger)', () => {
        // Playback on a substrate with no bound recording is the pre-M6
        // fall-through that used to hand the block to walkTo. It parks now.
        setupBounceQueue(1, 'playback');
        tick(loopState);
        expect(walkToCalls).toEqual([]);
        expect(loopState._botExecutedAction).toBeNull();
    });

    it('a Bot block whose controller is gone parks for live play instead of the timer', () => {
        // Ruling 2: never a silent generic-timer teleport through content the
        // solver was meant to play. The block parks (and warns) instead.
        controller = null;
        setupBounceQueue(1);
        const entered = [];
        bus.subscribe('loopState:manualEntered', (data) => entered.push(data));
        tick(loopState);
        expect(walkToCalls).toEqual([]);
        expect(loopState._botExecutedAction).toBeNull();
        expect(entered).toHaveLength(1);
        expect(loopState._manualRegionName).toBe('bounceRegion');
        // The queue did NOT tick the action forward on the generic timer.
        expect(loopState.actionQueueManager.isCompleted(1)).toBe(false);
    });
});
