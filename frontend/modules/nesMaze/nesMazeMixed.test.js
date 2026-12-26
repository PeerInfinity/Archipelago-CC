/**
 * A world with rooms of another kind in the NES view (⚖ the maintainer 2026-12-25, 028b9ddf): the console waits while the player is
 * in one, and the way back leads where the JS view puts them. Paid, told and ended the same in both views.
 *
 * Real: the Loops queue, the recordings, the maze panel, the NES view and its ROM (`loopModeRig.testkit.js`); the other room is a
 * stand-in that only sends the player on.
 *
 * Mutants, each red here: the app not asked where the player is, or asked in a maze-only world too; no PARK while they are elsewhere;
 * a fresh console that does not wait; no way back from PARKED; a console that starts anew at the ROM's own start in a world that begins elsewhere; an exit into the other room answered with STAY; the way back to the
 * room's entrance whatever cell the panel has; Load state or Reset that go on as if the player were there; a walk that waits for a room
 * after its last step; the download shown, or hidden for every world; the status line as in a maze-only world; the app's build refusing.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { has, mixedYard, otherKind } from '../nesRom/mixedWorld.testkit.js';

/** The view's own build, with the engine and the art read from the disk. */
vi.mock('./nesMazeRom.js', async (original) => {
    const real = await original(), rel = loadEngineRelease(), read = (url) => readFileSync(new URL(url));
    const artIo = { base: packsBaseUrl(), readJson: async (url) => JSON.parse(read(url)), decode: async (url) => { const { width, height, rgba } = decodePng(read(url), url); return { width, height, rgba }; } };
    return { ...real, fetchEngineRelease: async () => rel, buildNesRom: (o) => real.buildNesRom({ ...o, artIo }) };
});
const { READY_FRAMES } = await import('./nesMazeDrive.js');
const { closeRigs, makeRig, rooms, seq, withMana } = await import('./loopModeRig.testkit.js');

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

/** A → B (another kind) → D, D → B, A → C → A; the Gem in A, `onExit` on the cell of its exit to B. */
const mixed = (o) => withMana(otherKind(rooms(o), ['B']));
const PLAIN = mixed(), ON_EXIT = mixed({ onExit: true });
const FROM_B = withMana(otherKind(rooms(), ['B']));
FROM_B.regions['1'].Menu.exits[0].connected_region = 'B';
const TO_B = seq('E E E E E E E');
const PATH = [['A', 'B'], ['B', 'D']];
const move = (sourceRegion, targetRegion, exitName = `${sourceRegion} -> ${targetRegion}`) => ({ sourceRegion, targetRegion, exitName });
const press = async (r, keys) => { for (const k of keys) await r.key(k); };
const state = (r) => r.session().romState();
const parked = (r) => { if (r.p._nesView) expect([state(r), r.session().away()]).toEqual([ROM_STATE.PARKED, true]); };

/** `play` in both views; what it returns and the outcome are the same. */
async function both(rules, play, { start = 'A', ...opts } = {}) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await makeRig(rules, { start, view, ...opts });
        r.ls._cachedRulesData = r.p._cachedRulesData = { regions: { 1: {} }, seed: 'nes-mixed' };
        await r.enter(start);
        r.setMana(5000);
        const marks = await play(r);
        out.push({ marks, ...r.outcome() });
        expect(out.at(-1).errors).toEqual([]);
        r.close();
        _testOnly_clearAll();
    }
    expect(out[1]).toEqual(out[0]);
    return out[0];
}

describe('out and back', () => {
    it('with the fog on, the way out uncovers the cells beside the exit in the maze room', async () => {
        const { marks } = await both(PLAIN, async (r) => {
            r.p.fogEnabled = true;
            r.p.seenTilesByRegion.clear();
            await press(r, TO_B);
            expect(r.gs.getCurrentRegion()).toBe('B');
            return [...r.p.seenTilesByRegion].filter(([, s]) => s.size).map(([room, s]) => [room, [...s].sort()]);
        });
        expect(marks.map(([room]) => room)).toEqual(['A']);
        expect(marks[0][1]).toEqual(expect.arrayContaining(['8,1', '8,2', '8,3']));
    });
    it('by the way out, and in again by every way there is', async () => {
        const { marks } = await both(PLAIN, async (r) => {
            const at = [];
            await press(r, TO_B);
            at.push(r.gs.getCurrentRegion());
            parked(r);
            for (const way of [move('B', 'D'), move('B', 'A', null), move('B', 'C', null), move('B', 'D', null)]) {
                r.move(way); await r.run(600);
                at.push(r.where());
                await press(r, seq('E W'));
                at.push(r.where());
                r.move(move(way.targetRegion, 'B', null)); await r.run(600);
                parked(r);
            }
            return at;
        });
        expect(marks[0]).toBe('B');
        expect(new Set(marks).size).toBeGreaterThan(3);
    });
    it('a check on the way out is told once and its step paid once; its item is in the ROM after the return', async () => {
        const { told, way } = await both(ON_EXIT, async (r) => {
            await press(r, TO_B);
            parked(r);
            const before = r.session()?.itemsProcessed();
            await r.run(1000);
            if (before !== undefined) expect(r.session().itemsProcessed()).toBe(before); // it waits with the console
            r.move(move('B', 'D')); await r.run(1000);
            if (before !== undefined) expect(r.session().itemsProcessed()).toBe(before + 1);
        });
        expect(told.filter((l) => l.startsWith('CHECK'))).toEqual(['CHECK Spot in A']);
        expect(way.filter((l) => l.startsWith('PAY')).length).toBe(TO_B.length);
    });
    it('a loop that ends while the player is there', async () => {
        const { marks } = await both(PLAIN, async (r) => {
            r.queue(PATH, 'manual', { mana: 5000 }); await r.run(400);
            await press(r, TO_B);
            parked(r);
            r.gs.deductMana(r.gs.currentMana); await r.run(3000);
            return [r.where(), r.gs.loopResetCount];
        });
        expect(marks).toEqual(['A 1,2', 1]);
    });
    it('a loop that begins there', async () => {
        const { marks } = await both(FROM_B, async (r) => {
            r.queue([['B', 'D'], ['D', 'B']], 'manual', { mana: 5000 });
            r.move(move('B', 'D')); await r.run(3000);
            const at = [r.where()];
            await press(r, seq('E'));
            r.gs.deductMana(r.gs.currentMana); await r.run(3000);
            parked(r);
            at.push(r.gs.getCurrentRegion(), r.gs.loopResetCount);
            r.move(move('B', 'D')); await r.run(1000);
            return [r.where(), ...at];
        }, { start: 'B' });
        expect(marks.slice(2)).toEqual(['B', 1]);
        expect(marks[0]).toBe(marks[1]);
    });
    it('the player in no room at all: the console of a mixed world waits, that of a maze-only world plays on as before', async () => {
        for (const [rules, after] of [[PLAIN, ROM_STATE.PARKED], [withMana(rooms()), ROM_STATE.PLAYING]]) {
            const r = await makeRig(rules, { view: 'nes' });
            await r.enter('A');
            r.move(move('A', 'Menu', null)); await r.run(600);
            expect(r.gs.getCurrentRegion()).toBe('Menu');
            expect(state(r)).toBe(after);
            r.move(move('B', 'D')); await r.run(600);
            expect([r.session().region(), state(r)]).toEqual(['D', ROM_STATE.PLAYING]);
            r.close();
        }
    });
    it('back by an exit that is not the entrance, the console asking before it is told: the cell where the panel has the player', async () => {
        const r = await makeRig(PLAIN, { view: 'nes' });
        await r.enter('A');
        await press(r, TO_B);
        vi.spyOn(r.p._nesView, 'follow').mockImplementation(() => {}); // the load is not told
        r.move(move('B', 'D')); await r.run(600);
        const { x, y } = r.p.state.player_pos;
        expect([x, y]).not.toEqual([1, 2]);
        expect(r.where()).toBe(`D ${x},${y}`);
    });
    it('a move on, made while the other room loads: the console is where the app has the player', async () => {
        const r = await makeRig(PLAIN, { view: 'nes' });
        await r.enter('A');
        r.onOther = () => { r.onOther = null; r.move(move('B', 'D')); };
        await press(r, TO_B); await r.run(1000);
        const here = r.gs.getCurrentRegion();
        expect([here, r.session().away()]).toEqual(['B', true]); // the outer move is the app's last word, for the console too
        r.move(move('B', 'D')); await r.run(600);
        expect([r.session().region(), state(r)]).toEqual(['D', ROM_STATE.PLAYING]);
    });
});

describe('the console begins anew while the player is elsewhere', () => {
    const ANEW = {
        'Load state': (r) => { r.p._nesView.loadState(); },
        Reset: (r) => { r.p._nesView.reset(); },
        'the app state goes back': (r) => { r.session().applySnapshot({ inventory: {}, checkedLocations: [] }); r.session().resyncFrom(new Map(), new Set()); },
        'Build ROM': async (r) => { r.p._nesView.stop(); await r.p._nesView.buildRom(); },
        'a PARK that got lost': (r) => { r.session().powerCycle(); },
    };
    it.each(Object.entries(ANEW))('%s: the player stays, and the way back works', async (_what, anew) => {
        const r = await makeRig(PLAIN, { view: 'nes' });
        await r.enter('A');
        r.setMana(5000);
        r.p._nesView.saveState();
        await press(r, TO_B);
        parked(r);
        const moves = r.outcome().way.filter((l) => l.startsWith('MOVE')).length;
        await anew(r);
        const seen = new Set();
        for (let i = 0; i < 190; i++) { await r.run(16); seen.add(state(r)); }
        expect([...seen]).not.toContain(ROM_STATE.PLAYING); // not for a moment: a key held now would make a step
        expect([r.gs.getCurrentRegion(), r.session().away(), state(r) !== ROM_STATE.PLAYING]).toEqual(['B', true, true]);
        expect(r.p._nesView.message).not.toMatch(/loop mode/);
        expect(r.outcome().way.filter((l) => l.startsWith('MOVE')).length).toBe(moves);
        r.move(move('B', 'D')); await r.run(1000);
        expect([r.session().region(), state(r)]).toEqual(['D', ROM_STATE.PLAYING]);
        await press(r, seq('E'));
        expect(r.outcome().errors).toEqual([]);
    });
});

describe('a world that begins in the other room: the ROM\'s own start, the first maze room, may still be closed', () => {
    const ANEW = {
        Reset: (r) => { r.p._nesView.reset(); },
        'the app state goes back': (r) => { r.session().resyncFrom(new Map(), new Set()); },
        'Load state, of a console that still waited': (r, waited) => { r.session().loadState(waited); },
        'Build ROM': async (r) => { r.p._nesView.stop(); await r.p._nesView.buildRom(); },
    };
    it.each(Object.entries(ANEW))('%s in another maze room: the player and the console stay in it', async (_what, anew) => {
        const r = await makeRig(FROM_B, { view: 'nes', start: 'B' }); // nothing leads from B or D to A, where the ROM starts
        await r.enter('B');
        r.move(move('B', 'D')); await r.run(600);
        const s = r.session();
        expect([s.tables.startRegion, s.region(), state(r)]).toEqual(['A', 'D', ROM_STATE.PLAYING]);
        const fresh = s.saveState();
        s.powerCycle(); s.frame();
        const waited = s.saveState();
        expect(waited.room).toBe(null);
        s.loadState(fresh); await r.run(300);
        await press(r, seq('E'));
        r.log.length = 0;
        await anew(r, waited); await r.run(3000);
        expect([r.gs.getCurrentRegion(), r.session().region(), state(r)]).toEqual(['D', 'D', ROM_STATE.PLAYING]);
        if (_what === 'Reset') expect(r.where()).toBe('D 1,2'); // where Reset Player puts them
        await press(r, seq('E'));
        expect(r.log.filter((l) => l.startsWith('MOVE'))).toEqual([]);
        expect(r.where()).toMatch(/^D /);
        expect(r.outcome().errors).toEqual([]);
    });
});

describe('the queue', () => {
    it('the press that leads out is over as soon as the console is parked, and that is rest (Instant)', async () => {
        const r = await makeRig(PLAIN, { view: 'nes' });
        await r.enter('A');
        r.setMana(5000);
        await press(r, TO_B.slice(1));
        const s = r.session(), d = s.startDrive(), { frame } = s;
        let frames = 0, how = null;
        s.frame = () => { frames += 1; frame(); };
        d.press('E', (a) => { how = a.how; });
        const rest = d.run();
        expect([r.gs.getCurrentRegion(), how, rest]).toEqual(['B', 'taken', true]);
        parked(r);
        expect(frames).toBeLessThan(READY_FRAMES / 2);
    });
    it('walks out of the maze by itself', async () => {
        const { marks } = await both(PLAIN, async (r) => { r.queue(PATH.slice(0, 1), 'bot'); await r.run(12000); return [r.gs.getCurrentRegion(), r.ls.getProcessingState()]; });
        expect(marks).toEqual(['B', 'completed']);
    });
    it.each([['at normal speed', false], ['Instant', true]])('a recording whose last step leads there, %s', async (_how, instant) => {
        const { marks } = await both(ON_EXIT, async (r) => {
            r.queue(PATH.slice(0, 1), 'record'); await r.run(400);
            await press(r, TO_B); await r.run(600);
            const { recordedAt: _when, ...rec } = structuredClone(r.ls._lookupBoundRecording(r.ls.blockNameOf('A'), 1) ?? {});
            if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
            r.setMana(1e6); r.log.length = 0;
            r.ls.restartFromStart({ autoStart: true }); await r.run(9000);
            parked(r);
            return [rec, r.gs.getCurrentRegion(), !!r.p._replayDriver];
        });
        expect(marks[0].actions.length).toBeGreaterThan(0);
        expect(marks.slice(1)).toEqual(['B', false]);
    });
});

describe('the queue, out of one maze room, through the other room and into the next maze room', () => {
    // Yard (Key) → Inn → Cave → Yard; the Key opens the Cave's way out
    const YARD = withMana(mixedYard({ lock: has('Key'), inn: { rule: 'True_' } }));
    const way = (a, b) => [a, b, `${a} to ${b}`];
    it.each([['at normal speed', false], ['Instant', true]])('the key taken on the way opens the last door, %s', async (_how, instant) => {
        const { marks, told, way: went } = await both(YARD, async (r) => {
            r.queue([way('Yard', 'Inn'), way('Inn', 'Cave'), way('Cave', 'Yard')], 'record'); await r.run(400);
            await press(r, seq('N N E E E S')); await r.run(600);
            parked(r);
            r.move(move('Inn', 'Cave', 'Inn to Cave')); await r.run(1000);
            await press(r, seq('S S S E E E E E E E')); await r.run(600);
            const at = [r.gs.getCurrentRegion()];
            // again, from the start and without the key
            Object.assign(r.snap, { inventory: {}, checkedLocations: [] });
            r.session()?.applySnapshot(structuredClone(r.snap));
            r.ls.setBlockMode(r.ls.blockNameOf('Inn'), 1, 'bot');
            if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
            r.setMana(1e6); r.log.length = 0;
            r.ls.restartFromStart({ autoStart: true }); await r.run(15000);
            return [...at, r.gs.getCurrentRegion(), !!r.p._replayDriver];
        }, { start: 'Yard' });
        expect(marks).toEqual(['Yard', 'Yard', false]);
        expect(told).toContain('CHECK Yard Key');
        expect(went.filter((l) => l.startsWith('MOVE')).slice(-3)).toEqual(['MOVE Yard>Inn', 'MOVE Inn>Cave', 'MOVE Cave>Yard']);
    });
});

describe('what the view says', () => {
    const view = async (rules, start = 'A') => { const r = await makeRig(rules, { view: 'nes', start, ownBuild: true }); await r.enter(start); await r.run(3000); return r; };
    it('no download and a line of its own for a mixed world; for a maze-only world, both as ever, also after a change of world', async () => {
        const r = await makeRig(PLAIN, { view: 'nes' });
        await r.enter('A');
        const v = r.p._nesView, line = () => { v._renderStatus(); return v.statusEl.textContent.split('\n')[1]; };
        expect([v.download.hidden, line()]).toEqual([true, 'state PLAYING  room A  checks 0/1 in the maze rooms  items 0/0']);
        const { session, rom } = v;
        for (const [m, words] of [[false, 'checks 0/1  items'], [true, 'checks 0/1 in the maze rooms  items'], [false, 'checks 0/1  items']]) {
            session.tables.mixed = m; v._setDownload(rom);
            expect([v.download.hidden, line().includes(words)]).toEqual([m, true]);
        }
    });
    it('a refused mixed world that begins elsewhere says why at its first maze room', async () => {
        const odd = structuredClone(FROM_B);
        odd.preset_sidecars['1'].D.playable_payload.things = [{ x: 1, y: 1 }];
        const r = await view(odd, 'B');
        expect(r.p._nesNotice).toBe(null);
        r.move(move('B', 'D')); await r.run(3000);
        expect([r.p._nesView, r.p._nesNotice]).toEqual([null, 'NES view unavailable: room D uses things; showing the JS view.']);
    });
});
