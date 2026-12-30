/**
 * PANEL-CLICKS-1: "Send the bot" in a world WITHOUT rooms (a plain rules.json), over the real bot with a small world behind
 * it that checks and moves only as its logic allows. The permission is for one click: these rows pin what it does, what it
 * refuses (and in which words), and everything that ends it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FakeElement } from '../procgenCore/fakeEditorDom.testkit.js';
import { PlaybackBotUI, QUEUE_ACTIVE } from './playbackBotUI.js';

class El extends FakeElement {
    classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    insertBefore(c, before) { c.parentNode = this; this.children.splice(this.children.indexOf(before), 0, c); return c; }
}
beforeEach(() => { vi.useFakeTimers(); globalThis.document = { createElement: (t) => new El(t) }; });
afterEach(() => { vi.useRealTimers(); delete globalThis.document; });

const CLOSED = { type: 'constant', value: false };

/** Start ↔ Middle → Far, and a locked exit to Vault. `Loc Out` is in Start, out of logic. */
function world({ sphereData = [], deps = {} } = {}) {
    const w = { here: 'Start', checked: [], sent: [], loopMode: false, controllerStops: 0 };
    const staticData = { regions: new Map([
        ['Start', { locations: [{ name: 'Loc Here' }, { name: 'Loc Two' }, { name: 'Loc Out', access_rule: CLOSED }],
            exits: [{ name: 'to middle', connected_region: 'Middle' }, { name: 'to vault', connected_region: 'Vault', access_rule: CLOSED }] }],
        ['Middle', { locations: [], exits: [{ name: 'to far', connected_region: 'Far' }, { name: 'back', connected_region: 'Start' }] }],
        ['Far', { locations: [{ name: 'Loc Far' }], exits: [] }],
        ['Vault', { locations: [{ name: 'Loc Vault' }], exits: [] }],
    ]) };
    const next = { 'Start>Middle': ['to middle'], 'Start>Far': ['to middle', 'to far'], 'Middle>Far': ['to far'], 'Middle>Start': ['back'] };
    const told = [];
    const bot = new PlaybackBotUI({
        getSphereData: () => sphereData,
        getStaticData: () => staticData,
        getRulesJson: () => ({}),
        pathFinder: { findPathWithExits: (a, b) => {
            const exits = next[`${a}>${b}`];
            return exits ? { length: exits.length, steps: [{ region: a, exitUsed: null }, ...exits.map((e) => ({ region: '?', exitUsed: e }))] } : null;
        } },
        stateManagerProxy: {
            pingWorker: async () => {},
            getLatestStateSnapshot: () => ({
                inventory: {}, checkedLocations: [...w.checked],
                regionReachability: { Start: 'reachable', Middle: 'reachable', Far: 'reachable', Vault: 'unreachable' },
                locationReachability: { 'Loc Here': 'reachable', 'Loc Two': 'reachable', 'Loc Out': 'unreachable', 'Loc Far': 'reachable', 'Loc Vault': 'unreachable' },
            }),
        },
        getActiveController: () => null,
        getCurrentRegion: () => w.here,
        isLoopModeActive: () => w.loopMode,
        ...deps,
        onStatusText: (t) => told.push(t),
        publish: (event, data) => {
            w.sent.push([event, data.locationName ?? data.exitName]);
            if (event === 'user:locationCheck') { if (!w.refuseChecks) w.checked.push(data.locationName); bot.onLocationCheck(data); }
            else { if (!w.refuseMoves) w.here = data.targetRegion; bot.onRegionMove(data); }
        },
    });
    const run = () => vi.advanceTimersByTimeAsync(20000);
    return { w, bot, told, run };
}
const loc = (name, regionName) => ({ kind: 'location', name, regionName });
const exit = (name, regionName = 'Start') => ({ kind: 'exit', name, regionName });

describe('an idle bot in a world without rooms goes where the click says', () => {
    it('a location here: checked, once, and then nothing more; the line says where, then falls silent', async () => {
        const { w, bot, told, run } = world();
        expect(bot.sendByClick(loc('Loc Here', 'Start'))).toEqual({ ok: true });
        expect(w.sent).toEqual([]);                       // the click itself checks nothing
        expect(bot.getStatusText()).toBe('walking to "Loc Here"');
        await run();
        expect(w.sent).toEqual([['user:locationCheck', 'Loc Here']]);
        expect(bot.getStatusText()).toBeNull();
        expect(told).toEqual(['walking to "Loc Here"', null]);
        expect(bot.isActive()).toBe(false);
    });

    it('a location two regions away: both exits, then the check', async () => {
        const { w, bot, run } = world();
        bot.sendByClick(loc('Loc Far', 'Far'));
        await run();
        expect(w.sent).toEqual([['user:regionMove', 'to middle'], ['user:regionMove', 'to far'], ['user:locationCheck', 'Loc Far']]);
        expect(w.here).toBe('Far');
    });

    it('an open exit: through it, and no further', async () => {
        const { w, bot, run } = world();
        bot.sendByClick(exit('to middle'));
        await run();
        expect(w.sent).toEqual([['user:regionMove', 'to middle']]);
        expect(bot.getStatusText()).toBeNull();
    });

    it('two clicks in a row: the newer one replaces the older, which checks nothing', async () => {
        const { w, bot, run } = world();
        bot.sendByClick(loc('Loc Far', 'Far'));
        bot.sendByClick(loc('Loc Two', 'Start'));
        await run();
        expect(w.sent).toEqual([['user:locationCheck', 'Loc Two']]);
    });

    it('the same click again after a check that did not land is a new try', async () => {
        const { w, bot, run } = world();
        w.refuseChecks = true;
        bot.sendByClick(loc('Loc Here', 'Start'));
        await run();
        expect(bot.getStatusText()).toBe('blocked: the check of "Loc Here" did not land');
        w.refuseChecks = false;
        bot.sendByClick(loc('Loc Here', 'Start'));
        await run();
        expect(w.checked).toEqual(['Loc Here']);
    });

    it('after a run has FINISHED a click sends the bot again', async () => {
        const { w, bot, run } = world({ sphereData: [{ sphereIndex: 0, fractionalIndex: 0, locations: ['Loc Here'], accessibleLocations: [], accessibleRegions: [] }] });
        bot.play();
        await run();
        expect(bot.getStatus()).toMatch(/^finished/);
        bot.sendByClick(loc('Loc Far', 'Far'));
        await run();
        expect(w.checked).toEqual(['Loc Here', 'Loc Far']);
    });
});

describe('a click and the rest of the bot', () => {
    it('a location that is checked already: nothing to do, the walk is over at once', async () => {
        const { w, bot, run } = world();
        w.checked.push('Loc Here');
        expect(bot.sendByClick(loc('Loc Here', 'Start'))).toEqual({ ok: false, reason: 'already-checked' });
        await run();
        expect([w.sent, bot.getStatusText(), bot._clickWalk]).toEqual([[], null, null]);
    });

    it('▶ pressed right after a click: the run takes over, the click checks nothing of its own', async () => {
        const { w, bot, run } = world({ sphereData: [{ sphereIndex: 0, fractionalIndex: 0, locations: ['Loc Here'], accessibleLocations: [], accessibleRegions: [] }] });
        bot.sendByClick(loc('Loc Far', 'Far'));
        bot.play();
        await run();
        expect(w.checked).toEqual(['Loc Here']);
        expect(bot.getStatus()).toMatch(/^finished/);
    });

    it('a refused click stops the older click\'s walk in the room too', () => {
        const orders = [];
        const { bot } = world();
        bot._resolveController = () => ({ walkTo: (t) => { orders.push(['walkTo', t.name]); return true; }, stop: () => orders.push(['stop']) });
        bot.sendByClick(exit('to middle'));
        bot.sendByClick(exit('to vault'));
        expect(orders).toEqual([['walkTo', 'to middle'], ['stop']]);
    });
});

describe('what it refuses, and says', () => {
    it.each([
        ['a locked exit', exit('to vault'), 'the exit "to vault" is locked'],
        ['an exit of another region', exit('to far', 'Middle'), 'error: Start has no exit "to far" in the static data'],
        ['a location out of logic', loc('Loc Out', 'Start'), 'Out of logic: "Loc Out" was not checked. Logic says it is not reachable yet.'],
        ['a location in a region it cannot reach', loc('Loc Vault', 'Vault'), 'error: no path from Start to Vault'],
    ])('%s: nothing is sent, the line says why', async (_what, target, words) => {
        const { w, bot, run } = world();
        bot.sendByClick(target);
        await run();
        expect(w.sent).toEqual([]);
        expect(bot.getStatusText()).toBe(words);
    });

    it('a move that does not land ends the walk', async () => {
        const { w, bot, run } = world();
        w.refuseMoves = true;
        bot.sendByClick(loc('Loc Far', 'Far'));
        await run();
        expect(w.sent).toEqual([['user:regionMove', 'to middle']]);
        expect(bot.getStatusText()).toBe('blocked: the move to Middle did not land (still in Start)');
    });
});

describe('when the bot may not be sent (⚖ the maintainer 2026-12-20)', () => {
    const LOOP = 'a click does not send the bot in Loop mode';
    const RUN = QUEUE_ACTIVE;
    const LOG = [{ sphereIndex: 0, fractionalIndex: 0, locations: ['Loc Here', 'Loc Two'], accessibleLocations: [], accessibleRegions: [] }];

    it.each([
        ['a location', loc('Loc Here', 'Start')], ['an open exit', exit('to middle')], ['a locked exit', exit('to vault')],
        ['an exit of another region', exit('to far', 'Middle')], ['a location out of logic', loc('Loc Out', 'Start')], ['a checked location', loc('Loc Two', 'Start')],
    ])('Loop mode, %s: not sent, these words before any other, also in a run; gone when Loop mode ends', async (_what, target) => {
        const { w, bot, run } = world();
        w.checked.push('Loc Two');
        w.loopMode = true;
        expect(bot.sendByClick(target)).toEqual({ ok: false, reason: LOOP });
        bot._isActive = true;
        expect(bot.sendByClick(target)).toEqual({ ok: false, reason: LOOP });
        bot._isActive = false;
        await run();
        expect([w.sent, bot.getStatusText(), bot._clickWalk]).toEqual([[], LOOP, null]);
        w.loopMode = false;
        bot.onLoopModeChanged(false);
        expect(bot.getStatusText()).toBeNull();
    });

    it('in a run of the sphere queue: refused, and the run does exactly what it does without the click', async () => {
        const plain = world({ sphereData: LOG });
        plain.bot.play();
        await plain.run();
        const { w, bot, run } = world({ sphereData: LOG });
        bot.play();
        await vi.advanceTimersByTimeAsync(20);
        const last = bot._lastPublishedTarget;
        expect(bot.sendByClick(loc('Loc Far', 'Far'))).toEqual({ ok: false, reason: RUN });
        expect(bot.sendByClick(exit('to middle'))).toEqual({ ok: false, reason: RUN });
        expect([bot.getStatusText(), bot.isActive(), bot._lastPublishedTarget, bot._pendingManualTarget]).toEqual([RUN, true, last, null]);
        await run();
        expect(w.sent).toEqual(plain.w.sent);
        expect(w.checked).toEqual(['Loc Here', 'Loc Two']);
        expect(bot.getStatus()).toMatch(/^finished/);
    });

    it('Stop after it: the line does not go on saying that a run is active', async () => {
        const { bot } = world({ sphereData: LOG });
        bot.play();
        bot.sendByClick(exit('to middle'));
        bot.stop();
        expect(bot.getStatusText()).toBeNull();
    });

    it('Stop after it: the line on the screen goes too, at once', () => {
        const { bot } = world({ sphereData: LOG });
        bot.play();
        bot.sendByClick(exit('to middle'));
        const line = () => bot._statusEl.textContent; // what is drawn
        expect(line()).toBe(RUN);
        bot.stop();
        expect(line()).toBe('Sphere log loaded: 1 entries.');
    });

    it('a run of "Any reachable location": refused; the run ends by itself, and its own last words replace the refusal', async () => {
        const { w, bot, run } = world();
        bot.setTargetSource('reachable');
        bot.play();
        expect(bot.sendByClick(exit('to middle'))).toEqual({ ok: false, reason: RUN });
        await run();
        expect(bot.getStatusText()).toMatch(/^finished/);
        expect(w.sent.filter(([e]) => e === 'user:regionMove')).toEqual([]);
    });

    it('while a loop run goes: refused, it is not stopped', () => {
        const { w, bot } = world();
        let stopped = 0;
        bot._loopRunner = { isActive: () => true, stop: () => { stopped += 1; } };
        expect(bot.sendByClick(exit('to middle')).reason).toBe(RUN);
        expect([w.sent, stopped]).toEqual([[], 0]);
    });

});

it('the refusal in a run says to press Stop, and Stop is enough: a run, the reachable checker, the Loops runner', async () => {
    expect(QUEUE_ACTIVE).toBe('sphere queue is active — press Stop first');
    const { w, bot, run } = world();
    let looping = true, checking = true;
    bot._isActive = true;
    bot._loopRunner = { isActive: () => looping, stop: () => { looping = false; } };
    vi.spyOn(bot._checker, 'isRunning').mockImplementation(() => checking);
    vi.spyOn(bot._checker, 'stop').mockImplementation(() => { checking = false; });
    expect(bot.sendByClick(loc('Loc Here', 'Start'))).toEqual({ ok: false, reason: QUEUE_ACTIVE });
    bot.stop();
    expect([bot._isActive, looping, checking]).toEqual([false, false, false]);
    expect(bot.sendByClick(loc('Loc Here', 'Start')).ok).toBe(true);
    await run();
    expect(w.sent).toEqual([['user:locationCheck', 'Loc Here']]);
});

describe('what ends the permission', () => {
    const ends = {
        Stop: ({ bot }) => bot.stop(),
        'A new world': ({ bot }) => bot.reset(),
        'Loop mode going on': ({ w, bot }) => { w.loopMode = true; bot.onLoopModeChanged(true); },
    };
    for (const [what, end] of Object.entries(ends)) {
        it(`${what}: the bot does nothing more and its line falls silent`, async () => {
            const t = world();
            t.bot.sendByClick(loc('Loc Far', 'Far'));
            end(t);
            await t.run();
            expect(t.w.sent).toEqual([]);
            expect(t.bot.getStatusText()).toBeNull();
        });
    }

    it('a check by somebody else while the bot walks does not end it', async () => {
        const { w, bot, run } = world();
        bot.sendByClick(loc('Loc Far', 'Far'));
        bot.onLocationCheck({ locationName: 'Loc Out' });   // a click elsewhere, refused by logic
        await run();
        expect(w.checked).toEqual(['Loc Far']);
    });
});

it('a walker that refuses at once: its reason stays on the line', () => {
    const bot = new PlaybackBotUI({
        getSphereData: () => [], getCurrentRegion: () => 'R',
        getActiveController: () => ({ walkTo: () => { bot.onWalkFailed({ target: { kind: 'exit', name: 'x' }, reason: 'no path' }); return true; } }),
    });
    for (const send of [() => bot.walkToExit('x'), () => bot.walkToLocation('L'), () => bot.walkToTile('R', 1, 1)]) {
        bot._currentRegion = 'R';
        send();
        expect(bot.getStatus()).toBe('error: R: the bot cannot walk to exit "x" — no path');
    }
});

describe('playsLoops: does the bot write the Loops queue anew for each loop?', () => {
    it('while it plays in Loop mode; not on a single Step, not when stopped, not outside Loop mode', async () => {
        const w = world();
        const runner = { on: false, isActive: () => runner.on, start: () => { runner.on = true; }, stop: () => { runner.on = false; }, forgetPutAside: () => {} };
        w.bot._loopRunner = runner;
        w.bot.setTargetSource('reachable');
        const seen = [w.bot.playsLoops()];
        await w.bot._playLoops({ once: true });
        seen.push(runner.on, w.bot.playsLoops());
        w.bot.stop();
        await w.bot._playLoops();
        seen.push(w.bot.playsLoops());
        w.bot.stop();
        seen.push(w.bot.playsLoops());
        w.bot._isActive = true; // a walk outside Loop mode
        seen.push(w.bot.playsLoops());
        expect(seen).toEqual([false, true, false, true, false, false]);
    });
});
