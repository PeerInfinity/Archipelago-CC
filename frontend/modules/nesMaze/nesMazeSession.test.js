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
import { pathToNearestItem } from '../tutorials/content/checks/nesMazeView.js';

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
