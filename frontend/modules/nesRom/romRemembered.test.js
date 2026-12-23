/**
 * nes-maze-rom S14: the rocks and chests the maze page remembers without an event, on the packed model and the ROM. The
 * reference is the page's own code over the room WITH its marks (rememberedWorld.testkit.js `pageRoom`), which the converter
 * never hands on, so the two sides share no reading of a mark. What is marked is read from the preset, never pinned.
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { jsArrive } from '../../../scripts/nesrom/jsReference.mjs';
import { makeRulesJsonScaffold } from '../shared/rulesJsonBuilder.js';
import { withoutMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { USE_PREFIX } from '../mazeRoom/mazeRoomEngine.js';
import { CMD_ARRIVE, IN_W, stepPacked, arrive } from './packedStepper.js';
import { unpackWorld } from './packWorld.js';
import { placeName } from './rememberedPlaces.js';
import { markedPlaythroughRules, packS11, playthroughRules, rememberedLevels } from './sharedWorld.harness.testkit.js';
import { levelRules } from './sharedWorld.testkit.js';
import { cutOut, DIRS, pageRoom, rememberedRules, ROCK_CELLS, ROCK_PLACES, CHEST_PLACE, startedAt, SWORD } from './rememberedWorld.testkit.js';
import { WAYS } from './refusedExit.testkit.js';

const rel = loadEngineRelease();
const marked = markedPlaythroughRules();
const tryPack = (rules) => { try { return packS11(rules); } catch { return null; } };
/** A level's payload on a floor of its own, as rules. */
function roomRules(payload, name) {
    const rules = makeRulesJsonScaffold({ gameName: name, gameDirectory: 'cut_out', worldClassName: 'CutOut' });
    const p = structuredClone(payload);
    const at = { x: p.tiles.indexOf(0) % p.width, y: Math.floor(p.tiles.indexOf(0) / p.width) };
    p.items = [{ ...at, id: 'Goal', locationName: 'Goal spot' }];
    p.itemLib = { Goal: { kind: 'item' } };
    const needs = new Set(Object.values(p.action_lib ?? {}).flatMap((a) => (a.item ? [a.item] : a.rule.children.map((c) => c.args.item_name))));
    rules.regions['1'] = { Menu: { name: 'Menu', exits: [{ name: 'GameStart', connected_region: name }], locations: [] },
        [name]: { name, exits: [], locations: [{ name: 'Goal spot', id: 1, item: { name: 'Goal', player: 1 } }] } };
    const names = ['Goal', ...needs].sort();
    rules.items['1'] = Object.fromEntries(names.map((n, i) => [n, { name: n, id: 100 + i, groups: [], advancement: true }]));
    rules.itempool_counts['1'] = Object.fromEntries(names.map((n) => [n, 1]));
    rules.game_info['1'].completion_condition = { type: 'item_check', item: 'Goal' };
    rules.preset_sidecars = { 1: { [name]: { substrate: 'maze', playable_payload: p } } };
    return Object.assign(rules, { carrier: name });
}

/** Every marked place: its level as a world of its own when the ROM plays it and it fits the file, else the room around it. */
const PLACES = rememberedLevels().flatMap((level) => {
    const rules = levelRules(marked, level);
    const payload = rules.preset_sidecars['1'][rules.carrier].playable_payload;
    const page = pageRoom(payload, rules.carrier);
    const packed = tryPack(rules), plays = packed !== null && packed.bytes.length <= Number(rel.layout.data_slot.max_size);
    return [...page.rocks, ...page.chests].map((cell) => {
        if (plays) return { name: `${level} ${cell}`, rules, carrier: rules.carrier, cell, plays };
        const cut = cutOut(payload, cell);
        const own = roomRules(cut.payload, `${level}_cut`);
        return { name: `${level} ${cell} (cut out)`, rules: own, carrier: own.carrier, cell: cut.cell, plays };
    });
});
const pageOf = (p, rules = p.rules) => pageRoom(rules.preset_sidecars['1'][p.carrier].playable_payload, p.carrier);
const apItems = (rules) => new Map(Object.keys(rules.items['1']).map((n) => [n, 9]));

/** A hosted ROM of `rules`, every AP item held nine times, and `held` places. */
function play(rules, held = []) {
    const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
    const rig = createRig(world, { exits: 'vanilla-arrive' });
    const pk = world.built.packed;
    rig.boot();
    for (const i of pk.manifest.items) if (!i.event) for (let k = 0; k < 9; k++) rig.grant(i.id);
    const give = (place) => rig.grant(pk.ids.items.get(placeName(place)));
    for (const p of held) give(p);
    const places = () => pk.manifest.locations.filter((l) => l.opens === 'memory' && rig.js.checked.has(l.name)).map((l) => l.place).sort();
    const at = () => `${rig.model.x},${rig.model.y}`;
    const use = (id) => {
        const want = pk.manifest.actions.indexOf(id) + 1;
        for (let k = 0; k < 12 && rig.model.sel !== want; k++) rig.pad({ select: true });
        expect(rig.model.sel).toBe(want);
        rig.pad({ a: true });
    };
    const back = () => {
        const e = rig.t.startEntrance;
        const to = { room: rig.js.room, x: rig.t.entranceX[e], y: rig.t.entranceY[e] };
        to.room = pk.manifest.regions.find((r) => r.id === rig.t.entranceRoom[e]).name;
        rig.queue.push({ cmd: CMD_ARRIVE, arg: e, js: () => jsArrive(rig.js, to) });
        rig.sendNext();
        rig.settle('the room again');
        rig.compare('the room again');
    };
    return { rig, pk, give, places, at, use, back };
}

describe('what the ROM reads of the marks', () => {
    it('a marked place is a check and an event item of its own, and nothing else of the AP world moves', () => {
        let packed = 0;
        for (const level of rememberedLevels()) {
            const [a, b] = [tryPack(levelRules(marked, level)), tryPack(levelRules(playthroughRules(), level))];
            expect(a === null, level).toBe(b === null);
            if (!a) continue;
            packed++;
            const rules = levelRules(marked, level);
            const page = pageRoom(rules.preset_sidecars['1'][rules.carrier].playable_payload, rules.carrier);
            const own = a.manifest.locations.filter((l) => l.opens === 'memory');
            expect(own.map((l) => l.place).sort(), level).toEqual([...page.places].sort());
            for (const l of own) {
                expect(l.ap_id, l.name).toBe(null);
                expect(a.manifest.items.find((i) => i.name === l.name).event, l.name).toBe(true);
                expect(a.art.itemLook[a.ids.items.get(l.name)], l.name).toBe(0); // never drawn, never in the pause menu
            }
            const rest = (pk, t) => pk.manifest[t].filter((e) => !e.name.startsWith(placeName(''))).map((e) => e.name);
            for (const t of ['locations', 'items', 'regions', 'exits', 'entrances']) expect(rest(a, t), `${level} ${t}`).toEqual(rest(b, t));
            expect(a.art.looks.length, level).toBe(b.art.looks.length);
        }
        expect(packed).toBeGreaterThan(0);
    });

    it('a level without a mark packs to the same bytes as ever: its rooms never go through the new reader', () => {
        const rules = levelRules(marked, 'level_1');
        expect(withoutMemory(rules.preset_sidecars['1'][rules.carrier].playable_payload)).toBe(rules.preset_sidecars['1'][rules.carrier].playable_payload);
        expect(packS11(rules).input.rooms.get(rules.carrier).places).toBeUndefined();
    });

    it('an AP name that is a place\'s name is refused by name', () => {
        const rules = rememberedRules(WAYS[0]);
        rules.items['1'][placeName(CHEST_PLACE)] = { name: placeName(CHEST_PLACE), id: 1 };
        expect(() => packS11(rules)).toThrow(/is an AP name and the name of a remembered place/);
    });

    it('a remembered rock with an event is refused by name', () => {
        const rules = rememberedRules(WAYS[0]);
        rules.preset_sidecars['1'].A.playable_payload.obstacleLib.rock.events = [{ name: 'e' }];
        expect(() => packS11(rules)).toThrow(/is remembered and has an event/);
    });
});

describe('the packed model opens what the page opens', () => {
    const worlds = [
        ...rememberedLevels().map((level) => [level, levelRules(marked, level)]).filter(([, r]) => tryPack(r)).map(([n, r]) => [n, r, r.carrier]),
        ['the small world', rememberedRules(WAYS[0]), 'A'],
    ];
    it.each(worlds)('%s: every move from every cell, with each place and all of them in the list', (_, rules, carrier) => {
        const pk = packS11(rules), t = unpackWorld(pk.bytes);
        const page = pageRoom(rules.preset_sidecars['1'][carrier].playable_payload, carrier);
        for (const inv of [new Map(), apItems(rules)]) for (const list of [[], ...page.places.map((p) => [p]), page.places]) {
            const counts = new Uint8Array(t.itemCount + 1);
            for (const [n, c] of inv) counts[pk.ids.items.get(n)] = c;
            for (const p of list) counts[pk.ids.items.get(placeName(p))] = 1;
            const start = arrive(t, t.startEntrance, 0, counts);
            const got = [];
            for (let y = 0; y < page.world.height; y++) for (let x = 0; x < page.world.width; x++) {
                if (t.rooms[start.room - 1].walls[y * page.world.width + x]) continue;
                for (let d = 0; d <= IN_W; d++) if (stepPacked(t, { ...start, latched: new Uint8Array(4), x, y }, d, counts)) got.push(`${x},${y},${DIRS[d]}`);
            }
            expect(got, `${inv.size} items, list ${list.join(' ')}`).toEqual(page.moves(inv, new Set(list)));
        }
    });
});

describe('every marked place, opened on purpose on the ROM, the model and the maze, and entered on a later visit', () => {
    it('there are places in levels the ROM plays, and others on cut-outs', () => {
        expect(PLACES.some((p) => p.plays)).toBe(true);
        expect(PLACES.some((p) => !p.plays)).toBe(true);
    });
    it.each(PLACES.map((p) => [p.name, p]))('%s', (_, p) => {
        const page = pageOf(p);
        const o = page.opening(p.cell, apItems(p.rules));
        expect(o, 'the page opens it from somewhere').not.toBeNull();
        const s = play(startedAt(p.rules, p.carrier, o));
        if (o.input.startsWith(USE_PREFIX)) {
            s.rig.pad({ dir: DIRS.indexOf(o.facing), bHeld: true });
            s.use(o.input.slice(USE_PREFIX.length));
        } else s.rig.pad({ dir: DIRS.indexOf(o.input) });
        expect(s.rig.divergences).toEqual([]);
        expect(s.places()).toContain(page.place(p.cell));

        // a later visit: the move the place holds open, without and with it
        const e = page.entry(p.cell);
        expect(e, 'a floor cell beside it').not.toBeNull();
        const start = startedAt(p.rules, p.carrier, e);
        const [x, y] = [e.x, e.y].map(String);
        for (const list of [[], [page.place(p.cell)]]) {
            const v = play(start, list);
            v.back();
            const before = v.rig.js.room;
            v.rig.pad({ dir: DIRS.indexOf(e.dir) });
            expect(v.rig.divergences).toEqual([]);
            // a place on an exit's cell: the step onto it leaves the room
            const leaves = list.length > 0 && p.rules.preset_sidecars['1'][p.carrier].playable_payload.exits.some((c) => `${c.x},${c.y}` === p.cell);
            if (leaves) expect(v.rig.js.room, `list ${list}`).not.toBe(before);
            else expect(v.at(), `list ${list}`).toBe(list.length ? p.cell : `${x},${y}`);
        }
    }, 60_000);
});

describe('a ROM with no host', () => {
    it('remembers by itself: both rocks of one strike are open on the next visit', () => {
        const rules = startedAt(rememberedRules(WAYS.find((w) => w.crosses)), 'A', { x: 2, y: 3 });
        // the sword on the floor of the way: without a host an item comes from its location only
        const p = rules.preset_sidecars['1'].A.playable_payload;
        p.items.push({ x: 2, y: 4, id: SWORD, locationName: 'The sword' });
        p.itemLib[SWORD] = { kind: 'item' };
        rules.regions['1'].A.locations.push({ name: 'The sword', id: 77, item: { name: SWORD, player: 1 } });
        const world = buildWorld({ engine: rel.engine, layout: rel.layout, rules });
        const rig = createRig(world, { vanilla: true });
        rig.boot();
        const { ids } = world.built.packed;
        const walk = (...dirs) => { for (const dir of dirs) rig.pad({ dir }); };
        const at = () => `${rig.model.x},${rig.model.y}`;
        const held = () => ROCK_PLACES.map((pl) => rig.model.counts[ids.items.get(placeName(pl))]);
        walk(2, 2, 2); // onto the sword, to (2, 5), and against the rock
        expect([at(), held()]).toEqual(['2,5', [0, 0]]);
        const want = world.built.packed.manifest.actions.indexOf('sword') + 1;
        for (let k = 0; k < 4 && rig.model.sel !== want; k++) rig.pad({ select: true });
        expect([want > 0, rig.model.sel]).toEqual([true, want]);
        rig.pad({ a: true });
        expect(held()).toEqual([1, 1]);
        walk(0, 1, 1, 1); // out by the exit at (5, 4)
        expect(rig.js.room).toBe('Out');
        walk(1, 3); // off the way back and onto it: in by the same exit
        expect([rig.js.room, at()]).toEqual(['B', '5,4']);
        walk(3, 3, 3, 2, 2, 1);
        expect(at()).toBe(ROCK_CELLS[1]);
        expect(rig.divergences).toEqual([]);
    });
});
