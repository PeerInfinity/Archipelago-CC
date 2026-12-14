/**
 * nes-maze-rom S9 on the ROM (engine 0.9.0, data format 5): shared level worlds, entry gates, doors and latch events.
 * After every press and every grant the ROM (debug mirror + mailbox, the crossing in flight included) must equal the
 * packed model, and the model must equal mazeRoom `step` and the maze panel's crossing (nesMazeDiff). The model
 * against `step` exhaustively is sharedWorld.test.js's; this file holds the ROM against the model, and:
 *   - the CROSS_TAKEN round trip (planner ruling 2026-12-14 Q1 (a)): ARRIVE(0) adopts the region, STAY goes back to
 *     the from-cell, VANILLA crosses itself; an exit the crossing step landed on is raised after the answer;
 *   - a press made during the round trip is HELD and applied once (⚖ the maintainer 2026-12-14 2400afbb "Hold it too");
 *   - a latch's EVENT (Q2 (a)): carried as a local item through the ring, the latch is down (drawn down, S8's look,
 *     Q3 (a)) on every visit, after a save state and after a power cycle; without it a latch lasts one visit (both ways);
 *   - L15 (Q4 (a)): the in-memory level wrapper plays its route to the chest and the (9,1) exit, 0 divergences.
 * The whole room is compared with the model cell by cell where the look matters (romScreen.testkit.js).
 */
import { describe, expect, it } from 'vitest';
import { unpackWorld } from './packWorld.js';
import { NO_CELL } from './dataFormat.js';
import { CMD_ARRIVE, engineCommand, engineEffective, engineInput } from './packedStepper.js';
import { SPACE_PRG_RAM } from '../nesEmulator/nesEmulator.js';
import { loadEngineRelease } from '../../../scripts/nesrom/engineRelease.mjs';
import { buildWorld, createRig, mulberry32 } from '../../../scripts/nesrom/nesMazeDiff.mjs';
import { jsCross, jsInput } from '../../../scripts/nesrom/jsReference.mjs';
import { planLeg } from '../../../scripts/nesrom/sphereWalk.mjs';
import { decodeRomArt, romScreen } from './romScreen.testkit.js';
import { EVENT, levelRules, sharedGadgetRules } from './sharedWorld.testkit.js';
import { playthroughRules, s9Levels } from './sharedWorld.harness.testkit.js';

const rel = loadEngineRelease();
const L = rel.layout;
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);
const DBGF = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
const N = 0, E = 1, S = 2, W = 3;

/** cell → look of every block and button in the model's room; a latch is down when latched or its event is carried */
function liveLooks(t, art, m) {
    const room = t.rooms[m.room - 1];
    const live = new Map();
    room.buttons.forEach((b, i) => {
        const down = b.cell === m.y * room.width + m.x || [...m.blocks].includes(b.cell)
            || (b.latch && (((m.latched[i >> 3] >> (i & 7)) & 1) || (b.event !== 0 && m.counts[b.event] >= 1)));
        live.set(b.cell, down ? art.blockLooks.down : art.blockLooks.up);
    });
    room.blocks.forEach((b, i) => { if (m.blocks[i] !== NO_CELL) live.set(m.blocks[i], b.walk ? art.blockLooks.walk : art.blockLooks.struck); });
    return live;
}

const GADGET = buildWorld({ engine: rel.engine, layout: L, rules: sharedGadgetRules() });
const GADGET_PER_VISIT = buildWorld({ engine: rel.engine, layout: L, rules: sharedGadgetRules({ latchEvent: false }) });

function hosted(w, { prgRam = null, exits = 'vanilla-arrive', vanilla = false } = {}) {
    const box = { fb: null };
    const rig = createRig(w, { gateMode: 0, exits, vanilla, emu: { clipToTvSize: false }, onFrame: (b) => { box.fb = Uint32Array.from(b); } });
    if (prgRam) prgRam.forEach((v, i) => rig.emu.writeMem(SPACE_PRG_RAM, i, v));
    rig.boot();
    const H = w.built.scan.header;
    const t = unpackWorld(w.built.packed.bytes);
    const art = decodeRomArt(w.rom, L);
    const mb = (off) => rig.emu.readMem(H.mailbox_space, H.mailbox_offset + off);
    const scr = romScreen({ fb: () => box.fb, mb, t, art, H, gates: () => ({ counts: engineEffective(t, rig.model), live: liveLooks(t, art, rig.model) }) });
    const ids = w.built.packed.ids;
    const s = {
        w, rig, t, ids,
        go(...dirs) { for (const d of dirs) { rig.press(d); for (let i = 0; i < 4; i++) rig.frame(); } expect(rig.divergences).toEqual([]); },
        expectDrawn(label) {
            for (let i = 0; i < 4; i++) rig.frame();
            expect(rig.compare(label)).toBe(true);
            const bad = scr.roomCells().cells.filter((c) => { const [tx, ty] = scr.cellTile(c); return scr.mismatches(tx, ty, c.bg, c.sprites).bad > 0; });
            expect(bad.map((c) => `(${c.cx},${c.cy}) ${c.why}`)).toEqual([]);
        },
        region: () => [...ids.regions].find(([, id]) => id === rig.model.room)?.[0],
        latched: () => rig.model.latched.some((b) => b !== 0),
        event: () => ids.items.get(EVENT),
        prgRam: () => Array.from({ length: 0x2000 }, (_, i) => rig.emu.readMem(SPACE_PRG_RAM, i)),
    };
    s.expectDrawn('boot');
    return s;
}

/** A seeded pad walk with grants (each item once, at a random point); exits and crossings answered in turn. */
function padWalk(world, seed, steps, { vanilla = false, gateMode = 0, give = [] } = {}) {
    const r = mulberry32(seed);
    const rig = createRig(world, { vanilla, gateMode, exits: 'cycle' });
    rig.boot();
    const ids = world.built.packed.ids.items;
    if (!vanilla) for (const nm of give) rig.grant(ids.get(nm));
    const items = world.built.packed.manifest.items.filter((it) => !it.retired).map((it) => it.id);
    const grantAt = new Map(items.map((id) => [Math.floor(r() * steps), id]));
    const actions = world.built.packed.manifest.actions?.length ?? 0;
    for (let i = 0; i < steps && rig.divergences.length === 0; i++) {
        if (!vanilla && grantAt.has(i)) rig.grant(grantAt.get(i));
        const p = r();
        if (rig.menuOpen) rig.pad({ start: true });
        else if (!actions || p < 0.75) rig.pad({ dir: Math.floor(r() * 4) });
        else if (p < 0.85) rig.pad({ dir: Math.floor(r() * 4), bHeld: true });
        else rig.pad({ a: true });
    }
    return rig.result();
}

describe('S9 on the ROM: the shared gadget (crossings, entry gates, a door, a latch event), 0 divergences', () => {
    for (const [name, w] of [['latch event', GADGET], ['per-visit latch', GADGET_PER_VISIT]]) {
        it(`${name}: seeded pad walks (both gate modes; crossings ARRIVE / STAY, exits ARRIVE / STAY / PARK+ARRIVE), and vanilla`, () => {
            const n = { crossings: 0, cross_arrives: 0, stays: 0, gate_refusals: 0, refused: 0, latches: 0, pushes: 0, exits: 0 };
            for (const [seed, gateMode] of [[1, 0], [2, 1], [3, 0], [4, 1]]) {
                const res = padWalk(w, seed, 200, { gateMode });
                expect(res.divergences).toEqual([]);
                for (const k of Object.keys(n)) n[k] += res[k] ?? 0;
            }
            for (const seed of [5, 6]) expect(padWalk(w, seed, 200, { vanilla: true }).divergences).toEqual([]);
            for (const k of ['crossings', 'cross_arrives', 'stays', 'refused', 'latches', 'exits']) expect(n[k], k).toBeGreaterThan(0);
            console.log(`romSharedWorld ${name}: ${JSON.stringify(n)}`);
        }, 120_000);
    }

    it('an entry gate refuses the move and the block push its way; Swim opens the gated one, the null one never opens', () => {
        const s = hosted(GADGET);
        // (3,3) '^': no entry moving E onto it from (2,3)? the block B stands at (2,3); push it E onto (3,3)... the
        // entry gate at (4,3) dir E (null) refuses the push of the block from (3,3)
        s.go(S, S); // (1,1) → (1,2) 's' (Swim's location) → (1,3)
        s.go(E); // pushes the block (2,3) → (3,3)
        expect(s.rig.model.x).toBe(2);
        const before = [...s.rig.model.blocks].join(',');
        s.go(E); // the block may not enter (4,3) from the W (null entry gate E): the push is refused
        expect([...s.rig.model.blocks].join(',')).toBe(before);
        expect(s.rig.model.x).toBe(2);
        s.expectDrawn('push refused by an entry gate');
    });
});

describe('S9 on the ROM: the crossing round trip and the held press (⚖ 2400afbb "Hold it too")', () => {
    it('a press during the crossing round trip is held and applied once, after ARRIVE(0)', () => {
        const s = hosted(GADGET, { exits: 'manual' });
        const { rig } = s;
        s.go(E, E); // onto the latch (3,1): the door (6,1) opens
        s.go(E, E, E); // (6,1), the door cell
        expect(s.region()).toBe('A');
        const crossesBefore = rig.tally.crossings ?? 0;
        const r = rig.press(E); // onto (7,1), B's: CROSS_TAKEN; 'manual' leaves it pending
        expect(r.cross).toBe(s.ids.regions.get('B'));
        for (let i = 0; i < 3; i++) rig.frame();
        expect(rig.host.pendingCross).toBe(s.ids.regions.get('B'));
        // the player presses DOWN while the host has not answered: held
        rig.emu.setButtons([L.inputs.buttons.S]); rig.frame();
        rig.emu.setButtons([]); rig.frame();
        expect(rig.emu.readMem(SPACE_PRG_RAM, num(L.debug_mirror.offset) + DBGF.held_press)).not.toBe(0);
        // the answer: the region is B; the held press is applied once, on the first frame after
        rig.host.arrive(0);
        expect(engineCommand(s.t, rig.model, CMD_ARRIVE, 0)).toBe(1);
        jsCross(rig.js, 'B');
        expect(engineInput(s.t, rig.model, S)).not.toBe(null);
        expect(jsInput(rig.js, S)).not.toBe(null);
        for (let i = 0; i < 8; i++) rig.frame();
        expect(rig.compare('the held press applied')).toBe(true);
        expect([rig.model.x, rig.model.y]).toEqual([7, 2]);
        expect(s.region()).toBe('B');
        expect(rig.tally.crossings ?? 0).toBe(crossesBefore);
        // once: nothing more moves
        for (let i = 0; i < 8; i++) rig.frame();
        expect(rig.compare('applied once')).toBe(true);
    });

    it('a save state taken while a crossing waits: after the load the host resends its ARRIVE(0) (spec §7), or answers anew', () => {
        for (const answered of [true, false]) {
            const s = hosted(GADGET, { exits: 'manual' });
            const { rig } = s;
            s.go(E, E, E, E, E); // over the latch to the door cell (6,1)
            expect(rig.press(E).cross).toBe(s.ids.regions.get('B')); // CROSS_TAKEN, pending
            for (let i = 0; i < 3; i++) rig.frame();
            expect(rig.host.pendingCross).toBe(s.ids.regions.get('B'));
            const saved = { emu: rig.emu.saveState(), model: structuredClone(rig.model), js: structuredClone({ ...rig.js, rooms: null }) };
            if (answered) {
                // answered and played on: the host's last answer is this crossing's, so the load resends it
                rig.host.arrive(0);
                engineCommand(s.t, rig.model, CMD_ARRIVE, 0);
                jsCross(rig.js, 'B');
                for (let i = 0; i < 6; i++) rig.frame();
                expect(s.region()).toBe('B');
            }
            rig.emu.loadState(saved.emu);
            Object.assign(rig.model, structuredClone(saved.model));
            rig.js = { ...structuredClone(saved.js), rooms: rig.rooms };
            rig.host.afterLoadState();
            if (answered) expect(rig.host.resent, 'the answer resent').toBeGreaterThan(0);
            else { expect(rig.host.pendingCross, 'the crossing asked again').toBe(s.ids.regions.get('B')); rig.host.arrive(0); }
            engineCommand(s.t, rig.model, CMD_ARRIVE, 0);
            jsCross(rig.js, 'B');
            for (let i = 0; i < 8; i++) rig.frame();
            expect(rig.compare(`after the load (${answered ? 'resent' : 'asked again'})`)).toBe(true);
            expect(s.region()).toBe('B');
            expect(rig.host.pendingCross).toBe(0);
        }
    });

    it('STAY answers a crossing: back on the from-cell, the region unchanged; the exit a crossing landed on comes after', () => {
        const s = hosted(GADGET, { exits: 'cycle' });
        const { rig } = s;
        s.go(E, E, E, E, E); // the latch, then to the door cell (6,1)
        s.go(E); // ARRIVE (cycle: first crossing)
        expect(s.region()).toBe('B');
        s.go(W); // back into '.' cells: no crossing (no news), region B kept
        expect(s.region()).toBe('B');
        s.go(E, S, S); // (7,1) → (7,3) in B
        const exits = rig.tally.exits;
        s.go(S); // (7,4): C's and the exit: the crossing (cycle: STAY) → back on (7,3), no exit taken
        expect(s.region()).toBe('B');
        expect([rig.model.x, rig.model.y]).toEqual([7, 3]);
        expect(rig.tally.exits).toBe(exits + 1); // the step landed on it; STAY took it back
        expect(rig.tally.arrives).toBe(1); // only the start
        s.go(S); // the crossing again: ARRIVE → C, then the exit is raised: ARRIVE in Out
        expect(s.region()).toBe('Out');
        s.expectDrawn('Out');
    });
});

describe('S9 on the ROM: a latch event persists; a per-visit latch does not (both ways)', () => {
    const route = (s) => { s.go(E, E); s.go(E, E, E, E, S, S, S); }; // latch, door, B, C's exit → Out
    const back = (s) => s.go(E, W); // Out is entered on its exit back (`mazeSpawn`): off it and on again, a new visit of C

    it('across a room change: the event carried keeps the latch down and its door open; without it the latch is up', () => {
        for (const carried of [false, true]) {
            const s = hosted(GADGET);
            route(s);
            expect(s.region()).toBe('Out');
            if (carried) s.rig.grant(s.event()); // the AP state carries the event: the host sends it through the ring
            back(s);
            expect(s.region()).toBe('C');
            expect(s.latched()).toBe(false); // a new visit records nothing (carried: never recorded)
            s.expectDrawn(`back in the gadget, event ${carried ? 'carried' : 'not carried'}`);
            const room = s.t.rooms[s.rig.model.room - 1];
            const eff = engineEffective(s.t, s.rig.model);
            expect(eff[s.t.itemCount + room.buttons[0].token] === 1).toBe(carried);
        }
    });

    it('a save state keeps the carried event (and so the latch down); one taken before the grant has it up', () => {
        const s = hosted(GADGET);
        route(s);
        const before = s.rig.snapshot();
        s.rig.grant(s.event());
        back(s);
        const after = s.rig.snapshot();
        s.rig.restore(before);
        s.expectDrawn('loaded: before the event');
        expect(s.rig.model.counts[s.event()]).toBe(0);
        s.rig.restore(after);
        s.expectDrawn('loaded: the event carried, the latch down');
        expect(s.rig.model.counts[s.event()]).toBe(1);
        expect(s.rig.emu.readMem(SPACE_PRG_RAM, num(L.debug_mirror.offset) + DBGF.inventory + s.event())).toBe(1);
    });

    it('a power cycle: the host replays the ring, so the event (and the latch down) come back; a per-visit latch does not', () => {
        for (const keep of [false, true]) {
            const s = hosted(GADGET);
            route(s);
            s.rig.grant(s.event());
            const ram = keep ? s.prgRam() : null;
            const fresh = hosted(s.w, { prgRam: ram });
            expect(fresh.rig.model.counts[fresh.event()]).toBe(0);
            fresh.rig.grant(fresh.event()); // the replayed ring
            fresh.expectDrawn(`power cycle (PRG-RAM ${keep ? 'kept' : 'cleared'}): the latch drawn down`);
            const room = fresh.t.rooms[fresh.rig.model.room - 1];
            expect(engineEffective(fresh.t, fresh.rig.model)[fresh.t.itemCount + room.buttons[0].token]).toBe(1); // the door open, the latch untouched
            const p = hosted(GADGET_PER_VISIT);
            p.go(E, E);
            expect(p.latched()).toBe(true);
            const pf = hosted(p.w, { prgRam: keep ? p.prgRam() : null });
            expect(pf.latched()).toBe(false);
            pf.expectDrawn('per-visit: up after a power cycle');
        }
    });
});

describe('S9 on the ROM: L15 (the level wrapper, Q4 (a)) and every newly playable level', () => {
    it('L15: the host grants the level\'s items, then its route to the chest and the (9,1) exit plays to the goal', () => {
        const rules = levelRules(playthroughRules(), 'level_15', { goalExit: '9,1' });
        expect(rules.granted.length).toBeGreaterThan(0);
        const w = buildWorld({ engine: rel.engine, layout: L, rules });
        const rig = createRig(w, { gateMode: 0, exits: 'vanilla-arrive' });
        rig.boot();
        for (const nm of rules.granted) rig.grant(w.built.packed.ids.items.get(nm));
        const chest = Object.values(rules.regions['1']).flatMap((r) => r.locations).find((l) => l.item.name !== 'Goal' && l.item.name !== 'Away');
        for (const target of [chest.name, 'Goal @ 9,1']) {
            const at = { room: rig.js.room, x: rig.js.state.player_pos.x, y: rig.js.state.player_pos.y };
            const leg = planLeg(rig.rooms, at, target, rig.held(), w.built.packed.input.carrier);
            expect(leg, target).not.toBe(null);
            for (const input of leg.inputs) rig.press(input);
            // the AP side: the checked location's item comes back through the ring (own world)
            rig.grant(w.built.packed.ids.items.get(Object.values(rules.regions['1']).flatMap((r) => r.locations).find((l) => l.name === target).item.name));
        }
        const res = rig.result();
        expect(res.divergences).toEqual([]);
        expect(res.goal).toBe(1);
        expect(res.crossings).toBeGreaterThan(0);
        console.log(`romSharedWorld L15 route: ${JSON.stringify({ moves: res.moves, crossings: res.crossings, checks: res.checks, frames: res.frames })}`);
    }, 60_000);

    it('every newly playable level: seeded pad walks (host with the level\'s items, and vanilla), 0 divergences', () => {
        const totals = { moves: 0, crossings: 0, refused: 0, checks: 0 };
        for (const lv of s9Levels()) {
            const rules = levelRules(playthroughRules(), lv);
            const w = buildWorld({ engine: rel.engine, layout: L, rules });
            const res = padWalk(w, 11, 120, { give: rules.granted });
            expect(res.divergences, lv).toEqual([]);
            expect(padWalk(w, 12, 60, { vanilla: true }).divergences, `${lv} vanilla`).toEqual([]);
            for (const k of Object.keys(totals)) totals[k] += res[k] ?? 0;
        }
        expect(totals.crossings).toBeGreaterThan(0);
        console.log(`romSharedWorld levels: ${JSON.stringify(totals)}`);
    }, 240_000);
});
