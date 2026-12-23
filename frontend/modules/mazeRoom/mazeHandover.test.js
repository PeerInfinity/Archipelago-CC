// The hand-over of the panel's room to the walker, and the walks that start from where the player stands.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { MazeRoomUI } from './mazeRoomUI.js';
import { _testOnly_resetModuleState } from './index.js';
import * as E from './mazeRoomEngine.js';
import { SWORD, SWORD_ACTION_LIB } from './mazeItemActions.fixtures.js';
import { keyToMazeEntry } from './mazeKeys.js';
import { projectActions } from './mazeQueueExecutor.js';
import { mazeObstacleMemory } from './mazeObstacleMemory.js';
import { createGameStateSingleton, getGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import stateManagerProxySingleton from '../stateManager/stateManagerProxySingleton.js';

const at = (s) => `${s.player_pos.x},${s.player_pos.y}`;

/** A 9x5 open room: entrance 1,2, exit 8,2, a block at 3,1. */
function room() {
    const w = E.createWorld(9, 5, {
        entrance: { x: 1, y: 2 },
        exits: [{ exit_id: 'E', x: 8, y: 2, side: 'E', exitName: 'to B', targetRegion: 'B' }],
    });
    w.blocks = new Map([['3,1', 'block']]);
    return w;
}

function panelIn(world, regionId = 'A') {
    const p = new MazeRoomUI(null, {});
    p.render = () => {};
    MazeRoomUI.moduleApis = { dispatcher: { publish: vi.fn() } };
    p.applyLoadedRegion({ region_id: regionId, world, arrivedFrom: null });
    p._visualizer._clock.start = () => {};
    return p;
}

const KEY = { N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft', WAIT: ' ' };
/** One input by hand, on the keyboard's own path. */
function press(p, ...inputs) {
    for (const i of inputs) {
        const turn = i.startsWith(E.TURN_PREFIX);
        const use = i.startsWith(E.USE_PREFIX);
        const key = use ? p.world.actionLib[i.slice(E.USE_PREFIX.length)].key : KEY[turn ? i.slice(E.TURN_PREFIX.length) : i];
        p._handleKeydown({ key, shiftKey: turn, preventDefault() {} });
    }
}
/** Everything but turn and inventory. */
const roomOf = ({ turn, inventory, ...rest }) => rest;
const agree = (p) => expect(roomOf(p._visualizer._state)).toEqual(roomOf(p.state));
/** Tick the walker until its leg is over; every cell the panel's player stood on, the start first. */
function walk(p, max = 400, each = () => {}) {
    const trail = [at(p.state)];
    const v = p._visualizer;
    for (let i = 0; i < max && !v.isStuck() && !v.isCompleted() && !v._awaitingRegionLoad; i++) {
        v.step();
        trail.push(at(p.state));
        each();
        if (!v.getState().target && v.isExternallyControlled()) break;
    }
    return trail;
}
const jumps = (trail) => trail.slice(1).filter((c, i) => {
    const [[a, b], [x, y]] = [trail[i], c].map((t) => t.split(',').map(Number));
    return Math.abs(a - x) + Math.abs(b - y) > 1;
});

// The committed Seedling maze playthrough: real rooms, the small ones first.
const SIDECARS = JSON.parse(readFileSync(
    new URL('../../presets/seedling_playthrough_maze/AP_1/AP_1_rules.json', import.meta.url), 'utf8')).preset_sidecars['1'];
const LEVELS = Object.keys(SIDECARS).filter((n) => SIDECARS[n].playable_payload)
    .sort((a, b) => SIDECARS[a].playable_payload.tiles.length - SIDECARS[b].playable_payload.tiles.length || (a < b ? -1 : 1));
let rulesRun = 0;
function level(n) {
    mazeObstacleMemory.noteRules({ source: `handover ${rulesRun++}` });
    const payload = SIDECARS[n].playable_payload;
    const world = E.deserializeMazeWorld(payload);
    const p = panelIn(world, n);
    MazeRoomUI.moduleApis = { dispatcher: { publish: (event, d) => {
        if (event === 'user:regionMove' && world.sharedWorld?.regions?.includes(d.targetRegion)) {
            p.applyLoadedRegion({ region_id: d.targetRegion, world, sameWorld: true });
        }
    } } };
    const items = new Set();
    JSON.stringify(payload, (k, v) => { if ((k === 'item' || k === 'item_name') && typeof v === 'string') items.add(v); return v; });
    p.externalInventory = new Map([...items].map((i) => [i, 2]));
    p.externalCheckedLocations = new Set();
    p._visualizer.setInventory(p.externalInventory);
    return p;
}
/** The shortest inputs from here to a state `want` takes, exits not entered; null when none is near. */
function seek(p, want, cap = 2500) {
    const s0 = structuredClone(p.state);
    const from = new Map([[E.mazeVisitedKey(s0), null]]);
    const q = [s0];
    for (let h = 0; h < q.length && q.length < cap; h++) {
        for (const i of E.worldInputs(p.world)) {
            const m = E.step(p.world, q[h], i, p.externalInventory);
            if (!m || from.has(E.mazeVisitedKey(m)) || E.getExitAt(p.world, m.player_pos.x, m.player_pos.y)) continue;
            from.set(E.mazeVisitedKey(m), [E.mazeVisitedKey(q[h]), i]);
            if (want(m, s0)) {
                const inputs = [];
                for (let k = E.mazeVisitedKey(m); from.get(k); [k] = from.get(k)) inputs.unshift(from.get(k)[1]);
                return inputs;
            }
            q.push(m);
        }
    }
    return null;
}
/** The first `count` levels where `want` can be played by hand: `[name, inputs]`. */
function levelsWhere(want, count = 1, fits = () => true) {
    const found = [];
    for (const n of LEVELS) {
        const p = level(n);
        const inputs = fits(p) ? seek(p, want) : null;
        if (inputs && found.push([n, inputs]) === count) break;
    }
    expect(found.length, 'levels found').toBe(count);
    return found;
}
const more = (field) => (m, s0) => (m[field]?.length ?? 0) > (s0[field]?.length ?? 0);

beforeEach(() => {
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} }).currentMana = 1000;
});
afterEach(() => { MazeRoomUI.moduleApis = undefined; vi.restoreAllMocks(); });

describe('the hand-over function', () => {
    it('carries every field of the state but turn and inventory, a field added later included, and the region', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        Object.assign(p.state, {
            player_pos: { x: 4, y: 3 }, blocks: ['5,1'], facing: 'W', broken: ['7,1'], latched: ['5,3'], pullArmed: ['2,3'],
            blockKinds: { '5,1': 'awake' }, addedLater: { deep: ['x'] }, turn: 12, inventory: new Set(['panel only']),
        });
        p.currentRegionId = 'A2';
        v._state.turn = 5;
        const inventory = v._state.inventory;
        expect(p._giveRoomStateToWalker()).toBe(true);
        const { turn, inventory: held, ...given } = v._state;
        const { turn: _t, inventory: _i, ...panel } = p.state;
        expect(given).toEqual(panel);
        expect([turn, held === inventory, v.regionId]).toEqual([5, true, 'A2']);
    });

    it('copies: neither side sees what the other does next', () => {
        const p = panelIn(room());
        p.state.addedLater = { deep: ['x'] };
        p._giveRoomStateToWalker();
        const s = p._visualizer._state;
        s.player_pos.x = 7;
        s.blocks.push('6,1');
        s.addedLater.deep.push('y');
        expect([at(p.state), p.state.blocks, p.state.addedLater]).toEqual(['1,2', ['3,1'], { deep: ['x'] }]);
    });

    it('reports nothing, and leaves the plan, the target, the log and the clock alone', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        v.walkToTile({ x: 6, y: 2 });
        v.step();
        const before = { target: v._target, plan: v._plan, idx: v._planIdx, log: v._log.length, turn: p._lastVisualizerTurn };
        const heard = vi.spyOn(p, '_onVisualizerChange');
        p.state.player_pos = { x: 4, y: 3 };
        expect(p._giveRoomStateToWalker()).toBe(true);
        expect(heard).not.toHaveBeenCalled();
        expect({ target: v._target, plan: v._plan, idx: v._planIdx, log: v._log.length, turn: p._lastVisualizerTurn }).toEqual(before);
        expect(at(p.state)).toBe('4,3');
    });

    it('does nothing, and says so, on another world object or without a state or walker', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        const state = v._state;
        p.world = room();
        p.state.player_pos = { x: 4, y: 3 };
        expect(p._giveRoomStateToWalker()).toBe(false);
        expect(v._state).toBe(state);
        expect(at(v._state)).toBe('1,2');
        p.state = null;
        expect(p._giveRoomStateToWalker()).toBe(false);
        p._visualizer = null;
        expect(p._giveRoomStateToWalker()).toBe(false);
    });
});

describe('a walk starts from where the player stands', () => {
    const block = (p, action) => p._onLoopsSubstrateActionBegan({ action: { sourceRegion: 'A', ...action } });
    const STARTS = {
        'the play button': (p) => p._visualizerWalk('play'),
        'the step button': () => {},
        'the instant button': (p) => p._visualizerWalk('instant'),
        Explore: (p) => {
            p.fogEnabled = true;
            p.seenTilesByRegion.set(p._seenSetKey(), new Set(['1,2', '1,1', '2,2', '4,1', '4,2']));
            p._onExploreButtonClick();
        },
        'the Playback Bot, to a cell': (p) => p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 7, y: 3 }),
        'the Playback Bot, play': (p) => { p.getPlaybackController().walkTo?.({ kind: 'exit', name: 'E' }); p.getPlaybackController().play(4); },
        'a Loop queue entry': (p) => block(p, { type: 'regionMove', destinationRegion: 'B' }),
    };
    it.each(Object.entries(STARTS))('%s', (_name, start) => {
        const p = panelIn(room());
        const trail = [];
        press(p, 'S', 'E', 'E', 'E', 'N', 'N');
        const hand = at(p.state);
        expect(hand).not.toBe(at(p._visualizer._state));
        trail.push(hand);
        p.render = () => trail.push(at(p.state));
        start(p);
        for (let i = 0; i < 4; i++) p._visualizer.step();
        expect(jumps(trail)).toEqual([]);
        expect(new Set(trail).size, 'cells walked').toBeGreaterThan(1);
        agree(p);
    });

    it('the bot\'s own reset still is a fresh start: the player goes to the entrance, also when the walker never moved', () => {
        const p = panelIn(room());
        press(p, 'E', 'E');
        p.getPlaybackController().reset();
        expect([at(p.state), at(p._visualizer._state)]).toEqual(['1,2', '1,2']);
    });

    it('stuck, then the way is opened by hand: play walks. Nothing changed by hand: still stuck', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        v._stuck = true;
        p._visualizerWalk('play');
        v.step();
        expect([v.isStuck(), at(p.state)]).toEqual([true, '1,2']);
        press(p, 'E');
        p._visualizerWalk('play');
        expect(v.isStuck()).toBe(false);
        v.step();
        expect(at(p.state)).toBe('3,2');
        v._stuck = true;
        press(p, 'E');
        p._visualizerWalk('instant');
        expect(at(p.state)).toBe('8,2');
    });
});

describe('what was done by hand in a real room is still done during the walk and after it', () => {
    const kindOf = (p, cell) => {
        const e = p.world.obstacleLib?.[p.world.obstacles.get(cell)];
        return e?.event || e?.events?.length ? 'event' : e?.memory ? 'memory' : 'neither';
    };
    /** By hand along `inputs`, then a walk back to the entrance; panel and walker agree at every tick. */
    const playAndWalk = (n, inputs, field) => {
        const p = level(n);
        press(p, ...inputs);
        const done = structuredClone(p.state[field]);
        const { x, y } = p.world.entrance;
        p._handleWalkToCommand({ kind: 'tile', region: p.currentRegionId, x, y });
        agree(p);
        const start = at(p.state);
        const trail = walk(p, 60, () => agree(p));
        expect(trail[0]).toBe(start);
        return { p, done, trail };
    };

    it('a broken rock, of each kind; its event is sent once', () => {
        const sent = [];
        vi.spyOn(stateManagerProxySingleton, 'checkLocation').mockImplementation(async (name) => { sent.push(name); });
        for (const kind of ['event', 'memory', 'neither']) {
            const isKind = (m, s0) => more('broken')(m, s0);
            const found = LEVELS.map((n) => [n, level(n)]).filter(([, p]) => [...p.world.obstacles.keys()].some((c) => kindOf(p, c) === kind));
            let tried = 0;
            for (const [n, p0] of found) {
                const fresh = p0.state.broken ?? [];
                const inputs = seek(p0, isKind);
                if (!inputs) continue;
                sent.length = 0;
                const { p, done } = playAndWalk(n, inputs, 'broken');
                const cell = done.find((c) => !fresh.includes(c));
                if (kindOf(p, cell) !== kind) continue;
                expect(p.state.broken).toEqual(expect.arrayContaining(done));
                expect(new Set(sent).size, 'no event twice').toBe(sent.length);
                if (++tried === 2) break;
            }
            expect(tried, kind).toBeGreaterThan(0);
        }
    }, 30000);

    it('a pushed block', () => {
        const pushed = (m, s0) => JSON.stringify(m.blocks) !== JSON.stringify(s0.blocks);
        for (const [n, inputs] of levelsWhere(pushed, 3, (p) => p.state.blocks?.length > 0)) {
            const fresh = level(n).state.blocks;
            const { p } = playAndWalk(n, inputs, 'blocks');
            expect(p.state.blocks).not.toEqual(fresh);
        }
    }, 30000);

    it('a pressed button that stays pressed', () => {
        for (const [n, inputs] of levelsWhere(more('latched'), 1, (p) => !!p.state.latched)) {
            const { p, done } = playAndWalk(n, inputs, 'latched');
            expect(done.length).toBeGreaterThan(0);
            expect(p.state.latched).toEqual(expect.arrayContaining(done));
        }
    }, 30000);

    it('an armed pull trap: the walker\'s first wait reels the player as one by hand does', () => {
        const [[n, inputs]] = levelsWhere(more('pullArmed'), 1, (p) => !!p.state.pullArmed);
        const byHand = level(n);
        press(byHand, ...inputs, 'WAIT');
        const p = level(n);
        press(p, ...inputs);
        p._takeHandPlay();
        const v = p._visualizer;
        Object.assign(v, { _target: { x: 0, y: 0 }, _plan: ['WAIT', 'WAIT'], _planIdx: 0 });
        v.step();
        expect(roomOf(p.state)).toEqual(roomOf(byHand.state));
        expect(p.state.pullArmed).toBeDefined();
    }, 30000);

    it('a region of the same level crossed by hand', () => {
        const [n, inputs] = LEVELS.map((name) => {
            const p = level(name);
            if (!(p.world.sharedWorld?.regions?.length > 1)) return null;
            const own = p.currentRegionId;
            const to = seek(p, (m) => (E.sharedWorldOwnerAt(p.world, m.player_pos.x, m.player_pos.y) ?? own) !== own);
            return to && [name, to];
        }).find(Boolean);
        const p = level(n);
        press(p, ...inputs);
        expect(p.currentRegionId).not.toBe(n);
        p._visualizer._regionId = n; // whatever the walker thought
        p._handleWalkToCommand({ kind: 'tile', region: p.currentRegionId, ...p.world.entrance });
        expect(p._visualizer.regionId).toBe(p.currentRegionId);
        agree(p);
    }, 30000);
});

describe('what the walker reports', () => {
    it('Stop moves nobody, nor does an item that comes while the walker is "Done."', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 4, y: 2 });
        walk(p);
        press(p, 'S', 'W');
        const hand = at(p.state);
        v.stop();
        expect(at(p.state)).toBe(hand);
        v._completed = true;
        p.externalInventory = new Map([['a new thing', 1]]);
        v.onApSnapshot();
        expect([at(p.state), v.isCompleted()]).toEqual([hand, false]);
        expect(p.state.turn).toBe(v._state.turn + 2);
    });

    it('a change without a move is news: facing, broken, latched, armed, a woken block, a turn', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        for (const change of [{ facing: 'W' }, { broken: ['7,1'] }, { latched: ['5,3'] }, { pullArmed: ['2,3'] },
            { blockKinds: { '3,1': 'awake' } }, { addedLater: 1 }, { turn: 9 }]) {
            Object.assign(v._state, change);
            v._notifyChange();
            expect(p.state).toMatchObject(change);
        }
        expect(at(p.state)).toBe('1,2');
    });

    it('a block the walker pushes moves for the panel in the same tick, without any hand move', () => {
        const pushed = (m, s0) => JSON.stringify(m.blocks) !== JSON.stringify(s0.blocks);
        for (const [n, inputs] of levelsWhere(pushed, 3, (p) => p.state.blocks?.length > 0)) {
            const p = level(n);
            const fresh = structuredClone(p.state.blocks);
            const v = p._visualizer;
            v._externallyControlled = true;
            Object.assign(v, { _target: { x: 0, y: 0 }, _plan: inputs, _planIdx: 0 });
            for (let i = 0; i < inputs.length; i++) { v.step(); agree(p); }
            expect(p.state.blocks).not.toEqual(fresh);
        }
    }, 30000);
});

describe('what the walker writes into the list of actions (⚖ the maintainer 2026-12-23, e0500d8a)', () => {
    const list = (p) => { const { cursor, entries } = p._mazeQueue.snapshot(); return { cursor, recorded: projectActions(entries) }; };
    const changed = (field) => (m, s0) => JSON.stringify(m[field]) !== JSON.stringify(s0[field]);
    const crosses = (n) => (m) => (E.sharedWorldOwnerAt(level.world, m.player_pos.x, m.player_pos.y) ?? n) !== n;
    it.each([
        ['a pushed block', () => levelsWhere(changed('blocks'), 2, (p) => p.state.blocks?.length > 0), /move/],
        ['a turn and a use of an item', () => levelsWhere(more('broken'), 2), /use/],
        ['a button that stays pressed', () => levelsWhere(more('latched'), 1, (p) => !!p.state.latched), /move/],
        ['an inner line of a level', () => [LEVELS.map((n) => {
            const p = level(n);
            if (!(p.world.sharedWorld?.regions?.length > 1)) return null;
            level.world = p.world;
            const to = seek(p, crosses(n));
            return to && [n, to];
        }).find(Boolean)], /cross/],
    ])('%s: what the same steps by key press leave there', (_what, find, kind) => {
        for (const [n, inputs] of find()) {
            const byHand = level(n);
            press(byHand, ...inputs);
            const p = level(n);
            const v = p._visualizer;
            v._externallyControlled = true;
            Object.assign(v, { _target: { x: 0, y: 0 }, _plan: [...inputs], _planIdx: 0 });
            for (let i = 0; i < inputs.length; i++) v.step();
            expect(roomOf(p.state)).toEqual(roomOf(byHand.state));
            expect(list(p)).toEqual(list(byHand));
            expect(list(p).recorded.map((e) => e.actionType).join()).toMatch(kind);
            expect(p.currentRegionId).toBe(byHand.currentRegionId);
        }
    }, 60000);

    it('a check on the way: told once, and in the list the step is a move, as by key press', () => {
        const told = (walk) => {
            const w = room();
            w.items = new Map([['3,2', 'thing']]);
            w.itemLocationNames = new Map([['3,2', 'the check']]);
            const p = panelIn(w);
            p.externalInventory = new Map();
            p.externalCheckedLocations = new Set();
            walk(p);
            const calls = MazeRoomUI.moduleApis.dispatcher.publish.mock.calls.filter(([e]) => e === 'system:locationCheck');
            return [at(p.state), calls.map(([, d]) => d.locationName), list(p)];
        };
        const byHand = told((p) => press(p, 'E', 'E', 'E'));
        expect(byHand.slice(0, 2)).toEqual(['4,2', ['the check']]);
        expect(told((p) => { p._visualizer.walkToTile({ x: 4, y: 2 }); walk(p); })).toEqual(byHand);
    });
});

describe('during an automatic walk the keys do nothing (⚖ the maintainer 2026-12-21)', () => {
    /** The few DOM calls the item buttons make (the tree has no jsdom). */
    const element = () => ({
        children: [], handlers: {}, dataset: {}, style: {},
        appendChild(child) { this.children.push(child); },
        addEventListener(type, fn) { this.handlers[type] = fn; },
        click() { if (!this.disabled) this.handlers.click(); },
    });
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    /** The item buttons as the panel last drew them. */
    const greyed = (p) => p.drawn.children.filter((c) => c.handlers.click).map((b) => !!b.disabled);
    /** Like `panelIn`, but the walker's own clock runs it, nobody ticks it by hand, and each render draws the item buttons. */
    function live() {
        const p = new MazeRoomUI(null, {});
        p.render = () => {
            vi.stubGlobal('document', { createElement: element });
            try { p.drawn = p._renderItemActionButtons(); } finally { vi.unstubAllGlobals(); }
        };
        MazeRoomUI.moduleApis = { dispatcher: { publish: vi.fn() } };
        const w = Object.assign(room(), { manaEnabled: true, actionLib: structuredClone(SWORD_ACTION_LIB) });
        w.exits.get('E').x = 8;
        p.applyLoadedRegion({ region_id: 'A', world: w, arrivedFrom: null });
        Object.assign(p, { externalInventory: new Map([[SWORD, 1]]), _perTileMoveCost: () => 1, fogEnabled: true, _computeVisibleAt: (c) => new Set([`${c.x},${c.y}`]) });
        p.seenTilesByRegion.set(p._seenSetKey(), new Set(['1,2']));
        p._publishLoopsCompleted = vi.fn();
        return p;
    }
    const bot = (x, y) => (p) => { p._handleWalkToCommand({ kind: 'tile', region: 'A', x, y }); p.getPlaybackController().play(4); };
    const WALKS = {
        '▶': (p) => p._visualizerWalk('play', 4),
        'an Explore': (p) => p._onExploreButtonClick(),
        'the Playback Bot': bot(7, 3),
        'the Loop queue': (p) => p._onLoopsSubstrateActionBegan({ action: { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' } }),
    };
    const later = (ms) => vi.advanceTimersByTime(ms);
    const flat = (x) => JSON.stringify(x, (k, v) => (v instanceof Set || v instanceof Map ? [...v] : v));
    const all = (p) => flat([p.state, p._visualizer._state, p._visualizer._target, p._mazeQueue.snapshot(), p.message, p._replayDriver, getGameStateSingleton().getCurrentMana()]);
    const KEYS = [['ArrowDown'], ['ArrowUp'], [' '], ['ArrowUp', true], [Object.values(SWORD_ACTION_LIB)[0].key], ['Backspace']];
    /** Every way in: move, wait, turn, item, Backspace, and what the item buttons call. How many keys the page never got. */
    const pressAll = (p) => {
        const kept = vi.fn();
        for (const [key, shiftKey = false] of KEYS) p._handleKeydown({ key, shiftKey, preventDefault: kept });
        for (const [key, shiftKey = false] of KEYS.slice(3, 5)) {
            const spec = keyToMazeEntry({ key, shiftKey }, p.world.actionLib);
            expect(spec).toBeTruthy();
            p._pressEntry(spec);
        }
        return kept.mock.calls.length;
    };
    const keysWork = (p) => {
        expect(new Set(greyed(p)), 'the item buttons are drawn enabled').toEqual(new Set([false]));
        const { facing } = p.state;
        const queued = p._mazeQueue.length;
        const turned = p.drawn.children.slice(0, 4).map((_, i) => { p.drawn.children[i].click(); return p.state.facing; });
        expect(new Set([facing, ...turned]).size, 'the turn buttons turn the player').toBe(4);
        expect(p._mazeQueue.length).toBeGreaterThan(queued);
        const from = at(p.state);
        const cells = ['S', 'N', 'W', 'E'].map((k) => { press(p, k); return at(p.state); });
        expect(new Set([from, ...cells]).size, 'the keys move the player').toBeGreaterThan(1);
    };

    it.each(Object.entries(WALKS))('%s: the same walk, mana and end as without the presses', (_n, start) => {
        const play = (pressing) => {
            const p = live();
            p._mazeQueue.add(keyToMazeEntry({ key: 'ArrowDown' }, null)); // something Backspace could take
            start(p);
            const trail = [at(p.state)];
            const mana = getGameStateSingleton().getCurrentMana();
            let pressed = 0;
            for (let i = 0; i < 1500 && p._walkUnderWay(); i++) {
                expect(new Set(greyed(p))).toEqual(new Set([true]));
                if (pressing) {
                    const before = all(p);
                    expect(pressAll(p)).toBe(KEYS.length);
                    expect(all(p)).toBe(before);
                    pressed += 1;
                }
                later(20);
                trail.push(at(p.state));
            }
            expect(p._walkUnderWay()).toBe(false);
            expect(new Set(greyed(p))).toEqual(new Set([false]));
            if (pressing) expect(pressed).toBeGreaterThan(5);
            return { trail, paid: mana - getGameStateSingleton().getCurrentMana(), queue: p._mazeQueue.length, log: p._visualizer._log.length, ended: p._publishLoopsCompleted.mock.calls };
        };
        const quiet = play(false);
        expect(new Set(quiet.trail).size).toBeGreaterThan(5);
        expect(play(true)).toEqual(quiet);
    });

    const OVER = {
        'Stop': (p) => { WALKS['▶'](p); later(600); p._visualizer.stop(); },
        'an Explore and Stop': (p) => { WALKS['an Explore'](p); later(600); p._visualizer.stop(); },
        '"Done."': (p) => { p.world.exits.clear(); WALKS['▶'](p); later(600); expect(p._visualizer.isCompleted()).toBe(true); },
        'stuck': (p) => {
            for (const y of [0, 1, 2, 3, 4]) p.world.tiles[y * p.world.width + 5] = E.TILE_WALL;
            bot(7, 2)(p);
            expect(p._visualizer.isStuck()).toBe(true);
        },
        'a load that ended the walk': (p) => {
            WALKS['▶'](p);
            later(600);
            p.applyLoadedRegion({ region_id: 'A', world: p.world, arrivedFrom: null });
        },
        'a leg of the bot, the clock still running': (p) => { bot(3, 2)(p); later(3000); expect([at(p.state), p._visualizer.isRunning()]).toEqual(['3,2', true]); },
        'an Explore to its end': (p) => { WALKS['an Explore'](p); later(60000); expect(p._directExploreActive && !p._visualizer.isAwaitingRegionLoad()).toBe(false); },
        'the way out through an exit, no room loaded yet': (p) => { WALKS['▶'](p); later(5000); expect([p._visualizer.isAwaitingRegionLoad(), p._visualizer.isRunning()]).toEqual([true, true]); },
    };
    it.each(Object.entries(OVER))('the keys work again after %s', (_n, end) => {
        const p = live();
        end(p);
        expect(p._walkUnderWay()).toBe(false);
        keysWork(p);
    });

    it('the Loop queue\'s walk, stopped in the playback bar, is still the queue\'s: the keys do nothing', () => {
        const p = live();
        WALKS['the Loop queue'](p);
        later(600);
        p._visualizer.stop();
        const before = all(p);
        pressAll(p);
        expect([p._visualizer.isWalking(), all(p)]).toEqual([false, before]);
    });

    it('between two presses of Step the keys count, and the next Step goes on from there', () => {
        const p = live();
        const step = () => p._visualizerWalk('step');
        step();
        step();
        const goal = p._visualizer.getState().target;
        press(p, 'S');
        expect(at(p.state)).toBe('3,3');
        const trail = [at(p.state)];
        for (let i = 0; i < 20 && !p._visualizer.isAwaitingRegionLoad(); i++) { step(); trail.push(at(p.state)); }
        expect([jumps(trail), trail.at(-1)]).toEqual([[], `${goal.x},${goal.y}`]);
    });

    describe('a walk that waits for Archipelago is under way', () => {
        const waiting = (clock = true) => {
            const p = live();
            for (const [x, y] of [[7, 0], [7, 1], [8, 1]]) p.world.tiles[y * p.world.width + x] = E.TILE_WALL;
            p._visualizer._openChecks.add('a check with no answer yet');
            bot(8, 0)(p);
            if (!clock) p._visualizer._clock.stop(); // as after ⏭
            expect([p._visualizer.isWaiting(), p._visualizer.isRunning()]).toEqual([true, clock]);
            const before = all(p);
            expect(pressAll(p)).toBe(KEYS.length);
            expect(all(p)).toBe(before);
            return p;
        };
        it('also when the clock stands', () => { expect(waiting(false)._walkUnderWay()).toBe(true); });
        it('Stop ends it, and the keys work', () => {
            const p = waiting();
            p.getPlaybackController().stop();
            keysWork(p);
        });
        it('the answer ends it: no way there still, so the walk is stuck, and the keys work', () => {
            const p = waiting();
            p._visualizer.settleCheck('a check with no answer yet');
            expect([p._visualizer.isWaiting(), p._visualizer.isStuck()]).toEqual([false, true]);
            keysWork(p);
        });
    });

    it('an Explore stopped, its goal reached by hand, ▶: it goes on to the next', () => {
        const p = live();
        WALKS['an Explore'](p);
        p._visualizer.stop();
        const { target } = p._visualizer.getState();
        const [key] = [['E', 1, 0], ['W', -1, 0], ['S', 0, 1], ['N', 0, -1]].find(([, dx, dy]) => target.x === 1 + dx && target.y === 2 + dy);
        press(p, key);
        expect(at(p.state)).toBe(`${target.x},${target.y}`);
        p._visualizerWalk('play', 4);
        later(1000);
        expect(at(p.state)).not.toBe(`${target.x},${target.y}`);
    });

    it('the keys of a replay of the panel\'s own queue still take over', () => {
        const p = live();
        p._replayDriver = { stop: vi.fn() };
        const stop = vi.spyOn(p, '_stopReplay').mockImplementation(() => { p._replayDriver = null; });
        press(p, 'S');
        expect([stop.mock.calls.length, at(p.state)]).toEqual([1, '1,3']);
    });
});

describe('Loop mode: the walk that runs, and is paid for, is the one the queue shows', () => {
    const drive = (hand, { mana = 1000 } = {}) => {
        const p = panelIn(Object.assign(room(), { manaEnabled: true }));
        p._perTileMoveCost = () => 1;
        p.externalInventory = new Map();
        const gs = getGameStateSingleton();
        p._isLoopModeActive = true;
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 5, y: 3 });
        walk(p);
        press(p, ...hand);
        gs.currentMana = mana;
        const start = at(p.state);
        const reset = vi.spyOn(p, '_fireLoopReset').mockImplementation(() => { p._clearLoopsDrivenTracking(); p._visualizer.stop(); });
        p._onLoopsSubstrateActionBegan({ action: { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' } });
        const { entries, cursor } = p._mazeQueue.snapshot();
        const shown = entries.length - cursor; // the hand moves stay in the row, as done
        const paidAtStart = mana - gs.getCurrentMana();
        const trail = [start];
        while (p._loopsDrivenAction && !p._visualizer._awaitingRegionLoad && trail.length < 30) { p._visualizer.step(); trail.push(at(p.state)); }
        return { shown, paidAtStart, trail, paid: mana - gs.getCurrentMana(), reset };
    };
    it.each([['no hand move', []], ['two hand moves', ['W', 'W']], ['a hand move nearer', ['E']]])('%s', (_n, hand) => {
        const { shown, paidAtStart, trail, paid } = drive(hand);
        expect(paidAtStart, 'the start is neither a step nor a wait').toBe(0);
        expect(jumps(trail)).toEqual([]);
        expect(trail.length - 1).toBe(shown);
        expect(trail.at(-1)).toBe('8,2');
        expect(paid, 'the exit step itself is paid for when the next room loads').toBe(shown - 1);
    });
    it('too little mana for the steps shown: the loop ends once', () => {
        const { shown, reset, trail } = drive(['W', 'W'], { mana: 2 });
        expect(shown).toBeGreaterThan(2);
        expect(reset).toHaveBeenCalledTimes(1);
        expect(trail.length - 1).toBe(2);
    });
});

describe('Reset Player while the Loop queue walks does nothing, like the keys', () => {
    const ACTIONS = [['a walk to an exit', { type: 'regionMove', destinationRegion: 'B' }],
        ['a walk to a check', { type: 'locationCheck', locationName: 'Chest' }],
        ['an Explore', { type: 'customAction', actionName: 'explore' }]];
    /** The queue's block played to its end; `during(p)` once, after two steps. */
    const play = (action, during = () => {}) => {
        const w = Object.assign(room(), { manaEnabled: true });
        w.items.set('6,3', 'key');
        w.itemLocationNames = new Map([['6,3', 'Chest']]);
        const p = panelIn(w);
        Object.assign(p, { externalInventory: new Map(), rootElement: { focus() {} }, fogEnabled: true, _isLoopModeActive: true, _loopModeOn: () => true });
        Object.assign(p, { _perTileMoveCost: () => 1, _locationTileCost: () => 1, _computeVisibleAt: (c) => new Set([`${c.x},${c.y}`]) });
        p.seenTilesByRegion.set(p._seenSetKey(), new Set(['1,2']));
        const ended = vi.spyOn(p, '_publishLoopsCompleted').mockImplementation(() => {});
        const gs = getGameStateSingleton();
        gs.currentMana = 1000;
        const mana = gs.getCurrentMana();
        p._onLoopsSubstrateActionBegan({ action: { sourceRegion: 'A', ...action } });
        const shown = p._mazeQueue.length;
        const trail = [at(p.state)];
        for (let i = 0; i < 80 && p._loopsDrivenAction && !p._visualizer._awaitingRegionLoad; i++) {
            if (i === 2) during(p);
            p._visualizer.step();
            trail.push(at(p.state));
        }
        return { p, shown, trail, paid: mana - gs.getCurrentMana(), ended: ended.mock.calls };
    };
    const seen = ({ p, ...r }) => ({ ...r, message: p.message, log: p._visualizer._log.length });

    it.each(ACTIONS)('%s: the same walk, cost and end as without the press', (_n, action) => {
        const quiet = play(action);
        let changed = null;
        const pressed = play(action, (p) => {
            const now = () => JSON.stringify([p.state, p._mazeQueue.snapshot(), p.message, getGameStateSingleton().getCurrentMana()], (k, v) => (v instanceof Set ? [...v] : v));
            const before = now();
            p._onResetPlayerClick();
            changed = now() !== before;
        });
        expect(changed).toBe(false);
        expect(seen(pressed)).toEqual(seen(quiet));
        expect(pressed.trail.length).toBeGreaterThan(4);
        // the last step, onto the exit or the check, is the free one
        if (action.type !== 'customAction') expect(pressed.paid).toBe(pressed.trail.length - 2);
    });

    it('it works again right after the walk', () => {
        const { p } = play(ACTIONS[1][1]);
        expect([p._loopsDrivenAction, at(p.state)]).toEqual([null, '6,3']);
        p._onResetPlayerClick();
        expect(at(p.state)).toBe('1,2');
    });

    it('the bar\'s Reset still resets: the player at the entrance, nothing charged', () => {
        let there = null;
        play(ACTIONS[0][1], (p) => {
            const mana = getGameStateSingleton().getCurrentMana();
            p._onPlaybackResetClick();
            there = [at(p.state), p._visualizer.isRunning(), mana - getGameStateSingleton().getCurrentMana()];
        });
        expect(there).toEqual(['1,2', false, 0]);
    });
});

describe('without a hand move nothing is handed over', () => {
    it('in walks through real rooms', () => {
        for (const n of LEVELS.slice(0, 12)) {
            const p = level(n);
            const given = vi.spyOn(p._visualizer, 'adoptRoomState');
            p._visualizerWalk('play');
            walk(p, 60);
            expect(given, n).not.toHaveBeenCalled();
        }
    }, 30000);
});

describe('the same room loaded again is a new room', () => {
    /** In the app's order: procgenPlayer loads the room, then gameState takes the region. */
    const again = (p) => {
        const region = p.currentRegionId;
        getGameStateSingleton().setCurrentRegion(region);
        p.applyLoadedRegion({ region_id: region, world: p.world, arrivedFrom: null });
        getGameStateSingleton().setCurrentRegion(region);
        expect([p.currentRegionId, p._visualizer.regionId]).toEqual([region, region]);
    };

    it('player at the entrance, block back, neither stuck nor done; log, inventory, checks and turn count stay', () => {
        const p = panelIn(room());
        const v = p._visualizer;
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 5, y: 3 });
        walk(p);
        Object.assign(v._state, { blocks: ['4,1'], broken: ['7,1'] });
        v._notifyChange();
        v._checkedLocations.add('L');
        v.setInventory(new Map([['key', 1]]));
        const { turn } = v._state;
        const rows = v._log.length;
        for (const flag of ['_stuck', '_completed']) {
            v[flag] = true;
            again(p);
            expect(v[flag]).toBe(false);
        }
        expect([at(p.state), p.state.blocks, p.state.broken]).toEqual(['1,2', ['3,1'], undefined]);
        agree(p);
        expect([v._log.length, v._checkedLocations.has('L'), v._state.turn]).toEqual([rows, true, turn]);
    });

    it('is not charged as a wait while the Loop queue drives', () => {
        const p = panelIn(room());
        p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 5, y: 3 });
        walk(p);
        const turn = p._lastVisualizerTurn;
        again(p);
        expect(p._lastVisualizerTurn).toBe(turn);
    });

    it('what the game remembers as open is open, for the walker too', () => {
        const [[n, inputs]] = levelsWhere((m, s0) => more('broken')(m, s0), 1,
            (p) => [...p.world.obstacles.values()].some((id) => p.world.obstacleLib?.[id]?.memory));
        const p = level(n);
        const fresh = p.state.broken;
        press(p, ...inputs);
        const cell = p.state.broken.find((c) => !fresh.includes(c));
        again(p);
        expect(p.state.broken).toContain(cell);
        expect(p._visualizer._state.broken).toContain(cell);
    }, 30000);

    describe('a load as the app makes it: procgenPlayer loads the room, THEN gameState takes the region', () => {
        const EXIT = { type: 'regionMove', sourceRegion: 'A', destinationRegion: 'B' };
        const EXPLORE = { type: 'customAction', actionName: 'explore', sourceRegion: 'A' };
        const fog = (p) => {
            p.fogEnabled = true;
            p._computeVisibleAt = (c) => new Set([`${c.x},${c.y}`]);
            p.seenTilesByRegion.set(p._seenSetKey(), new Set([at(p.state)]));
        };
        const WALKS = {
            'the player\'s own ▶': (p) => p._visualizerWalk('play', 4),
            'the Playback Bot': (p) => { p._handleWalkToCommand({ kind: 'exit', name: 'to B' }); p.getPlaybackController().play(4); },
            'an Explore': (p) => { fog(p); p._onExploreButtonClick(); },
            'the Loop queue, to an exit': (p) => p._onLoopsSubstrateActionBegan({ action: EXIT }),
            'the Loop queue, Explore': (p) => { fog(p); p._onLoopsSubstrateActionBegan({ action: EXPLORE }); },
        };
        const other = () => { const w = room(); w.exits.clear(); w.exits.set('M', { exit_id: 'M', exitName: 'to the menu', x: 8, y: 2, targetRegion: 'Menu' }); return w; };
        let gs, told, answers;
        /** One `user:regionMove`, in the app's order; `Menu` is no maze, so the panel hears nothing of it. */
        function app(p, data, worlds) {
            told.push(data);
            if (worlds[data.targetRegion]) {
                p.applyLoadedRegion({ region_id: data.targetRegion, world: worlds[data.targetRegion], arrivedFrom: data.arrivedFrom ?? null });
            }
            gs.setCurrentRegion(data.targetRegion);
        }
        /** A walk by its own clock (nobody ticks it by hand), stopped by the test at 4,2; the exit it goes to is at 8,2. */
        function underWay(start, { throughE = 'B', leadsTo = 'B' } = {}) {
            const world = room();
            world.manaEnabled = true;
            Object.assign(world.exits.get('E'), { x: 8, targetRegion: leadsTo });
            const p = new MazeRoomUI(null, {});
            p.render = () => {};
            [told, answers] = [[], []];
            const worlds = { A: world, [throughE]: other() };
            MazeRoomUI.moduleApis = { dispatcher: { publish: (e, d) => { if (e === 'user:regionMove') app(p, d, worlds); } } };
            p._publishLoopsCompleted = (completed) => answers.push(completed);
            gs = getGameStateSingleton();
            app(p, { targetRegion: 'A' }, worlds);
            p._perTileMoveCost = () => 1;
            const mana = gs.getCurrentMana();
            start(p);
            for (let i = 0; i < 100 && at(p.state) !== '4,2'; i++) vi.advanceTimersByTime(50);
            expect([at(p.state), p._visualizer.isRunning(), answers]).toEqual(['4,2', true, []]);
            if (p._loopsDrivenAction) expect(mana - gs.getCurrentMana(), 'the queue\'s steps are paid for').toBe(3);
            told.length = 0;
            return { p, move: (d) => app(p, d, worlds) };
        }
        const oneRoom = (p) => expect([p.currentRegionId, p._visualizer.regionId]).toEqual([gs.getCurrentRegion(), gs.getCurrentRegion()]);
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        const ARRIVALS = [['at the entrance', null, '1,2'], ['by the very door it walks to', { exit_id: 'E' }, '8,2']];
        const CASES = Object.keys(WALKS).flatMap((who) => ARRIVALS.map(([how, from, cell]) => [who, how, from, cell]));

        const VIA = ['went to the menu and came back', 'was in the room all along'];
        it.each(VIA.flatMap((via) => CASES.map((c) => [c[0], via, ...c.slice(1)])))('%s, the player %s, put %s: that walk is over', (who, via, _how, arrivedFrom, cell) => {
            const { p, move } = underWay(WALKS[who]);
            const mana = gs.getCurrentMana();
            if (via === VIA[0]) move({ sourceRegion: 'A', targetRegion: 'Menu' });
            move({ sourceRegion: gs.getCurrentRegion(), targetRegion: 'A', arrivedFrom });
            const moves = told.length;
            oneRoom(p);
            vi.advanceTimersByTime(20000);
            oneRoom(p);
            expect([at(p.state), at(p._visualizer._state), told.length, moves, gs.getCurrentMana()]).toEqual([cell, cell, moves, via === VIA[0] ? 2 : 1, mana]);
            expect([p._visualizer.isRunning(), p._visualizer.getState().target, p._directExploreActive, p._loopsDrivenAction]).toEqual([false, null, false, null]);
            expect(answers).toEqual(who.startsWith('the Loop queue') ? [false] : []);
        });

        // an Explore never goes out
        it.each(Object.keys(WALKS).filter((who) => !who.endsWith('Explore')))('%s, out through an exit that leads back to its own room: one region move, the queue told once', (who) => {
            const start = who === 'the Loop queue, to an exit'
                ? (p) => p._onLoopsSubstrateActionBegan({ action: { ...EXIT, destinationRegion: 'A' } }) : WALKS[who];
            const { p } = underWay(start, { leadsTo: 'A' });
            for (let i = 0; i < 60 && !told.length; i++) vi.advanceTimersByTime(50);
            expect([told.length, at(p.state)]).toEqual([1, '1,2']);
            oneRoom(p);
            expect(answers).toEqual(who.startsWith('the Loop queue') ? [true] : []);
            if (who === 'the player\'s own ▶') expect(p._visualizer.isRunning()).toBe(true);
        });

        it('another room loaded under a ▶: that walk is over', () => {
            const { p, move } = underWay(WALKS['the player\'s own ▶']);
            move({ sourceRegion: 'A', targetRegion: 'B' });
            oneRoom(p);
            vi.advanceTimersByTime(20000);
            expect([told.map((d) => d.targetRegion), at(p.state), p._visualizer.isRunning()]).toEqual([['B'], '1,2', false]);
        });

        it('a ▶ that left through the exit itself, to a room that is no maze, goes on when the player comes back', () => {
            const { p, move } = underWay(WALKS['the player\'s own ▶'], { throughE: 'elsewhere' });
            p.world.exits.set('F', { exit_id: 'F', exitName: 'to C', x: 8, y: 4, targetRegion: 'C' }); // its next goal
            vi.advanceTimersByTime(2000);
            expect([gs.getCurrentRegion(), p.currentRegionId, p._visualizer.isRunning()]).toEqual(['B', 'A', true]);
            move({ sourceRegion: 'B', targetRegion: 'A' });
            vi.advanceTimersByTime(300);
            expect([p._visualizer.isRunning(), at(p.state) === '1,2']).toEqual([true, false]);
            oneRoom(p);
        });

        it('hasGoal: true during the bot\'s walk, false once a load ended it, no answer for another region', () => {
            const { p, move } = underWay(WALKS['the Playback Bot']);
            const { hasGoal } = p.getPlaybackController();
            expect([hasGoal('A'), hasGoal('B')]).toEqual([true, undefined]);
            move({ sourceRegion: 'A', targetRegion: 'A' });
            expect([hasGoal('A'), hasGoal('B')]).toEqual([false, undefined]);
        });

        it('hasGoal: a walk that waits for Archipelago\'s answer still has its goal; a load ends the waiting, and then it has none', () => {
            const { p, move } = underWay(WALKS['the Playback Bot']);
            for (const [x, y] of [[0, 1], [1, 0], [1, 1]]) p.world.tiles[y * p.world.width + x] = E.TILE_WALL;
            p._visualizer._openChecks.add('a check with no answer yet');
            p._handleWalkToCommand({ kind: 'tile', region: 'A', x: 0, y: 0 }); // no way there: the answer may open one
            const { hasGoal } = p.getPlaybackController();
            expect([p._visualizer.isWaiting(), p._visualizer.isStuck(), hasGoal('A')]).toEqual([true, false, true]);
            move({ sourceRegion: 'A', targetRegion: 'A' });
            expect([p._visualizer.isWaiting(), hasGoal('A')]).toEqual([false, false]);
        });

        it('the Playback Bot\'s next command after the way back walks', () => {
            const { p, move } = underWay(WALKS['the Playback Bot']);
            move({ sourceRegion: 'A', targetRegion: 'Menu' });
            move({ sourceRegion: 'Menu', targetRegion: 'A' });
            WALKS['the Playback Bot'](p);
            vi.advanceTimersByTime(20000);
            expect(gs.getCurrentRegion()).toBe('B');
            oneRoom(p);
        });
    });
});
