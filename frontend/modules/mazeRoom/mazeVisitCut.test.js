/**
 * What becomes of the recording of a visit when the player presses Reset or the view changes in the middle of it
 * (⚖ the maintainer 2026-12-25, 7437262a: 1 A "the recording ends", 2 A "Reset starts it over, both views"; the sentences: 8dd47418).
 *
 * Real: the Loops queue, the store of the recordings, the maze panel, the NES view with its ROM, the Loops panel's lines
 * (`loopModeRig.testkit.js`). A recording counts only when the next loop plays it to the exit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({ ls: null }));
vi.mock('../loops/loopStateSingleton.js', () => ({ default: new Proxy({}, {
    get: (_t, k) => { const v = held.ls?.[k]; return typeof v === 'function' ? v.bind(held.ls) : v; },
    set: (_t, k, v) => { held.ls[k] = v; return true; },
}) }));

const { default: eventBus } = await import('../../app/core/eventBus.js');
const { default: settingsManager } = await import('../../app/core/settingsManager.js');
const { LoopUI } = await import('../loops/loopUI.js');
const { LoopBlockBuilder } = await import('../loops/loopBlockBuilder.js');
const { _testOnly_clearAll } = await import('../loops/savedQueueStore.js');
const { sharedGadgetRules } = await import('../nesRom/sharedWorld.testkit.js');
const { closeRigs, cross, makeRig, plain, withMana } = await import('../nesMaze/loopModeRig.testkit.js');
const { substrateRegistry } = await import('../shared/procgen/substrateRegistry.js');
const { initResourceChannelsLibrary } = await import('../resourceChannels/resourceChannelsLibrary.js');
const { NesMazeView } = await import('../nesMaze/nesMazeView.js');
const { NesRomRefusal } = await import('../nesMaze/nesMazeRom.js');
const { step } = await import('./mazeRoomEngine.js');

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const element = () => ({ style: { display: 'none' }, textContent: '', querySelector: () => null, addEventListener() {} });
const short = (rec) => rec && rec.actions.map((a) => `${a.actionType === 'cross' ? 'cross ' : ''}${a.actionId ?? '.'}${a.loops > 1 ? a.loops : ''}${a.params?.refused ? '!' : ''}`).join(' ');

/** The queue `path`, its blocks on `mode`, played by hand in `view` from its first room. */
async function begin(rules, path, { view = 'js', mode = 'record', start = path[0][0] } = {}) {
    const r = await makeRig(rules, { view, start });
    held.ls = r.ls;
    r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'visit-cut' };
    const els = { '#loop-state-banner': element(), '#loop-feedback-banner': element() };
    const bus = { publish() {}, subscribe: (e, h) => { eventBus.subscribe(e, h, 'test'); return () => eventBus.unsubscribe(e, h, 'test'); }, unsubscribe: (e, h) => eventBus.unsubscribe(e, h, 'test') };
    const ui = Object.create(LoopUI.prototype);
    Object.assign(ui, { eventBus: bus, _applyPoolName() {}, getActionQueue: () => r.ls.getActionQueue(), loopRenderer: { renderLoopPanel() {} },
        rootElement: { children: [], querySelector: (s) => els[s] ?? null, querySelectorAll: () => [] } });
    ui.loopBlockBuilder = new LoopBlockBuilder(ui);
    ui.attachInternalListeners();
    const missed = [];
    bus.subscribe('loops:recordingNotSaved', () => missed.push(els['#loop-feedback-banner'].textContent));
    await r.enter(start);
    r.queue(path, mode);
    await r.run(400);
    const block = (region) => r.ls.blockNameOf(region);
    return Object.assign(r, {
        missed, feedback: () => (els['#loop-feedback-banner'].style.display === 'block' ? els['#loop-feedback-banner'].textContent : null),
        press: async (keys) => { for (const k of keys.split(' ')) await r.key(k); await r.run(600); },
        reset: async () => { r.p._onResetPlayerClick(); await r.run(300); },
        change: (to) => settingsManager.getSetting.mockImplementation(async (key, fallback) => (/view/i.test(key) ? to : fallback)),
        /** The Loops panel's line, up to the way out it names. */
        line: () => (els['#loop-state-banner'].style.display === 'block' ? els['#loop-state-banner'].textContent.split(';')[0] : null),
        saved: (region) => short(r.ls._lookupBoundRecording(block(region), 1)) ?? null,
        mode: (region) => r.ls.getBlockMode(block(region), 1),
        /** The next loop, with nobody at the keys. */
        again: async () => {
            r.setMana(1e6);
            r.ls.restartFromStart({ autoStart: true });
            await r.run(9000);
            return r.gs.getCurrentRegion();
        },
    });
}
/** The room or level the line names. */
const room = (line) => line.replace(/^(Not recording|Recording) /, '').split(/:| — /)[0];
const RECORDING = (room) => `Recording ${room} — play it by hand`;
const NOT = (room, why) => `Not recording ${room}: ${why} — play it by hand`;
const LOST = (room, why) => [`Recording of ${room} not saved: ${why}.`];
const VIEW = 'you changed the view', RESET = 'you pressed Reset';
const BUILD = 'you pressed Build ROM';
const LEVEL = [['A', 'B'], ['B', 'Out']];
const ROOM = [['A', 'B']];
const LONG = 'E E E E E E E';

describe('Reset Player where the visit began: recorded from there', () => {
    it('without a Reset: the whole visit', async () => {
        const r = await begin(plain, ROOM);
        expect(r.line()).toBe(RECORDING('A'));
        await r.press(`N S ${LONG}`);
        expect([r.saved('A'), r.mode('A'), r.missed, await r.again()]).toEqual(['N S E7', 'playback', [], 'B']);
    });
    it('the ↺ of the Playback bar is no Reset: the recording goes on, and the whole visit replays', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N E E');
        const [at, line] = [r.where(), r.line()];
        r.p._onPlaybackResetClick();
        await r.run(300);
        expect([r.where(), r.line()]).toEqual([at, line]);
        await r.press('S E E E E E');
        expect([r.saved('A'), r.mode('A'), r.missed, await r.again()]).toEqual(['N E2 S E5', 'playback', [], 'B']);
    });
    it('the button: only what comes after it, and it replays', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N E E');
        await r.reset();
        expect([r.where(), r.line()]).toEqual(['A 1,2', RECORDING('A')]);
        const mana = r.gs.getCurrentMana();
        await r.press(LONG);
        const rec = r.ls._lookupBoundRecording('A', 1);
        expect([short(rec), rec.manaAtEntry, rec.itemsPickedUp, r.mode('A'), r.missed]).toEqual(['E7', mana, [], 'playback', []]);
        expect(await r.again()).toBe('B');
    });
    it('twice, and once before the first step', async () => {
        const r = await begin(plain, ROOM);
        await r.reset();
        await r.press('S E');
        await r.reset();
        await r.press('N');
        await r.reset();
        await r.press(LONG);
        expect([r.saved('A'), await r.again()]).toEqual(['E7', 'B']);
    });
    it('a level: over its line and back, then Reset', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E E W W');
        await r.reset();
        expect([r.where(), r.line()]).toEqual(['A 1,1', RECORDING(room(r.line()))]);
        await r.press('S S S E E E E');
        expect([r.gs.getCurrentRegion(), r.mode('A'), r.missed]).toEqual(['Out', 'playback', []]);
        expect(await r.again()).toBe('Out');
    });
});

const BY_C = [['C', 'A'], ['A', 'B']];
/** By hand from where the player is to the exit to B. */
const toB = (r) => r.press(wayTo(r.p, '8,2').split('').join(' '));
describe('Reset Player in a room entered by another exit: back at that exit, and recorded from there (⚖ the maintainer 2026-12-30, 4ea726d2)', () => {
    it.each([['after some steps', 'N W'], ['before the first step', null]])('%s', async (_when, keys) => {
        const r = await begin(plain, BY_C);
        await r.press(LONG);
        const arrival = r.where();
        expect([r.line(), arrival === 'A 1,2']).toEqual([RECORDING('A'), false]);
        if (keys) await r.press(keys);
        await r.reset();
        expect([r.where(), r.line()]).toEqual([arrival, RECORDING('A')]);
        const way = wayTo(r.p, '8,2');
        await toB(r);
        expect([r.gs.getCurrentRegion(), r.saved('A')?.replace(/([NESW])(\d+)/g, (_, k, n) => k.repeat(n)).replaceAll(' ', ''), r.mode('A'), r.missed]).toEqual(['B', way, 'playback', []]);
        expect(await r.again()).toBe('B');
    });
});
describe('Reset Player anywhere else: nothing of the visit is kept, and the panel says so', () => {
    it('another part of a level', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E E');
        expect(r.where()).toMatch(/^B /);
        await r.reset();
        expect(r.line()).toMatch(/^Not recording .*: you pressed Reset — play it by hand$/);
        expect([r.saved('A'), r.mode('A')]).toEqual([null, 'record']);
    });
    it('an earlier visit that nobody recorded is not saved in its place', async () => {
        const r = await begin(plain, BY_C);
        r.ls.setBlockMode('C', 1, 'manual');
        r.ls.restartFromStart({ autoStart: true });
        await r.run(400);
        await r.press(LONG);
        r.p._cutVisit(VIEW, { moved: true });
        await toB(r);
        expect([r.gs.getCurrentRegion(), r.saved('A'), r.mode('A')]).toEqual(['B', null, 'record']);
    });
});

describe('the view changes in the middle of a visit', () => {
    /** To the cell before the line, then the view is set to `to`, over the line, and out of the level. */
    async function overTheLine(from, to) {
        const r = await begin(cross, LEVEL, { view: from });
        await r.press('S S E E E');
        const before = r.line();
        r.change(to);
        await r.press('E');
        await r.run(3000);
        expect([r.where(), !!r.p._nesView]).toEqual([to === 'nes' ? 'B 7,1' : 'B 1,1', to === 'nes']);
        return { r, before, after: r.line() };
    }
    it.each([['NES to JS', 'nes', 'js'], ['JS to NES', 'js', 'nes']])('%s over the line of a level: nothing saved, the block stays on Record', async (_what, from, to) => {
        const { r, before, after } = await overTheLine(from, to);
        const name = room(after);
        expect([before, after]).toEqual([RECORDING(name), NOT(name, VIEW)]);
        await r.press(to === 'nes' ? 'S S S W W' : [...wayTo(r.p, '5,4')].join(' '));
        expect(r.gs.getCurrentRegion()).toBe('Out');
        expect([r.saved('A'), r.mode('A'), r.missed]).toEqual([null, 'record', LOST(name, VIEW)]);
        r.change('js');
        expect(await r.again()).toBe('A'); // it waits for the player
    });
    it('back to where the visit began, and Reset: recorded from there', async () => {
        const { r } = await overTheLine('nes', 'js');
        await r.press('S');
        await r.reset();
        expect([r.where(), r.line()]).toEqual(['A 1,1', RECORDING(room(r.line()))]);
        await r.press('S S S E E E E');
        expect([r.gs.getCurrentRegion(), r.mode('A'), r.missed]).toEqual(['Out', 'playback', []]);
        expect(await r.again()).toBe('Out');
    });
    it('at the load of the next room: that visit is whole, and recorded', async () => {
        const r = await begin(plain, [['A', 'B'], ['B', 'D']], { view: 'nes' });
        expect(r.line()).toBe(RECORDING('A'));
        await r.press('E');
        r.change('js');
        await r.press('E E E E E E');
        await r.run(2000);
        expect([r.gs.getCurrentRegion(), !!r.p._nesView, r.line()]).toEqual(['B', false, RECORDING('B')]);
        await r.press(LONG);
        expect([r.gs.getCurrentRegion(), r.saved('A'), r.saved('B') !== null, r.mode('B'), r.missed]).toEqual(['D', 'E7', true, 'playback', []]);
    });
    it('steps the ROM makes in the next room before its view closes: that visit is not whole, and the panel says so', async () => {
        const r = await begin(plain, [['A', 'B'], ['B', 'D']], { view: 'nes' });
        await r.press('E E E E E E');
        settingsManager.getSetting.mockImplementation(async (key, fallback) => {
            if (!/view/i.test(key)) return fallback;
            await new Promise((done) => setTimeout(done, 1500));
            return 'js';
        });
        await r.key('E');
        await r.run(300);
        await r.key('E');
        expect([r.where(), !!r.p._nesView, r.line()]).toEqual(['B 2,2', true, RECORDING('B')]);
        await r.run(3000);
        expect([r.p._nesView, r.line(), r.saved('A')]).toEqual([null, NOT('B', VIEW), 'E7']);
        await r.press(LONG);
        expect([r.gs.getCurrentRegion(), r.saved('B'), r.mode('B'), r.missed]).toEqual(['D', null, 'record', LOST('B', VIEW)]);
    });
});

/** The room `gone` belongs to another substrate: the maze panel is not told that the player is there. */
function notAMaze(r, gone) {
    const load = r.p.applyLoadedRegion.bind(r.p);
    r.p.applyLoadedRegion = (payload) => { if (payload.region_id !== gone) load(payload); };
}
describe('out of the NES view: the reason is of the visit that has just ended', () => {
    it.each([['a maze room', null], ['a room that is no maze', 'D']])('an earlier visit was cut, this one was not, and is recorded; on to %s', async (_what, gone) => {
        const r = await begin(plain, [['C', 'A'], ['A', 'B'], ['B', 'D']]);
        notAMaze(r, gone);
        await r.press(LONG);
        await r.press('N');
        r.p._cutVisit(VIEW);
        r.change('nes');
        await toB(r);
        await r.run(3000);
        expect([r.where(), !!r.p._nesView, r.missed]).toEqual(['B 1,2', true, LOST('A', VIEW)]);
        await r.press(LONG);
        expect([r.gs.getCurrentRegion(), r.saved('B'), r.mode('B'), r.missed]).toEqual(['D', 'E7', 'playback', LOST('A', VIEW)]);
    });
    it.each([['a maze room', null], ['a room that is no maze', 'Out']])('the view changed over the line of a level; on to %s', async (_what, gone) => {
        const r = await begin(cross, LEVEL);
        notAMaze(r, gone);
        await r.press('S S E E E');
        r.change('nes');
        await r.press('E');
        await r.run(3000);
        const name = room(r.line());
        await r.press('S S S W W');
        expect([r.gs.getCurrentRegion(), r.mode('A'), r.missed]).toEqual(['Out', 'record', LOST(name, VIEW)]);
    });
});

describe('Build ROM pressed in the middle of a visit, and refused: a Reset to where the player came in', () => {
    async function refused(r) {
        vi.spyOn(NesMazeView.prototype, '_buildLoaded').mockRejectedValue(new NesRomRefusal('refused', { missing: [{ room: 'D', feature: 'obstacle:x' }] }));
        await r.p._nesView.buildRom();
        await r.run(400);
        r.change('js');
        expect([r.p._nesView, r.errors]).toEqual([null, []]);
    }
    it.each([['by its entrance', ROOM, null, 'A 1,2'], ['by another exit', [['C', 'A'], ['A', 'B']], LONG, null]])('a room entered %s: recorded from there', async (_how, path, way, at) => {
        const r = await begin(plain, path, { view: 'nes' });
        if (way) { await r.press(way); await r.run(1000); r.missed.length = 0; }
        const cameIn = r.where();
        if (at) expect(cameIn).toBe(at); else expect(cameIn).not.toBe('A 1,2');
        await r.press('N W');
        await refused(r);
        expect([r.where(), r.line()]).toEqual([cameIn, RECORDING('A')]);
        await r.press(wayTo(r.p, '8,2').split('').join(' '));
        expect([r.gs.getCurrentRegion(), r.mode('A'), r.missed]).toEqual(['B', 'playback', []]);
    });
    it('another part of a level: nothing is kept, and both lines name Build ROM', async () => {
        const r = await begin(cross, LEVEL, { view: 'nes' });
        await r.press('S S E E E E');
        await refused(r);
        const line = r.line(), name = room(line);
        expect([r.where().split(' ')[0], line]).toEqual(['B', NOT(name, BUILD)]);
        await r.press(wayTo(r.p, '5,4').split('').join(' '));
        expect([r.gs.getCurrentRegion(), r.mode('A'), r.missed]).toEqual(['Out', 'record', LOST(name, BUILD)]);
    });
    it('a visit that Reset had ended before keeps that reason', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E E');
        await r.reset();
        r.p._cutVisit(BUILD, { moved: true });
        expect(r.line()).toBe(NOT(room(r.line()), RESET));
    });
});

describe('the lines of a room that was left', () => {
    /** A second door from A to B, at 4,0. */
    const twoDoors = () => {
        const rules = structuredClone(plain), { playable_payload: a } = rules.preset_sidecars['1'].A;
        a.exits.push({ exit_id: 'A -> B 2', exitName: 'A -> B 2', targetRegion: 'B', x: 4, y: 0 });
        a.tiles[4] = 0;
        rules.regions['1'].A.exits.push({ name: 'A -> B 2', connected_region: 'B' });
        return rules;
    };
    const SKIPPED = ' The queue skipped to B: you left by another exit.';
    it.each([
        ['into another room than planned, where a later entry fits: not saved, then the queue\'s skip', [['C', 'A', 1], ['A', 'C', 1], ['C', 'A', 2], ['A', 'B', 1], ['B', 'D', 1]], SKIPPED],
        ['into the planned room by its second door: not saved, and nothing is skipped', [['C', 'A', 1], ['A', 'B', 1], ['B', 'D', 1], ['D', 'B', 1], ['B', 'A', 2], ['A', 'B', 2, 'A -> B 2'], ['B', 'D', 3]], ''],
    ])('a cut visit left %s, word for word', async (_way, wanted, skipped) => {
        const r = await begin(twoDoors(), [['C', 'A'], ['A', 'B'], ['B', 'D']]);
        r.ls.stopProcessing();
        r.gs.setPath(wanted.map(([from, to, n, exit]) => ({ type: 'regionMove', sourceRegion: from, destinationRegion: to, exitUsed: exit ?? `${from} -> ${to}`, instanceNumber: n })));
        r.ls.startProcessing();
        await r.run(400);
        await r.press(LONG);
        await r.press('N');
        r.p._cutVisit(VIEW);
        await r.press('N N N');
        expect(r.gs.getCurrentRegion()).toBe('B');
        expect(r.feedback()).toBe(LOST('A', VIEW)[0] + skipped);
    });
    it('a cut visit in a room off the queue: played by hand, and the panel says nothing of a recording', async () => {
        const r = await begin(plain, [['A', 'C'], ['C', 'A']], { start: 'A' });
        await r.press(LONG);
        expect([r.gs.getCurrentRegion(), !!r.ls._offQueue, r.ls.handPlay()]).toEqual(['B', true, 'manual']);
        await r.press('E E');
        r.p._cutVisit(RESET, { moved: true });
        expect([r.p.getPlaybackController().visitCutWhy(), r.ls.handPlay(), /ecording/.test(r.line() ?? '')]).toEqual([RESET, 'manual', false]);
    });
    it('cut, started over by Reset, and left by a panel at once: only the panel\'s own reason', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N');
        r.p._cutVisit(VIEW);
        await r.reset();
        expect([r.line(), r.p.getPlaybackController().notSavedWhy()]).toEqual([RECORDING('A'), null]);
    });
});

describe('the items the block shows for its recording start over with it', () => {
    /** A tile at `cell` that gives another game's item, once per loop. */
    async function withTile(cell) {
        const r = await begin(plain, ROOM);
        substrateRegistry.register({ id: 'other', sharing: { items: { types: ['Bolt'] } } });
        initResourceChannelsLibrary({ eventBus: { publish: (e, d) => { eventBus.registerPublisher(e, 'test'); eventBus.publish(e, d, 'test'); } } });
        r.p.world.consumableTiles = new Map([[cell, { substrate: 'other', type: 'Bolt' }]]);
        return r;
    }
    const said = (r) => r.ls.getBlockAnnotations('A', 1);
    it('what was got before the Reset is not in it', async () => {
        const r = await withTile('2,1');
        await r.press('N E');
        await r.reset();
        await r.press(LONG);
        expect([r.saved('A'), said(r).items]).toEqual(['E7', {}]);
    });
    it('without a Reset the tile counts', async () => {
        const r = await withTile('2,1');
        await r.press(`N E S ${LONG}`);
        expect(said(r).items).toEqual({ 'other/Bolt': { net: 1, min: 0 } });
    });
    it('a Reset in a room that is not being recorded leaves the recorded block alone', async () => {
        const r = await withTile('2,1');
        await r.press('N E S');
        eventBus.publish('loops:canRecordChanged', { region: 'C', startedOver: true }, 'mazeRoom');
        await r.press(LONG);
        expect(said(r).items).toEqual({ 'other/Bolt': { net: 1, min: 0 } });
    });
    it('LIMIT: a tile taken before the Reset stays taken in this loop, so the block does not count it', async () => {
        const r = await withTile('2,2');
        await r.press('E');
        await r.reset();
        await r.press(LONG);
        expect([r.saved('A'), said(r).items]).toEqual(['E7', {}]);
    });
});

/** The way to `cell` by the maze's own engine, breadth first over moves. */
function wayTo(p, cell) {
    const ev = p._currentRuleEvaluator(), opts = ev ? { evaluateRule: ev } : undefined, inv = p.externalInventory ?? undefined;
    const key = (s) => JSON.stringify([s.player_pos, s.facing, [...(s.block_positions ?? [])], [...(s.broken ?? [])], [...(s.latched ?? [])]]);
    const seen = new Set([key(p.state)]), todo = [[p.state, '']];
    for (let i = 0; i < todo.length && i < 20000; i++) {
        for (const d of 'NESW') {
            const next = step(p.world, todo[i][0], d, inv, opts);
            if (!next) continue;
            const path = `${todo[i][1]}${d}`;
            if (`${next.player_pos.x},${next.player_pos.y}` === cell) return path;
            if (!seen.has(key(next))) { seen.add(key(next)); todo.push([next, path]); }
        }
    }
    return null;
}
const random = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 2 ** 32; };
const gadget = withMana(sharedGadgetRules());
describe.each([['rooms', plain, ['A', 'B']], ['a level', cross, ['A', 'Out']], ['a level with gadgets', gadget, null]])('random keys, Reset, random keys, a way out: %s', (_what, rules, ends) => {
    it.each([1, 2, 3, 4, 5, 6])('seed %i: the next loop gets to the same place', async (seed) => {
        const all = rules.regions['1'], start = ends?.[0] ?? Object.keys(rules.preset_sidecars['1'])[0];
        const out = Object.keys(rules.preset_sidecars['1']).flatMap((from) => (all[from].exits ?? []).map((e) => [from, e.connected_region, e.name]));
        const probe = await makeRig(rules, { start });
        await probe.enter(start);
        const { world } = probe.p, own = new Set(world.sharedWorld?.regions ?? [start]);
        const exit = [...world.exits.values()].find((e) => e.targetRegion && !own.has(e.targetRegion) && (!ends || e.targetRegion === ends[1]));
        probe.close();
        const [from] = out.find(([f, to, name]) => own.has(f) && to === exit.targetRegion && name === (exit.exitName ?? exit.exit_id)) ?? [start];
        const r = await begin(rules, [[exit.sourceRegion ?? from, exit.targetRegion, exit.exitName ?? exit.exit_id]], { start });
        const next = random(seed), doors = new Set([...world.exits.values()].map((e) => `${e.x},${e.y}`));
        const some = async (n) => {
            for (let i = 0; i < n; i++) {
                const d = 'NESW'[Math.floor(next() * 4)], { x, y } = r.p.state.player_pos;
                if (!doors.has(`${x + { E: 1, W: -1 }[d] || x},${y + { S: 1, N: -1 }[d] || y}`)) await r.key(next() < 0.9 ? d : '.');
            }
        };
        const begun = r.p.state.player_pos;
        for (let i = 0; i < 8 && r.p.currentRegionId === start; i++) await some(1);
        while (r.p.currentRegionId !== start) { const back = wayTo(r.p, `${begun.x},${begun.y}`); expect(back).not.toBeNull(); await r.press([...back].join(' ')); }
        await r.reset();
        await some(4);
        const path = wayTo(r.p, `${exit.x},${exit.y}`);
        expect(path).not.toBeNull();
        await r.press([...path].join(' '));
        expect([r.gs.getCurrentRegion(), r.mode(start), r.missed]).toEqual([exit.targetRegion, 'playback', []]);
        expect(await r.again()).toBe(exit.targetRegion);
    });
});
