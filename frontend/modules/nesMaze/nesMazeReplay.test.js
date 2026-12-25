/**
 * A recording played in the NES view (⚖ the maintainer 2026-12-25, d9a18e04): it ends as in the JS view, for the same mana; what stops it and
 * what is said then (8dd47418), and a change of Runtime while it plays (7437262a). Real: as in `nesMazeRecord.test.js`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { projectActions } from '../mazeRoom/mazeQueueExecutor.js';
import { WAYS } from '../nesRom/refusedExit.testkit.js';
import { closeRigs, cross, makeRig, onExit, opens, opensAcross, plain, way } from './loopModeRig.testkit.js';
import { NesRomRefusal } from './nesMazeRom.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const ROOM = [['A', 'B']], TWO = [['A', 'B'], ['B', 'D']], LEVEL = [['A', 'B'], ['B', 'Out']];
const OVER = 'S S E E E E S S S W W';
const RESET = 'you pressed Reset or Load state', SILENT = 'the NES game does not answer. Press Reset under NES ROM, then play on by hand.';
const NO_CONSOLE = 'the NES game did not start. Press Build ROM under NES ROM, then play on by hand.';
const PAD = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft', '.': ' ', START: 'Enter', SELECT: 'Shift' };

/** `keys` played by hand in `made`, the blocks of `path` on Record; each of them is on Playback afterwards. */
async function recorded(rules, path, keys, { made = 'js', held } = {}) {
    const r = await makeRig(rules, { view: made, start: path[0][0], held });
    r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-replay' };
    r.p._cachedRulesData = r.ls._cachedRulesData;
    await r.enter(path[0][0]);
    r.queue(path, 'record');
    await r.run(400);
    for (const k of keys.split(' ')) await r.key(k);
    await r.run(800);
    const event = (key) => ({ key, preventDefault() {}, stopPropagation() {} });
    return Object.assign(r, {
        mode: (region) => r.ls.getBlockMode(r.ls.blockNameOf(region), 1),
        hand: () => r.ls.handPlay(),
        saved: (region) => r.ls._lookupBoundRecording(r.ls.blockNameOf(region), 1),
        nes: () => r.p._nesView,
        down: (k) => r.p._handleKeydown(event(PAD[k])),
        up: (k) => r.p._nesView?.handleKey(event(PAD[k]), false),
        /** A new loop in `view`, `mana` to play it with; `instant`: every block. Then `ms`. */
        again: async (view, ms, { mana = 1e6, instant = false, loops = false } = {}) => {
            r.view = view;
            r.ls.autoRestartQueue = loops;
            if (instant) vi.spyOn(r.ls, '_currentBlockIsInstant').mockReturnValue(true);
            r.setMana(mana);
            if (made === 'js') r.snap.checkedLocations.length = 0; // to a console of the first loop they stay given
            r.ls.restartFromStart({ autoStart: true });
            r.log.length = 0;
            await r.run(ms);
            return r;
        },
        said: () => [r.p.message, r.p._nesView?.message, r.p._nesView?.refusal],
        /** Runs until the player stands on `place`, `ms` at most. */
        until: async (place, ms = 9000) => { for (let t = 0; t < ms && r.where() !== place; t += 20) await r.run(20); expect(r.where()).toBe(place); },
    });
}
/** The recording of `keys`, played in each view: how it ends. */
async function bothViews(rules, path, keys, ms, opts = {}) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await recorded(rules, path, keys, opts);
        for (const [region] of path) expect(r.mode(region)).toBe('playback');
        await r.again(view, ms, opts);
        out.push({ ...r.outcome(), stopped: /^Replay/.test(r.p.message) });
        expect([!!r.nes(), r.errors, !opts.loops && r.p._replayDriver !== null]).toEqual([view === 'nes', [], false]);
        r.close();
        _testOnly_clearAll();
    }
    return out;
}

describe('it ends as in the JS view: cell, room, mana, checks, loops', () => {
    const ROWS = [
        ['a room: a check, a bump, a wait, an exit', plain, ROOM, 'N E E N . S E E E E E'],
        ['two rooms', plain, TWO, 'N E E S E E E E E N E S E E E E E E'],
        ['an exit with a check on it', onExit, ROOM, 'E E E E E E E'],
        ['a level: over the line, back, a turn, on', cross, LEVEL, 'S S E E E E W W tN E E S S S W W'],
        ['an opening, a push, a check and an exit in one step', opens, [['A', 'B'], ['B', 'Out']], way(WAYS[0]).join(' ')],
        ['the same in a step over a line', opensAcross, LEVEL, way(WAYS[1]).join(' ')],
    ];
    for (const instant of [false, true]) {
        it.each(ROWS)(`${instant ? 'Instant' : 'at normal speed'}: %s`, async (_what, rules, path, keys) => {
            const [js, nes] = await bothViews(rules, path, keys, 14000, { instant });
            // the ROM tells a crossing before what its step opens or gives, the JS engine after: what is paid and where it goes, each in order
            const apart = (o) => ({ ...o, told: o.told.filter((l) => !l.startsWith('AGAIN')), way: ['PAY', 'MOVE'].map((w) => o.way.filter((l) => l.startsWith(w))) });
            expect(apart(nes)).toEqual(apart(js));
        });
    }
    it.each([['a room', plain, TWO, 'N E E S E E E E E N E S E E E E E E', 95], ['a level', cross, LEVEL, OVER, 60]])('a new loop in the middle, and another: %s', async (_what, rules, path, keys, mana) => {
        const [js, nes] = await bothViews(rules, path, keys, 20000, { mana, loops: true });
        const loops = (o) => o.way.filter((l) => l === 'NEW LOOP').length;
        expect([loops(js) > 1, loops(nes) > 1]).toEqual([true, true]);
        const n = Math.min(js.way.length, nes.way.length, 30); // the ROM is a little slower: the same way, not as far
        expect(nes.way.slice(0, n)).toEqual(js.way.slice(0, n));
    });
    it('made in the NES view, played in either', async () => {
        const [js, nes] = await bothViews(cross, LEVEL, OVER, 14000, { made: 'nes' });
        expect(nes).toEqual(js);
    });
    it.each(['js', 'nes'])('exits the document names `A__exit_01` where the room says `exit_01`, made in the %s view: found under both names', async (made) => {
        const short = structuredClone(plain);
        for (const [n, [name, { playable_payload: room }]] of Object.entries(short.preset_sidecars['1']).entries()) {
            room.exits.forEach((exit, i) => { // no number twice: an exit without `targetExitId` leads to the exit of its own name, if there is one
                const doc = short.regions['1'][name].exits.find((e) => e.name === exit.exitName);
                exit.exit_id = exit.exitName = `exit_${n}${i + 1}`;
                doc.name = `${name}__${exit.exit_id}`;
            });
        }
        const path = [['A', 'B', 'A__exit_01'], ['B', 'D', 'B__exit_11']], keys = 'N E E S E E E E E N E S E E E E E E';
        const r = await recorded(short, path, keys, { made });
        expect(['A', 'B'].map((room) => [r.saved(room)?.departureExitId, r.saved(room)?.arrivalExitId])).toEqual([['exit_01', 'entrance'], ['exit_11', 'exit_01']]);
        r.close();
        _testOnly_clearAll();
        const [js, nes] = await bothViews(short, path, keys, 14000, { made });
        expect([nes, nes.end[0]]).toEqual([js, 'D']);
    });
    it.each([['at normal speed', false], ['Instant', true]])('by an exit the queue does not have, %s: the same recording from both views; it leaves by that exit, and the player goes on', async (_what, instant) => {
        const made = [], ends = [];
        for (const by of ['js', 'nes']) {
            for (const view of ['js', 'nes']) {
                const r = await recorded(plain, ROOM, 'E E E S S', { made: by });
                expect([r.gs.getCurrentRegion(), r.mode('A')]).toEqual(['C', 'playback']);
                const { recordedAt: _when, ...rec } = structuredClone(r.saved('A'));
                made.push(rec);
                await r.again(view, 9000, { instant });
                ends.push([r.gs.getCurrentRegion(), r.ls._offQueue?.region, r.hand(), r.ls.getActionQueue()[0].destinationRegion, /^Replay/.test(r.p.message), r.errors]);
                r.close();
                _testOnly_clearAll();
            }
        }
        expect(made[0]).toMatchObject({ leftBy: 'A -> C', actions: [{ actionId: 'E', loops: 3 }, { actionId: 'S', loops: 2 }] });
        expect(made).toEqual(Array(4).fill(made[0]));
        expect(ends).toEqual(Array(4).fill(['C', 'C', 'manual', 'B', false, []]));
    });
    it('played out, the console is the player\'s: no walk is left, and a check told by hand is paid as ever', async () => {
        for (const instant of [false, true]) {
            const r = await recorded(plain, ROOM, 'E E E E E E E');
            await r.again('nes', 6000, { instant });
            expect([r.gs.getCurrentRegion(), r.nes().walk, r.p._inInstant, r.p._romReplay]).toEqual(['B', null, false, null]);
            const at = r.where();
            await r.key('E');
            expect(r.where()).not.toBe(at);
            r.close();
            _testOnly_clearAll();
        }
    });
    it('a refused exit and a refused line in it: nobody asks again', async () => {
        for (const [rules, path, before, after] of [[plain, ROOM, 'E E E E E E', 'E E'], [cross, LEVEL, 'S S E E E', 'E E S S S W W']]) {
            const out = [];
            for (const view of ['js', 'nes']) {
                const r = await recorded(rules, path, before);
                r.refuse = (d) => d.targetRegion === 'B';
                await r.key('E');
                r.refuse = null;
                for (const k of after.split(' ').slice(1)) await r.key(k);
                await r.run(800);
                expect(r.mode('A')).toBe('playback');
                await r.again(view, 12000);
                out.push(r.outcome());
                r.close();
                _testOnly_clearAll();
            }
            expect(out[1]).toEqual(out[0]);
        }
    });
    it('with Loop mode off, from the Maze panel\'s own list: the same mana as in the JS view', async () => {
        const out = [];
        for (const view of ['js', 'nes']) {
            const r = await recorded(plain, ROOM, 'N E E S E E E E E');
            const { recordedAt } = r.saved('A');
            r.ls.stopProcessing();
            r.gs.setLoopModeActive(false);
            r.snap.checkedLocations.length = 0;
            r.view = view;
            await r.enter('A');
            r.setMana(1e6);
            r.log.length = 0;
            r.p._replayBestPath(recordedAt);
            await r.run(8000);
            out.push(r.outcome());
            r.close();
            _testOnly_clearAll();
        }
        expect(out[0].way.length).toBeGreaterThan(8);
        expect(out[1]).toEqual(out[0]);
    });
    it('from the Maze panel\'s own list, over a line that is refused now: it stops there, as in the JS view', async () => {
        const out = [];
        for (const view of ['js', 'nes']) {
            const r = await recorded(cross, LEVEL, OVER);
            const { recordedAt } = r.saved('A');
            r.ls.setBlockMode('A', 1, 'record');
            await r.again(view, 600);
            r.refuse = (d) => d.targetRegion === 'B';
            r.p._replayBestPath(recordedAt);
            await r.run(6000);
            const list = r.p._nesView ? r.p._visitRecording.rom : r.p._mazeQueue.snapshot().entries.slice(0, r.p._mazeQueue.cursor);
            out.push([r.where(), r.p.message, projectActions(list)]);
            r.close();
            _testOnly_clearAll();
        }
        expect(out[1]).toEqual(out[0]);
        expect(out[0].slice(0, 2)).toEqual(['A 4,3', expect.stringMatching(/^Replay stopped at action 5 \(cross E → B\): cross E → B gated: /)]);
    });
    it('an old recording that names its checks: they are passed over', async () => {
        const out = [];
        for (const view of ['js', 'nes']) {
            const r = await recorded(plain, ROOM, 'N E E S E E E E E');
            const real = r.ls._lookupBoundRecording.bind(r.ls), check = { actionType: 'locationCheck', actionId: 'Spot in A', loops: 1 };
            vi.spyOn(r.ls, '_lookupBoundRecording').mockImplementation((...a) => { const rec = real(...a); return rec && { ...rec, actions: rec.actions.flatMap((e) => (e.actionId === 'S' ? [check, e] : [e])) }; });
            await r.again(view, 9000);
            out.push([r.gs.getCurrentRegion(), /Replay/.test(r.p.message), r.log.filter((l) => l.startsWith('PAY')).length, r.snap.checkedLocations, r.errors]);
            r.close();
            _testOnly_clearAll();
        }
        expect(out[1]).toEqual(out[0]);
        expect(out[0].slice(0, 2)).toEqual(['B', false]);
    });
    it('a recording with no way out stays in the room, and says so in both places', async () => {
        for (const instant of [false, true]) {
            const r = await recorded(plain, ROOM, 'E E E E E E E');
            Object.assign(r.saved('A'), { departureExitId: null });
            const real = r.ls._lookupBoundRecording.bind(r.ls);
            vi.spyOn(r.ls, '_lookupBoundRecording').mockImplementation((...a) => { const rec = real(...a); return rec && { ...rec, departureExitId: null }; });
            await r.again('nes', 6000, { instant });
            const text = 'Replay stopped: all recorded steps are done, but the player is still in the room.';
            expect([r.where(), r.hand(), ...r.said()]).toEqual(['A 7,2', 'manual', text, text, true]);
            r.close();
            _testOnly_clearAll();
        }
    });
    it('another room\'s recording is refused, in both places, and the block is the player\'s', async () => {
        const r = await recorded(plain, ROOM, 'E E E E E E E');
        const real = r.ls._lookupBoundRecording.bind(r.ls);
        vi.spyOn(r.ls, '_lookupBoundRecording').mockImplementation((...a) => { const rec = real(...a); return rec && { ...rec, worldDigest: 'another' }; });
        await r.again('nes', 3000);
        const [panel, under, red] = r.said();
        expect(panel).toMatch(/^Replay refused before it started: /);
        expect([under, red, r.where()]).toEqual([panel, true, 'A 1,2']);
        await r.key('E');
        expect(r.where()).toBe('A 2,2');
    });
});

describe('what stops it', () => {
    const playing = async (at = 'A 3,2', keys = 'E E E E E E E') => {
        const r = await recorded(plain, ROOM, keys);
        await r.again('nes', 0);
        await r.until(at);
        expect([r.p._replayDriver !== null, r.nes().isWalked()]).toEqual([true, true]); // Build ROM is off
        return r;
    };
    const stopped = (r) => [r.p._replayDriver, r.p._romReplay, r.hand(), r.nes().session.drive];
    it('a key: after the step under way, and the key is the player\'s next step', async () => {
        for (const wait of [0, 60, 120, 180]) {
            const r = await playing();
            await r.run(wait);
            r.down('N');
            await r.run(200);
            r.up('N');
            await r.run(3000);
            expect([...stopped(r), /Replay/.test(r.p.message)]).toEqual([null, null, 'manual', null, false]);
            expect(r.where()).toMatch(/^A [34],1$/);
            r.close();
            _testOnly_clearAll();
        }
    });
    it('a key in the middle of a press: that step is ticked off and in the visit\'s list, then the key\'s', async () => {
        const r = await playing(), was = r.p._romReplay.flight;
        for (let t = 0; t < 400 && (!r.p._romReplay.flight || r.p._romReplay.flight === was); t += 1) await r.run(1);
        const { entry } = r.p._romReplay.flight, list = () => r.p._visitRecording.rom.map((e) => e.actionId).join(''), before = list(), [x] = r.where().split(' ')[1].split(',').map(Number);
        r.down('N');
        expect(r.p._replayDriver).not.toBeNull();
        await r.run(200);
        r.up('N');
        await r.run(1000);
        expect([list(), r.where(), r.p._replayDriver, r.hand()]).toEqual([`${before}EN`, `A ${x + 1},1`, null, 'manual']);
        expect(r.p._mazeQueue.snapshot().entries.find((e) => e.entryId === entry.entryId).status.state).toBe('completed');
    });
    it('"Stop replay": after the step under way', async () => {
        const r = await playing();
        r.p._playerStopsReplay();
        await r.run(3000);
        expect(stopped(r)).toEqual([null, null, 'manual', null]);
        expect(r.where()).toMatch(/^A [34],2$/);
    });
    it('Pause, Start, Select and Save do not', async () => {
        const r = await playing();
        r.nes().stop();
        await r.run(300);
        r.nes().saveState();
        for (const k of ['SELECT', 'START', 'START']) { r.down(k); await r.run(60); r.up(k); await r.run(200); }
        await r.run(6000);
        expect([r.gs.getCurrentRegion(), r.mode('A')]).toEqual(['B', 'playback']);
    });
    it.each([['Reset', (r) => r.nes().reset(), 'A 1,2'], ['Load state', (r) => r.nes().loadState(), 'A 2,2']])('%s: it says so in both places, and the block is the player\'s', async (_what, press, at) => {
        for (const wait of [0, 60, 120, 180]) {
            const r = await playing('A 2,2');
            await r.run(200);
            r.nes().saveState();
            const was = r.where();
            await r.until('A 4,2');
            await r.run(wait);
            press(r);
            await r.run(3000);
            const [panel, under, red] = r.said();
            expect(panel).toMatch(new RegExp(`^Replay stopped at action \\d \\(move E\\): ${RESET}$`));
            expect([under, red, ...stopped(r), r.where()]).toEqual([panel, true, null, null, 'manual', null, at === 'A 2,2' ? was : at]);
            r.close();
            _testOnly_clearAll();
        }
    });
    it('an NES game that does not answer: it says what to press', async () => {
        const r = await playing();
        const { session } = r.nes(), { reader } = session;
        const real = r.nes().whenReady.bind(r.nes());
        r.nes().whenReady = (fn) => real((why) => setTimeout(() => fn(why || 'scrolling'), 0));
        await r.run(3000);
        const text = r.p.message;
        expect(text).toMatch(/^Replay stopped at action \d \(move E\): /);
        expect([text.split('): ')[1], ...r.said().slice(1), r.hand(), !!reader]).toEqual([SILENT, text, true, 'manual', true]);
        delete r.nes().whenReady;
        r.nes().reset();
        await r.run(600);
        await r.key('E');
        expect(r.where()).toBe('A 2,2');
    });
    it('steps the ROM does not read: it presses again, and after five it says what to press', async () => {
        for (const lost of [2, 9]) {
            const r = await playing();
            const { drive } = r.nes().session, press = drive.press.bind(drive);
            let n = 0;
            drive.press = (input, done) => { if (n++ < lost) setTimeout(() => done({ how: 'lost' }), 20); else press(input, done); };
            await r.run(6000);
            if (lost === 2) expect([r.gs.getCurrentRegion(), /Replay/.test(r.p.message)]).toEqual(['B', false]);
            else expect([n, r.p.message.split('): ')[1], r.hand()]).toEqual([5, SILENT, 'manual']);
            r.close();
            _testOnly_clearAll();
        }
    });
    it('a step the ROM reads after it was called lost: it is not pressed again', async () => {
        const r = await playing('A 3,2', 'E E E N E E E S E'); // one step more to the east, and it runs into the wall
        const { drive } = r.nes().session, press = drive.press.bind(drive), pressed = [];
        drive.press = (input, done) => { pressed.push(input); press(input, (a) => done(pressed.length === 1 ? { ...a, how: 'lost' } : a)); };
        await r.run(6000);
        expect([r.gs.getCurrentRegion(), r.p.message.startsWith('Replay'), pressed.length > 5]).toEqual(['B', false, true]);
    });
    it('a console that never came up: it says what to press', async () => {
        const r = await recorded(plain, ROOM, 'E E E E E E E');
        r.buildFails = true;
        await r.again('nes', 3000);
        expect(r.said()).toEqual([...Array(2).fill(`Replay stopped at action 0 (move E): ${NO_CONSOLE}`), true]);
        expect([r.hand(), r.nes().isWalked()]).toEqual(['manual', false]);
        await r.nes().buildRom(); // fails again
        expect([r.nes().message, r.errors.length]).toEqual(['Build failed: no engine', 2]);
        r.buildFails = false;
        await r.nes().buildRom();
        await r.run(600);
        expect(r.where()).toBe('A 1,2');
        for (let i = 0; i < 7; i++) await r.key('E');
        await r.run(600);
        expect(r.gs.getCurrentRegion()).toBe('B');
    });
    it('the first ROM is still being fetched: the JS engine plays nothing meanwhile', async () => {
        const r = await recorded(plain, ROOM, 'E E E E E E E');
        let here;
        r.p._viewSetting = 'nes';
        r.p._viewSync = new Promise((done) => { here = done; });
        await r.again('js', 3000);
        expect([r.p._nesView, r.where(), r.p._mazeQueue.cursor]).toEqual([null, 'A 1,2', 0]);
        r.p._viewSync = null;
        here();
        await r.run(6000);
        expect(r.gs.getCurrentRegion()).toBe('B');
    });
    it('a walk that ends late does not end the one begun since', async () => {
        const r = await recorded(plain, ROOM, 'E E E E E E E');
        await r.again('nes', 0);
        await r.until('A 2,2');
        const [old, next] = [r.nes().walk, { move: () => false }];
        r.nes().startWalk(next);
        r.nes().endWalk(old);
        expect(r.nes().walk).toBe(next);
        r.nes().endWalk(next);
        expect(r.nes().walk).toBe(null);
    });
    it('begun while Build ROM is at work: it waits for the ROM', async () => {
        const r = await recorded(plain, ROOM, 'E E E E E E E', { made: 'nes' });
        const { NesMazeView } = await import('./nesMazeView.js');
        const build = NesMazeView.prototype._buildLoaded.getMockImplementation();
        let go;
        NesMazeView.prototype._buildLoaded.mockImplementation(async function late() { await new Promise((ok) => { go = ok; }); return build.call(this); });
        r.nes().buildRom();
        await r.again('nes', 2000);
        expect([r.nes().building, r.p._replayDriver !== null, r.p.message.startsWith('Replay')]).toEqual([true, true, false]);
        go();
        await r.run(6000);
        expect([r.gs.getCurrentRegion(), r.p.message.startsWith('Replay')]).toEqual(['B', false]);
    });
    it('a wall in its way: the JS view\'s sentence, in both places', async () => {
        const said = [];
        for (const view of ['js', 'nes']) {
            const r = await recorded(plain, ROOM, 'E E E E E E E');
            const real = r.ls._lookupBoundRecording.bind(r.ls);
            vi.spyOn(r.ls, '_lookupBoundRecording').mockImplementation((...a) => { const rec = real(...a); return rec && { ...rec, actions: [{ actionType: 'move', actionId: 'N', loops: 3 }, ...rec.actions] }; });
            await r.again(view, 5000);
            said.push(r.p.message);
            expect([r.where(), r.hand(), r.nes()?.message ?? r.p.message]).toEqual(['A 1,1', 'manual', r.p.message]);
            r.close();
            _testOnly_clearAll();
        }
        expect(said[0]).toMatch(/^Replay stopped at action 1 \(move N\): /);
        expect(said[1]).toBe(said[0]);
    });
});

describe('Runtime changed while it plays', () => {
    it.each([['at normal speed', false], ['Instant', true]])('a room of its own, %s: the view changes at the next room, whose recording plays in it', async (_how, instant) => {
        const r = await recorded(plain, TWO, 'E E E E E E E E E E E E E E');
        if (instant) { let t = 0; vi.spyOn(performance, 'now').mockImplementation(() => { t += 30; return t; }); } // one step a piece
        await r.again('nes', 0, { instant });
        for (let t = 0; t < 9000 && r.p._mazeQueue.cursor < 3; t += 1) await r.run(1);
        r.view = 'js';
        const seen = new Set(); // the view, by the room the panel has while a recording plays there
        const { _executeMoveAction } = r.p;
        r.p._executeMoveAction = function made(...a) { seen.add(`${this.currentRegionId} ${this._nesView ? 'nes' : 'js'}`); return _executeMoveAction.apply(this, a); };
        for (let t = 0; t < 9000 && r.gs.getCurrentRegion() !== 'D'; t += 1) {
            if (r.p._replayDriver && !r.p._viewSync) seen.add(`${r.p.currentRegionId} ${r.nes() ? 'nes' : 'js'}`);
            await r.run(1);
        }
        await r.run(500);
        expect([[...seen], r.nes(), r.gs.getCurrentRegion(), /Replay/.test(r.p.message)]).toEqual([['A nes', 'B js'], null, 'D', false]);
    });
    it.each([['NES to JS', 'nes', 'js'], ['JS to NES', 'js', 'nes']])('a level, %s: not over its line; it plays to its end, and the next room has the new view', async (_what, from, to) => {
        const r = await recorded(cross, LEVEL, OVER);
        await r.again(from, 0);
        await r.until('A 3,3');
        r.view = to;
        for (let t = 0; t < 9000 && r.gs.getCurrentRegion() !== 'Out'; t += 20) {
            expect(!!r.nes()).toBe(from === 'nes');
            await r.run(20);
        }
        await r.run(2000);
        expect([r.gs.getCurrentRegion(), !!r.nes(), r.mode('A')]).toEqual(['Out', to === 'nes', 'playback']);
    });
    it('the same from the Maze panel\'s own list', async () => {
        const r = await recorded(cross, LEVEL, OVER);
        const { recordedAt } = r.saved('A');
        r.ls.stopProcessing();
        r.gs.setLoopModeActive(false);
        r.view = 'nes';
        await r.enter('A');
        r.p._replayBestPath(recordedAt);
        await r.run(300);
        r.view = 'js';
        for (let t = 0; t < 9000 && r.gs.getCurrentRegion() !== 'Out'; t += 20) { expect(!!r.nes()).toBe(true); await r.run(20); }
        await r.run(1000);
        expect([r.gs.getCurrentRegion(), r.nes()]).toEqual(['Out', null]);
    });
    it('and it is stopped in the middle of a level: at the next line, not before', async () => {
        const r = await recorded(cross, LEVEL, OVER);
        await r.again('nes', 0);
        await r.until('A 3,3');
        r.view = 'js';
        await r.key('N');
        await r.run(500);
        expect([!!r.nes(), r.p._replayDriver, r.gs.getCurrentRegion()]).toEqual([true, null, 'A']);
        for (let i = 0; i < 6 && r.nes(); i++) await r.key(r.where().endsWith(',2') ? 'S' : 'E');
        expect([r.nes(), r.gs.getCurrentRegion()]).toEqual([null, 'B']);
    });
    it('started while the ROM is built: it waits; the ROM refused: it plays on in the JS view', async () => {
        for (const instant of [false, true]) {
            const r = await recorded(plain, ROOM, 'E E E E E E E');
            const { NesMazeView } = await import('./nesMazeView.js');
            let refuse;
            NesMazeView.prototype._buildLoaded.mockImplementation(() => new Promise((_ok, no) => { refuse = () => no(new NesRomRefusal('too big')); }));
            await r.again('nes', 2000, { instant });
            expect([r.nes().building, r.p.state.player_pos, r.gs.getCurrentRegion()]).toEqual([true, { x: 1, y: 2 }, 'A']);
            const first = r.nes();
            refuse();
            await r.run(4000);
            expect(r.nes()).not.toBe(first);
            expect([r.gs.getCurrentRegion(), /Replay/.test(r.p.message)]).toEqual(['B', false]);
            r.close();
            _testOnly_clearAll();
        }
    });
});

describe('Instant, in pieces', () => {
    /** The clock goes on by `ms` at each look: 30, every step is a piece of its own; 10, three steps are one. */
    const cut = (ms) => { let t = 0; vi.spyOn(performance, 'now').mockImplementation(() => { t += ms; return t; }); };
    const apart = (o) => ({ ...o, told: o.told.filter((l) => !l.startsWith('AGAIN')), way: ['PAY', 'MOVE'].map((w) => o.way.filter((l) => l.startsWith(w))) });
    const LONG = 'N E E S W W E E W W E E W W E E W W E E E E E E E';
    it.each([
        ['a room with a check', plain, TWO, 'N E E W E S E E E E E N E S E E E E E E'],
        ['a level: over the line, back, a turn, on', cross, LEVEL, 'S S E E E E W W tN E E S S S W W'],
        ['a crossing, an exit and a check in one step', opensAcross, LEVEL, way(WAYS[1]).join(' ')],
    ])('cut anywhere, it ends as in one go: %s', async (_what, rules, path, keys) => {
        const ends = [];
        for (const ms of [0, 30, 10]) {
            cut(ms);
            const [js, nes] = await bothViews(rules, path, keys, 6000, { instant: true });
            expect(apart(nes)).toEqual(apart(js));
            ends.push(nes);
        }
        expect(ends[1]).toEqual(ends[0]);
        expect(ends[2]).toEqual(ends[0]);
    });
    it('with little mana: a new loop in the middle, and another', async () => {
        const ways = [];
        for (const ms of [0, 30, 10]) {
            cut(ms);
            const r = await recorded(plain, TWO, 'N E E S E E E E E N E S E E E E E E');
            await r.again('nes', 3000, { instant: true, mana: 95, loops: true });
            ways.push(r.outcome().way);
            expect([r.errors, r.outcome().way.filter((l) => l === 'NEW LOOP').length > 1]).toEqual([[], true]);
            r.close();
            _testOnly_clearAll();
        }
        const n = Math.min(...ways.map((w) => w.length), 60);
        expect(ways[1].slice(0, n)).toEqual(ways[0].slice(0, n));
        expect(ways[2].slice(0, n)).toEqual(ways[0].slice(0, n));
    });
    it.each([[0, 'in one piece'], [30, 'over many']])('a check stepped on again before it is answered is paid once: %#, %s', async (ms) => {
        const pays = [];
        for (const view of ['js', 'nes']) {
            const r = await recorded(plain, ROOM, 'N E E W E W E S E E E E E');
            const { default: eventBus } = await import('../../app/core/eventBus.js'), publish = eventBus.publish.bind(eventBus);
            vi.spyOn(eventBus, 'publish').mockImplementation((e, ...more) => (e === 'stateManager:snapshotUpdated' ? setTimeout(() => publish(e, ...more), 1500) : publish(e, ...more)));
            cut(ms);
            await r.again(view, 6000, { instant: true });
            pays.push(r.log.filter((l) => l.startsWith('PAY')));
            expect([r.gs.getCurrentRegion(), r.errors]).toEqual(['B', []]);
            r.close();
            _testOnly_clearAll();
        }
        expect(pays[1]).toEqual(pays[0]);
        expect(pays[1].filter((l) => Number(l.split(' ')[1]) > 7).length).toBe(1); // a tile costs 7, a check 11, less what the XP saves
    });
    /** A long recording that has made some of its steps, one a piece. */
    const midway = async () => {
        const r = await recorded(plain, ROOM, LONG);
        cut(30);
        await r.again('nes', 0, { instant: true });
        for (let t = 0; t < 400 && r.p._mazeQueue.cursor < 8; t += 1) await r.run(1);
        expect([r.p._mazeQueue.cursor, r.gs.getCurrentRegion()]).toEqual([8, 'A']);
        return r;
    };
    it('a key between two pieces stops it, and is the player\'s next step', async () => {
        const r = await midway(), at = r.where();
        r.down('N');
        await r.run(200);
        r.up('N');
        await r.run(1000);
        const [x, y] = at.split(' ')[1].split(',').map(Number);
        expect([r.p._replayDriver, r.hand(), r.where()]).toEqual([null, 'manual', `A ${x},${y - 1}`]);
    });
    it('Pause between two pieces does not', async () => {
        const r = await midway();
        r.nes().stop();
        await r.run(3000);
        expect([r.gs.getCurrentRegion(), r.p.message.startsWith('Replay')]).toEqual(['B', false]);
    });
    it.each([['Reset', (r) => r.nes().reset()], ['Load state', (r) => r.nes().loadState()]])('%s between two pieces: it says so', async (_what, press) => {
        const r = await midway();
        r.nes().saveState();
        press(r);
        await r.run(3000);
        expect(r.p.message).toMatch(new RegExp(`^Replay stopped at action 8 \\(move [EW]\\): ${RESET}$`));
        expect([r.hand(), r.gs.getCurrentRegion()]).toEqual(['manual', 'A']);
    });
    it('a new loop between pieces starts it over', async () => {
        const r = await midway();
        r.log.length = 0;
        r.ls.restartFromStart({ autoStart: true });
        await r.run(3000);
        expect([r.gs.getCurrentRegion(), r.log.filter((l) => l.startsWith('PAY')).length]).toEqual(['B', LONG.split(' ').length]);
    });
    it('no step begins after the time of its piece', async () => {
        const r = await recorded(plain, ROOM, LONG);
        let t = 0, piece = -1;
        const steps = [];
        vi.spyOn(performance, 'now').mockImplementation(() => t);
        const { RomReplay } = await import('../mazeRoom/mazeRomReplay.js'), { drain, _press } = RomReplay.prototype;
        vi.spyOn(RomReplay.prototype, 'drain').mockImplementation(function one() { piece = t; drain.call(this); });
        vi.spyOn(RomReplay.prototype, '_press').mockImplementation(function one() { steps.push(t - piece); _press.call(this); t += 10; });
        await r.again('nes', 3000, { instant: true });
        expect([r.gs.getCurrentRegion(), Math.max(...steps), steps.filter((ms) => ms === 0).length]).toEqual(['B', 20, Math.ceil(LONG.split(' ').length / 3)]);
    });
});

it.each([
    ['a plain one', [], 'A 4,2', 'N S E E E E', 'ENSE', 9],
    ['one with a refused exit', ['E E E E E E', 'E', 'N S E'], 'A 7,1', 'S N S E', 'EENSNSE', 12],
])('a visit begun by a recording and finished by the player: the list has both parts, as in the JS view: %s', async (_what, [before, refused, after], at, keys, letters, steps) => {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await recorded(plain, ROOM, before ?? 'E E E E E E E');
        if (refused) {
            r.refuse = (d) => d.targetRegion === 'B';
            await r.key(refused);
            r.refuse = null;
            for (const k of after.split(' ')) await r.key(k);
            await r.run(800);
        }
        const { recordedAt } = r.saved('A');
        r.ls.setBlockMode('A', 1, 'record');
        await r.again(view, 1500);
        r.p._replayBestPath(recordedAt);
        await r.until(at);
        r.p._playerStopsReplay();
        await r.run(400);
        r.p._clearPendingEntries(); // the rest of a recording picked in the panel stays there, before what the player presses
        for (const k of keys.split(' ')) await r.key(k);
        await r.run(800);
        const rec = r.saved('A');
        expect(rec.recordedAt).not.toBe(recordedAt);
        out.push([rec.actions.map((a) => a.actionId).join(''), rec.actions.reduce((n, a) => n + (a.loops ?? 1), 0)]);
        r.close();
        _testOnly_clearAll();
    }
    expect(out[1]).toEqual(out[0]);
    expect(out[0]).toEqual([letters, steps]);
});
