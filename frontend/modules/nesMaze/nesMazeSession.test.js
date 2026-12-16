/**
 * nesMazeSession (S5): the NES maze ROM played against an AP state, in node. The app is a fake AP state with the
 * real one's contract: a check gives the location's item to the inventory, the snapshot arrives later (queued, as
 * the state manager's worker answers), and a region move returns where the app has the player afterwards. Built
 * from the committed preset and the engine release as the CLI builds it; properties only, no literal from preset
 * bytes. The spec §13 host checklist through the session: attach, exits both ways (ARRIVE and the gate's STAY), a
 * ring overflow (more items than slots), a reset, a save-state load with unapplied items, the AP state going back.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';
import { buildRomImage } from '../nesRom/romImage.js';
import { loadJsnes } from '../nesEmulator/nesEmulator.js';
import { ROM_STATE } from '../nesRom/apnesHost.js';
import { createNesMazeSession } from './nesMazeSession.js';
import { createJsWalker, jsInput } from '../../../scripts/nesrom/jsReference.mjs';
import { pathToNearestItem } from '../tutorials/content/checks/nesMazeView.js';
import { sharedGadgetRules } from '../nesRom/sharedWorld.testkit.js';
import { CHEST_EVENT, KEY, LOCK_EVENT, rememberRules } from '../nesRom/openedWorld.testkit.js';

await loadJsnes();
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const rel = loadEngineRelease();
const AP3 = 'procgen_maze/AP_3';
const rulesOf = (p) => readPresetRules(join(REPO, 'frontend/presets', p));
const builtOf = (rules) => buildRomImage({ engine: rel.engine, layout: rel.layout, rules, art: nesArtSourcesSync(rules) });
const TAPE = JSON.parse(readFileSync(join(REPO, 'frontend/modules/nesRom/tapes/procgen_maze__AP_3.sphere.tape.json'), 'utf8'));

/** A fake AP state: offline single player, snapshots queued until flush(). */
function fakeAp(rules, { refuseMoves = false } = {}) {
    const itemAt = new Map();
    const regionOf = new Map();
    for (const [region, r] of Object.entries(rules.regions['1'])) {
        for (const l of r.locations ?? []) { itemAt.set(l.name, l.item?.name ?? null); regionOf.set(l.name, region); }
    }
    const ap = {
        inventory: {}, checked: new Set(), region: null, moves: [], session: null, queue: [], goals: 0, locations: itemAt.size,
        snapshot() { return { inventory: { ...this.inventory }, checkedLocations: [...this.checked] }; },
        deliver() { this.queue.push(this.snapshot()); },
        flush() { while (this.queue.length) this.session.applySnapshot(this.queue.shift()); },
        app: {
            checkLocation: ({ locationName }) => {
                if (ap.checked.has(locationName)) return;
                ap.checked.add(locationName);
                const it = itemAt.get(locationName);
                if (it) ap.inventory[it] = (ap.inventory[it] ?? 0) + 1;
                ap.deliver();
            },
            moveRegion: (m) => { ap.moves.push(m); if (!refuseMoves) ap.region = m.targetRegion; return ap.region; },
            collectEvent: (name) => ap.app.checkLocation({ locationName: name }),
            goal: () => { ap.goals += 1; },
        },
        regionOf,
    };
    return ap;
}

function boot(s, ap, max = 120) {
    for (let i = 0; i < max && s.romState() !== ROM_STATE.PLAYING; i++) { s.frame(); ap.flush(); }
    expect(s.romState()).toBe(ROM_STATE.PLAYING);
}

describe('nesMazeSession: the AP_3 tape through the session, items from the AP state', () => {
    it('reaches the goal; the AP state holds every location and the goal item; every exit is ARRIVE', async () => {
        const rules = rulesOf(AP3);
        const built = builtOf(rules);
        const ap = fakeAp(rules);
        const s = createNesMazeSession({ rom: built.bytes, built, app: ap.app, grantMode: 'held', layout: rel.layout });
        ap.session = s;
        const r = await s.playTape(TAPE, { waitGrant: async () => { ap.flush(); return true; } });
        expect(r.missed).toEqual([]);
        expect(r.grants).toBe(TAPE.grants.length);
        // read from the AP state, not the ROM
        expect(ap.checked.size).toBe(ap.locations);
        const goalItem = rules.game_info['1'].completion_condition.item;
        expect(ap.inventory[goalItem]).toBeGreaterThanOrEqual(1);
        expect(s.goal()).toBe(1);
        expect(ap.goals).toBe(1);
        expect(s.exitsAnswered.length).toBeGreaterThan(0);
        expect(s.exitsAnswered.every((e) => e.answer === 'ARRIVE')).toBe(true);
        expect(ap.moves.length).toBe(s.exitsAnswered.length);
        expect(new Set(s.published)).toEqual(ap.checked);
        expect(s.published.length).toBe(ap.checked.size); // each check published once
        expect(s.heldGrants).toEqual([]);
    });

    it('the app refusing a move (the loop-mode gate) is answered STAY: the ROM plays on in the room it was in', async () => {
        const rules = rulesOf(AP3);
        const built = builtOf(rules);
        const ap = fakeAp(rules, { refuseMoves: true });
        const s = createNesMazeSession({ rom: built.bytes, built, app: ap.app, grantMode: 'held', layout: rel.layout });
        ap.session = s;
        const startRoom = (() => { boot(s, ap); return s.region(); })();
        const r = await s.playTape(TAPE, { waitGrant: async () => { ap.flush(); return true; } });
        expect(s.exitsAnswered.length).toBeGreaterThan(0);
        expect(s.exitsAnswered.every((e) => e.answer === 'STAY')).toBe(true);
        expect(s.region()).toBe(startRoom);
        expect(s.romState()).toBe(ROM_STATE.PLAYING);
        expect(s.goal()).toBe(0);
        expect(ap.checked.size).toBeLessThan(ap.locations);
        expect(r.missed.length).toBeGreaterThan(0); // the tape's later grants never come: their checks were never made
    });
});

describe('nesMazeSession: the spec §13 host checklist', () => {
    const setup = () => {
        const rules = rulesOf(AP3);
        const built = builtOf(rules);
        const ap = fakeAp(rules);
        const s = createNesMazeSession({ rom: built.bytes, built, app: ap.app, layout: rel.layout });
        ap.session = s;
        const itemNames = Object.keys(rules.items['1']);
        return { rules, built, ap, s, itemNames };
    };

    it('ring overflow: more items than ring slots in one snapshot are all applied, through the backpressure', () => {
        const { ap, s, itemNames, built } = setup();
        boot(s, ap);
        const slots = built.scan.header.ring_slots;
        const n = slots + 5;
        const name = itemNames[0];
        s.applySnapshot({ inventory: { [name]: n }, checkedLocations: [] });
        expect(s.host.received.length).toBe(n);
        expect(s.host.itemsSent() - s.host.itemsProcessed()).toBeLessThanOrEqual(slots); // never more in flight than slots
        for (let i = 0; i < n + 10; i++) s.frame();
        expect(s.itemsProcessed()).toBe(n);
        expect(s.host.ringWrites).toBe(n);
    });

    it('reset: the host re-attaches, replays the received list from 0 and re-arrives; no check is withdrawn or sent twice', async () => {
        const { ap, s } = setup();
        s.grantMode = 'held';
        await s.playTape({ ...TAPE, inputs: TAPE.inputs.slice(0, 40), grants: TAPE.grants.filter((g) => g.tick < TAPE.inputs[40].from), tick_count: TAPE.inputs[40].from },
            { waitGrant: async () => { ap.flush(); return true; } });
        const given = s.host.received.length;
        const published = s.published.length;
        expect(given).toBeGreaterThan(0);
        const attaches = s.host.attaches;
        s.reset();
        for (let i = 0; i < 120 && !(s.romState() === ROM_STATE.PLAYING && s.itemsProcessed() === given); i++) s.frame();
        expect(s.host.resets).toBe(1);
        expect(s.host.attaches).toBe(attaches + 1);
        expect(s.arrivals).toBe(2);
        expect(s.romState()).toBe(ROM_STATE.PLAYING);
        expect(s.itemsProcessed()).toBe(given); // the whole list again, from index 0
        expect(s.published.length).toBe(published);
        expect(ap.checked.size).toBe(published);
    });

    it('save-state load with unapplied items: items_sent := items_processed, then the ring is refilled', () => {
        const { ap, s, itemNames } = setup();
        boot(s, ap);
        const saved = s.saveState();
        const before = s.itemsProcessed();
        s.applySnapshot({ inventory: { [itemNames[0]]: 3, [itemNames[1]]: 2 }, checkedLocations: [] });
        for (let i = 0; i < 12; i++) s.frame();
        expect(s.itemsProcessed()).toBe(before + 5);
        s.loadState(JSON.parse(JSON.stringify(saved)));
        expect(s.itemsProcessed()).toBe(before); // the machine is back where it was saved...
        for (let i = 0; i < 12; i++) s.frame();
        expect(s.itemsProcessed()).toBe(5); // ...and the host refilled every received item
        expect(s.host.received.length).toBe(5);
    });

    it('the AP state going back (fewer items than given) starts a fresh host from the snapshot and power-cycles', () => {
        const { ap, s, itemNames } = setup();
        boot(s, ap);
        s.applySnapshot({ inventory: { [itemNames[0]]: 2 }, checkedLocations: [] });
        for (let i = 0; i < 6; i++) s.frame();
        expect(s.itemsProcessed()).toBe(2);
        s.applySnapshot({ inventory: { [itemNames[0]]: 1 }, checkedLocations: [] });
        expect(s.resyncs).toBe(1);
        for (let i = 0; i < 120 && !(s.romState() === ROM_STATE.PLAYING && s.itemsProcessed() === 1); i++) s.frame();
        expect(s.romState()).toBe(ROM_STATE.PLAYING);
        expect(s.itemsProcessed()).toBe(1);
        expect(s.host.received).toEqual([s.tables.itemId.get(itemNames[0])]);
    });

    it('checked locations reach loc_known: a location the server counts is done in the ROM', () => {
        const { ap, s, rules } = setup();
        boot(s, ap);
        const first = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? [])[0].name;
        s.applySnapshot({ inventory: {}, checkedLocations: [first] });
        const id = s.tables.locationId.get(first);
        const H = s.header;
        const bit = (s.emu.readMem(H.mailbox_space, H.mailbox_offset + H.off_loc_known + ((id - 1) >> 3)) >> ((id - 1) & 7)) & 1;
        expect(bit).toBe(1);
    });
});

/**
 * When a press counts (S6: the "NES maze view" feature check's lost press). The mailbox reads PLAYING before ARRIVE's
 * room draw; the draw re-reads the pad at its end, so a press held from inside it is no input. The debug mirror's
 * rom_state (written at the end of each main-loop frame) reads PLAYING only after the draw: a script presses once it
 * does (the view's data-rom-ready). Properties only: no frame count or preset-derived value is pinned.
 */
describe('nesMazeSession: a press counts once the debug mirror reads PLAYING (data-rom-ready)', () => {
    const L = rel.layout;
    const TOPDOWN = 'procgen_topdown/AP_1'; // the world the feature check walks
    const setup = () => {
        const rules = rulesOf(TOPDOWN);
        const built = builtOf(rules);
        const ap = fakeAp(rules);
        const s = createNesMazeSession({ rom: built.bytes, built, app: ap.app, layout: L });
        ap.session = s;
        const base = parseInt(L.debug_mirror.offset, 16);
        const romReady = () => s.emu.readMem(L.debug_mirror.space, base + parseInt(L.debug_mirror.fields.rom_state, 16));
        /** The first step of the way to the nearest item from where the player stands, as the check walks it. */
        const firstStep = () => {
            const p = s.place();
            const path = pathToNearestItem(rules.preset_sidecars['1'][p.region].playable_payload, p.x, p.y);
            expect(path?.length).toBeGreaterThan(0);
            return { button: BUTTON[path[0]], to: { x: p.x + STEP[path[0]][0], y: p.y + STEP[path[0]][1] } };
        };
        const toMailboxPlaying = () => {
            for (let i = 0; i < 600 && s.romState() !== ROM_STATE.PLAYING; i++) { s.frame(); ap.flush(); }
            expect(s.romState()).toBe(ROM_STATE.PLAYING);
        };
        const hold = (button, frames = 60) => { s.setButtons([button]); for (let i = 0; i < frames; i++) s.frame(); s.setButtons([]); };
        return { s, romReady, firstStep, toMailboxPlaying, hold };
    };
    const BUTTON = { N: 'UP', E: 'RIGHT', S: 'DOWN', W: 'LEFT' };
    const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

    it('the mailbox reads PLAYING before the debug mirror does, and a key held from then never steps', () => {
        const { s, romReady, firstStep, toMailboxPlaying, hold } = setup();
        toMailboxPlaying();
        expect(romReady()).not.toBe(ROM_STATE.PLAYING); // the room is still being drawn
        const from = s.place();
        const { button } = firstStep();
        hold(button);
        expect(s.place()).toEqual(from);
    });

    it('a key pressed once the debug mirror reads PLAYING steps to the next cell', () => {
        const { s, romReady, firstStep, toMailboxPlaying, hold } = setup();
        toMailboxPlaying();
        for (let i = 0; i < 600 && romReady() !== ROM_STATE.PLAYING; i++) s.frame();
        expect(romReady()).toBe(ROM_STATE.PLAYING);
        const { button, to } = firstStep();
        hold(button);
        expect({ x: s.place().x, y: s.place().y }).toEqual(to);
    });
});

describe('nesMazeSession: a crossing inside a shared level world (S9, planner ruling 2026-12-14 Q1 (a))', () => {
    // sharedWorld.testkit.js SHARED_GADGET: A starts at (1,1); (1,2) is "Swim spot" (A's); down column 1 to (1,4) (A's),
    // then (1,5) is the chest, C's: a crossing A → C that no AP exit names (exitName null, as L58/L73/L84/L102's); east
    // along row 1 over the latch and through its door to (7,1), B's: a crossing A → B the link "A -> B" names
    const setup = (o) => {
        const rules = sharedGadgetRules();
        const built = builtOf(rules);
        const ap = fakeAp(rules, o);
        const s = createNesMazeSession({ rom: built.bytes, built, app: ap.app, layout: rel.layout });
        ap.session = s;
        boot(s, ap);
        // the debug mirror reads PLAYING a frame after the mailbox (a key held before it never steps: the test above)
        const L = rel.layout, base = parseInt(L.debug_mirror.offset, 16);
        for (let i = 0; i < 60 && s.emu.readMem(L.debug_mirror.space, base + parseInt(L.debug_mirror.fields.rom_state, 16)) !== ROM_STATE.PLAYING; i++) { s.frame(); ap.flush(); }
        const go = (...keys) => { for (const k of keys) { s.press(k); for (let i = 0; i < 6; i++) { s.frame(); ap.flush(); } } };
        return { s, ap, go };
    };

    it('a null-link crossing is asked of the app with exitName null; ARRIVE: the region is C, the chest checked in C', () => {
        const { s, ap, go } = setup();
        expect(s.region()).toBe('A');
        go('down', 'down', 'down', 'down');
        expect(ap.moves.at(-1)).toEqual({ sourceRegion: 'A', targetRegion: 'C', exitName: null });
        expect(s.region()).toBe('C');
        expect(s.exitsAnswered.at(-1)).toMatchObject({ answer: 'ARRIVE', exitName: null });
        expect(ap.checked.has('Chest')).toBe(true);
        expect(s.romState()).toBe(ROM_STATE.PLAYING);
    });

    it('a named crossing is asked with its AP exit', () => {
        const { s, ap, go } = setup();
        go('right', 'right', 'right', 'right', 'right', 'right');
        expect(ap.moves.at(-1)).toEqual({ sourceRegion: 'A', targetRegion: 'B', exitName: 'A -> B' });
        expect(s.region()).toBe('B');
    });

    it('the app refusing the crossing (the loop-mode gate) is STAY: back on the from-cell, nothing checked there', () => {
        const { s, ap, go } = setup({ refuseMoves: true });
        go('down', 'down', 'down');
        const from = { x: s.place().x, y: s.place().y };
        go('down');
        expect(ap.moves.at(-1)).toEqual({ sourceRegion: 'A', targetRegion: 'C', exitName: null });
        expect(s.exitsAnswered.at(-1).answer).toBe('STAY');
        expect(s.region()).toBe('A');
        expect({ x: s.place().x, y: s.place().y }).toEqual(from);
        expect(ap.checked.has('Chest')).toBe(false); // the panel asks its gate before the step: no check on a refusal
        expect(s.romState()).toBe(ROM_STATE.PLAYING);
    });
});

/**
 * S11: opened obstacles through the session. The fake AP state collects an event as the panel's collector does: the
 * event is held from its check on, and the snapshot that says so arrives later.
 */
describe('nesMazeSession: an opened obstacle stays open', () => {
    const RIGHT = 'right', LEFT = 'left', UP = 'up', DOWN = 'down';
    function setup(o) {
        const rules = rememberRules(o);
        const built = builtOf(rules);
        const ap = fakeAp(rules);
        const collected = [];
        ap.app.collectEvent = (name) => { collected.push(name); ap.app.checkLocation({ locationName: name }); };
        const serverChecks = [];
        const check = ap.app.checkLocation;
        let refusing = false;
        const app = { ...ap.app, moveRegion: (m) => (refusing ? ap.region : ap.app.moveRegion(m)), checkLocation: (l) => { serverChecks.push(l.locationName); check(l); } };
        const s = createNesMazeSession({ rom: built.bytes, built, app, layout: rel.layout });
        ap.session = s;
        ap.inventory[KEY] = 1;
        ap.deliver();
        boot(s, ap);
        const settle = (n = 12) => { for (let i = 0; i < n; i++) { s.frame(); ap.flush(); } };
        settle();
        const go = (...keys) => { for (const k of keys) { s.press(k); settle(); } };
        const at = () => { const p = s.place(); return [p.x, p.y]; };
        return { built, early: s.saveState(), ap, s, go, at, settle, collected, serverChecks, refuse: () => { refusing = true; } };
    }
    /** Over the latch to the lock's stand cell: the lock opens; then through it, out by C's exit, back in and up to its far side. */
    const openLock = (w) => { w.go(RIGHT, RIGHT, RIGHT, RIGHT); expect(w.collected).toContain(LOCK_EVENT); };
    const aroundToFarSide = (w) => { w.go(RIGHT, RIGHT, DOWN, DOWN, DOWN, RIGHT, LEFT, UP, UP, UP); expect(w.at()).toEqual([7, 1]); };

    it('an opening goes to the collector once, never to the AP check; after leaving and coming back the lock is open from its far side', () => {
        const w = setup();
        openLock(w);
        aroundToFarSide(w);
        w.go(LEFT);
        expect(w.at()).toEqual([6, 1]);
        expect(w.collected.filter((n) => n === LOCK_EVENT).length).toBe(1);
        expect(w.serverChecks.filter((n) => w.collected.includes(n))).toEqual([]);
        expect(w.s.resyncs).toBe(0);
    });

    it('a restart, and a save state from before the opening, keep it: the host sends the event item again', () => {
        for (const leg of ['reset', 'load']) {
            const w = setup();
            const before = w.s.saveState();
            openLock(w);
            if (leg === 'reset') w.s.reset(); else w.s.loadState(JSON.parse(JSON.stringify(before)));
            boot(w.s, w.ap, 240);
            w.settle(40);
            const id = w.s.tables.itemId.get(LOCK_EVENT);
            const f = rel.layout.debug_mirror;
            const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
            expect(w.s.emu.readMem(f.space, num(f.offset) + num(f.fields.inventory) + id), leg).toBe(1);
            expect(w.s.resyncs).toBe(0);
        }
    });

    it('a crossing the app refuses loses no opening already made, and reports none of its own', () => {
        const w = setup();
        openLock(w);
        w.go(RIGHT); // onto the lock's own cell
        const n = w.collected.length;
        w.refuse();
        w.go(RIGHT); // the crossing A -> B
        expect(w.collected.length).toBe(n);
        expect(w.ap.inventory[LOCK_EVENT]).toBe(1);
    });

    it('an event held as an item only (not checked) is known, and is not a state that went back', () => {
        const w = setup();
        w.s.applySnapshot({ inventory: { ...w.ap.inventory, [LOCK_EVENT]: 1 }, checkedLocations: [] });
        w.s.applySnapshot({ inventory: { ...w.ap.inventory, [LOCK_EVENT]: 1 }, checkedLocations: [] });
        expect(w.s.resyncs).toBe(0);
        w.go(RIGHT, RIGHT, RIGHT, RIGHT);
        expect(w.collected).not.toContain(LOCK_EVENT);
    });

    /** Onto C's chest cell by the crossing B -> C; the frames stop as soon as the app has answered it. */
    function answeredCrossing() {
        const w = setup({ chestAt: { x: 7, y: 4 } });
        w.go(RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, RIGHT, DOWN, DOWN);
        expect(w.at()).toEqual([7, 3]);
        const answers = w.s.exitsAnswered.length;
        w.s.setButtons(['DOWN']);
        for (let i = 0; i < 30 && w.s.exitsAnswered.length === answers; i++) w.s.frame();
        w.s.setButtons([]);
        expect(w.s.exitsAnswered.at(-1).answer).toBe('ARRIVE');
        expect(w.collected).not.toContain(CHEST_EVENT); // answered, not reported yet: the window these legs are about
        return w;
    }

    it('a crossing that also opens something leaves the AP state the maze panel leaves', () => {
        const w = answeredCrossing();
        w.settle();
        const rooms = w.built.packed.input.rooms, carrier = w.built.packed.input.carrier;
        const js = createJsWalker(rooms, { vanilla: true, room: 'A', x: 1, y: 1, carrier });
        js.state = { ...js.state, inventory: new Set([KEY]) };
        for (const d of [1, 1, 1, 1, 1, 1, 2, 2, 2]) expect(jsInput(js, d)).not.toBe(null);
        expect([...w.ap.checked].sort()).toEqual([...js.checked].sort());
        expect(w.ap.region).toBe(js.room);
        expect(Object.keys(w.ap.inventory).filter((n) => js.checked.has(n)).sort()).toEqual([...js.state.inventory].filter((n) => js.checked.has(n)).sort());
    });

    it('the report is visible to the host no later than the ack of the answer', () => {
        const w = answeredCrossing();
        const id = w.s.tables.locationId.get(CHEST_EVENT);
        let frames = 0;
        while (!w.s.host.acked() && frames < 30) { w.s.emu.frame(); frames += 1; if (w.s.host.locChecked(id)) break; }
        expect(frames).toBeGreaterThan(0);
        expect(w.s.host.locChecked(id)).toBe(1); // an ack seen first would have ended the loop with this false
    });

    it('Reset or Load state on every frame from the answer to after the report: collected once, whichever frame', () => {
        for (const leg of ['reset', 'load']) {
            let reportedBefore = false;
            for (let wait = 0; wait < 30 && !reportedBefore; wait++) {
                const w = answeredCrossing();
                for (let i = 0; i < wait; i++) w.s.frame();
                reportedBefore = w.collected.includes(CHEST_EVENT); // the last round: the press lands after the report
                if (leg === 'reset') w.s.reset(); else w.s.loadState(JSON.parse(JSON.stringify(w.early)));
                w.settle(60);
                expect(w.collected.filter((n) => n === CHEST_EVENT).length, `${leg} ${wait} frames after the answer`).toBe(1);
            }
            expect(reportedBefore).toBe(true); // every frame of the gap was tried
        }
    });

    it('nothing that lands between the answer and the report loses the opening: a snapshot, a reset, a save-state load', () => {
        for (const leg of ['snapshot', 'reset', 'load']) {
            const w = answeredCrossing();
            if (leg === 'snapshot') w.s.applySnapshot(w.ap.snapshot());
            else if (leg === 'reset') w.s.reset();
            else w.s.loadState(JSON.parse(JSON.stringify(w.early)));
            w.settle(60);
            expect(w.collected.filter((n) => n === CHEST_EVENT).length, leg).toBe(1);
            expect(w.ap.inventory[CHEST_EVENT], leg).toBe(1);
        }
    });

    it('a world that reports openings needs the collector: refused by name without it', () => {
        const rules = rememberRules();
        const built = builtOf(rules);
        expect(() => createNesMazeSession({ rom: built.bytes, built, app: { ...fakeAp(rules).app, collectEvent: undefined } })).toThrow(/collectEvent/);
    });
});
