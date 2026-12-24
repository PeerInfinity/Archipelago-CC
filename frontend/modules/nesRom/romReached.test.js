/**
 * "That room is in logic" on a lock, on the ROM itself: the real state manager, the real session and the ROM, one frame at a
 * time. The ROM's lock (its own gate bits) against the lock as the maze panel answers it, from the document's own rule.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { deserializeMazeWorld } from '../mazeRoom/mazeRoomEngine.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { createNesMazeSession } from '../nesMaze/nesMazeSession.js';
import { isObstacleCleared } from '../shared/procgen/library.js';
import { MB, ROM_STATE } from './apnesHost.js';
import { createEngine, engineArrive, engineInput } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { and, has, reached, realState, roomRules, seeded, twoWaysRules } from './reachedWorld.testkit.js';
import { namesRegion } from './reachedRegions.js';
import { buildRomImage } from './romImage.js';
import { compileRule } from './ruleBytecode.js';

await loadJsnes();
const rel = loadEngineRelease();
const mirror = rel.layout.debug_mirror;
const build = (rules) => buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });

/** The world up and in play. Every change of the state reaches the session as a snapshot, as in the app. */
function live(rules) {
    const built = build(rules), state = realState(rules), sidecars = rules.preset_sidecars['1'];
    const worlds = new Map(Object.entries(sidecars).map(([n, s]) => [n, deserializeMazeWorld(s.playable_payload)]));
    const held = {};
    let shown = state.snapshot(), s = null;
    const app = { checkLocation() {}, collectEvent() {}, mayMove: () => true, moveRegion: (m) => m.targetRegion };
    const at = (field, i = 0) => s.emu.readMem(mirror.space, Number(mirror.offset) + Number(mirror.fields[field]) + i);
    const settled = () => s.romState() === ROM_STATE.PLAYING && s.host.acked() && !s.host.pendingExit && s.itemsProcessed() === s.host.received.length
        && at('room') === s.emu.readMem(s.header.mailbox_space, s.header.mailbox_offset + MB.region_id);
    const w = {
        built, held, state, get s() { return s; }, at,
        open() { s = createNesMazeSession({ rom: built.bytes, built, app, layout: rel.layout }); s.applySnapshot(shown); },
        publish() { state.hold(held); shown = state.snapshot(); s.applySnapshot(shown); },
        settle() { for (let i = 0; i < 900; i++) { s.frame(); if (settled()) break; } for (let i = 0; i < 3; i++) s.frame(); expect(settled()).toBe(true); },
        go(region) { const { x, y } = worlds.get(region).entrance; s.follow({ region, x, y }); for (let i = 0; i < 300 && s.region() !== region; i++) s.frame(); w.settle(); expect(s.region()).toBe(region); },
        /** The locks of the room the ROM is in: `{ at, rom, app, names }`. */
        locks() {
            const room = s.region(), world = worlds.get(room), ids = built.packed.ids.gates, evaluateRule = state.evaluator(shown);
            return (built.packed.built.gatesByRoom.get(room) ?? []).map((g) => {
                const cell = `${g.x},${g.y}`, bit = ids.get(g.key) - 1, id = world.obstacles.get(cell);
                return {
                    at: cell, rom: ((at('gate_bits', bit >> 3) >> (bit & 7)) & 1) === 1, names: namesRegion(world.obstacleLib[id].clear_rule),
                    app: isObstacleCleared(id, new Map(Object.entries(shown.inventory)), world.obstacleLib, { evaluateRule }) === true,
                };
            });
        },
        /** The answer of T's lock that names room A. */
        back() { const { rom, app: js } = w.locks().find((l) => l.names); return { rom, js }; },
    };
    w.open();
    w.settle();
    return w;
}

describe('with the app: the ROM\'s lock is the maze panel\'s', () => {
    const w = live(twoWaysRules());
    it('opens while the player stands in the room, on the frame after the last item, and shuts when the item goes', () => {
        w.held.KeyA = 1;
        w.publish();
        w.go('T');
        expect(w.back()).toEqual({ rom: false, js: false }); // A's key is held; A is not in logic
        w.held.KeyB = 1;
        w.publish();
        let frames = 0;
        while (!w.back().rom && frames < 60) { w.s.frame(); frames += 1; }
        expect(w.back()).toEqual({ rom: true, js: true });
        expect(frames).toBeLessThanOrEqual(2);
        delete w.held.KeyB;
        w.publish();
        w.settle();
        w.go('T');
        expect(w.back()).toEqual({ rom: false, js: false });
    });
    it('Reset, Load state from before and after, a new console, leaving and coming back', () => {
        const saved = w.s.saveState();
        w.held.KeyB = 1;
        w.publish();
        w.settle();
        const open = { rom: true, js: true };
        expect(w.back()).toEqual(open);
        const after = w.s.saveState();
        for (const [what, act] of [
            ['load before', () => w.s.loadState(saved)], ['load after', () => w.s.loadState(after)], ['reset', () => { w.s.reset(); w.settle(); w.go('T'); }],
            ['a new console', () => { w.s.finishStep(); w.open(); w.go('T'); }], ['leave and come back', () => { w.go('B'); w.go('T'); }],
        ]) {
            act();
            w.settle();
            expect(w.back(), what).toEqual(open);
        }
    });
    it('a long random play: items come and go, moves, resets, saves and loads', () => {
        const rnd = seeded(11), pick = (a) => a[Math.floor(rnd() * a.length)], rooms = ['Hub', 'A', 'B', 'T'], items = ['KeyA', 'KeyB', 'KeyT'];
        const seen = { locks: 0, named: 0, open: 0 };
        let saved = null;
        for (let k = 0; k < 160; k++) {
            const op = pick(['item', 'item', 'item', 'go', 'go', 'reset', 'save', 'load']);
            if (op === 'item') { const i = pick(items); if (w.held[i]) { delete w.held[i]; saved = null; } else w.held[i] = 1; w.publish(); }
            if (op === 'go') w.go(rnd() < 0.5 ? 'T' : pick(rooms));
            if (op === 'reset') w.s.reset();
            if (op === 'save') saved = w.s.saveState();
            if (op === 'load' && saved) w.s.loadState(saved);
            w.settle();
            for (const l of w.locks()) {
                expect(l.rom, `${op} ${w.s.region()} ${l.at}`).toBe(l.app);
                seen.locks += 1;
                if (l.names) { seen.named += 1; seen.open += l.rom; }
            }
        }
        expect(seen.named).toBeGreaterThan(15);
        expect(seen.open).toBeGreaterThan(0);
        expect(seen.open).toBeLessThan(seen.named);
    });
    it('adds no item: the item list and the pause menu are the world\'s own', () => {
        expect(w.built.manifest.items.map((i) => i.name).sort()).toEqual(Object.keys(twoWaysRules().items['1']).sort());
    });
});

/** Every state a ROM with no host can get into (the engine model), and those from which no walk leads back to `home`. */
function alone(rules, home) {
    const { packed, manifest } = build(rules), t = unpackWorld(packed.bytes);
    const start = createEngine(t, true);
    engineArrive(t, start, t.startEntrance);
    const key = (e) => `${e.room}|${e.x},${e.y}|${[...e.counts]}`, room = (e) => manifest.regions.find((r) => r.id === e.room).name;
    const seen = new Map([[key(start), { e: start, out: [] }]]), queue = [key(start)];
    while (queue.length) {
        const from = seen.get(queue.shift());
        for (let i = 0; i < 4; i++) {
            const e = structuredClone(from.e);
            engineInput(t, e, i);
            const k = key(e);
            if (!seen.has(k)) { seen.set(k, { e, out: [] }); queue.push(k); }
            from.out.push(k);
        }
    }
    const back = new Set([...seen].filter(([, n]) => room(n.e) === home).map(([k]) => k));
    for (let grew = true; grew;) {
        grew = false;
        for (const [k, n] of seen) if (!back.has(k) && n.out.some((o) => back.has(o))) { back.add(k); grew = true; }
    }
    return { states: seen.size, shutIn: seen.size - back.size, rooms: new Set([...seen.values()].map((n) => room(n.e))), goal: [...seen.values()].some((n) => n.e.goal) };
}

describe('the .nes alone, without the app', () => {
    it('every room and the goal, and nobody is shut in', () => {
        const r = alone(twoWaysRules(), 'Hub');
        expect(r).toMatchObject({ shutIn: 0, goal: true });
        expect([...r.rooms].sort()).toEqual(['A', 'B', 'Hub', 'T']);
    });
    /** The first room S leads to T; `back`: T's way back, or none. The way into S asks for a starting item, or not. */
    const startRules = (asks, back) => {
        const rules = roomRules({
            S: { exits: [{ to: 'T', x: 0, y: 2 }], items: [{ item: 'Key', x: 4, y: 1 }] },
            T: { exits: back ? [{ to: 'S', x: 7, y: 2, rule: reached('S'), back: true }] : [], items: [{ item: 'Goal', x: 4, y: 1 }] },
        }, { spare: ['Pass'] });
        rules.starting_items['1'] = ['Pass'];
        if (asks) rules.regions['1'].Menu.exits[0].access_rule = has('Pass');
        return rules;
    };
    it('a first room behind a starting item is in logic there, the file holding the item (S22), so a way back to it opens', () => {
        expect(alone(startRules(false, true), 'S').shutIn).toBe(0);
        expect(alone(startRules(true, true), 'S').shutIn).toBe(0);
        expect(alone(startRules(true, false), 'S').shutIn).toBeGreaterThan(0); // no way back at all
        // ⛔ LIMIT: it stays shut when the way in asks for an item the player neither starts with nor finds
        const without = startRules(true, true);
        without.starting_items['1'] = [];
        expect(alone(without, 'S').shutIn).toBeGreaterThan(0);
    });
});

describe('a long written-out lock', () => {
    it('⛔ LIMIT: it can cost a frame when an item comes; no item is lost and every lock is right at the end', () => {
        // a room with 13 plain locks and one that asks for a region with twelve ways in, two items each
        const pairs = Array.from({ length: 12 }, (_, i) => [`A${i}`, `B${i}`]), keys = Array.from({ length: 13 }, (_, i) => `K${i}`);
        const rules = roomRules({
            End: { exits: [...keys.map((k, x) => ({ to: `S${x}`, x, y: 0, rule: has(k) })), { to: 'Far', x: 13, y: 0, rule: reached('Far') }], items: [{ item: 'Goal', x: 7, y: 8 }] },
            ...Object.fromEntries(keys.map((_, i) => [`S${i}`, { exits: [{ to: 'End', x: 14, y: 2, back: true }] }])),
            Far: { exits: [{ to: 'End', x: 14, y: 2, back: true }] },
        }, { width: 15, height: 11, spare: [...keys, ...pairs.flat()], ways: { Menu: [['End'], ['Cross']], Cross: pairs.map(([a, b]) => ['Far', and(has(a), has(b))]) } });
        // the lock is the region's only way in from a room: it asks for itself, so the ways from Cross decide
        const w = live(rules);
        const lock = w.built.packed.built.gatesByRoom.get('End').find((g) => g.x === 13);
        const rule = w.built.manifest.gates.find((g) => g.id === w.built.packed.ids.gates.get(lock.key)).rule;
        const bytes = compileRule(rule, () => 1).code.length;
        expect(bytes).toBeGreaterThanOrEqual(143);
        const items = [...pairs.map(([a]) => a), ...keys, ...pairs.map(([, b]) => b).reverse()];
        const tick = () => w.s.emu.readMem(w.s.header.mailbox_space, w.s.header.mailbox_offset + MB.tick);
        let lost = 0, late = 0;
        for (const item of items) {
            w.held[item] = 1;
            w.publish();
            for (let f = 0; f < 5; f++) { const t = tick(); w.s.frame(); lost += tick() === t; }
            late += w.locks().filter((l) => l.rom && !l.app).length;
        }
        expect(late).toBe(0); // never open before its time
        expect(lost).toBeGreaterThan(0); // the limit is real: this row runs over the frame
        w.settle();
        expect(w.s.itemsProcessed()).toBe(items.length);
        const locks = w.locks();
        expect(locks).toHaveLength(14);
        for (const l of locks) expect([l.at, l.rom, l.app]).toEqual([l.at, true, true]);
        const names = new Map(w.built.manifest.items.map((i) => [i.name, i.id]));
        for (const i of items) expect([i, w.at('inventory', names.get(i))]).toEqual([i, 1]);
    });
});
