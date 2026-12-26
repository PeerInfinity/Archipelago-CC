/**
 * THE PLAYBACK BAR'S ↺ (⚖ the maintainer 2026-12-26): it resets the playback tool only, and is grey while something walks the
 * player. The real bar on a made-up page, the real panel, walker, Loops queue and Playback Bot, in the JS and the NES view
 * (`loopModeRig.testkit.js`). What ▶ does after ↺: `mazePlayAfterExplore.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import settingsManager from '../../app/core/settingsManager.js';
import { closeRigs, makeRig, onExit, plain } from '../nesMaze/loopModeRig.testkit.js';
import { PlaybackBotUI } from '../playbackBot/playbackBotUI.js';
import { MAZE_VIEW_SETTING } from './mazeRoomUI.js';

afterEach(() => { closeRigs(); delete globalThis.document; });

/** As much of an element as the bars ask for. */
class El {
    constructor(tag) { Object.assign(this, { tag, className: '', title: '', textContent: '', disabled: false, value: '', children: [], style: {}, dataset: {}, on: {} }); this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
    appendChild(k) { this.children.push(k); return k; }
    append(...k) { this.children.push(...k); }
    removeChild(k) { this.children = this.children.filter((c) => c !== k); return k; }
    replaceChildren(...k) { this.children = k; }
    setAttribute() {}
    addEventListener(e, f) { this.on[e] = f; }
    removeEventListener() {}
    all() { return this.children.flatMap((k) => (k instanceof El ? [k, ...k.all()] : [])); }
    querySelector(sel) { return this.all().find((e) => e.className.split(' ').includes(sel.slice(1))) ?? null; }
    querySelectorAll() { return []; }
    click() { if (!this.disabled) this.onclick?.(); }
}
const page = (fn) => {
    const had = globalThis.document;
    globalThis.document = { createElement: (t) => new El(t) };
    try { return fn(); } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had; }
};
const TOOLTIP = 'Forget what ▶ has done here (you stay where you are)';

/** A rig whose panel draws its bar whenever the panel is drawn, and only then. */
async function begin(rules = plain, opts = {}) {
    const r = await makeRig(rules, opts);
    r.p.render = () => page(() => { r.p._renderPlaybackBar(); });
    r.p.render();
    const bar = r.p._playbackBar;
    const button = (name) => bar.getElement().querySelector(`.playback-control-bar-button-${name}`);
    await r.enter('A');
    return Object.assign(r, {
        button, bar,
        grey: () => button('reset').disabled,
        /** The press as the panel hears it, also from a button that is grey. */
        press: () => r.p._onPlaybackResetClick(),
        until: async (done, ms = 30000) => { for (let t = 0; t < ms && !done(); t += 20) await r.run(20); expect(done()).toBe(true); },
        /** Only what can be seen from the start is seen. */
        fog: () => { r.p.fogEnabled = true; r.p.seenTilesByRegion.clear(); r.p._expandFogVisibility(r.p._computeVisibleAt(r.p.state.player_pos)); },
        explore: () => { r.fog(); r.p._onExploreButtonClick(); },
        botTo: (name) => { const c = r.p.getPlaybackController(); c.walkTo({ kind: 'exit', name }); c.play(4); },
    });
}
const EXIT = [['A', 'B']], CHECK = [{ check: 'Spot in A', in: 'A' }], EXPLORE = [{ explore: 'A' }];
/** One entry of a recording. */
const move = (actionId, loops = 1) => ({ actionType: 'move', actionId, loops });
const recorded = (r, actions, opts = {}) => r.p._replaySavedActions(actions, opts);

describe('held by a pause of Loops (⚖ the maintainer 2026-12-26)', () => {
    it.each(['js', 'nes'])('%s: ▶, Step, Stop and Instant are grey until Resume; ↺ is free, nothing moves', async (view) => {
        const r = await begin(plain, { view }), keys = () => ['play', 'step', 'stop', 'instant', 'reset'].map((n) => r.button(n).disabled);
        r.queue(EXIT, 'bot');
        await r.until(() => r.log.some((l) => l.startsWith('PAY')));
        expect(keys()).toEqual([true, false, false, false, true]);
        r.ls.setPaused(true);
        await r.run(1000);
        expect([r.ls.getProcessingState(), ...keys()]).toEqual(['paused', true, true, true, true, false]);
        r.ls.setPaused(false);
        await r.run(200);
        expect(keys()).toEqual([true, false, false, false, true]);
        await r.until(() => r.gs.getCurrentRegion() === 'B');
    });

    const ENDS = {
        'Clear Queue': (r) => { r.ls.isPaused = false; r.ls.clearQueue(); },
        'other rules': (r) => r.ls.resetForNewRules(),
        'Reset of the ROM, then Resume': (r) => { r.p._nesView?.reset(); r.ls.setPaused(false); r.ls.setPaused(true); r.ls.clearQueue(); },
        'the last mana': (r) => r.gs.deductMana(r.gs.currentMana),
    };
    const ROWS = ['js', 'nes'].flatMap((view) => ['bot', 'playback'].flatMap((mode) => Object.keys(ENDS).map((end) => [view, mode, end])));
    it.each(ROWS)('%s, %s, ended by %s: ▶ and Stop are the bar\'s own at once, though nothing is drawn', async (view, mode, end) => {
        const r = await begin(plain, { view });
        vi.spyOn(r.ls, '_lookupBoundRecording').mockReturnValue({ actions: Array.from({ length: 7 }, () => move('E')), departureExitId: 'A -> B' });
        r.queue(EXIT, mode);
        await r.until(() => r.log.some((l) => l.startsWith('PAY')));
        r.ls.setPaused(true);
        await r.run(1000);
        expect([r.p._heldByLoops(), r.button('play').disabled, r.button('stop').disabled]).toEqual([true, true, true]);
        r.p.render = () => {};
        ENDS[end](r);
        const held = r.p._heldByLoops(), { running, waiting } = r.p._visualizer.getState(), on = !!running || !!waiting;
        if (end !== 'the last mana') expect(held).toBe(false);
        expect([r.button('play').disabled, r.button('stop').disabled, r.button('step').disabled]).toEqual([held || on, held || !on, held]);
    });
});

const VIEWS = ['js', 'nes'];
/** How each walk starts; those of the bar and of Explore do nothing in the NES view. */
const WALKS = {
    '▶': (r) => r.button('play').click(),
    Explore: (r) => r.explore(),
    'the Playback Bot': (r) => r.botTo('A -> B'),
    'the queue, to an exit': (r) => r.queue(EXIT, 'bot'),
    'the queue, to a check': (r) => r.queue(CHECK, 'bot'),
    'the queue, exploring': (r) => { r.fog(); r.queue(EXPLORE, 'bot'); },
    'a recording': (r) => recorded(r, [move('E', 4)]),
};
const started = async (r, name) => {
    const at = r.where();
    await WALKS[name](r);
    await r.until(() => r.where() !== at);
};
const cases = Object.keys(WALKS).flatMap((name) => VIEWS.filter((v) => v === 'js' || !['▶', 'Explore'].includes(name)).map((v) => [name, v]));

describe('the button', () => {
    it('has its tooltip, also after the bar is drawn again; the Playback Bot has no such button, and its others are untouched', async () => {
        const r = await begin();
        expect([r.button('reset').title, r.grey()]).toEqual([TOOLTIP, false]);
        await started(r, 'the Playback Bot');
        for (let i = 0; i < 3; i++) r.p.render();
        expect([r.button('reset').title, r.grey()]).toEqual([TOOLTIP, true]);
        r.button('stop').click();
        for (let i = 0; i < 3; i++) r.p.render();
        expect([r.button('reset').title, r.grey()]).toEqual([TOOLTIP, false]);
        const bot = page(() => new PlaybackBotUI({ getSphereData: () => [], getActiveController: () => r.p.getPlaybackController() }));
        const shown = () => bot.getElement().all().filter((e) => e.className.startsWith('playback-control-bar-button ')).map((e) => [e.title, e.textContent, e.disabled]);
        expect(shown()).toEqual([['Instant', '⏭', false], ['Step: advance one move', '▶|', false], ['Play', '▶', false], ['Stop', '⏹', true]]);
    });

    it('its press is on the page at once: the bar says "Idle", no longer "Stuck"', async () => {
        const r = await begin();
        for (const [x, y] of [[2, 2], [1, 1], [1, 3], [0, 2]]) r.p.world.tiles[y * 9 + x] = 1;
        r.p.getPlaybackController().walkTo({ kind: 'exit', name: 'A -> B' });
        const says = () => r.bar.getElement().querySelector('.playback-control-bar-status').textContent;
        expect(says()).toBe('Stuck. Press ↺, then ▶, to try again from here, or Reset Player to start the room again.');
        r.button('reset').click();
        expect(says()).toBe('Idle. Press Step or Play to walk the region.');
    });

    it('a bar without it throws nothing', async () => {
        const r = await begin();
        for (const element of [null, new El('div')]) {
            r.bar.getElement = () => element;
            expect(() => { r.p.render(); r.p._greyPlaybackReset(); }).not.toThrow();
        }
    });
});

describe('while something walks the player ↺ is grey, and a press changes nothing', () => {
    it.each(cases)('%s, in the %s view', async (name, view) => {
        const end = async (press) => {
            const r = await begin(plain, { view });
            await started(r, name);
            const seen = [];
            for (let i = 0; i < 100 && r.p._playerIsMoved() && r.p.currentRegionId === 'A'; i++) {
                seen.push(r.grey());
                if (press) r.press();
                await r.run(50);
            }
            r.p._visualizer.stop();
            await r.run(2000);
            const { log } = r.p._visualizer.getState();
            const out = [r.where(), r.p.currentRegionId, r.log.filter((l) => !l.startsWith('PAY')), r.log.filter((l) => l.startsWith('PAY')).length, log.length, !!r.p._loopsDrivenAction, r.errors];
            r.close();
            return [out, seen];
        };
        const [quiet, seen] = await end(false);
        expect(seen.length).toBeGreaterThan(2);
        expect(new Set(seen)).toEqual(new Set([true]));
        expect((await end(true))[0]).toEqual(quiet);
    }, 30000);
});

describe('it can be pressed again once the walk is over, however it ended', () => {
    const wall = (r) => { const { x, y } = r.p.state.player_pos; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) r.p.world.tiles[(y + b) * 9 + x + a] = 1; };
    const load = (r) => r.p.applyLoadedRegion({ region_id: 'B', world: r.p.world, arrivedFrom: null });
    const ENDS = {
        'the player has arrived': [['Explore', 'the queue, to a check', 'the queue, exploring', 'a recording'], async (r) => r.until(() => !r.p._playerIsMoved())],
        'the Bot has arrived at a cell': [['the Playback Bot'], async (r) => { r.p.getPlaybackController().walkTo({ kind: 'tile', region: 'A', x: 5, y: 2 }); await r.until(() => !r.p._playerIsMoved()); }],
        Stop: [['▶', 'Explore', 'the Playback Bot', 'the queue, to an exit', 'the queue, to a check', 'the queue, exploring'], async (r) => { r.button('stop').click(); }],
        'it is stuck': [['▶', 'Explore', 'the Playback Bot', 'the queue, to an exit', 'the queue, to a check', 'the queue, exploring'], async (r) => { wall(r); await r.until(() => !r.p._visualizer.isRunning()); expect(r.p._visualizer.isStuck()).toBe(true); }],
        'a step of the recording is refused': [['a recording'], async (r) => { wall(r); await r.until(() => !r.p._replayDriver); }],
        '"Stop replay"': [['a recording'], async (r) => { r.p._playerStopsReplay(); }],
        'a key stops the recording': [['a recording'], async (r) => { await r.key('W'); }],
        'the player has left the room': [Object.keys(WALKS).filter((n) => n !== 'the Playback Bot'), async (r) => { eventBus.publish('gameState:regionChanged', { newRegion: 'Menu', oldRegion: 'A' }, 'test'); }],
        'another room or world is loaded': [Object.keys(WALKS), async (r) => { load(r); r.p._visualizer.endWalk(); }],
        'the mana is gone: a new loop': [Object.keys(WALKS).filter((n) => /queue/.test(n)), async (r) => { r.setMana(1); await r.until(() => r.log.includes('NEW LOOP')); r.ls.stopProcessing(); r.button('stop').click(); await r.run(500); }],
        'the rules are pending': [['▶', 'Explore', 'the Playback Bot', 'the queue, to an exit', 'a recording'], async (r) => { r.p._haltInputDrivers(); }],
        'Loop mode goes off, then Stop': [Object.keys(WALKS).filter((n) => /queue/.test(n)), async (r) => { r.gs.setLoopModeActive(false); await r.run(200); r.button('stop').click(); }],
    };
    const rows = Object.entries(ENDS).flatMap(([why, [names, end]]) => names.map((name) => [why, name, end]));
    it.each(rows)('%s: %s', async (_why, name, end) => {
        const r = await begin();
        await started(r, name);
        expect(r.grey()).toBe(true);
        await end(r);
        expect([r.grey(), r.p._playerIsMoved()]).toEqual([false, false]);
    }, 30000);

    it.each([['▶', 'play'], ['Instant', 'instant']])('%s has played the room to its end', async (_n, name) => {
        const r = await begin();
        for (const e of r.p.world.exits.values()) r.p._visualizer._visitedExits.add(e.exit_id);
        r.button(name).click();
        await r.until(() => !r.p._playerIsMoved() && r.p._visualizer.getState().log.at(-1)?.type === 'done');
        expect(r.grey()).toBe(false);
    });

    it.each(['the Playback Bot', 'the queue, to an exit', 'a recording'])('the view changes to JS under %s, then Stop', async (name) => {
        const r = await begin(plain, { view: 'nes' });
        await started(r, name);
        settingsManager.getSetting.mockImplementation(async (key, fallback) => (key === MAZE_VIEW_SETTING ? 'js' : fallback));
        await r.p.syncView();
        r.p._playerStopsReplay();
        r.button('stop').click();
        await r.run(500);
        expect(r.grey()).toBe(false);
    });

    it('it waits for Archipelago: grey; the answer or Stop frees it', async () => {
        for (const end of ['answer', 'Stop']) {
            const r = await begin();
            r.explore();
            r.p._visualizer.waitForAp();
            expect(r.grey()).toBe(true);
            if (end === 'Stop') r.button('stop').click();
            else { r.p._visualizer.settleAllChecks(); r.p._visualizer._goOn(); await r.until(() => !r.p._directExploreActive); }
            expect(r.grey()).toBe(false);
            r.close();
        }
    });
});

describe('the queue never waits because of ↺', () => {
    const QUEUES = [['to an exit', EXIT], ['to a check', CHECK], ['exploring', EXPLORE]];
    it.each(QUEUES)('its walk %s, stopped in the bar: ↺ keeps the goal, ▶ goes on with it, and the queue goes on', async (_n, path) => {
        const end = async (press) => {
            const r = await begin();
            if (path === EXPLORE) r.fog();
            const answers = vi.spyOn(r.p, '_publishLoopsCompleted');
            r.queue(path, 'bot');
            await r.until(() => r.where() !== 'A 1,2');
            r.button('stop').click();
            await r.run(500);
            const now = () => structuredClone([r.where(), r.p._visualizer.getState().target, r.log, r.p._mazeQueue.cursor, r.p._mazeQueue.length]);
            const was = now();
            expect([!!r.p._loopsDrivenAction, answers.mock.calls]).toEqual([true, []]);
            if (press) r.button('reset').click();
            expect([now(), r.p._visualizer.getState().log.length > 0]).toEqual([was, !press]);
            r.button('play').click();
            await r.until(() => answers.mock.calls.length > 0);
            await r.run(300);
            const out = [answers.mock.calls.map(([ok]) => ok), !!r.p._loopsDrivenAction, r.log];
            r.close();
            return out;
        };
        const pressed = await end(true);
        expect(pressed.slice(0, 2)).toEqual([[true], false]);
        expect(pressed).toEqual(await end(false));
    });

    it.each(QUEUES)('its walk %s in the NES view, stopped in the bar, ↺: the Loops panel\'s Stop and Play take it on', async (_n, path) => {
        const r = await begin(plain, { view: 'nes' });
        if (path === EXPLORE) r.fog();
        const answers = vi.spyOn(r.p, '_publishLoopsCompleted');
        r.queue(path, 'bot');
        await r.until(() => r.where() !== 'A 1,2');
        r.button('stop').click();
        await r.run(500);
        const at = r.where(), rom = () => r.session().reader().readRoom(), room = structuredClone(rom());
        expect(r.grey()).toBe(false);
        r.button('reset').click();
        expect([r.where(), rom()]).toEqual([at, room]);
        r.ls.stopProcessing();
        r.ls.startProcessing();
        await r.until(() => answers.mock.calls.length > 0);
        expect([answers.mock.calls.map(([ok]) => ok), r.errors]).toEqual([[true], []]);
    }, 30000);

    it.each(VIEWS)('parked on a block the player plays, in the %s view: no mana, no step, nobody moves, and the block ends as ever', async (view) => {
        const r = await begin(plain, { view });
        r.queue(EXIT, 'manual');
        await r.run(400);
        for (const k of ['N', 'E']) await r.key(k);
        const now = () => structuredClone([r.where(), r.log, r.gs.currentMana, r.p._mazeQueue.length, r.p._mazeQueue.cursor, r.p._visitRecording?.cut ?? null, r.ls.livePlayRegion()]);
        const was = now();
        expect(r.grey()).toBe(false);
        r.button('reset').click();
        await r.run(500);
        expect(now()).toEqual(was);
        for (const k of 'S E E E E E E'.split(' ')) await r.key(k);
        await r.run(500);
        expect(r.p.currentRegionId).toBe('B');
    });
});

describe('a single Step of the Bot in the NES view, ↺ in the middle of it', () => {
    it.each([['onto the floor', plain, 1], ['onto the exit with a check on it', onExit, 7]])('%s: the step is made as without it, and nothing waits', async (_n, rules, steps) => {
        const end = async (press) => {
            const r = await begin(rules, { view: 'nes' });
            const c = r.p.getPlaybackController();
            c.walkTo({ kind: 'exit', name: 'A -> B' });
            let pressed = 0;
            for (let i = 0; i < steps; i++) {
                c.step();
                if (press && r.p._visualizer.isPlayingRom()) { r.press(); pressed += 1; }
                await r.run(600);
            }
            const v = r.p._visualizer;
            const out = [r.where(), r.log, v.getState().target, v.isPlayingRom(), v.isWalking(), v.isStuck(), r.grey(), r.errors];
            r.close();
            if (press) expect(pressed).toBe(steps);
            return out;
        };
        const quiet = await end(false);
        expect(quiet[0]).not.toBe('A 1,2');
        expect(await end(true)).toEqual(quiet);
    }, 30000);
});
