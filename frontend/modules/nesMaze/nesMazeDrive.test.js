/**
 * nes-maze-rom S21: an automatic walk plays the ROM (nesMazeDrive.js), on the real session and the real ROM. The app is a
 * fake that says yes and gives each location its item. What the ROM did is held against the maze engine's own `step`, made
 * from the state read before the press.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { facingAfterBump, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, step, useInput, worldInputs } from '../mazeRoom/mazeRoomEngine.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { blockFixtureRules } from '../nesRom/blockWorld.testkit.js';
import { strikeFixtureRules } from '../nesRom/itemActionWorld.testkit.js';
import { pullFixtureRules } from '../nesRom/pullWorld.testkit.js';
import { EXIT_NAMES, WAYS, refusedExitRules } from '../nesRom/refusedExit.testkit.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { bigRoom, pictureRules, rng } from '../nesRom/scroll.testkit.js';
import { FIELDS, READY_FRAMES } from './nesMazeDrive.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
const rel = loadEngineRelease(), L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const build = (rules) => buildRomImage({ engine: rel.engine, layout: L, rules, art: nesArtSourcesSync(rules) });
const PLAIN = WAYS.find((w) => !w.crosses), CROSSING = WAYS.find((w) => w.crosses);
const DIR = [INPUT_N, INPUT_E, INPUT_S, INPUT_W];
const SCROLL = pictureRules(bigRoom(30, 9), 'drive');

/** The session in play and driven. `w.log`: what the app heard. `w.go(input)`: a press, to its answer. */
function driven(rules, { inventory = {}, says = () => true, layout = L, boot = true } = {}) {
    const rom = build(rules), itemOf = new Map(Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l.item?.name])));
    const w = { rom, log: [], region: null, snap: { inventory: { ...inventory }, checkedLocations: [] }, news: false, onMove: () => {} };
    const got = (name) => { w.log.push(name); w.snap.checkedLocations.push(name); const i = itemOf.get(name) ?? name; w.snap.inventory[i] = (w.snap.inventory[i] ?? 0) + 1; w.news = true; };
    const s = w.s = createNesMazeSession({ rom: rom.bytes, built: rom, layout, app: {
        checkLocation: ({ locationName }) => got(locationName), collectEvent: got, remember: () => true, remembered: () => false, mayMove: says,
        moveRegion: (m) => { w.log.push(`move ${m.sourceRegion}>${m.targetRegion}`); w.onMove(m); return m.targetRegion; } } });
    s.applySnapshot(w.snap);
    w.dbg = (k) => s.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + num(L.debug_mirror.fields[k]));
    w.dbg16 = (k) => w.dbg(k) | (s.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + num(L.debug_mirror.fields[k]) + 1) << 8);
    w.frames = (n) => { for (let i = 0; i < n; i++) { s.frame(); if (w.news) { w.news = false; s.applySnapshot(w.snap); } } };
    w.until = (fn, max = 400) => { for (let i = 0; i < max; i++) { if (fn()) return i; w.frames(1); } throw new Error('never'); };
    w.d = s.startDrive();
    w.go = (input) => { let a = null; w.d.press(input, (x) => { a = x; }); w.until(() => a !== null); if (w.news) w.frames(1); w.until(() => ['', 'menu'].includes(w.d.notReady())); return a; };
    w.world = () => rom.packed.input.rooms.get(rom.packed.input.carrier?.get(s.region()) ?? s.region());
    if (boot && layout === L) w.until(() => w.d.notReady() === '');
    w.log.length = 0;
    return w;
}
/** The fields of a state a walk is planned from. */
const plain = (st) => ({ pos: st.player_pos, facing: st.facing, blocks: st.blocks, kinds: st.blockKinds, latched: st.latched, broken: st.broken, pullArmed: st.pullArmed });

describe('the room read from the ROM, and one input pressed', () => {
    const fixtures = { ...blockFixtureRules(), ...strikeFixtureRules(), ...pullFixtureRules(), scroll: SCROLL };
    for (const [name, rules] of Object.entries(fixtures)) {
        it(`${name}: every answer and every state after it are the maze engine's`, () => {
            const w = driven(rules), R = rng(5), seen = new Set();
            for (let i = 0; i < 120; i++) {
                const { state, inventory } = w.d.readRoom(), inputs = worldInputs(w.world());
                const input = inputs[Math.floor(R() * inputs.length)];
                const want = step(w.world(), state, input, inventory), a = w.go(input), now = w.d.readRoom();
                expect([i, input, a.how]).toEqual([i, input, want ? 'taken' : 'refused']);
                expect(plain(now.state), `${i} ${input}`).toEqual(plain(want ?? facingAfterBump(state, input) ?? state));
                seen.add(a.how);
            }
            expect([...seen].sort()).toEqual(['refused', 'taken']);
        });
    }
});

describe('no press while the ROM draws or moves the room', () => {
    it('a scroll: not ready until it is over, and a press then is made once', () => {
        const w = driven(SCROLL);
        let scrolls = 0;
        for (let i = 0; i < 25; i++) {
            const at = w.d.readRoom().state.player_pos;
            let answer = null;
            w.d.press(INPUT_E, (a) => { answer = a; });
            const moved = w.until(() => w.s.place().x !== at.x || answer);
            void moved;
            if (!answer && w.dbg('push_hold')) { scrolls += 1; expect(w.d.notReady()).not.toBe(''); expect(w.d.readRoom()).toBeNull(); }
            w.until(() => answer);
            expect(w.dbg('push_hold')).toBe(0);
        }
        expect(scrolls).toBeGreaterThan(0);
    });

    it('an ARRIVE: the mailbox says PLAYING before the room is drawn; that is not ready, and a press then would be dropped', () => {
        const drawn = driven(SCROLL, { boot: false }), hand = driven(SCROLL, { boot: false });
        const playing = (w) => w.s.romState() === ROM_STATE.PLAYING;
        hand.s.endDrive();
        for (const w of [drawn, hand]) w.until(() => playing(w));
        hand.s.setButtons(['RIGHT']); // the control: the player's own press on that frame
        hand.frames(1);
        hand.s.setButtons([]);
        hand.frames(40);
        expect(hand.dbg16('inputs')).toBe(0);
        expect(() => drawn.d.press(INPUT_E, () => {})).toThrow(/not ready/);
        expect(drawn.d.readRoom()).toBeNull();
        expect(drawn.until(() => drawn.d.notReady() === '')).toBeGreaterThan(0);
        expect(drawn.go(INPUT_E).how).toBe('taken'); // on the first ready frame
        expect(drawn.dbg16('inputs')).toBe(1);
    });

    it('a follow: from the frame the app tells it, nothing is read and nothing is pressed', () => {
        const w = driven(refusedExitRules(PLAIN));
        w.s.follow({ region: 'Out', x: 1, y: 1 }); // told, and the ROM still stands in A
        expect([w.s.region(), w.d.notReady(), w.d.readRoom()]).toEqual(['A', 'following the player', null]);
        expect(() => w.d.press(INPUT_E, () => {})).toThrow(/following/);
        w.until(() => w.d.notReady() === '');
        expect(w.d.readRoom().region).toBe('Out');
    });
});

describe('what a press is told', () => {
    it('an exit: its checks and its move once, and the answer with it', () => {
        const w = driven(refusedExitRules(PLAIN));
        let a = null;
        for (const i of [...PLAIN.walk, PLAIN.step]) a = w.go(DIR[i]);
        expect(a.how).toBe('taken');
        expect(a.answers.map((x) => x.answer)).toEqual(['ARRIVE']);
        expect(w.log.filter((x) => x.endsWith('>Out')).length).toBe(1);
        expect(w.log.filter((x) => EXIT_NAMES.includes(x)).sort()).toEqual([...EXIT_NAMES].sort());
        expect(w.d.readRoom().region).toBe('Out');
    });

    it('an exit the app refuses: the step is taken back, nothing is sent', () => {
        const w = driven(refusedExitRules(PLAIN), { says: () => false });
        for (const i of PLAIN.walk) w.go(DIR[i]);
        const before = w.d.readRoom(), told = w.log.length, a = w.go(DIR[PLAIN.step]);
        expect(a.answers.map((x) => x.answer)).toEqual(['STAY']);
        expect(plain(w.d.readRoom().state)).toEqual(plain(before.state));
        expect(w.log.length).toBe(told);
    });

    it('a crossing: told once, and the room read after it is the other region\'s', () => {
        const w = driven(refusedExitRules(CROSSING), { says: () => false });
        for (const i of [...CROSSING.walk, CROSSING.step]) w.go(DIR[i]);
        expect(w.log.filter((x) => x.startsWith('move'))).toEqual(['move A>B']);
        expect(w.d.readRoom().region).toBe(w.s.region());
    });

    it('a loop reset inside the telling of a move: the answer is void, and the next room is the one the app went to', () => {
        const w = driven(refusedExitRules(PLAIN));
        w.onMove = (m) => { if (m.targetRegion !== 'Out') return; w.s.follow({ region: m.targetRegion, x: 1, y: 1 }); w.s.follow({ region: 'A', x: 1, y: 1 }); };
        for (const i of PLAIN.walk) w.go(DIR[i]);
        expect(w.go(DIR[PLAIN.step]).how).toBe('void');
        expect(w.d.readRoom().region).toBe('A');
    });

    for (const what of ['Reset', 'Load state']) {
        it(`${what} in the middle of a press, at each of its frames: void, once, and the next press is made`, () => {
            const w = driven(SCROLL), saved = w.s.saveState();
            for (let n = 0; n < 4; n++) {
                const answers = [];
                w.d.press(INPUT_E, (a) => answers.push(a.how));
                w.frames(n);
                if (answers.length === 0) {
                    if (what === 'Reset') w.s.reset(); else w.s.loadState(saved);
                    const early = [...answers]; // Reset lets the ROM finish an answer first
                    w.until(() => answers.length > 0);
                    expect(answers.slice(early.length).every((x) => x === 'void')).toBe(true);
                }
                w.until(() => w.d.notReady() === '');
                expect(answers.length).toBe(1);
                const { state, inventory } = w.d.readRoom();
                expect(w.go(INPUT_E).how).toBe('taken');
                expect(plain(w.d.readRoom().state)).toEqual(plain(step(w.world(), state, INPUT_E, inventory)));
            }
        });
    }
});

describe('Load state', () => {
    it('a state saved while a walk\'s button was down: the next press of that button is made', () => {
        const w = driven(SCROLL), hows = [];
        w.d.press(INPUT_E, (a) => hows.push(a.how));
        w.frames(1);
        const saved = w.s.saveState();
        expect(saved.held).toEqual(['RIGHT']);
        w.until(() => hows.length === 1);
        w.until(() => w.d.notReady() === '');
        w.s.loadState(saved);
        w.until(() => w.d.notReady() === '');
        w.frames(20);
        expect(w.go(INPUT_E).how).toBe('taken');
    });
});

describe('the pause menu and the player\'s pad', () => {
    const open = (w) => { w.s.setButtons(['START']); w.until(() => w.dbg('menu_open') === 1); w.s.setButtons([]); w.until(() => w.d.notReady() === 'menu'); };

    it('a key held when the walk starts: the walk\'s first press of the same button is made', () => {
        const w = driven(SCROLL);
        w.s.endDrive();
        w.s.setButtons(['RIGHT']);
        w.frames(20);
        const { x } = w.s.place();
        w.d = w.s.startDrive();
        expect(w.go(INPUT_E).how).toBe('taken');
        expect(w.s.place().x).toBe(x + 1);
    });

    it('an open menu: the room is read as it is, and the next press closes it and is made', () => {
        const w = driven(SCROLL), before = w.d.readRoom();
        open(w);
        expect(plain(w.d.readRoom().state)).toEqual(plain(before.state));
        expect(w.go(INPUT_E).how).toBe('taken');
        expect([w.dbg('menu_open'), w.d.readRoom().state.player_pos.x]).toEqual([0, before.state.player_pos.x + 1]);
    });

    it('Start held on through a walk\'s press opens the menu once', () => {
        const w = driven(SCROLL);
        w.s.setButtons(['START']);
        w.until(() => w.dbg('menu_open') === 1);
        expect(w.go(INPUT_E).how).toBe('taken');
        w.frames(30);
        expect(w.dbg('menu_open')).toBe(0);
    });

    it('d-pad, A, B and Select do nothing while a walk drives, and are parked when it ends until they are let go', () => {
        const w = driven(SCROLL), n = w.dbg16('inputs'), at = w.s.place();
        for (const b of ['UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'B', 'SELECT']) { w.s.setButtons([b]); w.frames(10); w.s.setButtons([]); w.frames(5); }
        w.s.setButtons(['RIGHT']);
        w.frames(10);
        w.s.endDrive();
        w.frames(30);
        expect([w.dbg16('inputs'), w.s.place()]).toEqual([n, at]);
        w.s.setButtons(['RIGHT', 'B']); // still held, and another key comes
        w.frames(20);
        expect(w.s.place()).toEqual(at);
        w.s.setButtons([]);
        w.frames(2);
        w.s.setButtons(['RIGHT']);
        w.frames(20);
        expect(w.s.place().x).toBe(at.x + 1);
    });

    it('the wait of a room with item actions: Select until it is marked, and one input', () => {
        const w = driven(strikeFixtureRules().rock_corridor), n = w.dbg16('inputs');
        expect(w.go(INPUT_WAIT).how).toBe('taken');
        expect(w.dbg16('inputs')).toBe(n + 1);
        const [name, { item }] = Object.entries(w.world().actionLib)[0];
        expect(w.go(useInput(name)).how).toBe('refused'); // not held: Select never marks it, and nothing is pressed
        expect(w.dbg16('inputs')).toBe(n + 1);
        w.snap.inventory[item] = 1;
        w.s.applySnapshot(w.snap);
        w.until(() => w.d.notReady() === '');
        const { state, inventory } = w.d.readRoom(), want = step(w.world(), state, useInput(name), inventory);
        expect(w.go(useInput(name)).how).toBe(want ? 'taken' : 'refused');
        expect(w.dbg16('inputs')).toBe(n + 2);
    });
});

describe('waiting for the ROM, and an Instant', () => {
    it('whenReady answers at once, or at the first ready frame, once', () => {
        const w = driven(refusedExitRules(PLAIN)), told = [];
        w.d.whenReady((why) => told.push(why));
        expect(told).toEqual(['']);
        w.s.follow({ region: 'Out', x: 1, y: 1 });
        w.d.whenReady((why) => told.push([why, w.s.region()]));
        expect(told.length).toBe(1);
        w.frames(60);
        expect(told.slice(1)).toEqual([['', 'Out']]);
    });

    it('a ROM that is never ready is said, not waited for without end', () => {
        const w = driven(SCROLL), told = [];
        const { acked } = w.s.host;
        w.s.host.acked = () => false;
        w.d.whenReady((why) => told.push(why));
        w.frames(READY_FRAMES + 1);
        expect(told).toEqual(['an answer is out']);
        w.s.host.acked = acked;
    });

    it('the committed engine release has every field the drive reads', () => {
        expect(FIELDS.filter((f) => L.debug_mirror.fields[f] === undefined)).toEqual([]);
    });

    it('a release whose mirror lacks a field: said at once', () => {
        const fields = { ...L.debug_mirror.fields };
        delete fields.held_press;
        const w = driven(SCROLL, { layout: { ...L, debug_mirror: { ...L.debug_mirror, fields } } }), told = [];
        w.d.whenReady((why) => told.push(why));
        expect(told).toEqual(['no held_press in the mirror']);
        expect(w.d.readRoom()).toBeNull();
    });

    it('run: the press and all that follows it, inside the call', () => {
        const w = driven(refusedExitRules(PLAIN)), hows = [];
        for (const i of [...PLAIN.walk, PLAIN.step]) {
            w.d.press(DIR[i], (a) => hows.push(a.how));
            expect(w.d.run()).toBe(true);
            if (w.news) { w.frames(1); w.d.run(); }
        }
        expect([new Set(hows), w.d.readRoom().region]).toEqual([new Set(['taken']), 'Out']);
    });
});
