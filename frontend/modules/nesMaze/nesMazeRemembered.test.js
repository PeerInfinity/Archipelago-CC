/**
 * nes-maze-rom S14: the rocks and chests the maze page remembers without an event, through the session. The list is the
 * page's own class (`createObstacleMemory`); the app is a fake with the real one's contract that writes down everything it
 * hears. The world: nesRom/rememberedWorld.testkit.js (two rocks one strike breaks; a chest on the exit's cell).
 */
import { describe, expect, it } from 'vitest';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { createObstacleMemory } from '../mazeRoom/mazeObstacleMemory.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { buildRomImage } from '../nesRom/romImage.js';
import { ITEM_LOCATION, KEY, LATCH_EVENT, WAYS } from '../nesRom/refusedExit.testkit.js';
import { CHEST_PLACE, rememberedRules, ROCK_PLACES, startedAt, SWORD, TO_ROCKS } from '../nesRom/rememberedWorld.testkit.js';
import { createNesMazeSession } from './nesMazeSession.js';

await loadJsnes();
const rel = loadEngineRelease();
const L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const dbgOffset = num(L.debug_mirror.offset) + num(L.debug_mirror.fields.rom_state);
const BUTTON = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const build = (rules) => buildRomImage({ engine: rel.engine, layout: L, rules, art: nesArtSourcesSync(rules) });
const PLAIN = WAYS.find((w) => !w.crosses), CROSSING = WAYS.find((w) => w.crosses);
const built = new Map(WAYS.map((w) => [w, build(rememberedRules(w))]));
/** The world entered right above the first rock. */
const atRock = build(startedAt(rememberedRules(PLAIN), 'A', { x: 2, y: 5 }));
const BASE = { [SWORD]: 1 };

function start(rom, { memory = createObstacleMemory(), region = 'A', inventory = BASE, ap = true } = {}) {
    const w = { log: [], region, memory, inventory: { ...inventory }, checked: new Set(), queue: [], gate: () => true, takes: () => true, ap };
    const snapshot = () => ({ inventory: { ...w.inventory }, checkedLocations: [...w.checked] });
    const check = (kind, name) => {
        w.log.push(`${kind} ${name}`);
        w.checked.add(name);
        const item = name === ITEM_LOCATION ? KEY : name;
        w.inventory[item] = (w.inventory[item] ?? 0) + 1;
        w.queue.push(snapshot());
    };
    const s = w.s = createNesMazeSession({
        rom: rom.bytes, built: rom, layout: L,
        app: {
            checkLocation: ({ locationName }) => check('check', locationName),
            collectEvent: (name) => check('event', name),
            remember: (place) => { if (!w.ap) return false; w.log.push(`place ${place}`); memory.add([place]); return true; },
            remembered: (place) => memory.has(place),
            mayMove: (m) => w.gate(m),
            moveRegion: (m) => { w.log.push(`move ${m.exitName}`); if (w.takes(m)) w.region = m.targetRegion; return w.region; },
        },
    });
    s.applySnapshot(snapshot());
    w.frames = (n) => { for (let i = 0; i < n; i++) { s.frame(); while (w.queue.length) s.applySnapshot(w.queue.shift()); } };
    w.boot = () => {
        for (let i = 0; i < 300 && !(s.romState() === ROM_STATE.PLAYING && s.emu.readMem(L.debug_mirror.space, dbgOffset) === ROM_STATE.PLAYING); i++) w.frames(1);
        w.frames(30);
    };
    w.press = (b, n = 14) => { s.setButtons([typeof b === 'number' ? BUTTON[b] : b]); w.frames(1); s.setButtons([]); w.frames(n); };
    w.walk = (...ds) => { for (const d of ds) w.press(d); return w.at(); };
    w.at = () => `${s.place().x},${s.place().y}`;
    w.places = () => w.log.filter((x) => x.startsWith('place ')).map((x) => x.slice(6));
    w.snapshot = snapshot;
    w.rom = (field, i = 0) => s.emu.readMem(L.debug_mirror.space, num(L.debug_mirror.offset) + num(L.debug_mirror.fields[field]) + i);
    /** Copies of every item the console holds, the places' hidden ones too: name -> count. */
    w.held = () => Object.fromEntries([...s.tables.itemId].map(([name, id]) => [name, w.rom('inventory', id)]).filter(([, n]) => n > 0));
    w.boot();
    return w;
}
const open = (...places) => { const m = createObstacleMemory(); m.add(places); return m; };
/** The small world, standing at (2, 5) with the rocks below. */
const beside = (o) => { const w = start(atRock, o); expect(w.at()).toBe('2,5'); return w; };
/** A strike down at both rocks. */
const strike = (w) => {
    const sword = built.get(PLAIN).manifest.actions.indexOf('sword') + 1;
    const selected = () => w.rom('sel_action');
    for (let k = 0; k < 4 && selected() !== sword; k++) w.press('SELECT');
    expect([sword > 0, selected()]).toEqual([true, sword]);
    w.press(2);
    w.press('A');
};
/** The list emptied (other rules): the page's own way. */
let loads = 0;
const empty = (w) => w.memory.noteRules({ source: `rules ${loads += 1}` });
/** One step down onto the first rock's cell and back; true = it was open. */
const rockOpen = (w) => { const open1 = w.walk(2) === '2,6'; if (open1) w.walk(0); return open1; };
const sorted = (a) => [...a].sort();

describe('a strike on two remembered rocks', () => {
    it('puts both in the list once, and nothing reaches AP: no check, no event, nothing published, no count or text', () => {
        const w = beside();
        const before = [w.s.checksReported(), w.s.itemCounts()];
        strike(w);
        expect(sorted(w.memory.list())).toEqual(sorted(ROCK_PLACES));
        expect(sorted(w.log)).toEqual(sorted(ROCK_PLACES.map((p) => `place ${p}`)));
        expect(w.s.published).toEqual([]);
        expect([w.s.checksReported(), w.s.itemCounts()]).toEqual(before);
        expect([w.s.resyncs ?? 0, w.s.romState()]).toEqual([0, ROM_STATE.PLAYING]);
        w.press('A');
        expect(w.places().length).toBe(2);
    });

    it('AP states that come after it start nothing over', () => {
        const w = beside();
        strike(w);
        for (const inventory of [BASE, { ...BASE, [KEY]: 1 }]) {
            w.s.applySnapshot({ inventory, checkedLocations: [] });
            w.frames(30);
            expect(w.s.resyncs).toBe(0);
        }
        expect(rockOpen(w)).toBe(true);
    });

    it('with no AP state the list stays as it is', () => {
        const w = beside({ ap: false });
        strike(w);
        expect([w.log, ROCK_PLACES.some((p) => w.memory.has(p))]).toEqual([[], false]);
        expect(rockOpen(w)).toBe(true); // broken for this visit, as on the maze page
        w.s.reset(); w.boot();
        expect(rockOpen(w)).toBe(false);
    });
});

describe('what the list says is what the ROM has', () => {
    it('at the start of a session: shut with an empty list, open with a full one', () => {
        expect(rockOpen(beside())).toBe(false);
        expect(rockOpen(beside({ memory: open(...ROCK_PLACES) }))).toBe(true);
    });

    it('Reset takes the list as it is now, smaller or larger, and keeps the AP items, the checks and what was told', () => {
        const w = beside({ inventory: { ...BASE, [KEY]: 2 } });
        strike(w);
        const items = w.s.itemCounts();
        w.s.reset(); w.boot();
        expect(rockOpen(w)).toBe(true);
        expect(w.s.itemCounts()).toEqual(items);
        empty(w);
        expect(rockOpen(w)).toBe(true); // a running ROM keeps it
        w.s.reset(); w.boot();
        expect(rockOpen(w)).toBe(false);
        expect([w.places().length, w.s.itemCounts(), ROCK_PLACES.some((p) => w.memory.has(p))]).toEqual([2, items, false]);
        strike(w); // and it is told again
        expect([w.places().length, ROCK_PLACES.every((p) => w.memory.has(p))]).toEqual([4, true]);
        empty(w); w.memory.add([ROCK_PLACES[0]]);
        w.s.reset(); w.boot();
        expect(w.walk(2, 1)).toBe('2,6'); // the first is open, the second shut
        expect(w.s.resyncs).toBe(0);
    });

    it('a resync takes the list too', () => {
        for (const held of [true, false]) {
            const w = beside();
            strike(w);
            if (!held) empty(w);
            w.s.applySnapshot({ inventory: {}, checkedLocations: [] });
            w.boot();
            expect([w.s.resyncs, rockOpen(w), ROCK_PLACES.some((p) => w.memory.has(p)), w.places().length]).toEqual([1, held, held, 2]);
        }
    });

    it('a list that grows elsewhere is read at the next room entry, not on the spot', () => {
        const w = start(built.get(PLAIN), { memory: createObstacleMemory() });
        for (const d of PLAIN.walk) w.press(d);
        w.memory.add(ROCK_PLACES);
        expect(w.s.itemCounts().total).toBe(w.s.host.received.length); // nothing hidden given yet
        w.walk(PLAIN.step);
        w.frames(40);
        expect(w.s.region()).toBe('Out');
        for (const p of ROCK_PLACES) expect(w.s.host.received).toContain(w.s.tables.places.get(p).item);
    });

    it('the same rules loaded again: a session that started on an empty list opens the places at the next entry after the restore', () => {
        const w = start(built.get(PLAIN));
        w.memory.add([...ROCK_PLACES, CHEST_PLACE]); // the restore, after the session began
        for (const d of PLAIN.walk) w.press(d);
        w.walk(PLAIN.step); w.frames(40); // into Out
        w.walk(1, 3); w.frames(40); // and back through the exit, beside the chest
        expect(w.region).toBe('B');
        w.walk(3, 3, 3);
        expect(w.walk(2, 2, 1)).toBe('3,6');
        expect(w.places().filter((p) => p !== CHEST_PLACE)).toEqual([]);
    });
});

describe('Load state', () => {
    it('older than the opening: the rock stays open (the list has it), told once; newer: the same', () => {
        for (const when of ['older', 'newer']) {
            const w = beside();
            const older = structuredClone(w.s.saveState());
            strike(w);
            const state = when === 'older' ? older : structuredClone(w.s.saveState());
            w.frames(20);
            w.s.loadState(state);
            w.frames(30);
            expect([rockOpen(w), w.places().length, w.s.resyncs], when).toEqual([true, 2, 0]);
        }
    });

    it('a state saved with the place open never puts it back into a list that lost it, after Reset or before', () => {
        for (const taken of ['struck here', 'given by the list']) for (const reset of [false, true]) {
            const w = beside(taken === 'struck here' ? {} : { memory: open(...ROCK_PLACES) });
            if (taken === 'struck here') strike(w);
            const state = structuredClone(w.s.saveState());
            const told = w.places().length;
            empty(w);
            if (reset) { w.s.reset(); w.boot(); }
            w.s.loadState(state);
            w.frames(40);
            w.walk(2, 1, 0); // over both cells and back
            expect([w.places().length, ROCK_PLACES.some((p) => w.memory.has(p))], `${taken} ${reset}`).toEqual([told, false]);
            w.s.reset(); w.boot();
            expect(rockOpen(w), `${taken} ${reset}`).toBe(false);
        }
    });

    // The ring goes on by position, and Reset and a resync write the received list in a new order (the places first).
    const AP = { [SWORD]: 1, [KEY]: 3 };
    const name = (p) => `remembered: ${p}`;
    for (const renew of ['Reset', 'resync']) for (const change of ['grown', 'shrunk', 'the same']) for (const waiting of [0, 1, 4, 9]) for (const later of [0, 2]) {
        it(`saved with ${waiting} items waiting, the list ${change}, ${renew}, ${later} more items, then loaded: every AP item is held as often as AP says`, () => {
            const w = beside({ inventory: AP, memory: change === 'grown' ? undefined : open(...ROCK_PLACES) });
            w.inventory[KEY] += waiting;
            w.s.applySnapshot(w.snapshot()); // not a frame runs: they wait in the ring
            expect(w.s.host.received.length - w.s.itemsProcessed()).toBe(waiting);
            const state = structuredClone(w.s.saveState());
            if (change === 'grown') w.memory.add(ROCK_PLACES);
            if (change === 'shrunk') empty(w);
            if (renew === 'Reset') w.s.reset();
            else w.s.applySnapshot({ inventory: {}, checkedLocations: [] });
            w.boot();
            expect(w.s.resyncs).toBe(renew === 'Reset' ? 0 : 1);
            w.inventory[KEY] += later;
            w.s.applySnapshot(w.snapshot());
            w.frames(30);
            w.s.loadState(state);
            w.frames(60);
            // a place the console had when it was saved stays until the next Reset
            const places = Object.fromEntries(ROCK_PLACES.map((p) => [name(p), 1]));
            expect(w.held()).toEqual({ ...AP, [KEY]: 3 + waiting + later, ...places });
            w.s.reset(); w.boot();
            expect(w.held()).toEqual({ ...AP, [KEY]: 3 + waiting + later, ...(change === 'shrunk' ? {} : places) });
            expect(w.s.itemCounts()).toEqual({ done: 4 + waiting + later, total: 4 + waiting + later });
        });
    }
});

describe.each(WAYS)('a step that opens a remembered chest and a latch, and takes an exit: $name', (way) => {
    const exit = (m) => m.exitName === 'B -> Out';
    it('refused: nothing is remembered and nothing told; accepted: each once, the openings before the location and the move', () => {
        const w = start(built.get(way));
        for (const d of way.walk) w.press(d);
        w.log.length = 0;
        w.gate = (m) => !exit(m);
        for (let k = 0; k < 2; k++) {
            w.press(way.step, 60);
            expect([w.log.filter((x) => !x.startsWith('move A')), w.memory.has(CHEST_PLACE)]).toEqual([[], false]);
        }
        w.gate = () => true;
        w.log.length = 0;
        w.press(way.step, 60);
        expect(sorted(w.log.slice(0, 2))).toEqual(sorted([`place ${CHEST_PLACE}`, `event ${LATCH_EVENT}`]));
        expect(w.log.slice(2)).toEqual([`check ${ITEM_LOCATION}`, 'move B -> Out']);
        expect(w.memory.has(CHEST_PLACE)).toBe(true);
        expect(w.s.published).not.toContain(w.s.tables.locations.get(w.s.tables.places.get(CHEST_PLACE).check).name);
    });
});

describe('a refused crossing on a step that opens a remembered chest', () => {
    it('remembers nothing; the accepted try remembers it once', () => {
        const w = start(built.get(CROSSING));
        for (const d of CROSSING.walk) w.press(d);
        w.log.length = 0;
        w.gate = () => false;
        w.takes = () => false; // the app stays in its region
        w.press(CROSSING.step, 60);
        expect([w.s.region(), w.places(), w.memory.has(CHEST_PLACE)]).toEqual(['A', [], false]);
        w.takes = () => true;
        w.gate = () => true;
        w.press(CROSSING.step, 60);
        expect([w.s.region(), w.places()]).toEqual(['Out', [CHEST_PLACE]]);
    });
});

describe('the app a world with remembered places needs', () => {
    it('is refused by name when it has no list', () => {
        const app = { checkLocation() {}, moveRegion() {}, mayMove: () => true, collectEvent() {} };
        expect(() => createNesMazeSession({ rom: atRock.bytes, built: atRock, app, layout: L })).toThrow(/needs remember\(\) and remembered\(\)/);
    });
});
