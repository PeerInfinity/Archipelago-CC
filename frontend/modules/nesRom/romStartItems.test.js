/**
 * nes-maze-rom S22 (engine 0.16.0; ⚖ the maintainer 2026-12-23 "B: build it with question 1"): the world's STARTING ITEMS in the
 * file. The ROM gives them only when no host answers, at power-on and after Reset, once each; a host sends them itself, so
 * nothing comes twice. On the ROM in jsnes, with the real session and state manager for the hosted half.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { createNesEmulator, loadJsnes } from '../nesEmulator/nesEmulator.js';
import { createNesMazeSession } from '../nesMaze/nesMazeSession.js';
import { MB, ROM_STATE } from './apnesHost.js';
import { packWorld } from './packWorld.js';
import { has, realState, roomRules } from './reachedWorld.testkit.js';
import { buildRomImage } from './romImage.js';

await loadJsnes();
const rel = loadEngineRelease(), D = rel.layout.debug_mirror;

/** S -[Pass]-> T -[3 Coins]-> U (the goal). One Coin lies in T. */
function world(start, goal = 'Goal') {
    const rules = roomRules({
        S: { exits: [{ to: 'T', x: 0, y: 2, rule: has('Pass') }], items: [{ item: 'Key', x: 4, y: 1 }] },
        T: { exits: [{ to: 'U', x: 0, y: 2, rule: has('Coin', 3) }, { to: 'S', x: 7, y: 2, back: true }], items: [{ item: 'Coin', x: 4, y: 1 }] },
        U: { exits: [{ to: 'T', x: 7, y: 2, back: true }], items: [{ item: 'Goal', x: 4, y: 1 }] },
    }, { spare: ['Pass'], goal });
    rules.starting_items['1'] = start;
    return rules;
}
const build = (rules) => buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });

function reader(built, read) {
    const H = built.scan.header, dbg = (f, i = 0) => read(D.space, Number(D.offset) + Number(D.fields[f]) + i), mb = (o) => read(H.mailbox_space, H.mailbox_offset + o);
    return {
        items: () => Object.fromEntries(built.manifest.items.map((i) => [i.name, dbg('inventory', i.id)]).filter(([, n]) => n > 0)),
        state: () => mb(MB.rom_state), room: () => dbg('room'), goal: () => mb(MB.goal), nonce: () => mb(MB.boot_nonce),
        name: () => built.manifest.regions.find((r) => r.id === dbg('room'))?.name ?? null,
    };
}

/** The file alone, up to its first room. `from`: another machine whose two memories it keeps (the Reset button). */
function alone(built, from = null) {
    const emu = createNesEmulator(built.bytes);
    if (from) for (const [space, size] of [[0, 0x800], [1, 0x2000]]) for (let i = 0; i < size; i++) emu.writeMem(space, i, from.emu.readMem(space, i));
    const r = reader(built, (s, o) => emu.readMem(s, o));
    let n = 0; // the boot wait alone is 60 frames; until it, a kept memory still says the old state
    for (; n < 200 && !(n > 40 && r.state() === ROM_STATE.VANILLA && r.room() !== 0); n++) emu.frame();
    for (let i = 0; i < 5; i++) emu.frame();
    const press = (b) => { emu.setButtons([b]); emu.frame(); emu.setButtons([]); for (let i = 0; i < 20; i++) emu.frame(); };
    return { ...r, emu, press, walk: (...bs) => bs.forEach(press) };
}

const START = ['Coin', 'Pass', 'Coin'], HELD = { Coin: 2, Pass: 1 };

describe('the file alone', () => {
    const built = build(world(START));

    it('none, one and many of them, the same item twice included, right after power-on', () => {
        for (const [start, held] of [[[], {}], [['Pass'], { Pass: 1 }], [START, HELD], [Array(40).fill('Coin'), { Coin: 40 }]]) {
            const m = alone(build(world(start)));
            expect(m.items(), String(start)).toEqual(held);
            expect([m.state(), m.name(), m.goal()]).toEqual([ROM_STATE.VANILLA, 'S', 0]);
        }
    });

    it('once each after Reset (both memories kept), after power off and on, and after its own save state', () => {
        const m = alone(built);
        const saved = m.emu.saveState(), nonce = m.nonce();
        m.walk('UP', 'UP');
        expect(m.items()).toEqual({ ...HELD, Key: 1 });
        const again = alone(built, m);
        expect(again.nonce()).not.toBe(nonce);
        expect(again.items()).toEqual(HELD);
        expect(alone(built).items()).toEqual(HELD);
        m.emu.loadState(saved);
        for (let i = 0; i < 90; i++) m.emu.frame();
        expect(m.items()).toEqual(HELD);
    });

    it('their doors are open: the whole world can be walked, and cannot without them', () => {
        const route = [...Array(4).fill('LEFT'), 'UP', 'LEFT'];
        const play = (start) => {
            const m = alone(build(world(start)));
            expect(m.name()).toBe('S');
            m.walk(...route);
            return m.name();
        };
        expect(play(START)).toBe('T');
        expect(play([])).toBe('S');
    });

    it('a goal item among them wins at once', () => {
        expect(alone(build(world(['Pass'], 'Pass'))).goal()).toBe(1);
        expect(alone(build(world([], 'Pass'))).goal()).toBe(0);
    });
});

describe('with the app', () => {
    it('each comes once, from the app: at the start, after Reset, after Load state, and after a resync', () => {
        const rules = world(START), built = build(rules), state = realState(rules);
        const s = createNesMazeSession({ rom: built.bytes, built, app: { checkLocation() {}, collectEvent() {}, mayMove: () => true, moveRegion: (m) => m.targetRegion }, layout: rel.layout });
        const r = reader(built, (sp, o) => s.emu.readMem(sp, o));
        const settle = () => { for (let i = 0; i < 400; i++) s.frame(); expect(r.state()).toBe(ROM_STATE.PLAYING); expect(s.itemsProcessed()).toBe(s.host.received.length); };
        const publish = (held) => { state.hold(held); s.applySnapshot(state.snapshot()); };
        publish(HELD);
        settle();
        expect(r.items()).toEqual(HELD);
        const saved = s.saveState();
        s.reset();
        settle();
        expect(r.items()).toEqual(HELD);
        publish({ ...HELD, Key: 1 });
        settle();
        s.loadState(saved);
        settle();
        expect(r.items()).toEqual({ ...HELD, Key: 1 });
        publish(HELD); // an item gone from the state: the session starts the ROM over
        settle();
        expect(r.items()).toEqual(HELD);
    });
});

describe('the data', () => {
    const pack = (rules, engineFeatures) => packWorld(rules, { art: nesArtSourcesSync(rules), engineFeatures });

    it('a world without starting items holds nothing new; the list is one id a held item', () => {
        const none = world([]), bare = structuredClone(none);
        delete bare.starting_items;
        const [a, b, c] = [pack(none), pack(bare), pack(world(START), rel.layout.features)];
        expect(a.bytes).toEqual(b.bytes);
        expect(a.bytes[0x33]).toBe(0);
        expect(c.bytes[0x33]).toBe(START.length);
        expect(c.bytes.length).toBe(a.bytes.length + START.length);
        expect(c.manifest.rom_id).not.toBe(a.manifest.rom_id);
    });

    it('an engine that does not list them is refused by name, never given a list it would ignore', () => {
        const older = rel.layout.features.filter((f) => f !== 'starting_items');
        expect(older.length).toBe(rel.layout.features.length - 1);
        expect(() => pack(world(START), older)).toThrow(/starting_items/);
        expect(() => pack(world([]), older)).not.toThrow();
    });
});
