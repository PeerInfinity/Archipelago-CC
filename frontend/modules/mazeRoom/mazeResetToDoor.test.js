/**
 * Reset Player: the player is back at the door they came in by, in a room of one part too (⚖ the maintainer 2026-12-30, 2959e759),
 * the room is fresh, and the path ends with the step through that door. In Loop mode too (4ea726d2): there the cell where this
 * visit began, and the queue stays as it is.
 *
 * First every way into every maze room of one part in the committed worlds, on the real panel and gameState (`move` stands in for
 * procgenPlayer, with its own pure functions). Then the whole rig, in the views that have the button or the ROM's own Reset.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { centralRegistry } from '../../app/core/centralRegistry.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { closeRigs, makeRig, plain, rooms } from '../nesMaze/loopModeRig.testkit.js';
import { arrivedFromFor, buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { tileGridDeserializer } from '../shared/procgen/adapterPrimitives.js';
import { _testOnly_resetModuleState } from './index.js';
import { createState, getExitAt, step } from './mazeRoomEngine.js';
import { MazeRoomUI } from './mazeRoomUI.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const REGISTRY = new Map([['maze', { id: 'maze', loadRegionEvent: 'maze:loadRegion', deserializeWorld: tileGridDeserializer }]]);
const KEYS = [['Up', 'N', 0, -1], ['Down', 'S', 0, 1], ['Left', 'W', -1, 0], ['Right', 'E', 1, 0]];
const cell = ({ x, y }) => `${x},${y}`;

/** Every committed rules file with maze rooms, one player each. */
const texts = readdirSync(PRESETS, { recursive: true }).filter((f) => f.endsWith('_rules.json')).sort()
    .map((f) => [f, readFileSync(PRESETS + f, 'utf8')]).filter(([, text]) => /"substrate":\s*"maze"/.test(text));

/** Every exit of the world that leads into a maze room of one part. */
function waysIn(warehouse) {
    const ways = [];
    for (const from of warehouse.keys()) {
        const { world } = warehouse.get(from);
        for (const [key, e] of world?.exits?.entries?.() ?? []) {
            const to = warehouse.get(e.targetRegion);
            if (to?.substrate === 'maze' && to.world.entrance && !to.world.sharedWorld) ways.push({ sourceRegion: from, targetRegion: e.targetRegion, exitName: e.exitName ?? e.exit_id ?? key });
        }
    }
    return ways;
}

function panelIn(warehouse) {
    _testOnly_resetModuleState();
    _testOnly_resetGameStateSingleton();
    discoveryStateSingleton.eventBus = { publish: () => {} };
    const gs = createGameStateSingleton({ subscribe: () => () => {}, unsubscribe: () => {}, publish: () => {} });
    centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse');
    centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => warehouse);
    const told = [];
    MazeRoomUI.moduleApis = { dispatcher: { publish: (event, data) => { if (event === 'user:regionMove') told.push(data); } } };
    const panel = new MazeRoomUI(null, {});
    panel.render = () => {};
    panel.rootElement = { focus: () => {} };
    const comeIn = (way) => {
        gs.clearPath();
        gs.setCurrentRegion(way.sourceRegion);
        panel.applyLoadedRegion({ region_id: way.targetRegion, world: warehouse.get(way.targetRegion).world, arrivedFrom: arrivedFromFor(warehouse, way) });
        gs.updatePath(way.targetRegion, way.exitName, way.sourceRegion);
        gs.setCurrentRegion(way.targetRegion);
        told.length = 0;
    };
    /** One step off the cell, by a key, where the room has one that is no way out. */
    const stepOff = () => {
        for (const [key, input, dx, dy] of KEYS) {
            const { x, y } = panel.state.player_pos;
            if (getExitAt(panel.world, x + dx, y + dy) || !step(panel.world, panel.state, input)) continue;
            panel._handleKeydown({ key: `Arrow${key}`, shiftKey: false, preventDefault: () => {} });
            if (cell(panel.state.player_pos) !== cell({ x, y })) return true;
        }
        return false;
    };
    return { gs, panel, told, comeIn, stepOff };
}

describe('every way into every room of one part, in the committed worlds', () => {
    afterEach(() => { MazeRoomUI.moduleApis = undefined; centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse'); });

    it('where the way in put the player, the room fresh, the path as it was; Loop mode on: the same', () => {
        const seen = { ways: 0, elsewhere: 0, stepped: 0 }, wrong = [];
        for (const [file, text] of texts) {
            const rules = JSON.parse(text);
            for (const id of Object.keys(rules.preset_sidecars ?? {})) {
                const warehouse = buildWarehouse(rules, id, REGISTRY, { logger: { warn() {} } }), ways = warehouse ? waysIn(warehouse) : [];
                if (!ways.length) continue;
                const { gs, panel, told, comeIn, stepOff } = panelIn(warehouse);
                for (const way of ways) {
                    comeIn(way);
                    const { entrance } = panel.world, landing = cell(panel.state.player_pos), path = JSON.stringify(gs.getPath());
                    seen.ways += 1;
                    seen.elsewhere += landing !== cell(entrance);
                    seen.stepped += stepOff();
                    panel._onResetPlayerClick();
                    const fresh = JSON.stringify({ ...createState(panel.world), player_pos: null });
                    const off = [cell(panel.state.player_pos), JSON.stringify({ ...panel.state, player_pos: null }) === fresh, JSON.stringify(gs.getPath()) === path,
                        panel.currentRegionId === gs.getLastRegionInPath(), told.length];
                    stepOff();
                    gs.setLoopModeActive(true);
                    panel._onResetPlayerClick();
                    const on = [cell(panel.state.player_pos), JSON.stringify({ ...panel.state, player_pos: null }) === fresh, JSON.stringify(gs.getPath()) === path, told.length];
                    gs.setLoopModeActive(false);
                    if (String([...off, ...on]) !== String([landing, true, true, true, 0, landing, true, true, 0])) wrong.push([file, way.sourceRegion, way.targetRegion, landing, cell(entrance), ...off, ...on].join(' '));
                }
                panel.destroy?.();
            }
        }
        expect(wrong).toEqual([]);
        expect(Math.min(seen.elsewhere, seen.ways - seen.elsewhere, seen.stepped)).toBeGreaterThan(0);
    }, 120000);

    it('a running Explore goes on from the door, and comes to its end', () => {
        const ends = [];
        for (const [file, text] of texts.filter(([, t]) => t.length < 200000)) {
            const rules = JSON.parse(text), warehouse = buildWarehouse(rules, '1', REGISTRY, { logger: { warn() {} } });
            if (!warehouse) continue;
            for (const way of waysIn(warehouse)) {
                const after = [false, true].map((withReset) => {
                    const { panel, told, comeIn, stepOff } = panelIn(warehouse);
                    comeIn(way);
                    panel.fogEnabled = true;
                    const landing = cell(panel.state.player_pos);
                    if (landing === cell(panel.world.entrance) || !stepOff()) return null;
                    panel._onExploreButtonClick();
                    if (!panel._directExploreActive) return null;
                    if (withReset) {
                        panel._onResetPlayerClick();
                        expect([cell(panel.state.player_pos), cell(panel._visualizer.getState().player_pos)], file).toEqual([landing, landing]);
                    }
                    let steps = 0;
                    while (panel._directExploreActive && !told.length && !panel._visualizer.isWaiting() && steps < 500) { panel._visualizer.step(); steps += 1; }
                    panel._visualizer.stop();
                    return steps < 500 ? 'ends' : 'goes on'; // a check it waits for is an end: nothing answers it here
                });
                if (after[0]) ends.push([file, way.exitName, ...after]);
            }
        }
        expect(ends.length).toBeGreaterThan(0);
        expect(ends.filter(([, , without, withIt]) => without !== 'ends' || withIt !== 'ends')).toEqual([]);
    }, 60000);
});

describe('in the rig', () => {
    afterEach(() => { closeRigs(); _testOnly_clearAll(); });
    const go = async (r, from, to) => { r.move({ sourceRegion: from, targetRegion: to, exitName: `${from} -> ${to}` }); await r.run(1500); };
    const teleport = async (r, from, to) => { r.move({ sourceRegion: from, targetRegion: to, exitName: null, updatePath: false }); await r.run(1500); };
    const way = (r) => r.gs.getPath().filter((e) => e.type === 'regionMove').map((e) => `${e.sourceRegion}>${e.destinationRegion}`).join(' ');
    const reset = async (r) => { r.p._onResetPlayerClick(); await r.run(1000); };
    const own = (r) => cell(r.p.world.entrance);
    async function walked(...regions) {
        const r = await makeRig(plain, { view: 'js' });
        await r.enter(regions[0]);
        r.gs.setLoopModeActive(false);
        for (const [i, to] of regions.slice(1).entries()) await go(r, regions[i], to);
        return r;
    }

    it('in twice, by two ways: the last one counts', async () => {
        const r = await walked('A', 'B'), spots = [];
        for (const more of [[], ['D', 'B']]) {
            for (const to of more) await go(r, r.gs.getCurrentRegion(), to);
            const at = r.where(), path = way(r);
            await r.key(more.length ? 'W' : 'E');
            expect(r.where()).not.toBe(at);
            await reset(r);
            expect([r.where(), way(r), r.errors]).toEqual([at, path, []]);
            spots.push(at);
        }
        expect(spots[0]).not.toBe(spots[1]);
    });

    it('at the start of the game, and with no path: the entrance', async () => {
        const r = await walked('A');
        await r.key('E');
        await reset(r);
        expect([r.where(), way(r)]).toEqual([`A ${own(r)}`, '']);
        await go(r, 'A', 'B');
        r.gs.clearPath();
        await reset(r);
        expect([r.where(), way(r), r.errors]).toEqual([`B ${own(r)}`, '', []]);
    });

    it('put into the room by a teleport: the entrance, unless the path ends in this very room: then its door', async () => {
        const r = await walked('A', 'C', 'A'), door = r.where();
        await teleport(r, 'A', 'B');
        await r.key('E');
        await reset(r);
        expect([r.where(), r.gs.getCurrentRegion(), way(r)]).toEqual([`B ${own(r)}`, 'B', 'A>C C>A']);
        await teleport(r, 'B', 'A');
        expect(r.where()).not.toBe(door);
        await reset(r);
        expect([r.where(), r.gs.getCurrentRegion(), way(r), r.gs.getLastRegionInPath(), r.errors]).toEqual([door, 'A', 'A>C C>A', 'A', []]);
    });

    it('the ROM\'s own Reset starts at the entrance of its first room, and the panel says so, also when the path came back by a door', async () => {
        const r = await makeRig(plain, { view: 'nes' });
        await r.enter('A');
        r.gs.setLoopModeActive(false);
        await go(r, 'A', 'C'); await go(r, 'C', 'A');
        const door = r.where();
        r.p._nesView.reset();
        await r.run(1500);
        expect([r.where(), cell(r.p.state.player_pos), way(r), r.errors]).toEqual([`A ${own(r)}`, own(r), 'A>C C>A', []]);
        expect(r.where()).not.toBe(door);
    });

    it('put back by a teleport into a room the path has left again: the entrance, and the path stays', async () => {
        const r = await walked('D', 'B'), door = r.where();
        await go(r, 'B', 'D');
        await teleport(r, 'D', 'B');
        await r.key('E');
        await reset(r);
        expect(door).not.toBe(`B ${own(r)}`);
        expect([r.where(), way(r), r.errors]).toEqual([`B ${own(r)}`, 'A>D D>B B>D', []]);
    });

    it('a walk under way goes on from the door, and gets there', async () => {
        const r = await walked('A', 'C', 'A'), door = r.where();
        r.p._visualizer.walkToTile({ x: 7, y: 2 });
        r.p._visualizer.step();
        expect(r.where()).not.toBe(door);
        await reset(r);
        for (let i = 0; i < 20 && r.where() !== 'A 7,2'; i++) { r.p._visualizer.step(); await r.run(100); }
        expect([r.where(), r.errors]).toEqual(['A 7,2', []]);
    });

    /** Every cell the panel's player is on, one after the other, until the player is out of `region`. */
    async function cellsIn(r, region, go) {
        const cells = [], look = () => { const at = r.where(); if (at.startsWith(`${region} `) && cells.at(-1) !== at) cells.push(at); };
        look();
        const timer = setInterval(look, 5);
        await go();
        clearInterval(timer);
        return cells;
    }

    it('a recording that goes on after Loop mode went off starts over at the door, is saved on leaving, and the next loop plays it', async () => {
        const rules = rooms(); // B gets a block beside its door: each visit pushes it one cell, and no visit finds it where another left it
        rules.preset_sidecars['1'].B.playable_payload.blocks = [{ x: 7, y: 2 }];
        const r = await makeRig(rules, { view: 'js', start: 'D' });
        await r.enter('D');
        r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'reset-to-door' };
        r.queue([['D', 'B'], ['B', 'D']], 'record');
        await r.run(400);
        for (let k = 0; k < 7; k++) await r.key('E');
        await r.run(600);
        expect(r.gs.getCurrentRegion()).toBe('B');
        const door = r.where(), start = [...r.p.state.blocks];
        expect(door).not.toBe(`B ${own(r)}`);
        await r.key('W'); await r.key('W');
        const pushed = [...r.p.state.blocks];
        expect(pushed).not.toEqual(start);
        r.gs.setLoopModeActive(false);
        await r.run(300);
        await reset(r);
        expect([r.where(), [...r.p.state.blocks], r.p.getPlaybackController().visitCutWhy()]).toEqual([door, start, null]);
        // the door is the way out: off it and on again
        const byHand = await cellsIn(r, 'B', async () => { await r.key('W'); await r.key('E'); await r.run(600); });
        const saved = r.ls._lookupBoundRecording('B', 1);
        expect([r.gs.getCurrentRegion(), saved?.actions.map((a) => a.actionId), r.errors]).toEqual(['D', ['W', 'E'], []]);

        let begins = null;
        r.queue([['D', 'B'], ['B', 'D']], 'playback');
        r.ls.restartFromStart({ autoStart: true }); // the next loop, in by the same door
        const played = await cellsIn(r, 'B', async () => {
            for (let t = 0; t < 20000 && !r.ls.getActionQueue().every((e) => e.completed); t += 5) {
                await r.run(5);
                if (r.p.currentRegionId === 'B') begins ??= [r.where(), [...r.p.state.blocks]];
            }
        });
        expect([begins, played]).toEqual([[door, start], byHand]);
        expect([r.gs.getCurrentRegion(), r.ls.getActionQueue().map((e) => e.completed), r.log.filter((l) => /^(NEW|BANNER)/.test(l)), r.errors]).toEqual(['D', [true, true], ['NEW LOOP'], []]);
    });

    describe('Loop mode on', () => {
        const steps = async (r, keys) => { for (const k of keys) await r.key(k); };
        const queueNow = (r) => JSON.stringify([r.ls.getActionQueue().map((e) => [e.sourceRegion, e.destinationRegion, e.completed]), r.ls.currentActionIndex, r.ls._manualActionEntered,
            r.gs.getPath(), r.gs.currentMana, r.gs.loopResetCount, r.log]);
        /** A block beside B's door: each visit pushes it one cell. */
        const withBlock = () => { const rules = rooms(); rules.preset_sidecars['1'].B.playable_payload.blocks = [{ x: 7, y: 2 }]; return rules; };
        async function inB(path, mode, rules = withBlock()) {
            const r = await makeRig(rules, { view: 'js', start: 'D' });
            await r.enter('D');
            r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'reset-door-loop' };
            r.queue(path, mode);
            await r.run(400);
            await steps(r, 'EEEEEEE');
            await r.run(600);
            expect(r.gs.getCurrentRegion()).toBe('B');
            expect(r.where()).not.toBe(`B ${own(r)}`);
            return r;
        }
        const playsAgain = async (r, path) => {
            let begins = null;
            r.queue(path, 'playback');
            r.ls.restartFromStart({ autoStart: true });
            const played = await cellsIn(r, 'B', async () => {
                for (let t = 0; t < 20000 && !r.ls.getActionQueue().every((e) => e.completed); t += 5) {
                    await r.run(5);
                    if (r.p.currentRegionId === 'B') begins ??= [r.where(), [...r.p.state.blocks]];
                }
            });
            return { begins, played, done: r.ls.getActionQueue().map((e) => e.completed) };
        };
        const THERE_AND_BACK = [['D', 'B'], ['B', 'D']];

        it('a later step of the queue into the same room does not count, and the queue, its block and the mana stay as they are', async () => {
            const r = await inB([['D', 'B'], ['B', 'D'], ['D', 'B', 'later'], ['B', 'D']], 'manual'), door = r.where();
            await steps(r, 'WW');
            const before = queueNow(r);
            await reset(r);
            expect([r.where(), queueNow(r), r.errors]).toEqual([door, before, []]);
            await steps(r, 'WE');
            await r.run(600);
            expect([r.gs.getCurrentRegion(), r.ls.currentActionIndex]).toEqual(['D', 2]);
        });

        it('a new loop starts in the start room at its entrance, and so does its Reset Player', async () => {
            const r = await inB(THERE_AND_BACK, 'manual');
            r.ls.restartFromStart({ autoStart: true });
            await r.run(1000);
            await r.key('E');
            await reset(r);
            expect([r.where(), r.errors]).toEqual([`D ${own(r)}`, []]);
        });

        it('a recording starts over at the door, is saved on leaving, and the next loop plays it', async () => {
            const r = await inB(THERE_AND_BACK, 'record'), door = r.where(), start = [...r.p.state.blocks];
            await steps(r, 'WW');
            expect([...r.p.state.blocks]).not.toEqual(start);
            await reset(r);
            expect([r.where(), [...r.p.state.blocks], r.p.getPlaybackController().visitCutWhy()]).toEqual([door, start, null]);
            const byHand = await cellsIn(r, 'B', async () => { await steps(r, 'WE'); await r.run(600); });
            expect([r.gs.getCurrentRegion(), r.ls._lookupBoundRecording('B', 1)?.actions.map((a) => a.actionId)]).toEqual(['D', ['W', 'E']]);
            expect([await playsAgain(r, THERE_AND_BACK), r.errors]).toEqual([{ begins: [door, start], played: byHand, done: [true, true] }, []]);
        });

        it('an Explore by hand goes on from the door, not from where it was, and its recording plays', async () => {
            const r = await inB(THERE_AND_BACK, 'record'), door = r.where(), start = [...r.p.state.blocks];
            r.p.fogEnabled = true;
            await r.key('W');
            r.p._onExploreButtonClick();
            await r.run(900);
            const off = r.where();
            expect([r.p._directExploreActive, off === door]).toEqual([true, false]);
            r.p._onResetPlayerClick();
            const walked = await cellsIn(r, 'B', async () => {
                await r.run(12000);
                expect(r.p._directExploreActive).toBe(false);
                await steps(r, 'SEEEEEEE');
                await r.run(600);
            });
            const at = walked.map((c) => c.split(' ')[1].split(',').map(Number));
            expect(walked[0]).toBe(door);
            expect(at.slice(1).every(([x, y], i) => Math.abs(x - at[i][0]) + Math.abs(y - at[i][1]) === 1)).toBe(true);
            expect([r.gs.getCurrentRegion(), await playsAgain(r, THERE_AND_BACK), r.errors.filter((e) => !e.startsWith('[discoveryState]'))])
                .toEqual(['D', { begins: [door, start], played: walked, done: [true, true] }, []]);
        });

        it('in the NES view the ROM\'s own Reset stays at the entrance, and the recording ends', async () => {
            const r = await makeRig(plain, { view: 'nes', start: 'D' });
            await r.enter('D');
            r.queue(THERE_AND_BACK, 'record');
            await r.run(400);
            await steps(r, 'EEEEEEE');
            await r.run(1500);
            expect(r.gs.getCurrentRegion()).toBe('B');
            expect(r.where()).not.toBe(`B ${own(r)}`);
            await r.key('W');
            r.p._nesView.reset();
            await r.run(1500);
            expect([r.where(), cell(r.p.state.player_pos), r.p.getPlaybackController().visitCutWhy(), r.errors]).toEqual([`B ${own(r)}`, own(r), 'you pressed Reset', []]);
        });
    });
});
