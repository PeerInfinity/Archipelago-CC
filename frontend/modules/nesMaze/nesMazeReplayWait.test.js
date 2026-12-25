/**
 * A recording waits for the key it has just taken (⚖ the maintainer 2026-12-25, 589ab95d "the recording waits for the key"), in the JS
 * view and on the ROM. Real: as in `nesMazeRecord.test.js`; the app's answer to a check comes `lag` ms late, for everybody who asks.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import eventBus from '../../app/core/eventBus.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { ITEM_WAIT_MS } from '../mazeRoom/mazeReplayWait.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { closeRigs, makeRig, rooms, withMana } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const DOOR = { id: 'door', kind: 'door', clear_set: [['Gem']], clear_set_type: 'combo_list' };
const PAD = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' };
const VIEWS = ['js', 'nes'], PACES = [['at normal speed', false], ['on Instant', true]];
const BOTH = PACES.flatMap(([pace, instant]) => VIEWS.map((view) => [`${pace}, ${view} view`, view, instant]));
/** `change(rooms' payloads, rules)`; every step costs mana. */
function world(change, opts) {
    const rules = withMana(rooms(opts)), sidecars = rules.preset_sidecars['1'];
    change(Object.fromEntries(['A', 'B', 'C', 'D'].map((n) => [n, sidecars[n].playable_payload])), rules);
    return rules;
}
const shut = (room, x, y, lib = DOOR) => { room.obstacles = [...(room.obstacles ?? []), { x, y, id: lib.id }]; room.obstacleLib = { ...room.obstacleLib, [lib.id]: lib }; };
const more = (rules, room, x, y, id, name) => {
    const p = rules.preset_sidecars['1'][room].playable_payload;
    p.items = [...(p.items ?? []), { x, y, id, locationName: name }];
    p.itemLib = { ...p.itemLib, [id]: { kind: 'item' } };
    rules.items['1'][id] = { name: id, id: 3000 + Object.keys(rules.items['1']).length, groups: [], advancement: true };
    rules.itempool_counts['1'][id] = 1;
    rules.regions['1'][room].locations.push({ name, id: 50 + rules.regions['1'][room].locations.length, item: { name: id, player: 1 } });
};

/** The Gem at 3,1, its door on the next cell. */
const next = world(({ A }) => shut(A, 4, 1));
const NEXT = 'N E E E E S E E E', ROOM = [['A', 'B']], TWO = [['A', 'B'], ['B', 'D']];
/** The step onto the Gem goes out of A; its door is the first step of B. */
const across = world(({ A, B }) => { A.items[0].x = 7; A.items[0].y = 2; shut(B, 2, 2); });
/** The Rod at 2,1, then the Gem and its door; the way goes back to the Rod's cell. */
const twice = world(({ A }, all) => { shut(A, 4, 1); more(all, 'A', 2, 1, 'Rod', 'Rod in A'); });
const TWICE = 'N E E E W W E E E S E E E';
/** A chest on 3,1, open to everybody; the door next to it asks for the chest's event. */
const chest = world(({ A }, rules) => {
    A.items = [];
    shut(A, 3, 1, { id: 'chest', name: 'chest', clear_set_type: 'rule', clear_rule: { rule: 'True_' }, events: [{ name: 'Chest opened' }] });
    shut(A, 4, 1, { ...DOOR, clear_set: [['Chest opened']] });
    rules.regions['1'].A.locations = [{ name: 'Chest opened', id: null, event_kind: 'game_state', item: { name: 'Chest opened', player: 1 } }];
    rules.items['1']['Chest opened'] = { name: 'Chest opened', id: null, event: true, groups: [], advancement: true };
});

/**
 * `keys` recorded in the JS view with the items at hand at once, then played in `view` by a player who holds nothing. `lag`: ms from
 * a check to the news of it; null: none comes. `without`: an item that is in no news. `late`: the item
 * whose check is answered after 6 seconds only. `actions`: these steps are played instead. `before(r)`: called right before it
 * plays. `stop(r)`:
 * called while a step waits. `ms`: how long it runs after that.
 */
async function replay(rules, path, keys, { view = 'js', instant = false, lag = 300, ms = 9000, stop = null, without = null, late = null, actions = null, before = null } = {}) {
    const r = await makeRig(rules, { view: 'js', start: 'A' });
    r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-replay-wait' };
    r.p._cachedRulesData = r.ls._cachedRulesData;
    await r.enter('A');
    r.queue(path, 'record');
    await r.run(400);
    for (const k of keys.split(' ')) await r.key(k);
    await r.run(800);
    for (const [from] of path) expect(r.ls.getBlockMode(r.ls.blockNameOf(from), 1)).toBe('playback');
    const recorded = r.log.filter((l) => l.startsWith('PAY'));

    r.snap.inventory = {};
    r.snap.checkedLocations.length = 0;
    let known = structuredClone(r.snap); // what the app has told
    for (const ask of ['getSnapshot', 'getLatestStateSnapshot']) vi.spyOn(stateManager, ask).mockImplementation(() => known);
    const publish = eventBus.publish.bind(eventBus);
    vi.spyOn(eventBus, 'publish').mockImplementation((e, data, ...rest) => {
        if (e !== 'stateManager:snapshotUpdated') return publish(e, data, ...rest);
        delete data.snapshot.inventory[without];
        if (late && known.inventory[late] === undefined && data.snapshot.inventory[late]) {
            const name = `${late} in A`;
            setTimeout(() => { known = { ...known, inventory: { ...known.inventory, [late]: 1 }, checkedLocations: [...new Set([...known.checkedLocations, name])] }; publish(e, { snapshot: known }, ...rest); }, 6000);
            delete data.snapshot.inventory[late];
            data.snapshot.checkedLocations = data.snapshot.checkedLocations.filter((n) => n !== name);
        }
        if (lag !== null) setTimeout(() => { known = data.snapshot; publish(e, data, ...rest); }, lag);
        return undefined;
    });
    if (actions) {
        const real = r.ls._lookupBoundRecording.bind(r.ls);
        vi.spyOn(r.ls, '_lookupBoundRecording').mockImplementation((...a) => { const rec = real(...a); return rec && { ...rec, actions: actions.map((actionId) => ({ actionType: 'move', actionId, loops: 1 })) }; });
    }
    r.view = view;
    if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
    r.setMana(1e6);
    r.gs.regionXP.clear();
    before?.(r);
    r.ls.restartFromStart({ autoStart: true });
    r.log.length = 0;
    const waits = { first: null, last: null, asked: 0 }, { _replayWaits } = r.p;
    r.p._replayWaits = function waiting() {
        const yes = _replayWaits.call(this);
        if (yes) { waits.first ??= performance.now(); waits.last = performance.now(); waits.asked += 1; }
        return yes;
    };
    r.waits = waits;
    if (stop) {
        for (let t = 0; t < 9000 && waits.first === null; t += 4) await r.run(4);
        expect(waits.first).not.toBeNull();
        await r.run(200);
        const at = [r.where(), r.gs.currentMana];
        await r.run(200);
        expect([r.where(), r.gs.currentMana]).toEqual(at); // it stands still, and that is free
        expect(r.p._replayDriver).not.toBeNull();
        await stop(r);
    }
    await r.run(ms);
    return Object.assign(r, { recorded, pays: r.log.filter((l) => l.startsWith('PAY')), said: /^Replay/.test(r.p.message) ? r.p.message : '' });
}
const down = (r, k) => r.p._handleKeydown({ key: PAD[k], preventDefault() {}, stopPropagation() {} });
const tap = async (r, k) => { down(r, k); await r.run(60); r.p._nesView?.handleKey({ key: PAD[k], preventDefault() {}, stopPropagation() {} }, false); };
const SHUT = /^Replay stopped at action \d+ \(move E\): move E blocked: door is shut — needs Gem$/;

describe.each(BOTH)('the door behind its key, %s', (_what, view, instant) => {
    it.each([[60], [700], [1500]])('the key comes after %i ms: it plays to the end, and every step is paid once', async (lag) => {
        const r = await replay(next, ROOM, NEXT, { view, instant, lag });
        expect([r.gs.getCurrentRegion(), r.said, r.pays.length, r.errors]).toEqual(['B', '', r.recorded.length, []]);
        if (lag > 200) expect(r.waits.asked).toBeGreaterThan(0);
    });
    it('no key comes: two seconds, then the message of today, and nothing is paid for it', async () => {
        const r = await replay(next, ROOM, NEXT, { view, instant, lag: null });
        expect([r.where(), r.pays.length, r.ls.handPlay()]).toEqual(['A 3,1', 3, 'manual']);
        expect(r.said).toMatch(SHUT);
        expect(r.waits.last - r.waits.first).toBeLessThan(ITEM_WAIT_MS);
        expect(r.waits.last - r.waits.first).toBeGreaterThan(ITEM_WAIT_MS - 600);
    });
    it('the item it took does not open the door: the same', async () => {
        const rules = world(({ A }, all) => { shut(A, 4, 1, { ...DOOR, clear_set: [['Rod']] }); more(all, 'A', 2, 1, 'Rod', 'Rod in A'); });
        const r = await replay(rules, ROOM, NEXT, { view, instant, lag: 100, without: 'Rod' });
        expect([r.where(), r.p.externalInventory.has('Gem'), r.pays.length]).toEqual(['A 3,1', true, 3]);
        expect(r.said).toMatch(/needs Rod$/);
        expect(r.waits.last - r.waits.first).toBeGreaterThan(ITEM_WAIT_MS - 600);
    });
    it('a chest on the way gives what the next door asks for', async () => {
        const r = await replay(chest, ROOM, 'N E E E E S E E E', { view, instant, lag: 900 });
        expect([r.gs.getCurrentRegion(), r.said, r.pays.length, r.waits.asked > 0]).toEqual(['B', '', r.recorded.length, true]);
    });
    it('two keys, each before its door', async () => {
        const rules = world(({ A }, all) => { shut(A, 4, 1); more(all, 'A', 5, 1, 'Rod', 'Rod in A'); shut(A, 6, 1, { ...DOOR, id: 'gate', clear_set: [['Rod']] }); });
        const r = await replay(rules, ROOM, 'N E E E E E S E E', { view, instant, lag: 900 });
        expect([r.gs.getCurrentRegion(), r.said, r.pays.length]).toEqual(['B', '', r.recorded.length]);
    });
    it('the key is the last thing in one room, its door the first step of the next', async () => {
        const r = await replay(across, TWO, 'E E E E E E E E E E E E E E', { view, instant, lag: 1200, ms: 14000 });
        expect([r.gs.getCurrentRegion(), r.said, r.pays.length]).toEqual(['D', '', r.recorded.length]);
        expect(r.waits.asked).toBeGreaterThan(0);
    });
    it('a door that asks for an item and a held button, with nothing on the button: it stops at once', async () => {
        const rules = world(({ A }) => {
            shut(A, 4, 1, { ...DOOR, clear_set: [['Gem', 'sw']] });
            A.buttons = [{ x: 6, y: 3, id: 'plate' }];
            A.buttonLib = { plate: { kind: 'button', holds: 'sw' } };
        });
        const r = await replay(rules, ROOM, 'N E E S E E E E E', { view, instant, lag: null, actions: ['N', 'E', 'E', 'E'] });
        expect([r.where(), r.waits.asked, r.ls.handPlay()]).toEqual(['A 3,1', 0, 'manual']);
        expect(r.said).toMatch(/^Replay stopped at action 3 \(move E\): /);
    });
    it.runIf(view === 'js')('a hazard stands in the door that asks for the item: no item moves it, so it stops at once', async () => {
        const rules = world(({ A }) => {
            shut(A, 4, 1);
            A.hazards = [{ id: 'h', shape: 'linear', tiles: [{ x: 4, y: 1 }, { x: 4, y: 1 }], cycleLength: 2, phase: 0 }];
        });
        const r = await replay(rules, ROOM, 'N E E S E E E E E', { view, instant, lag: null, actions: ['N', 'E', 'E', 'E'] });
        expect([r.where(), r.waits.asked, r.ls.handPlay()]).toEqual(['A 3,1', 0, 'manual']);
        expect(r.said).toMatch(/^Replay stopped at action 3 \(move E\): /);
    });
    it.runIf(instant)('a check stepped on again after the waiting, before it is answered: paid once', async () => {
        const r = await replay(twice, ROOM, TWICE, { view, instant, lag: 700, late: 'Rod', ms: 4000 });
        expect([r.gs.getCurrentRegion(), r.said, r.waits.asked > 0, r.snap.checkedLocations.length]).toEqual(['B', '', true, 2]);
        expect(r.pays.filter((l) => l.startsWith('PAY 11'))).toHaveLength(2); // the Rod's and the Gem's
    });
    it('a wall stops it at once, also just after an item', async () => {
        const r = await replay(next, ROOM, NEXT, { view, instant, lag: null, actions: ['N', 'E', 'E', 'N'] });
        expect([r.where(), r.waits.asked, r.ls.handPlay()]).toEqual(['A 3,1', 0, 'manual']);
        expect(r.said).toMatch(/^Replay stopped at action 3 \(move N\): /);
    });
});

it('Instant in the JS view, a computer that needs 0.9 s for a step: the 2 seconds begin when the page can hear again', async () => {
    const before = (r) => {
        const now = performance.now.bind(performance), { _executeMoveAction } = r.p;
        let more = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now() + more);
        r.p._executeMoveAction = function slow(...a) { more += 900; return _executeMoveAction.apply(this, a); };
    };
    const r = await replay(next, ROOM, 'N E E W W E E E E S E E E', { instant: true, lag: 700, before });
    expect([r.gs.getCurrentRegion(), r.said, r.waits.asked > 0]).toEqual(['B', '', true]);
});

describe.each(BOTH)('what ends the waiting, %s', (_what, view, instant) => {
    const opts = { view, instant, lag: null };
    const over = (r) => [r.p._replayDriver, r.p._romReplay, r.said];
    it('a key: at once, and it is the player\'s next step', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, stop: (x) => tap(x, 'S') });
        expect([...over(r), r.where(), r.ls.handPlay()]).toEqual([null, null, '', 'A 3,2', 'manual']);
    });
    it('"Stop replay"', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, stop: (x) => { x.p._playerStopsReplay(); expect(x.p._replayDriver).toBeNull(); } });
        expect([...over(r), r.where(), r.ls.handPlay()]).toEqual([null, null, '', 'A 3,1', 'manual']);
    });
    it('a new loop: the player at the start, and the old item is forgotten', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, ms: 0, stop: (x) => {
            x.ls.setBlockMode('A', 1, 'manual');
            x.ls.restartFromStart({ autoStart: true });
        } });
        expect(r.p._itemUnderWay.pending).toBe(false);
        await r.run(3000);
        expect([...over(r), r.where()]).toEqual([null, null, '', 'A 1,2']);
    });
    it('the player is taken to another room', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, stop: (x) => x.enter('C') });
        expect([...over(r), r.p.currentRegionId]).toEqual([null, null, '', 'C']);
    });
    it('other rules are loaded', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, ms: 0, stop: (x) => {
            eventBus.registerPublisher('stateManager:rawJsonDataLoaded', 'test');
            eventBus.publish('stateManager:rawJsonDataLoaded', { rawJsonData: x.p._cachedRulesData, selectedPlayerInfo: { playerId: '1' } }, 'test');
        } });
        expect(r.p._itemUnderWay.pending).toBe(false);
        await r.run(600);
        expect(r.p._replayDriver).toBeNull();
    });
    it('the Runtime setting is changed: it goes on in the view that plays the room', async () => {
        const r = await replay(next, ROOM, NEXT, { ...opts, lag: 1200, stop: (x) => { x.view = view === 'js' ? 'nes' : 'js'; } });
        expect([r.gs.getCurrentRegion(), r.said, r.pays.length]).toEqual(['B', '', r.recorded.length]);
    });
});

describe.each(PACES)('what ends the waiting in the NES view, %s', (_pace, instant) => {
    it.each([['Reset', (r) => r.p._nesView.reset(), 'A 1,2'], ['Load state', (r) => r.p._nesView.loadState(), 'A 3,1']])('%s: at once, and it says so', async (_what, press, at) => {
        const r = await replay(next, ROOM, NEXT, { view: 'nes', instant, lag: null, ms: 0, stop: async (x) => { x.p._nesView.saveState(); await x.run(60); press(x); await x.run(400); } });
        expect(r.said).toMatch(/^Replay stopped at action 3 \(move E\): you pressed Reset or Load state$/);
        expect([r.where(), r.p._replayDriver, r.p._itemUnderWay.pending]).toEqual([at, null, false]);
    });
});

it.each(PACES)('Reset Player in the JS view ends it, %s', async (_pace, instant) => {
    let asked = null;
    const r = await replay(next, ROOM, NEXT, { instant, lag: null, ms: 1500, stop: (x) => { x.p._onResetPlayerClick(); asked = x.waits.asked; } });
    expect([r.p._itemUnderWay.pending, r.waits.asked - asked]).toEqual([false, 0]);
});

it.each(BOTH)('an item taken with no recording under way is not the recording\'s, %s', async (_what, view, instant) => {
    const r = await replay(next, ROOM, NEXT, { view, instant, lag: null, stop: (x) => x.p._playerStopsReplay() });
    r.p._itemUnderWay.forget();
    r.p._noteItemTaken();
    expect(r.p._itemUnderWay.pending).toBe(false);
});
