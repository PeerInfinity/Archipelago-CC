/**
 * A visit played by hand in the NES view is recorded (⚖ the maintainer 2026-12-25, d9a18e04): the same recording as in the JS view, field
 * for field, and what Load state, Reset and Build ROM do to it (7437262a). What the Loops panel says of it: `mazeVisitCut.test.js`.
 *
 * Real: the Loops queue, the store of the recordings, the maze panel, the NES view and its ROM (`loopModeRig.testkit.js`).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { _testOnly_clearAll } from '../loops/savedQueueStore.js';
import { MB } from '../nesRom/apnesHost.js';
import { sharedGadgetRules } from '../nesRom/sharedWorld.testkit.js';
import { WAYS } from '../nesRom/refusedExit.testkit.js';
import { closeRigs, cross, makeRig, onExit, opens, opensAcross, plain, seq, way, withMana } from './loopModeRig.testkit.js';

afterEach(() => { closeRigs(); _testOnly_clearAll(); });

const ROOM = [['A', 'B']], LEVEL = [['A', 'B'], ['B', 'Out']], LONG = 'E E E E E E E';
const RESET = 'you pressed Reset', LOADED = 'you loaded a state', BUILD = 'you pressed Build ROM';

/** The queue `path`, all on Record, waiting for the player in its first room. */
async function begin(rules, path, { view = 'nes', start = path[0][0] } = {}) {
    const r = await makeRig(rules, { view, start });
    r.ls._cachedRulesData = { regions: { 1: {} }, seed: 'nes-record' };
    await r.enter(start);
    r.queue(path, 'record');
    await r.run(400);
    const why = () => r.p.getPlaybackController().visitCutWhy();
    return Object.assign(r, {
        why, press: async (keys) => { for (const k of keys.split(' ')) await r.key(k); await r.run(600); },
        nes: () => r.p._nesView, rom: () => r.p._visitRecording.rom,
        rec: (region) => {
            const found = r.ls._lookupBoundRecording(r.ls.blockNameOf(region), 1);
            if (!found) return null;
            const { recordedAt: _when, ...rec } = structuredClone(found);
            return rec;
        },
        go: (d) => r.p.apis.dispatcher.publish('user:regionMove', { fromReset: false, exitName: null, ...d }),
        again: async () => { r.setMana(1e6); r.ls.restartFromStart({ autoStart: true }); await r.run(9000); return r.gs.getCurrentRegion(); },
    });
}
const list = (rec) => rec && rec.actions.map((a) => `${a.actionType === 'cross' ? 'cross ' : ''}${a.actionId ?? '.'}${a.loops > 1 ? a.loops : ''}${a.params?.refused ? '!' : ''}${a.params?.exitRefused ? '?' : ''}`).join(' ');

/** `play` by hand in both views: the recording of the first room, which has to be there. */
async function bothViews(rules, path, play) {
    const out = [];
    for (const view of ['js', 'nes']) {
        const r = await begin(rules, path, { view });
        await play(r);
        out.push(r.rec(path[0][0]));
        expect([!!r.p._nesView, r.errors]).toEqual([view === 'nes', []]);
        r.close();
        _testOnly_clearAll();
    }
    expect(out[0]).not.toBeNull();
    return out;
}
const pressed = (keys) => (r) => r.press(keys);

describe('the same keys, the same recording', () => {
    it.each([
        ['a check, a bump, a wait, an exit', plain, ROOM, 'N E E N . S E E E E E', 'N E2 N! . S E5'],
        ['an exit with a check on it', onExit, ROOM, LONG, 'E7'],
        ['a level: over its line onto a check, back, a turn into nothing', cross, LEVEL, 'S S E E E E W W E E S S S W W', null],
        ['a level: a shut door on its line', cross, LEVEL, 'S S S S E E E E E N N E S', null],
        ['an opening, a push, a check and an exit in one step', opens, [['A', 'B'], ['B', 'Out']], way(WAYS[0]).join(' '), null],
        ['the same in a step over a line', opensAcross, LEVEL, way(WAYS[1]).join(' '), null],
    ])('%s', async (_what, rules, path, keys, short) => {
        const [js, nes] = await bothViews(rules, path, pressed(keys));
        expect(nes).toEqual(js);
        if (short) expect(list(nes)).toBe(short);
    });
    it('a refused exit, tried twice, then taken', async () => {
        const [js, nes] = await bothViews(plain, ROOM, async (r) => {
            await r.press('E E E E E E');
            r.refuse = (d) => d.targetRegion === 'B';
            await r.press('E E');
            r.refuse = null;
            await r.press('N S E');
        });
        expect(nes).toEqual(js);
        expect(list(nes)).toBe('E6 E2? N S E');
    });
    it('a refused line in a level, then over it', async () => {
        const [js, nes] = await bothViews(cross, LEVEL, async (r) => {
            await r.press('S S E E E');
            r.refuse = (d) => d.targetRegion === 'B';
            await r.press('E E');
            r.refuse = null;
            await r.press('E S S S W W');
        });
        expect(nes).toEqual(js);
        expect(list(nes)).toContain('cross E! cross E! cross E');
    });
    /** A walk to `cell` of the panel's own, until it stands or is refused; then the player goes on. */
    const walk = async (r, x, y) => {
        const v = r.p._visualizer;
        v.walkToTile({ x, y });
        v.play();
        await r.run(6000);
        v.stop();
        await r.run(300);
    };
    it.each([
        ['at the line of a level', cross, LEVEL, 'S S', [5, 3], 'B', 'E S S S W W E S S S W W', 'S2 E3 cross E'],
        ['at an exit behind the line, which is crossed', opensAcross, LEVEL, 'S S S E E', [5, 4], 'Out', 'E', 'S3 E4'],
        ['at an exit', plain, ROOM, 'E E', [8, 2], 'B', 'N S E E', 'E6 N S E'],
    ])('a walk refused %s: the step is in neither list, and the recording plays in both views', async (_what, rules, path, before, [x, y], shut, after, starts) => {
        const ends = [], stood = [];
        const [js, nes] = await bothViews(rules, path, async (r) => {
            await r.press(before);
            r.refuse = (d) => d.targetRegion === shut;
            await walk(r, x, y);
            stood.push(r.where());
            r.refuse = null;
            for (const k of after.split(' ')) if (r.gs.getCurrentRegion() !== path.at(-1)[1]) await r.press(k);
            expect(r.rec('A')).not.toBeNull();
            for (const view of r.view === 'js' ? ['nes', 'js'] : ['js', 'nes']) { r.view = view; ends.push([await r.again(), r.p.message.startsWith('Replay')]); }
        });
        expect(stood[1]).toBe(stood[0]);
        expect(nes).toEqual(js);
        expect(list(nes)).toContain(starts);
        expect(list(nes)).not.toMatch(/[!?]/);
        expect(ends).toEqual(Array(4).fill([path.at(-1)[1], false]));
    });
    /** The gate says yes and the app does not make the next move to `target`: nothing in the app does that today. */
    const swallow = (r, target) => {
        const { dispatcher } = r.p.apis, { publish } = dispatcher;
        dispatcher.publish = (e, d, ...more) => {
            if (e !== 'user:regionMove' || d.targetRegion !== target) { publish(e, d, ...more); return; }
            dispatcher.publish = publish;
        };
    };
    it('a line the app does not follow: the ROM takes the step back, and the list has it as refused', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E');
        swallow(r, 'B');
        await r.press('E');
        expect([r.where(), list({ actions: r.rom() })]).toEqual(['A 4,3', 'S S E E E cross E!']);
        await r.press('E S S S W W');
        expect([r.gs.getCurrentRegion(), await r.again(), r.p.message.startsWith('Replay')]).toEqual(['Out', 'Out', false]);
    });
    it('an exit the app does not follow: the visit is over in both views, and nobody is told', async () => {
        const out = [];
        for (const view of ['js', 'nes']) {
            const r = await begin(plain, ROOM, { view });
            await r.press('E E E E E E');
            swallow(r, 'B');
            await r.press('E');
            out.push([r.gs.getCurrentRegion(), r.p._visitRecording, r.why(), r.ls.handPlay(), r.rec('A')]);
            r.close();
            _testOnly_clearAll();
        }
        expect(out[1]).toEqual(out[0]);
        expect(out[0].slice(0, 2)).toEqual(['A', null]);
    });
    it('to a region that is no maze', async () => {
        const [js, nes] = await bothViews(plain, ROOM, async (r) => {
            const load = r.p.applyLoadedRegion.bind(r.p);
            r.p.applyLoadedRegion = (payload) => { if (payload.region_id !== 'B') load(payload); };
            await r.press(LONG);
        });
        expect(nes).toEqual(js);
    });
});

describe('each input is told once', () => {
    /** The mirror's count, and every look at it. */
    const inputs = (s) => s.reader().turns();
    const DIRS = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
    /** Frames by hand: what the recorder is told, what is paid, and the inputs the ROM read while the app had moved the player on. */
    function counted(r) {
        const s = r.session(), v = r.p._nesView, n = { told: [], paid: 0, dropped: 0 }, note = v.recorder.noteInput, pay = v.payStep;
        v.recorder.noteInput = (e) => { n.told.push(e); note(e); };
        v.payStep = (step) => { n.paid += 1; return pay(step); };
        v.stop();
        const from = inputs(s);
        n.frame = (buttons) => {
            const [had, away] = [inputs(s), s.following()];
            s.setButtons(buttons);
            s.frame();
            if (away && s.following()) n.dropped += ((inputs(s) - had + 0x8000) & 0xFFFF) - 0x8000; // back again: a look into the ROM's writing
        };
        n.check = () => {
            expect(n.told.some((e) => e.unknown)).toBe(false);
            expect(n.told.length + n.dropped).toBe((inputs(s) - from) & 0xFFFF);
            expect(n.paid).toBe(n.told.filter((e) => !e.refused).length);
            expect(r.errors).toEqual([]);
        };
        return n;
    }
    it.each([['rooms', plain], ['a level', cross], ['a level with gadgets', withMana(sharedGadgetRules())]])('another key on every frame, and the app moves the player now and then: %s', async (_what, rules) => {
        const start = Object.keys(rules.preset_sidecars['1'])[0];
        const r = await makeRig(rules, { view: 'nes', start });
        await r.enter(start);
        const n = counted(r);
        let seed = 5;
        for (let i = 0; i < 4000; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            if (i % 397 === 396) r.p.apis.dispatcher.publish('user:regionMove', { sourceRegion: r.gs.getCurrentRegion(), targetRegion: start, exitName: null, fromReset: true });
            n.frame(i % 7 === 6 ? ['A'] : [DIRS[(seed >>> 9) % 4]]);
        }
        for (let i = 0; i < 60; i++) n.frame([]);
        expect(n.told.length).toBeGreaterThan(500);
        n.check();
    });
    /** A new loop from the middle of A; the key goes down `wait` frames after it. `late`: the app sees the ROM's ack a frame late. */
    async function keyInANewLoop(wait, { late = false } = {}) {
        const r = await begin(plain, ROOM);
        await r.press('E');
        const s = r.session(), n = counted(r), { emu } = s, readMem = emu.readMem.bind(emu), before = inputs(s);
        if (late) {
            const old = s.host.cmdSeq;
            emu.readMem = (space, off) => {
                const ack = space === s.header.mailbox_space && off === s.header.mailbox_offset + MB.cmd_ack;
                return ack && s.host.cmdSeq !== old && inputs(s) === before ? old : readMem(space, off);
            };
        }
        r.ls.restartFromStart({ autoStart: true });
        expect(s.following()).toBe(true);
        for (let i = 0; i < wait; i++) n.frame([]);
        for (let i = 0; i < 60; i++) n.frame(['RIGHT']);
        n.check();
        const told = n.told.length;
        expect([s.place().x, list({ actions: r.rom() })]).toEqual([1 + told, told ? 'E' : '']);
        r.close();
        return [told, n.dropped];
    }
    it('a key at any time around the start of a new loop: in the new visit, before it, or not read at all', async () => {
        const seen = [];
        for (let wait = 0; wait < 14; wait++) seen.push((await keyInANewLoop(wait)).join());
        // before the ROM hears of the new loop; while it draws the room (the ROM reads no pad, and a key held on is no new one); after
        expect([...new Set(seen)]).toEqual(['0,1', '0,0', '1,0']);
    });
    it('a key read in the turn that begins the visit: its step is the visit\'s first', async () => {
        expect(await keyInANewLoop(13, { late: true })).toEqual([1, 0]);
    });
    /** To the cell before the exit, with the frames in the row's hand. */
    async function atTheDoor(rules = plain, keys = 'E E E E E', path = ROOM) {
        const r = await begin(rules, path);
        await r.press(keys);
        r.nes().stop();
        return r;
    }
    it('two steps in quick succession, the second onto an exit: both are in it, that one last', async () => {
        const r = await atTheDoor(plain, 'E E E E E');
        for (const b of [['UP'], ['RIGHT'], ['DOWN'], ['RIGHT']]) { r.session().setButtons(b); r.session().frame(); }
        for (let i = 0; i < 60; i++) r.session().frame();
        expect([r.gs.getCurrentRegion(), list(r.rec('A'))]).toEqual(['B', 'E5 N E S E']);
    });
    it('an exit raised a frame before the ROM shows its step: that step is in the visit it ends', async () => {
        const r = await atTheDoor(plain, 'E E E E E E');
        const s = r.session(), { emu } = s, m = r.nes().release.layout.debug_mirror, readMem = emu.readMem.bind(emu);
        let late = 0;
        const { host } = s, poll = host.poll.bind(host);
        host.poll = () => { poll(); if (host.pendingExit && late === 0) late = s.frames; };
        // the frame that raises it is cut short: the mirror is being written
        emu.readMem = (space, off) => {
            const event = readMem(s.header.mailbox_space, s.header.mailbox_offset + MB.event_seq) !== readMem(s.header.mailbox_space, s.header.mailbox_offset + MB.event_ack);
            const hidden = space === m.space && off === Number(m.offset) + Number(m.fields.seq) && (event || late === s.frames);
            return hidden ? readMem(space, off) | 1 : readMem(space, off);
        };
        s.setButtons(['RIGHT']);
        for (let i = 0; i < 60; i++) { s.frame(); s.setButtons([]); }
        expect(late).toBeGreaterThan(0);
        expect([r.gs.getCurrentRegion(), list(r.rec('A')), r.rom()]).toEqual(['B', 'E7', []]);
    });
    it.each([
        ['an exit with a check on it', onExit, 'E E E E E E', ROOM, { sourceRegion: 'A', targetRegion: 'C' }, 'RIGHT'],
        ['a line with a check behind it', cross, 'S S E E E', LEVEL, { sourceRegion: 'A', targetRegion: 'Out' }, 'RIGHT'],
    ])('%s answered while the app has moved the player on: in neither visit, no mana, no check', async (_what, rules, keys, path, away, button) => {
        const r = await atTheDoor(rules, keys, path);
        const s = r.session(), ended = r.p._visitRecording, had = ended.rom.length;
        await r.run(50);
        s.setButtons([button]);
        r.gs.setLoopModeActive(false); // the queue would refuse the move
        r.go(away);
        r.log.length = 0;
        const from = inputs(s), answered = s.exitsAnswered.length;
        for (let i = 0; i < 60; i++) { s.frame(); s.setButtons([]); }
        await r.run(50);
        expect(inputs(s) - from).toBe(1); // the ROM did make it
        expect(s.exitsAnswered.slice(answered).map((e) => [e.answer, e.why])).toEqual([['STAY', 'moved on']]);
        expect([ended.rom.length, r.p._visitRecording !== ended, r.rom(), r.log]).toEqual([had, true, [], []]);
        expect(r.where().split(' ')[0]).toBe(away.targetRegion);
    });
});

describe('Reset under NES ROM', () => {
    it('where the visit began: recorded from there, and it plays the same', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N E E');
        const told = [];
        r.ls.eventBus.subscribe('loops:canRecordChanged', (d) => told.push(d));
        r.nes().reset();
        await r.run(600);
        expect([r.where(), r.why(), told]).toEqual(['A 1,2', null, [{ region: 'A', startedOver: true }]]);
        await r.press(LONG);
        const rec = r.rec('A');
        expect([list(rec), rec.itemsPickedUp, r.ls.getBlockMode('A', 1)]).toEqual(['E7', [], 'playback']);
    });
    it('the same recording as after Reset Player in the JS view', async () => {
        const [js, nes] = await bothViews(cross, LEVEL, async (r) => {
            await r.press('S S E E E E W W');
            if (r.p._nesView) r.p._nesView.reset(); else r.p._onResetPlayerClick();
            await r.run(600);
            await r.press('S S E E E E S S S W W');
        });
        expect(nes).toEqual(js);
    });
    it('in another part of a level: nothing is kept', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E E');
        r.nes().reset();
        await r.run(600);
        expect([r.where().split(' ')[0], r.why()]).toEqual(['B', RESET]);
    });
    it('a console that restarts itself for a lost check is no Reset', async () => {
        const r = await makeRig(withMana(cross), { view: 'nes' });
        await r.enter('A');
        r.setMana(7 * 5 + 5);
        const told = [], { recorder } = r.p._nesView, was = recorder.startedOver;
        recorder.startedOver = () => { told.push('Reset'); was(); };
        for (const k of seq('S S E E E E')) await r.key(k);
        await r.run(2500);
        expect([r.session().resets, told]).toEqual([1, []]);
        r.p._nesView.reset();
        expect(told).toEqual(['Reset']);
    });
});

describe('Load state', () => {
    it('after a step: nothing is kept, until Reset puts the player back', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N');
        r.nes().saveState();
        await r.press('E');
        r.nes().loadState();
        await r.run(300);
        expect([r.where(), r.why(), r.ls.handPlay(), r.errors]).toEqual(['A 1,1', LOADED, 'unrecorded', []]);
        r.nes().reset();
        await r.run(600);
        expect([r.where(), r.why(), r.ls.handPlay()]).toEqual(['A 1,2', null, 'record']);
        await r.press(LONG);
        expect(list(r.rec('A'))).toBe('E7');
    });
    it('of the visit\'s start, before its first step: recorded', async () => {
        const r = await begin(plain, ROOM);
        r.nes().saveState();
        r.nes().loadState();
        await r.run(300);
        expect(r.why()).toBeNull();
        await r.press(LONG);
        expect(list(r.rec('A'))).toBe('E7');
    });
    it('of an earlier visit to the room, before the first step of this one: the player stands elsewhere, and nothing is kept', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N E');
        r.nes().saveState();
        r.ls.restartFromStart({ autoStart: true });
        await r.run(2000);
        expect([r.where(), r.why()]).toEqual(['A 1,2', null]);
        r.nes().loadState();
        await r.run(300);
        expect([r.where(), r.why()]).toEqual(['A 2,1', LOADED]);
    });
    it('of the start of an earlier visit, before the first step of this one: recorded, though the ROM counts its inputs from there', async () => {
        const r = await begin(plain, ROOM);
        r.nes().saveState();
        await r.press('N E E');
        r.ls.restartFromStart({ autoStart: true });
        await r.run(2000);
        r.nes().loadState();
        await r.run(300);
        expect([r.where(), r.why()]).toEqual(['A 1,2', null]);
        await r.press(LONG);
        expect([list(r.rec('A')), r.errors]).toEqual(['E7', []]);
    });
    it('refused, as the state is of another room: changes nothing', async () => {
        const r = await begin(plain, [['A', 'B'], ['B', 'D']]);
        r.nes().saveState();
        await r.press(LONG);
        await r.run(600);
        await r.press('E');
        r.nes().loadState();
        await r.run(300);
        expect([r.nes().message, r.why()]).toEqual(['Not loaded: in loop mode you stay in the loop\'s room, and this state was saved in A.', null]);
        await r.press('E E E E E E');
        expect([r.gs.getCurrentRegion(), list(r.rec('B'))]).toEqual(['D', 'E7']);
    });
});

describe('Build ROM, pressed in the middle of a visit', () => {
    it('in a room: recorded from where it puts the player', async () => {
        const r = await begin(plain, ROOM);
        await r.press('N E');
        await r.nes().buildRom();
        await r.run(900);
        expect([r.where(), r.why()]).toEqual(['A 1,2', null]);
        await r.press(LONG);
        expect(list(r.rec('A'))).toBe('E7');
    });
    it('in another part of a level: nothing is kept', async () => {
        const r = await begin(cross, LEVEL);
        await r.press('S S E E E E');
        await r.nes().buildRom();
        await r.run(900);
        expect([r.where().split(' ')[0], r.why()]).toEqual(['B', BUILD]);
    });
});
