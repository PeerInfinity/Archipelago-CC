/**
 * nes-maze-rom S23 (engine 0.17.0, data format 8; ⚖ the maintainer 2026-12-23 "A: the whole world"): the data in banks, an art
 * set per room, the owner maps' two forms, on worlds made in memory (bankWorld.testkit.js) and small enough for every run. The
 * whole Seedling world is in romWholeWorld.slow.test.js. ROM = packed model = maze after every press (nesMazeDiff's rig), and
 * the screen = the picture the data's own bytes give with the room's art set.
 */
import { describe, expect, it } from 'vitest';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { createNesMazeSession } from '../nesMaze/nesMazeSession.js';
import { ROM_STATE } from './apnesHost.js';
import { badMenuPixels, bankRules, EAST, nameOf, nextOf, ownerRules, PASS, ROOM_COUNT } from './bankWorld.testkit.js';
import { DATA_BANK_BYTES, NIBBLE_OWNERS } from './dataFormat.js';
import { packWorld, unpackWorld } from './packWorld.js';
import { buildRomImage } from './romImage.js';
import { WorldRefusal } from './worldRefusal.js';
import { rel, scrollRig } from './scroll.testkit.js';

const [E, W] = [1, 3];
const worldOf = (rules) => buildWorld({ engine: rel.engine, layout: rel.layout, rules });
const RING = worldOf(bankRules()), RING_T = unpackWorld(RING.built.packed.bytes);
/** The room of a region name, as the data has it. */
const roomOf = (name) => RING_T.rooms[RING.built.packed.ids.regions.get(name) - 1];
const LAST_BANK = Math.max(...RING_T.rooms.map((r) => r.bank));
const frames = (s, n) => { for (let i = 0; i < n; i++) s.rig.frame(); };
const clean = (s) => expect(s.rig.divergences).toEqual([]);
const right = (s, what) => { frames(s, 8); expect(s.atRest(), what).toEqual({ bad: 0, first: null }); };
/** Presses `d` until the room changes (at most the room's width; an exit answered STAY is pressed again). */
function through(s, d) {
    const from = s.rig.model.room;
    for (let i = 0; i < 60 && s.rig.model.room === from; i++) s.rig.press(d);
    expect(s.rig.model.room).not.toBe(from);
}

describe('rooms in several banks, in several art sets', () => {
    it('the ring needs more than two banks and more than two sets, and its way goes between them', () => {
        const kinds = (f) => new Set(RING_T.rooms.map(f)).size;
        expect(kinds((r) => r.bank)).toBeGreaterThan(2);
        expect(kinds((r) => r.artSet)).toBeGreaterThan(2);
        const steps = RING_T.rooms.map((_, i) => [roomOf(nameOf(i)), roomOf(nameOf(nextOf(i)))]);
        expect(steps.filter(([a, b]) => a.bank !== b.bank).length).toBeGreaterThan(2);
        expect(steps.some(([a, b]) => a.bank !== b.bank && a.artSet !== b.artSet)).toBe(true);
        expect(RING_T.rooms.some((r) => r.artSet !== RING_T.art.menuSet)).toBe(true);
    });

    for (const vanilla of [false, true]) {
        it(`all round it and some rooms back, ${vanilla ? 'alone' : 'exits answered ARRIVE, STAY, PARK in turn'}: every picture right`, () => {
            const s = scrollRig(null, { world: RING, rig: vanilla ? { vanilla } : { exits: 'cycle' } });
            right(s, 'start');
            const seen = new Set([s.rig.model.room]);
            for (let i = 0; i < ROOM_COUNT; i++) { through(s, E); seen.add(s.rig.model.room); right(s, `room ${s.rig.model.room}`); }
            expect(seen.size).toBe(ROOM_COUNT);
            s.rig.press(E); // off the exit it stands on
            for (let i = 0; i < 4; i++) { through(s, W); right(s, `back in room ${s.rig.model.room}`); }
            clean(s);
            if (!vanilla) expect(Math.min(s.rig.tally.stays, s.rig.tally.parks)).toBeGreaterThan(2);
        });
    }

    it('STAY and PARK in a room of a later bank: the screen after each', () => {
        const s = scrollRig(null, { world: worldOf(bankRules({ later: true })), rig: { exits: 'cycle' } });
        expect(s.room().bank).toBeGreaterThan(0);
        for (const first of [1, 2]) { // STAY, then PARK and ARRIVE
            s.rig.exitCycle = first;
            const at = s.rig.model.room;
            for (const d of first === 1 ? EAST : [E]) s.rig.press(d);
            if (first === 1) expect([s.rig.model.room, s.rig.tally.stays]).toEqual([at, 1]);
            else expect([s.rig.model.room === at, s.rig.tally.parks]).toEqual([false, 1]);
            right(s, `after ${first}`);
        }
        clean(s);
    });

    it('the menu over a room of every set, an item coming while it is open, and the room again', () => {
        const s = scrollRig(null, { world: RING, rig: { exits: 'vanilla-arrive' } }), sets = new Set();
        const names = RING.built.manifest.items.filter((it) => !it.event && it.id !== s.t.goalItem).map((it) => it.id);
        for (let i = 0; i < ROOM_COUNT; i++) {
            const set = s.room().artSet;
            if (!sets.has(set)) {
                sets.add(set);
                right(s, `set ${set} before`);
                s.rig.pad({ start: true });
                frames(s, 20);
                const before = badMenuPixels(s);
                expect({ set, bad: before.bad }).toEqual({ set, bad: 0 });
                if (names.length) {
                    s.rig.grant(names.shift());
                    frames(s, 20);
                    expect({ set, ...badMenuPixels(s) }).toEqual({ set, bad: 0, shown: before.shown + 1 });
                }
                s.rig.pad({ start: true });
                right(s, `set ${set} after`);
            }
            through(s, E);
        }
        expect(sets.size).toBeGreaterThan(2);
        clean(s);
    });

    it('one wrong byte in the shared tables of one bank alone is caught there', () => {
        const k = LAST_BANK, { bytes: d, sizes: { common } } = RING.built.packed;
        const gates = d[0x1E] | (d[0x1F] << 8);
        expect(gates).toBeLessThan(common);
        const rom = Uint8Array.from(RING.rom);
        rom[rel.layout.image.data_slot_file_offset + k * DATA_BANK_BYTES + gates + 1] ^= 1; // the item the doors ask for
        const rig = createRig({ ...RING, rom }, { maxDivergences: 1 });
        rig.boot();
        const pass = RING.built.packed.ids.items.get(PASS);
        rig.grant(pass);
        expect(rig.divergences).toEqual([]); // the start room's bank is whole
        const s = { rig };
        let caught = false;
        for (let i = 0; i < ROOM_COUNT && !caught; i++) {
            try { through(s, E); } catch { caught = true; }
            if (rig.divergences.length) { expect(RING_T.rooms[rig.model.room - 1].bank).toBe(k); caught = true; }
        }
        expect(caught).toBe(true);
    });
});

describe('starting over in a room of a later bank', () => {
    const START = [PASS, 'Item1', PASS];
    const later = worldOf(bankRules({ later: true, starting: START })), first = worldOf(bankRules({ starting: START }));
    const held = (s) => Object.fromEntries(s.world.built.manifest.items.map((i) => [i.name, s.dbg(s.DBF.inventory + i.id)]).filter(([, n]) => n));
    const HELD = { [PASS]: 2, Item1: 1 };

    it('alone: the starting items at power-on in such a room, and the picture with the doors open', () => {
        const s = scrollRig(null, { world: later, rig: { vanilla: true } });
        expect(s.room().bank).toBeGreaterThan(0);
        expect(held(s)).toEqual(HELD);
        right(s, 'start');
        clean(s);
    });

    it('alone: the Reset button there (the bank stays switched, both memories stay): the items once, the first room right', () => {
        const from = scrollRig(null, { world: first, rig: { vanilla: true } });
        while (from.room().bank === 0) through(from, E);
        frames(from, 8);
        const state = from.rig.emu.saveState(), vector = first.rom.length - 4, pc = first.rom[vector] | (first.rom[vector + 1] << 8);
        state.machine.cpu.REG_PC = pc;
        state.machine.cpu.F_INTERRUPT = 1;
        const s = scrollRig(null, { world: first, rig: { vanilla: true }, before: (rig) => {
            rig.emu.loadState(state);
            for (let i = 0; i < 20; i++) rig.emu.frame(); // until the boot has cleared the memories
        } });
        expect(s.rig.model.room).toBe(1);
        expect(held(s)).toEqual(HELD);
        right(s, 'after Reset');
        through(s, E);
        right(s, 'the next room');
        clean(s);
    });

    /** The real session with a small app: a check gives its item, a move is allowed; `s.frame` and the snapshots by hand. */
    function hosted(world) {
        const itemAt = new Map(Object.values(world.rules.regions['1']).flatMap((r) => r.locations.map((l) => [l.name, l.item.name])));
        const ap = { inventory: {}, checked: new Set(), region: null };
        for (const n of world.rules.starting_items['1']) ap.inventory[n] = (ap.inventory[n] ?? 0) + 1;
        const box = {};
        const s = createNesMazeSession({ rom: world.rom, built: world.built, layout: rel.layout, onFrame: (fb) => { box.fb = fb; }, app: {
            checkLocation: ({ locationName }) => { if (!ap.checked.has(locationName)) { ap.checked.add(locationName); const n = itemAt.get(locationName); ap.inventory[n] = (ap.inventory[n] ?? 0) + 1; } },
            moveRegion: (m) => { ap.region = m.targetRegion; return ap.region; }, collectEvent() {}, goal() {},
        } });
        const D = rel.layout.debug_mirror, dbg = (o) => s.emu.readMem(D.space, Number(D.offset) + Number(o));
        const tell = () => s.applySnapshot({ inventory: { ...ap.inventory }, checkedLocations: [...ap.checked] });
        const run = (n) => { for (let i = 0; i < n; i++) s.frame(); };
        const settle = () => { tell(); for (let i = 0; i < 240 && !(s.romState() === ROM_STATE.PLAYING && dbg(D.fields.rom_state) === ROM_STATE.PLAYING && s.itemsProcessed() === s.host.received.length); i++) s.frame(); run(8); };
        const items = () => Object.fromEntries(world.built.manifest.items.map((i) => [i.name, dbg(Number(D.fields.inventory) + i.id)]).filter(([, n]) => n));
        const walk = (key) => { const at = s.region(); for (let i = 0; i < 40 && s.region() === at; i++) { s.press(key); run(6); settle(); } expect(s.region()).not.toBe(at); };
        const bank = () => roomOf(s.region()).bank;
        return { ap, s, items, settle, walk, bank, run, tell };
    }

    it('with the app: Reset, Load state and an AP state that went back, each in a later bank: held = what AP says, and the walk goes on', () => {
        const h = hosted(first);
        h.settle();
        const early = JSON.parse(JSON.stringify(h.s.saveState()));
        expect(h.items()).toEqual(h.ap.inventory);
        while (h.bank() === 0) h.walk('right');
        h.walk('right');
        while (h.bank() === 0) h.walk('right');
        expect(h.items()).toEqual(h.ap.inventory);
        const there = h.s.region(), state = JSON.parse(JSON.stringify(h.s.saveState()));

        h.s.loadState(early); // a state of the first room, loaded while a later bank is shown
        h.settle();
        expect([h.bank(), h.items()]).toEqual([0, h.ap.inventory]);
        h.walk('right');
        h.s.loadState(state); // and back
        h.settle();
        expect([h.s.region(), h.items()]).toEqual([there, h.ap.inventory]);
        h.walk('right');
        while (h.bank() === 0) h.walk('right');

        h.s.reset();
        h.settle();
        expect([h.s.region(), h.items()]).toEqual(['R0', h.ap.inventory]);
        while (h.bank() === 0) h.walk('right');

        const back = h.ap.checked.values().next().value, n = Object.keys(h.ap.inventory).find((name) => name.startsWith('Item') && h.ap.inventory[name] > 0);
        h.ap.checked.delete(back);
        h.ap.inventory[n] -= 1;
        h.settle();
        expect(h.s.resyncs).toBe(1);
        expect(h.items()).toEqual(Object.fromEntries(Object.entries(h.ap.inventory).filter(([, v]) => v)));
        h.walk('right');
        expect(h.s.romState()).toBe(ROM_STATE.PLAYING);
    });
});

describe('a shared world\'s owner map', () => {
    // around the number of regions 4 bits can name, and the most the maze's alphabet has
    for (const n of [NIBBLE_OWNERS - 1, NIBBLE_OWNERS, NIBBLE_OWNERS + 1, 2 * NIBBLE_OWNERS + 3, 62]) {
        it(`${n} regions: over every cell and back, each crossing into the region the maze says`, () => {
            const world = worldOf(ownerRules(n)), t = unpackWorld(world.built.packed.bytes), { width, height } = t.rooms[0];
            for (const vanilla of [false, true]) {
                const rig = createRig(world, { vanilla });
                rig.boot();
                const seen = new Set([rig.model.room]);
                const go = (d) => { expect(rig.press(d)).not.toBeNull(); seen.add(rig.model.room); };
                for (let y = 1; y < height - 1; y++) {
                    for (let x = 2; x < width - 1; x++) go(y % 2 ? E : W);
                    if (y < height - 2) go(2);
                }
                for (let y = height - 2; y > 1; y--) go(0);
                expect(rig.divergences).toEqual([]);
                expect(seen.size).toBe(n);
            }
        });
    }
    it('the two forms take what they say: half a byte a cell up to the limit, a byte over it', () => {
        const size = (n) => worldOf(ownerRules(n)).built.packed.sizes.shared - 1 - 2 * n;
        const { width, height } = ownerRules(2).preset_sidecars['1'].A.playable_payload, cells = width * height;
        expect([size(NIBBLE_OWNERS), size(NIBBLE_OWNERS + 1)]).toEqual([Math.ceil(cells / 2), cells]);
    });
});

describe('a world one byte too large is refused, in the words a player reads', () => {
    const pack = (rules) => packWorld(rules, { engineFeatures: rel.layout.features, art: nesArtSourcesSync(rules) });
    const BIG = { width: 60, height: 58, run: 7 };
    /** The world with as many tests in its lock as fit by `free`, then starting items, a byte each, up to the last byte. */
    function filled(size, free) {
        const step = (free(size, { tests: 2 }) - free(size, { tests: 12 })) / 10;
        const tests = 2 + Math.floor((free(size, { tests: 2 }) - 40) / step);
        const left = free(size, { tests });
        expect(left).toBeGreaterThan(0);
        expect(left).toBeLessThan(255);
        return (over) => ownerRules(16, { ...size, tests, starting: Array(left + over).fill(PASS) });
    }

    it('a room, beside the shared tables', () => {
        const free = (size, o) => { const { sizes } = pack(ownerRules(16, { ...size, ...o })); return DATA_BANK_BYTES - sizes.common - (sizes.rooms + sizes.walls + sizes.overlays + sizes.shared); };
        const world = filled(BIG, free);
        expect(pack(world(0)).sizes.bank_bytes).toContain(DATA_BANK_BYTES);
        const refusal = (() => { try { pack(world(1)); } catch (e) { return e.message; } return null; })();
        const [, takes, most] = refusal.match(/^room A is too big for this world's NES ROM: its data takes (\d+) bytes, and a room can have at most (\d+) here$/);
        expect(takes - most).toBe(1);
    });

    it('the shared tables alone', () => {
        const free = (size, o) => { const { sizes: z } = pack(ownerRules(16, { ...size, ...o })); return DATA_BANK_BYTES - z.common - z.entrance_table - z.chr - z.region_table; };
        const world = filled({}, free);
        expect(pack(world(0)).sizes.banks).toBe(2);
        expect(() => pack(world(1))).toThrow(new WorldRefusal(`this world is too big for an NES ROM: the data all its rooms share takes ${DATA_BANK_BYTES + 1} bytes (at most ${DATA_BANK_BYTES})`));
    });

    it('all the banks together', () => {
        const rules = bankRules(), n = RING.built.packed.bytes.length, art = nesArtSourcesSync(rules);
        const build = (max) => buildRomImage({ engine: rel.engine, layout: { ...rel.layout, data_slot: { ...rel.layout.data_slot, max_size: max } }, rules, art });
        expect(() => build(n)).not.toThrow();
        expect(() => build(n - 1)).toThrow(new WorldRefusal(`this world is too big for an NES ROM: it takes ${n} bytes (at most ${n - 1})`));
    });
});
