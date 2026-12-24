/**
 * nesMazeDiff.mjs — the ROM differential (nes-maze-rom S3a, extended in S3b).
 *
 * The ROM (engine release + world, built by nesRom/romImage.js) runs in the emulator
 * (nesEmulator), driven by the HOST side of the mailbox (nesRom/apnesHost.js) exactly as
 * a frontend would drive it. The same inputs and the same item grants go to two references:
 *   (1) the engine model in nesRom/packedStepper.js (createEngine / engineInput /
 *       engineCommand / engineApplyItem) over the same packed bytes: the C engine's spec;
 *   (2) mazeRoom `step` over the maze's own worlds (jsReference.mjs): `inventoryOverride`
 *       = the ring's counts in host mode, `step`'s own pickups in vanilla mode; exits
 *       land where `resolveMazeArrival` says.
 * After every input and every grant, at a quiescent point (the mirror stable, the host's
 * command acked, every ring slot applied), the ROM must equal the model: room/region_id,
 * x, y, step, refusal, rom_state, inventory counts, goal, items_processed, loc_checked,
 * loc_seq, the event fields, the pending exit, STAY's cell, the room's gate bits, no
 * engine error; and the model must equal `step`: room, x, y, turn, held items, goal, the
 * checked locations, and the exit's name. At the end of a walk the whole mailbox (fixed
 * block + arrays) is hashed and compared with the model's rebuild of it (mailboxDigest).
 *
 * Legs (each a fresh boot, so a leg is replayable from its tape):
 *   runDifferential   S3a's walls/gates leg: per inventory of the gate-item lattice and
 *                     gate mode, the inventory goes in through the ring, then N seeded
 *                     moves. Exits are answered with the vanilla ARRIVE.
 *   runSphereWalk     (a) sphere order: findPath to each location in sphere_log order;
 *                     each check is answered by the host granting that location's item
 *                     through the ring (the server's echo). Must end with goal = 1.
 *   runRandomWalks    (b) seeded random inputs with a seeded random grant schedule
 *                     (unknown ring ids included); exits answered with the vanilla ARRIVE.
 *   runVanillaWalk    no host: the ROM times out into VANILLA, grants its own items, follows
 *                     its own exit table; a scripted walk to the goal.
 *   runStayParkWalk   exits answered in turn with ARRIVE, STAY, and PARK then ARRIVE.
 *   runSaveStateLeg   EXIT_PENDING: an input is ignored; save; answer; play on; load; the
 *                     host's §7 re-sync resends its answer and refills the ring.
 * A walk records a TAPE (tape-envelope.md: game "apnes-maze", inputs as one-frame hold
 * spans on the frame clock, the game's own `grants`), and `runTape` replays one.
 *
 * Node only (the adapter imports jsnes); no browser, no box lock.
 */
import { sidedOpeners } from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';
import { createHash } from 'node:crypto';
import { createNesEmulator, loadJsnes, SPACE_PRG_RAM } from '../../frontend/modules/nesEmulator/nesEmulator.js';
import { buildRomImage } from '../../frontend/modules/nesRom/romImage.js';
import { unpackWorld } from '../../frontend/modules/nesRom/packWorld.js';
import {
    CMD_ARRIVE, CMD_PARK, CMD_STAY, createEngine, engineApplyItem, engineArrive, engineCommand, engineEffective, engineInput,
    engineMenuMove, enginePad, enginePlayable, gateOpen, IN_WAIT, NO_FACING, RS_EXIT_PENDING,
} from '../../frontend/modules/nesRom/packedStepper.js';
import { ruleItemCounts, OP_AND, OP_HAS, OP_OR, OP_TRUE } from '../../frontend/modules/nesRom/ruleBytecode.js';
import { KIND_GATE, NO_CELL } from '../../frontend/modules/nesRom/dataFormat.js';
import { createApnesHost, MB as MBF } from '../../frontend/modules/nesRom/apnesHost.js';
import { entranceName } from '../../frontend/modules/nesRom/exitTable.js';
import { mazeSpawn } from '../../frontend/modules/mazeRoom/mazeArrival.js';
import {
    createJsWalker, IN_TURN, INPUT_NAMES, inputName, jsArrive, jsGrant, jsHeld, jsInput, jsStay, jsCross, worldOfRegion,
} from './jsReference.mjs';
import { planLeg, sphereOrder } from './sphereWalk.mjs';
import { nesArtSourcesSync } from './nesArt.mjs';

// jsnes is loaded once, asynchronously (nesEmulator.js: no static import, so a page can use the vendored copy).
await loadJsnes();

export const TAPE_GAME = 'apnes-maze';
export const TAPE_VERSION = 1;
/** packedStepper input → the tape's key (tape-envelope.md: right up left down a b select start). */
export const TAPE_KEYS = ['up', 'right', 'down', 'left', 'a'];
const num = (v) => (typeof v === 'string' ? parseInt(v, 16) : v);

/**
 * S2's compound variant: procgen_maze/AP_1 with door_red rewritten, in memory, to a rule
 * tree that uses every op: Or( And(Has(key_red, 2), True_), And(Has(victory), False_),
 * HasAll[victory, key_red] ). AP_1–3's real gates are single Has ops, so this leg is the
 * only one that exercises AND/OR/TRUE/FALSE and a count above 1 in the ROM.
 * Returns a NEW rules object (the input is not changed).
 */
export function compoundVariant(rules) {
    const r = structuredClone(rules);
    const has = (item, count) => ({ rule: 'Has', args: count ? { item_name: item, count } : { item_name: item } });
    const room = r.preset_sidecars?.['1']?.region_1_0;
    if (!room?.playable_payload?.obstacles?.some((ob) => ob.id === 'door_red')) throw new Error('compoundVariant: needs procgen_maze/AP_1 (a door_red in region_1_0)');
    room.playable_payload.obstacleLib = {
        door_red: {
            id: 'door_red', clear_set_type: 'rule',
            clear_rule: { rule: 'Or', children: [
                { rule: 'And', children: [has('key_red', 2), { rule: 'True_' }] },
                { rule: 'And', children: [has('victory'), { rule: 'False_' }] },
                { rule: 'HasAll', args: { items: ['victory', 'key_red'] } },
            ] },
        },
    };
    return r;
}

/** Mutants of a built image's DATA (the ROM's copy only; the references read the unmutated world). */
export const MUTANTS = {
    /** One wall bit flipped: the first floor cell east of the start cell becomes a wall. */
    wallBit(image, built, layout) {
        const t = unpackWorld(built.packed.bytes);
        const room = t.rooms[t.entranceRoom[t.startEntrance] - 1];
        const x = t.entranceX[t.startEntrance], y = t.entranceY[t.startEntrance];
        const cell = y * room.width + x + 1;
        if (room.walls[cell]) throw new Error('wallBit mutant: the cell east of the start is already a wall');
        const wallsOff = readWallsOffset(built.packed.bytes, t.entranceRoom[t.startEntrance]);
        const at = layout.image.data_slot_file_offset + wallsOff + (cell >> 3);
        const out = Uint8Array.from(image);
        out[at] ^= 1 << (cell & 7);
        return { image: out, what: `room ${t.entranceRoom[t.startEntrance]} cell ${cell} (east of the start) floor -> wall, data byte ${wallsOff + (cell >> 3)}` };
    },
    /** AND -> OR in the compound gate's bytecode: HAS key_red 2, TRUE, AND 2 becomes ... OR 2. */
    andToOr(image, built, layout) {
        const b = built.packed.bytes;
        const id = built.packed.ids.items.get('key_red');
        for (let i = 0; i + 6 < b.length; i++) {
            if (b[i] === OP_HAS && b[i + 1] === (id & 0xFF) && b[i + 2] === (id >> 8) && b[i + 3] === 2
                && b[i + 4] === OP_TRUE && b[i + 5] === OP_AND && b[i + 6] === 2) {
                const out = Uint8Array.from(image);
                out[layout.image.data_slot_file_offset + i + 5] = OP_OR;
                return { image: out, what: `compound gate: AND at data byte ${i + 5} -> OR` };
            }
        }
        throw new Error('andToOr mutant: no HAS key_red 2, TRUE, AND 2 sequence (not the compound variant?)');
    },
};

/** The walls bitmap offset of room `id` (1-based), read from the packed room table. */
function readWallsOffset(bytes, id) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const offRooms = dv.getUint16(22, true);
    return dv.getUint16(offRooms + (id - 1) * 8 + 4, true);
}

export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let x = a;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

/** Build the ROM once per world (and mutant); rigs share it. `art` defaults to the world's own
 *  (nesArtSourcesSync: refuses a world whose content stack has art; pass `art` for one). */
export function buildWorld({ engine, layout, rules, mutant = null, art = null }) {
    const built = buildRomImage({ engine, layout, rules, art: art ?? nesArtSourcesSync(rules) });
    let rom = built.bytes;
    let mutation = null;
    if (mutant) {
        if (!MUTANTS[mutant]) throw new Error(`nesMazeDiff: unknown mutant ${mutant}`);
        ({ image: rom, what: mutation } = MUTANTS[mutant](rom, built, layout));
    }
    return { built, rom, mutation, layout, rules };
}

/**
 * One boot of the ROM with its references. `exits`: 'vanilla-arrive' (answer every exit
 * with ARRIVE at resolveMazeArrival's cell), 'cycle' (ARRIVE, STAY, PARK+ARRIVE in turn)
 * or 'manual' (the caller answers). `vanilla`: no host attaches (spec §8).
 * `onFrame(frameBuffer)`: passed to the emulator (romDoorsHud.test.js reads the screen); `emu`: other emulator options.
 */
/** Where the maze starts: the panel's first load (mazeSpawn with no arrival; a shared world's member starts on its own entrance). */
function exitTableStart(pk, startRoom) {
    const world = worldOfRegion(pk.input.rooms, pk.input.carrier, startRoom);
    return mazeSpawn(world, null, startRoom).spawnAt ?? world.entrance;
}

export function createRig(world, o = {}) {
    const { built, rom, layout: L } = world;
    const vanilla = !!o.vanilla;
    const gateMode = vanilla ? 0 : (o.gateMode ?? 0);
    const maxDiv = o.maxDivergences ?? 5;
    const pk = built.packed;
    const t = unpackWorld(pk.bytes);
    const rooms = pk.input.rooms;
    const carrier = pk.input.carrier ?? null; // S9: a shared world's regions play in their carrier's world
    const worldOf = (region) => worldOfRegion(rooms, carrier, region);
    const byId = (table) => new Map(table.filter((e) => !e.retired).map((e) => [e.id, e.name]));
    const regionName = byId(pk.manifest.regions);
    const itemName = byId(pk.manifest.items);
    const locName = byId(pk.manifest.locations);
    const DBF = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
    const RS = L.rom_states;
    const MBO = num(L.mailbox.offset), DBG = num(L.debug_mirror.offset);
    const H = built.scan.header;

    // onFrame: the pixel tests read the screen; o.emu: more emulator options (S6: clipToTvSize)
    const emu = createNesEmulator(rom, { ...(o.emu ?? {}), ...(o.onFrame ? { onFrame: o.onFrame } : {}) });
    const mb = (off) => emu.readMem(SPACE_PRG_RAM, MBO + off);
    const mb16 = (off) => mb(off) | (mb(off + 1) << 8);
    const mb32 = (off) => (mb16(off) | (mb16(off + 2) << 16)) >>> 0;
    const dbg = (off) => emu.readMem(SPACE_PRG_RAM, DBG + off);
    const dbg16 = (off) => dbg(off) | (dbg(off + 1) << 8);
    const dbg32 = (off) => (dbg16(off) | (dbg16(off + 2) << 16)) >>> 0;
    const stableMirror = () => (dbg(DBF.seq) & 1) === 0;

    const gateBits = new Uint8Array(Math.max(1, (t.gateCount + 7) >> 3));
    // the host's answer with nothing held: an always-open gate (a chest, S11) is open before the first item
    const none = new Uint8Array(t.itemCount + 1);
    for (let g = 1; g <= t.gateCount; g++) if (gateOpen(t, g, none)) gateBits[(g - 1) >> 3] |= 1 << ((g - 1) & 7);
    const model = createEngine(t, vanilla);
    const host = vanilla ? null : createApnesHost({ mem: emu, header: H, gateMode, gateBits });
    const rig = {
        world, t, pk, rooms, emu, host, model, js: null, vanilla, gateMode, L, H,
        divergences: [], transitions: [], tally: {
            moves: 0, accepted: 0, refused: 0, ignored: 0, waits: 0, gate_passes: 0, gate_refusals: 0, exits: 0,
            arrives: 0, stays: 0, parks: 0, checks: 0, grants: 0, unknown_grants: 0, step_refusal_agree: 0, rooms: new Set(),
        },
        tape: {
            game: TAPE_GAME, tape_version: TAPE_VERSION, boot: null, tick_count: 0, inputs: [], grants: [],
            host: vanilla ? { mode: 'vanilla' } : { mode: 'hosted', gate_mode: gateMode, exits: o.exits ?? 'vanilla-arrive' },
            world: { game: pk.manifest.game, rom_id: pk.manifest.rom_id, data_version: pk.manifest.data_version },
        },
        lastExit: null, // the JS exit of the last accepted step (name + arrival)
        lastCross: null, // S9: the JS crossing of the last accepted step ({sourceRegion, targetRegion, exitName})
        crossCycle: 0,
        queue: [], // host commands waiting to be sent: [{cmd, arg, js}]
        exitCycle: 0,
        exitsPolicy: o.exits ?? 'vanilla-arrive',
        goalFrame: null,
        rewound: false, // S12: a save state was loaded under a host that went on (runSaveStateLeg)
    };
    let lastState = -1;

    rig.frame = () => {
        emu.frame();
        const s = mb(MBF.rom_state);
        if (s !== lastState) { rig.transitions.push({ frame: emu.frames, state: s, tick: mb32(MBF.tick) }); lastState = s; }
        if (rig.goalFrame === null && mb(MBF.goal) === 1) rig.goalFrame = emu.frames;
        if (!host) return;
        host.poll();
        if (host.pendingCross && rig.queue.length === 0 && rig.exitsPolicy !== 'manual') rig.answerCross();
        if (host.pendingExit && rig.queue.length === 0 && rig.exitsPolicy !== 'manual') rig.answerExit();
        if (rig.queue.length && (host.acked() || host.pendingExit || host.pendingCross)) rig.sendNext();
    };
    rig.until = (cond, max, what) => {
        for (let i = 0; i < max; i++) { if (cond()) return true; rig.frame(); }
        if (cond()) return true;
        throw new Error(`timed out after ${max} frames waiting for ${what} (rom_state ${mb(MBF.rom_state)}, engine_error ${dbg(DBF.engine_error)})`);
    };

    /** The policy's answer to the pending exit (the JS exit of the step that raised it). */
    rig.answerExit = () => {
        const ex = rig.lastExit;
        const arrive = () => ({ cmd: CMD_ARRIVE, arg: pk.ids.entrances.get(ex.arrival.entrance) ?? 0, js: () => jsArrive(rig.js, ex.arrival) });
        let plan;
        if (rig.exitsPolicy === 'cycle') {
            const k = rig.exitCycle++ % 3;
            plan = k === 0 ? [arrive()] : k === 1 ? [{ cmd: CMD_STAY, arg: 0, js: () => jsStay(rig.js) }] : [{ cmd: CMD_PARK, arg: 0, js: null }, arrive()];
        } else plan = [arrive()];
        rig.queue.push(...plan);
        rig.sendNext();
    };
    /**
     * S9: the policy's answer to a crossing: ARRIVE(0) (the region crossed into), or under 'cycle' ARRIVE and STAY in
     * turn (STAY = the maze's loop-mode gate refusing it: the player stays where the step began). The host's own
     * answer (nesMazeSession) is the app's.
     */
    rig.answerCross = () => {
        const c = rig.lastCross;
        const stay = rig.exitsPolicy === 'cycle' && (rig.crossCycle++ % 2) === 1;
        rig.queue.push(stay ? { cmd: CMD_STAY, arg: 0, js: () => jsStay(rig.js), cross: true }
            : { cmd: CMD_ARRIVE, arg: 0, js: () => jsCross(rig.js, c?.targetRegion, c?.loc), cross: true });
        rig.tally.crossings = (rig.tally.crossings ?? 0) + 1;
        rig.sendNext();
    };
    rig.sendNext = () => {
        const c = rig.queue.shift();
        host.send(c.cmd, c.arg);
        const done = engineCommand(t, model, c.cmd, c.arg);
        if (!done) rig.divergences.push({ at: 'command', what: `the model ignored command ${c.cmd}(${c.arg}) in state ${model.romState}` });
        if (c.cmd === CMD_ARRIVE && !c.cross) { rig.tally.arrives += 1; rig.tally.rooms.add(model.room); }
        if (c.cmd === CMD_ARRIVE && c.cross) { rig.tally.cross_arrives = (rig.tally.cross_arrives ?? 0) + 1; rig.tally.rooms.add(model.room); }
        if (c.cmd === CMD_STAY) rig.tally.stays += 1;
        if (c.cmd === CMD_PARK) rig.tally.parks += 1;
        c.js?.();
    };
    /** Quiescent: mirror stable, commands acked and none queued, no exit pending, every ring slot applied. */
    // S9: the mirror CAUGHT UP too (its rom_state and room = the mailbox's): a room load that runs past one frame (a big
    // room's ARRIVE) writes the mailbox in that frame and the mirror at the end of its loop, a frame later
    rig.settle = (what) => rig.until(() => stableMirror() && dbg(DBF.rom_state) === mb(MBF.rom_state) && dbg16(DBF.room) === mb16(MBF.region_id)
        && dbg(DBF.push_hold) === 0 && (!host || (host.acked() && rig.queue.length === 0 && !host.pendingExit && !host.pendingCross
        && mb(MBF.rom_state) !== RS.EXIT_PENDING && (mb(MBF.rom_state) !== RS.PLAYING || mb16(MBF.items_processed) === mb16(MBF.items_sent)))), 40, what);

    // ---- the comparisons ----
    rig.held = () => jsHeld(rig.js);
    rig.compare = (label) => {
        const m0 = model;
        const got = {
            rom_state: dbg(DBF.rom_state), mb_state: mb(MBF.rom_state), room: dbg16(DBF.room), mb_region: mb16(MBF.region_id),
            x: dbg(DBF.x), y: dbg(DBF.y), mb_x: mb(MBF.player_x), mb_y: mb(MBF.player_y), step: dbg32(DBF.step), mb_step: mb32(MBF.step),
            goal: dbg(DBF.goal), mb_goal: mb(MBF.goal), items_processed: dbg16(DBF.items_processed), mb_items_processed: mb16(MBF.items_processed),
            loc_seq: mb(MBF.loc_seq), event_seq: mb(MBF.event_seq), event_type: mb(MBF.event_type), event_arg: mb16(MBF.event_arg),
            pending_exit: dbg16(DBF.pending_exit), from_x: dbg(DBF.from_x), from_y: dbg(DBF.from_y),
            engine_error: dbg(DBF.engine_error), vanilla: dbg(DBF.vanilla),
            // S7 (0.7.0): the facing (mirror + mailbox 0x28), the selected action, the rocks broken this visit
            facing: dbg(DBF.facing), mb_facing: mb(MBF.facing), sel_action: dbg(DBF.sel_action),
            broken: [0, 1, 2, 3].map((b) => dbg(DBF.broken + b)).join(','),
            room_actions: dbg(DBF.room_actions),
            // S8 (0.8.0): the room's block cells and the latched buttons, per visit
            ...(m0.room ? { blocks: [...Array(16).keys()].map((i) => dbg16(DBF.blocks + 2 * i)).join(','),
                latched: [0, 1, 2, 3].map((b) => dbg(DBF.latched + b)).join(','), push_hold: dbg(DBF.push_hold), pull_armed: dbg(DBF.pull_armed) } : {}),
            // S9 (0.9.0): the crossing in flight
            pending_cross: dbg16(DBF.pending_cross),
        };
        const m = model;
        const state = m.romState;
        const want = {
            rom_state: state, mb_state: state, room: m.room, mb_region: m.room, x: m.x, y: m.y, mb_x: m.x, mb_y: m.y,
            step: m.turn, mb_step: m.turn, goal: m.goal, mb_goal: m.goal, items_processed: m.itemsProcessed, mb_items_processed: m.itemsProcessed,
            loc_seq: m.locSeq, event_seq: m.eventSeq, event_type: m.eventType, event_arg: m.eventArg,
            pending_exit: m.pendingExit, from_x: m.fromX, from_y: m.fromY, engine_error: 0, vanilla: m.vanilla,
            facing: m.facing, mb_facing: m.facing, sel_action: m.sel, broken: [...m.broken].join(','),
            room_actions: m.room ? (t.rooms[m.room - 1].actions?.length ?? 0) : 0,
            ...(m.room ? { blocks: [...m.blocks].join(','), latched: [...m.latched].join(','), push_hold: 0, pull_armed: m.armed } : {}),
            pending_cross: m.pendingCross,
        };
        const bad = Object.keys(want).filter((f) => got[f] !== want[f]);
        // S8: a token (an id above the items) is in the ROM's inventory while its button holds it
        const eff = m.room ? engineEffective(t, m) : m.counts;
        for (let id = 1; id <= 255; id++) {
            const w = id <= t.itemCount + t.tokenCount ? (eff[id] ?? 0) : 0;
            if (dbg(DBF.inventory + id) !== w) { bad.push(`inventory[${id}]`); break; }
        }
        const lb = Math.ceil(t.locationCount / 8);
        for (let i = 0; i < lb; i++) if (mb(H.off_loc_checked + i) !== m.locChecked[i]) { bad.push(`loc_checked[${i}]`); break; }
        if (m.room) {
            const bits = new Uint8Array(num(L.debug_mirror.fields.gate_bits_size));
            const ov = t.rooms[m.room - 1].overlay;
            for (let i = 0; i < ov.n; i++) {
                if (ov.kind[i] !== KIND_GATE) continue;
                const id = ov.arg[i];
                if (gateOpen(t, id, eff, gateMode, gateBits)) bits[(id - 1) >> 3] |= 1 << ((id - 1) & 7);
            }
            for (let i = 0; i < bits.length; i++) if (dbg(DBF.gate_bits + i) !== bits[i]) { bad.push(`gate_bits[${i}]`); break; }
        }
        // the model against the JS maze engine
        const js = rig.js;
        if (js) {
            if (regionName.get(m.room) !== js.room) bad.push('step:room');
            if (js.state.player_pos.x !== m.x || js.state.player_pos.y !== m.y) bad.push('step:pos');
            if (js.state.turn !== m.turn) bad.push('step:turn');
            // S7: the maze's facing and broken rocks (per visit) against the model's
            const jsFacing = js.state.facing === undefined ? NO_FACING : 'NESW'.indexOf(js.state.facing);
            if (jsFacing !== m.facing) bad.push('step:facing');
            if (m.room && js.state.broken !== undefined) {
                const rocks = t.rooms[m.room - 1].rocks ?? [];
                const room = worldOf(js.room);
                const want = rocks.filter((_, i) => (m.broken[i >> 3] >> (i & 7)) & 1)
                    .map((r) => `${r.atCell % room.width},${Math.floor(r.atCell / room.width)}`).sort();
                if (want.join('|') !== [...js.state.broken].sort().join('|')) bad.push('step:broken');
            }
            // S8: the maze's blocks and latches (per visit) against the model's
            if (m.room && js.state.blocks !== undefined) {
                const room = t.rooms[m.room - 1], w = worldOf(js.room).width;
                const key = (c) => `${c % w},${Math.floor(c / w)}`;
                const blocks = [...m.blocks].filter((c, i) => i < room.blocks.length && c !== NO_CELL).map(key).sort();
                if (blocks.join('|') !== [...js.state.blocks].sort().join('|')) bad.push('step:blocks');
            }
            if (m.room && js.state.latched !== undefined) { // the latching buttons, and (S11) the key-side locks after them
                const room = t.rooms[m.room - 1], w = worldOf(js.room).width;
                const key = (c) => `${c % w},${Math.floor(c / w)}`;
                const sided = sidedOpeners(worldOf(js.room));
                const latched = [...room.buttons.map((b) => key(b.cell)), ...room.openers.map((_, i) => sided[i].key)]
                    .filter((_, i) => (m.latched[i >> 3] >> (i & 7)) & 1).sort();
                if (latched.join('|') !== [...(js.state.latched ?? [])].sort().join('|')) bad.push('step:latched');
            }
            if (m.room && js.state.pullArmed !== undefined) {
                const list = t.rooms[m.room - 1].pulls.filter((_, i) => (m.armed >> i) & 1).map((p) => `${p.x},${p.y}`).sort();
                if (list.join() !== [...js.state.pullArmed].sort().join()) bad.push('step:armed');
            }
            const held = rig.held();
            for (let id = 1; id <= t.itemCount; id++) {
                const h = held.get(itemName.get(id)) ?? 0;
                if (vanilla ? (h > 0) !== (m.counts[id] > 0) : h !== m.counts[id]) { bad.push(`step:held[${itemName.get(id)}]`); break; }
            }
            if (t.goalItem && (m.goal === 1) !== ((held.get(itemName.get(t.goalItem)) ?? 0) > 0)) bad.push('step:goal');
            const checked = [];
            for (let id = 1; id <= t.locationCount; id++) if ((m.locChecked[(id - 1) >> 3] >> ((id - 1) & 7)) & 1) checked.push(locName.get(id));
            if (checked.length !== js.checked.size || checked.some((n) => !js.checked.has(n))) bad.push('step:checked');
            // S12: what the host passed on is what the maze has checked: none of a step whose answer is still open or was a
            // refusal (`rig.rewound`: a loaded save state's host keeps what it told before the load)
            if (host && !host.pendingExit && !host.pendingCross && !host.afterStay) {
                const told = new Set([...host.checks].map((id) => locName.get(id)));
                if ([...js.checked].some((n) => !told.has(n)) || (!rig.rewound && [...told].some((n) => !js.checked.has(n)))) bad.push('step:told');
            }
        }
        if (bad.length && rig.divergences.length < maxDiv) {
            rig.divergences.push({ frame: emu.frames, label, fields: bad, got, want, js: js && { room: js.room, ...js.state.player_pos, turn: js.state.turn } });
        }
        return bad.length === 0;
    };

    /** The whole mailbox as bytes, and the model's rebuild of every byte the ROM owns. */
    rig.mailboxDigest = () => {
        const bytes = new Uint8Array(H.mailbox_size);
        for (let i = 0; i < bytes.length; i++) bytes[i] = mb(i);
        return createHash('sha256').update(bytes).digest('hex');
    };
    rig.modelMailboxDigest = () => {
        // the ROM-owned bytes from the model, the host-owned bytes from the host's own writes (read back)
        const bytes = new Uint8Array(H.mailbox_size);
        for (let i = 0; i < bytes.length; i++) bytes[i] = mb(i); // host-owned bytes + ring as written
        const put = (off, v, n) => { for (let k = 0; k < n; k++) bytes[off + k] = (v >>> (8 * k)) & 0xFF; };
        const m = model;
        put(MBF.mb_magic, 0x424D5041, 4); // "APMB"
        bytes[MBF.mb_layout] = 1;
        bytes[MBF.rom_state] = m.romState;
        put(MBF.step, m.turn, 4);
        bytes[MBF.event_seq] = m.eventSeq; bytes[MBF.event_type] = m.eventType; put(MBF.event_arg, m.eventArg, 2);
        put(MBF.items_processed, m.itemsProcessed, 2);
        bytes[MBF.loc_seq] = m.locSeq;
        put(MBF.region_id, m.room, 2);
        bytes[MBF.goal] = m.goal;
        bytes[MBF.player_x] = m.x; bytes[MBF.player_y] = m.y;
        if (m.room) bytes[MBF.facing] = m.facing; // S7: ROM-owned (0xFF in a room without item actions)
        for (let i = 0; i < Math.ceil(t.locationCount / 8); i++) bytes[H.off_loc_checked + i] = m.locChecked[i];
        // tick, boot_nonce and cmd_ack are the ROM's clock and handshake: not modelled, read back
        return createHash('sha256').update(bytes).digest('hex');
    };

    // ---- the actions (each recorded on the tape) ----
    /** One joypad press. Returns stepPacked's result, null (refused) or 'ignored' (not playable). */
    rig.press = (input, buttons = null) => {
        const playable = enginePlayable(model);
        const before = dbg16(DBF.inputs);
        let r = 'ignored', j = 'ignored';
        const blocksBefore = model.room ? [...model.blocks].join(',') : null, latchedBefore = model.room ? [...model.latched].join(',') : null;
        if (playable) {
            const gateCell = rig.gateCellOf(input);
            r = engineInput(t, model, input, gateMode, gateBits);
            j = jsInput(rig.js, input);
            if ((r === null) !== (j === null)) {
                if (rig.divergences.length < maxDiv) rig.divergences.push({ frame: emu.frames, label: inputName(input), fields: ['step:refusal'], packed: r, js: j });
            } else rig.tally.step_refusal_agree += 1;
            if (gateCell) { if (r === null) rig.tally.gate_refusals += 1; else rig.tally.gate_passes += 1; }
            if (r && r.exit) rig.lastExit = j?.exit ?? null; // before the frames: the host answers inside them
            if (r && r.cross) rig.lastCross = j?.cross ?? null;
            if (r && (r.cross !== 0) !== !!j?.cross) {
                if (rig.divergences.length < maxDiv) rig.divergences.push({ frame: emu.frames, label: inputName(input), fields: ['step:cross'], packed: r.cross, js: j?.cross });
            } else if (r && r.cross && regionName.get(r.cross) !== j.cross.targetRegion) {
                if (rig.divergences.length < maxDiv) rig.divergences.push({ frame: emu.frames, label: inputName(input), fields: ['cross:region'], packed: r.cross, js: j.cross.targetRegion });
            }
        }
        const keys = buttons ?? [L.inputs.buttons[INPUT_NAMES[input]]];
        rig.tape.inputs.push({ key: buttons ? keys.join('+').toLowerCase() : TAPE_KEYS[input], from: emu.frames, to: emu.frames + 1 });
        emu.setButtons(keys); rig.frame();
        emu.setButtons([]); rig.frame();
        rig.tally.moves += 1;
        if (!playable) {
            rig.tally.ignored += 1;
            rig.until(stableMirror, 5, 'mirror');
            if (dbg16(DBF.inputs) !== before) rig.divergences.push({ frame: emu.frames, label: `${inputName(input)} (frozen)`, fields: ['inputs'] });
            rig.compare(`${inputName(input)} (ignored)`);
            return 'ignored';
        }
        // as long as a room's load (`settle`): with no host the press itself loads the room its exit leads to (S22: 17 frames)
        rig.until(() => dbg16(DBF.inputs) === ((before + 1) & 0xFFFF) && stableMirror(), 40, `input ${rig.tally.moves}`);
        // S8: a push's cells are redrawn one a frame; the next press waits for them (a press meanwhile is held: romBlocks)
        rig.until(() => dbg(DBF.push_hold) === 0 && stableMirror(), 40, `push redraw ${rig.tally.moves}`);
        if (r && blocksBefore !== null && blocksBefore !== [...model.blocks].join(',')) {
            rig.tally.pushes = (rig.tally.pushes ?? 0) + 1;
            if ([...model.blocks].filter((c) => c === NO_CELL).length > blocksBefore.split(',').filter((c) => c === String(NO_CELL)).length) rig.tally.sinks = (rig.tally.sinks ?? 0) + 1;
        }
        if (r && latchedBefore !== null && latchedBefore !== [...model.latched].join(',')) rig.tally.latches = (rig.tally.latches ?? 0) + 1;
        if (input === IN_WAIT) rig.tally.waits += 1;
        if (r === null) {
            rig.tally.refused += 1;
            if (dbg(DBF.last_refused) !== 1) rig.divergences.push({ frame: emu.frames, label: inputName(input), fields: ['refused'] });
        } else {
            rig.tally.accepted += 1;
            if (r.loc && j?.loc) rig.tally.checks += 1;
            if (r.exit) {
                rig.tally.exits += 1;
                const name = j?.exit?.name;
                if (pk.ids.exits.get(name) !== r.exit) rig.divergences.push({ frame: emu.frames, label: inputName(input), fields: ['exit:name'], packed: r.exit, js: name });
                if (vanilla) rig.tally.rooms.add(model.room);
            }
        }
        if (rig.exitsPolicy !== 'manual') rig.settle(`settle after input ${rig.tally.moves}`);
        rig.compare(inputName(input));
        return r;
    };

    /**
     * S7: one joypad event through the PAD LAYER (packedStepper.js enginePad; the ROM's handle_input), in any room:
     * `{dir: 0..3, bHeld}`, `{a: true}` or `{select: true}`. The model chooses the input (selecting an action on A
     * or Select as the ROM does); no input (Select, or A with nothing usable) is a press the ROM must not count.
     */
    rig.menuOpen = false;
    rig.pad = (ev) => {
        const DIRS = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
        const buttons = ev.start ? ['START'] : ev.select ? ['SELECT'] : ev.a ? ['A'] : [...(ev.bHeld ? ['B'] : []), DIRS[ev.dir]];
        // the pause menu (S6; S7: its marker): Start toggles it; while open a press moves the selection, never an input
        if (ev.start || rig.menuOpen) {
            if (!enginePlayable(model)) throw new Error('rig.pad: the menu outside PLAYING / VANILLA is not driven here');
            if (ev.start) rig.menuOpen = !rig.menuOpen;
            else engineMenuMove(t, model, ev);
            const before = dbg16(DBF.inputs);
            rig.tape.inputs.push({ key: buttons.join('+').toLowerCase(), from: emu.frames, to: emu.frames + 1 });
            emu.setButtons(buttons); rig.frame();
            emu.setButtons([]); rig.frame();
            // 40 frames, as `settle`: closing draws the room with the screen off, one overlay scan a cell (S9: a Seedling
            // level's 15 × 14 room with a ~100-entry overlay takes 12 frames)
            rig.until(() => stableMirror() && dbg(DBF.menu_open) === (rig.menuOpen ? 1 : 0), 40, `menu ${buttons.join('+')}`);
            for (let i = 0; i < 4; i++) rig.frame(); // the marker: two cells, one a frame
            rig.tally.menu_presses = (rig.tally.menu_presses ?? 0) + 1;
            if (dbg16(DBF.inputs) !== before) rig.divergences.push({ frame: emu.frames, label: `${buttons.join('+')} (menu)`, fields: ['inputs'] });
            rig.compare(`${buttons.join('+')} (menu)`);
            return 'menu';
        }
        if (!enginePlayable(model)) return rig.press(ev.dir ?? IN_WAIT, buttons);
        const input = enginePad(t, model, ev);
        if (input >= 0) {
            if (input >= IN_TURN) rig.tally.pad_actions = (rig.tally.pad_actions ?? 0) + 1;
            return rig.press(input, buttons);
        }
        const before = dbg16(DBF.inputs);
        rig.tape.inputs.push({ key: buttons.join('+').toLowerCase(), from: emu.frames, to: emu.frames + 1 });
        emu.setButtons(buttons); rig.frame();
        emu.setButtons([]); rig.frame();
        rig.until(stableMirror, 5, 'mirror');
        rig.tally.no_input = (rig.tally.no_input ?? 0) + 1;
        if (dbg16(DBF.inputs) !== before) rig.divergences.push({ frame: emu.frames, label: `${buttons.join('+')} (no input)`, fields: ['inputs'] });
        rig.compare(`${buttons.join('+')} (no input)`);
        return 'no input';
    };

    /** The host grants item `id` through the ring (HOST_GATES: the gate bits first, §9). */
    rig.grant = (id) => {
        if (gateMode === 1) {
            const counts = Uint8Array.from(model.counts);
            if (id >= 1 && id <= t.itemCount && counts[id] < 255) counts[id] += 1;
            const bits = new Uint8Array(gateBits.length);
            for (let g = 1; g <= t.gateCount; g++) if (gateOpen(t, g, counts)) bits[(g - 1) >> 3] |= 1 << ((g - 1) & 7);
            gateBits.set(bits);
            host.setGateBits(gateBits);
        }
        rig.tape.grants.push({ tick: emu.frames, item: id });
        host.grant(id);
        rig.tally.grants += 1;
        if (!(id >= 1 && id <= t.itemCount)) rig.tally.unknown_grants += 1;
        const want = host.received.length;
        // both counts: in a big room an item's pass can end in the next frame, the mirror after the mailbox (S22)
        rig.until(() => mb16(MBF.items_processed) === want && stableMirror() && dbg16(DBF.items_processed) === want, 10, `ring item ${want}`);
        engineApplyItem(t, model, id);
        if (rig.js && id >= 1 && id <= t.itemCount) jsGrant(rig.js, itemName.get(id)); // rig.js null: no step reference (a test that warps)
        rig.compare(`grant ${id}`);
    };

    rig.gateCellOf = (input) => {
        if (input > 3 || !model.room) return 0;
        const room = t.rooms[model.room - 1];
        const nx = model.x + [0, 1, 0, -1][input], ny = model.y + [-1, 0, 1, 0][input];
        if (nx < 0 || ny < 0 || nx >= room.width || ny >= room.height) return 0;
        const c = ny * room.width + nx;
        if (room.walls[c]) return 0;
        for (let i = 0; i < room.overlay.n; i++) if (room.overlay.cell[i] === c && room.overlay.kind[i] === KIND_GATE) return 1;
        return 0;
    };

    /** Power-on to the start: §6.1 + ARRIVE(start) (hosted), or the §8 timeout (vanilla). */
    rig.boot = () => {
        rig.until(() => mb(MBF.rom_state) === RS.BOOT_WAIT, 30, 'BOOT_WAIT');
        const nonce = mb(MBF.boot_nonce);
        const magic = String.fromCharCode(mb(0), mb(1), mb(2), mb(3));
        if (magic !== 'APMB' || mb(MBF.mb_layout) !== 1 || nonce === 0) rig.divergences.push({ at: 'boot', magic, nonce });
        const startRoom = regionName.get(t.entranceRoom[t.startEntrance]);
        const sx = t.entranceX[t.startEntrance], sy = t.entranceY[t.startEntrance];
        // the JS side starts where the maze starts: Menu -> GameStart's room at its entrance
        const jsStart = exitTableStart(pk, startRoom);
        if (jsStart.x !== sx || jsStart.y !== sy || pk.ids.entrances.get(entranceName(startRoom, jsStart.x, jsStart.y)) !== t.startEntrance) {
            rig.divergences.push({ at: 'start', packed: { startRoom, sx, sy }, js: jsStart });
        }
        rig.js = createJsWalker(rooms, { vanilla, room: startRoom, x: jsStart.x, y: jsStart.y, carrier, startItems: t.startItems.map((id) => itemName.get(id)) });
        rig.tape.boot = { x: sx, y: sy, room: t.entranceRoom[t.startEntrance], entrance: t.startEntrance };
        if (vanilla) {
            // the boot wait, then the start room's load: as long as a hosted ARRIVE's (`settle`, 40 frames); a big Seedling
            // room (S9: L44/L57/L73/L98/L102) loads over more frames than the 10 this allowed before
            rig.until(() => mb(MBF.rom_state) === RS.VANILLA && dbg16(DBF.room) !== 0 && stableMirror(), num(L.boot_wait_frames) + 40, 'VANILLA');
            engineArrive(t, model, t.startEntrance);
        } else {
            rig.until(() => mb(MBF.rom_state) === RS.AWAIT_ARRIVAL, 5, 'AWAIT_ARRIVAL');
            rig.queue.push({ cmd: CMD_ARRIVE, arg: t.startEntrance, js: null });
            rig.sendNext();
            rig.settle('ARRIVE(start)');
        }
        rig.tally.rooms.add(model.room);
        rig.compare('start');
    };

    /**
     * S8: the whole rig at a quiescent point (the emulator's save state, the model, the JS walker, the host's own
     * fields) and back: a load puts every reference where the machine is. `rig.restore` is a WHOLE rewind (the host
     * included), unlike runSaveStateLeg's load, where the host keeps its received list and refills.
     */
    const HOST_KEYS = ['received', 'known', 'checks', 'newChecks', 'attached', 'nonce', 'lastTick', 'cmdSeq', 'lastLocSeq', 'pendingExit', 'pendingCross', 'answer', 'heldChecks', 'afterStay'];
    rig.snapshot = () => ({
        emu: emu.saveState(), model: structuredClone(model), js: rig.js && structuredClone({ ...rig.js, rooms: null }),
        host: host && structuredClone(Object.fromEntries(HOST_KEYS.map((k) => [k, host[k]]))), menuOpen: !!rig.menuOpen,
    });
    rig.restore = (sv) => {
        emu.loadState(sv.emu);
        Object.assign(model, structuredClone(sv.model));
        rig.js = sv.js && { ...structuredClone(sv.js), rooms };
        if (host) Object.assign(host, structuredClone(sv.host));
        rig.menuOpen = sv.menuOpen;
    };

    rig.result = (extra = {}) => {
        const stateNames = Object.fromEntries(Object.entries(RS).map(([n, v]) => [v, n]));
        const digest = rig.mailboxDigest();
        const modelDigest = rig.modelMailboxDigest();
        if (digest !== modelDigest) rig.divergences.push({ at: 'end', fields: ['mailbox_digest'], got: digest, want: modelDigest });
        rig.tape.tick_count = emu.frames;
        return {
            ...extra,
            gate_mode: gateMode === 1 ? 'HOST_GATES' : 'ROM_RULES',
            vanilla,
            transitions: rig.transitions.slice(0, 4).map((x) => `${stateNames[x.state]}@frame${x.frame}/tick${x.tick}`),
            ...rig.tally, rooms: rig.tally.rooms.size,
            goal: model.goal, goal_frame: rig.goalFrame, frames: emu.frames,
            mailbox_digest: digest,
            host: host && { attaches: host.attaches, resets: host.resets, ring_writes: host.ringWrites, resent: host.resent },
            divergences: rig.divergences,
            tape: rig.tape,
        };
    };
    return rig;
}

function totals(runs, fields) {
    const total = { runs: runs.length, divergences: 0 };
    for (const f of fields) total[f] = 0;
    for (const r of runs) {
        for (const f of fields) total[f] += r[f] ?? 0;
        total.divergences += r.divergences.length;
    }
    return total;
}
const TOTAL_FIELDS = ['moves', 'accepted', 'refused', 'ignored', 'gate_passes', 'gate_refusals', 'exits', 'arrives', 'stays', 'parks',
    'checks', 'grants', 'unknown_grants', 'step_refusal_agree', 'frames'];

function guarded(fn, label) {
    try { return fn(); } catch (e) { return { label, error: e.message, divergences: [{ error: e.message }] }; }
}

/**
 * S3a's leg: per inventory of the gate-item lattice and gate mode, one boot; the inventory
 * goes in through the ring after ARRIVE(start); then N seeded moves (S2's seeds and walk).
 */
export function runDifferential(o) {
    const world = buildWorld(o);
    const { built } = world;
    const pk = built.packed;
    const MOVES = o.moves ?? 1000;
    const SEED = o.seed ?? 1;
    const gateItems = new Map();
    for (const g of pk.manifest.gates) ruleItemCounts(g.rule, 'nesMazeDiff', gateItems);
    const latticeItems = [...gateItems.entries()].map(([name, max]) => ({ name, id: pk.ids.items.get(name), max })).filter((i) => i.id !== undefined) // S10: an item the world lacks is never held
        .sort((a, b) => a.id - b.id);
    const inventories = [];
    (function walk(i, acc) {
        if (i === latticeItems.length) { inventories.push([...acc]); return; }
        for (let c = 0; c <= latticeItems[i].max; c++) { acc.push(c); walk(i + 1, acc); acc.pop(); }
    })(0, []);
    const invs = inventories.slice(0, o.maxInventories || Infinity);
    const runs = [];
    for (const gm of o.gateModes ?? [0]) {
        invs.forEach((inv, invIndex) => {
            const res = guarded(() => {
                const rig = createRig(world, { gateMode: gm, maxDivergences: o.maxDivergences });
                rig.boot();
                latticeItems.forEach((it, k) => { for (let c = 0; c < inv[k]; c++) rig.grant(it.id); });
                const r = mulberry32((SEED * 0x9E3779B1 + invIndex * 7919 + gm * 104729) >>> 0);
                for (let k = 1; k <= MOVES && rig.divergences.length < (o.maxDivergences ?? 5); k++) rig.press(Math.floor(r() * 5));
                return rig.result({ inventory: Object.fromEntries(latticeItems.map((it, i) => [it.name, inv[i]])) });
            }, `inv ${invIndex}`);
            runs.push(res);
            o.onRun?.(res);
        });
    }
    return {
        rom_id: pk.manifest.rom_id, data_bytes: pk.bytes.length, data_slot_capacity: num(o.layout.data_slot.max_size),
        header_prg_offset: built.scan.offset, mailbox_bytes: built.mailbox.total, mutation: world.mutation,
        lattice_items: latticeItems.map((x) => `${x.name}#${x.id}<=${x.max}`), inventories: invs.length,
        total: totals(runs, TOTAL_FIELDS), runs,
    };
}

/** The AP item of every location (this player's own), by location id. */
function locationItems(world) {
    const pk = world.built.packed;
    const out = new Map();
    for (const e of sphereOrderAll(world.rules)) {
        const id = pk.ids.locations.get(e.location);
        if (id && e.item) out.set(id, pk.ids.items.get(e.item));
    }
    return out;
}
function sphereOrderAll(rules, player = '1') {
    const out = [];
    for (const r of Object.values(rules.regions?.[player] ?? {})) {
        for (const l of r.locations ?? []) {
            const own = l.item?.player === undefined || String(l.item.player) === String(player);
            out.push({ location: l.name, item: own ? l.item?.name ?? null : null });
        }
    }
    return out;
}

/** The server: every new check is echoed back as that location's own item, through the ring. */
function serverEcho(rig, items) {
    for (const loc of rig.host.takeChecks()) {
        const item = items.get(loc);
        if (item) rig.grant(item);
    }
}

/**
 * (a) The sphere walk: findPath to each location in sphere_log order (sphereWalk.mjs);
 * every check is echoed back by the host as that location's item. Must end with goal = 1.
 */
export function runSphereWalk(o) {
    const world = o.world ?? buildWorld(o);
    return guarded(() => {
        const rig = createRig(world, { gateMode: o.gateMode ?? 0, maxDivergences: o.maxDivergences });
        const items = locationItems(world);
        const order = sphereOrder(world.rules);
        rig.boot();
        let legs = 0;
        for (const step of order) {
            const at = { room: rig.js.room, x: rig.js.state.player_pos.x, y: rig.js.state.player_pos.y };
            if (rig.js.checked.has(step.location)) continue; // checked on the way to an earlier one
            const leg = planLeg(rig.rooms, at, step.location, rig.held(), rig.pk.input.carrier);
            if (!leg) { rig.divergences.push({ at: 'plan', location: step.location, sphere: step.sphere }); break; }
            legs += 1;
            for (const input of leg.inputs) {
                const r = rig.press(input);
                if (r === null) { rig.divergences.push({ at: 'walk', location: step.location, fields: ['refused on a planned step'] }); break; }
                serverEcho(rig, items);
            }
            if (rig.divergences.length) break;
        }
        return rig.result({ leg: 'sphere', locations: order.length, legs });
    }, 'sphere');
}

/**
 * (b) Seeded random walks with a random grant schedule: per move, with probability
 * `grantRate`, the host grants a random item id (now and then one the ROM does not know).
 * Exits are answered with the vanilla ARRIVE.
 */
export function runRandomWalks(o) {
    const world = o.world ?? buildWorld(o);
    const t = unpackWorld(world.built.packed.bytes);
    const runs = [];
    const keepTapes = o.keepTapes ?? 'failing';
    for (let w = 0; w < (o.walks ?? 10); w++) {
        const res = guarded(() => {
            const rig = createRig(world, { gateMode: o.gateMode ?? 0, maxDivergences: o.maxDivergences });
            const r = mulberry32(((o.seed ?? 1) * 0x85EBCA6B + w * 0xC2B2AE35) >>> 0);
            rig.boot();
            for (let k = 0; k < (o.moves ?? 100) && rig.divergences.length === 0; k++) {
                if (r() < (o.grantRate ?? 0.05)) {
                    const unknown = r() < 0.1;
                    rig.grant(unknown ? t.itemCount + 1 + Math.floor(r() * 3) : 1 + Math.floor(r() * t.itemCount));
                }
                rig.press(Math.floor(r() * 5));
            }
            return rig.result({ leg: 'random', walk: w });
        }, `walk ${w}`);
        if (keepTapes !== 'all' && !(keepTapes === 'failing' && res.divergences.length)) delete res.tape;
        runs.push(res);
        o.onRun?.(res);
    }
    return { rom_id: world.built.packed.manifest.rom_id, mutation: world.mutation, total: totals(runs, TOTAL_FIELDS), runs };
}

/** Vanilla (no host): a scripted walk to every location in sphere order, so to the goal. */
export function runVanillaWalk(o) {
    const world = o.world ?? buildWorld(o);
    return guarded(() => {
        const rig = createRig(world, { vanilla: true, maxDivergences: o.maxDivergences });
        const order = sphereOrder(world.rules);
        rig.boot();
        for (const step of order) {
            if (rig.js.checked.has(step.location)) continue;
            const at = { room: rig.js.room, x: rig.js.state.player_pos.x, y: rig.js.state.player_pos.y };
            const leg = planLeg(rig.rooms, at, step.location, rig.held(), rig.pk.input.carrier);
            if (!leg) { rig.divergences.push({ at: 'plan', location: step.location }); break; }
            for (const input of leg.inputs) {
                if (rig.press(input) === null) { rig.divergences.push({ at: 'walk', location: step.location }); break; }
            }
            if (rig.divergences.length) break;
        }
        const vg = num(world.layout.debug_mirror.offset) + num(world.layout.debug_mirror.fields.vanilla_grants);
        const vanillaGrants = rig.emu.readMem(SPACE_PRG_RAM, vg) | (rig.emu.readMem(SPACE_PRG_RAM, vg + 1) << 8);
        return rig.result({ leg: 'vanilla', locations: order.length, vanilla_grants: vanillaGrants, model_vanilla_grants: rig.model.vanillaGrants });
    }, 'vanilla');
}

/** Exits answered in turn with ARRIVE, STAY, and PARK then ARRIVE; random moves and grants. */
export function runStayParkWalk(o) {
    const world = o.world ?? buildWorld(o);
    const t = unpackWorld(world.built.packed.bytes);
    return guarded(() => {
        const rig = createRig(world, { exits: 'cycle', maxDivergences: o.maxDivergences });
        const r = mulberry32(((o.seed ?? 1) * 0x27D4EB2F) >>> 0);
        rig.boot();
        for (let k = 0; k < (o.moves ?? 300) && rig.divergences.length === 0; k++) {
            if (r() < 0.03) rig.grant(1 + Math.floor(r() * t.itemCount));
            rig.press(Math.floor(r() * 5));
        }
        return rig.result({ leg: 'stay-park' });
    }, 'stay-park');
}

/**
 * EXIT_PENDING and a save state (spec §7): walk until an exit is pending; an input then
 * is ignored; save; answer ARRIVE, play on and grant; load the state; the host's
 * afterLoadState must resend its answer with a new cmd_seq and refill the ring; the ROM
 * then equals the model restored to the save point plus the resent answer and the grants.
 */
export function runSaveStateLeg(o) {
    const world = o.world ?? buildWorld(o);
    const t = unpackWorld(world.built.packed.bytes);
    return guarded(() => {
        const rig = createRig(world, { exits: 'manual', maxDivergences: o.maxDivergences });
        const r = mulberry32(((o.seed ?? 1) * 0x165667B1) >>> 0);
        rig.boot();
        for (let id = 1; id <= t.itemCount; id++) rig.grant(id); // every gate open: an exit is in reach
        let guard = 0;
        while (!rig.host.pendingExit && guard++ < 5000) {
            rig.press(Math.floor(r() * 4));
            rig.until(() => rig.emu.readMem(SPACE_PRG_RAM, num(world.layout.debug_mirror.offset)) % 2 === 0, 5, 'mirror');
            if (rig.model.romState !== RS_EXIT_PENDING) rig.settle('settle');
            rig.frame();
        }
        if (!rig.host.pendingExit) throw new Error('no exit reached');
        rig.compare('EXIT_PENDING');
        const exitNow = rig.lastExit;
        const pendingId = rig.host.pendingExit;
        rig.press(0); // frozen: ignored
        const saved = { emu: rig.emu.saveState(), model: structuredClone(rig.model), js: structuredClone({ ...rig.js, rooms: null }) };
        // answer, play on, grant two items
        rig.queue.push({ cmd: CMD_ARRIVE, arg: rig.pk.ids.entrances.get(exitNow.arrival.entrance), js: () => jsArrive(rig.js, exitNow.arrival) });
        rig.sendNext();
        rig.settle('answered');
        rig.compare('answered');
        rig.exitsPolicy = 'vanilla-arrive';
        for (let k = 0; k < 10; k++) rig.press(Math.floor(r() * 5));
        rig.grant(1 + Math.floor(r() * t.itemCount));
        rig.grant(1 + Math.floor(r() * t.itemCount));
        const extra = rig.host.received.slice(saved.model.itemsProcessed);
        // the play-on may cross ANOTHER exit: then the host's last answer is that exit's, and after the load it
        // (rightly) does not resend it for the saved exit — the caller answers anew (S4: seed-dependent, measured)
        const answerKept = rig.host.answer?.exit === pendingId;
        // load
        rig.emu.loadState(saved.emu);
        Object.assign(rig.model, structuredClone(saved.model));
        rig.js = { ...structuredClone(saved.js), rooms: rig.rooms };
        rig.rewound = true;
        rig.host.afterLoadState();
        const resent = rig.host.resent;
        engineCommand(t, rig.model, CMD_ARRIVE, rig.pk.ids.entrances.get(exitNow.arrival.entrance));
        jsArrive(rig.js, exitNow.arrival);
        rig.settle('after load');
        for (const id of extra) { engineApplyItem(t, rig.model, id); jsGrant(rig.js, rig.world.built.packed.manifest.items.find((i) => i.id === id).name); }
        rig.compare('after load + resend + refill');
        for (let k = 0; k < 20; k++) rig.press(Math.floor(r() * 5));
        const res = rig.result({ leg: 'save-state', resent, refilled: extra.length, answer_kept: answerKept });
        delete res.tape; // a load rewinds the machine: this run is not a tape
        return res;
    }, 'save-state');
}

/**
 * S8: the EXHAUSTIVE pad leg. For every subset of the world's items (granted after boot; gate modes alternate by
 * subset), a breadth-first walk over the ROM's reachable states: each state is an emulator save state with the model,
 * the JS walker and the host beside it; from each, every pad event (the d-pad; with item actions also B + d-pad, A
 * and Select) is pressed and the ROM compared with the model and the model with `step` (rig.compare). A state is the
 * model's (room, x, y, facing, selection, blocks, latched, broken, checks, rom_state); an exit is pressed and compared,
 * never walked through. `cap` bounds the states per subset (a cap that is reached is reported, not hidden).
 */
export function runExhaustivePad(world, o = {}) {
    const t = unpackWorld(world.built.packed.bytes);
    const items = world.built.packed.manifest.items.filter((it) => !it.retired).map((it) => it.id);
    const actions = (world.built.packed.manifest.actions?.length ?? 0) > 0;
    const events = [0, 1, 2, 3].map((dir) => ({ dir }));
    if (actions) events.push(...[0, 1, 2, 3].map((dir) => ({ dir, bHeld: true })), { a: true }, { select: true });
    const cap = o.cap ?? 20000;
    const out = { subsets: 0, states: 0, presses: 0, capped: 0, divergences: [], pushes: 0, sinks: 0, latches: 0, refused: 0, exits: 0 };
    // o.subsets: the inventories to walk (each a list of item ids); 'ends' = none and all; default every subset
    const subsets = o.subsets === 'ends' ? [[], items]
        : o.subsets ?? [...Array(1 << items.length).keys()].map((m) => items.filter((_, i) => (m >> i) & 1));
    subsets.forEach((held, si) => {
        const rig = createRig(world, { exits: 'manual', gateMode: o.gateMode ?? (si & 1), maxDivergences: 3 });
        rig.boot();
        for (const id of held) rig.grant(id);
        const key = () => {
            const m = rig.model;
            return [m.romState, m.room, m.x, m.y, m.facing, m.sel, [...m.blocks].join('.'), [...m.latched].join('.'), [...m.broken].join('.'), [...m.locChecked].join('.')].join('|');
        };
        const snap = rig.snapshot, load = rig.restore;
        const seen = new Set([key()]);
        const queue = [snap()];
        while (queue.length && rig.divergences.length === 0) {
            const sv = queue.shift();
            for (const ev of events) {
                load(sv);
                rig.pad(ev);
                out.presses += 1;
                if (rig.divergences.length) break;
                if (rig.model.romState === RS_EXIT_PENDING) { out.exits += 1; continue; }
                const k = key();
                if (seen.has(k)) continue;
                if (seen.size >= cap) { out.capped += 1; continue; }
                seen.add(k);
                queue.push(snap());
            }
        }
        out.subsets += 1;
        out.states += seen.size;
        for (const f of ['pushes', 'sinks', 'latches', 'refused']) out[f] += rig.tally[f] ?? 0;
        out.divergences.push(...rig.divergences.map((d) => ({ held, ...d })));
    });
    return out;
}

/**
 * Replay a tape (tape-envelope.md; game "apnes-maze"): its inputs and grants at their
 * frames, its host policy for exits. Returns the run (divergences, tallies, digest).
 */
export function runTape(tape, o) {
    if (tape.game !== TAPE_GAME || tape.tape_version !== TAPE_VERSION) throw new Error(`runTape: not an ${TAPE_GAME} v${TAPE_VERSION} tape`);
    const world = o.world ?? buildWorld(o);
    if (tape.world?.rom_id && tape.world.rom_id !== world.built.packed.manifest.rom_id) {
        throw new Error(`runTape: the tape was made for rom_id ${tape.world.rom_id}, this world is ${world.built.packed.manifest.rom_id}`);
    }
    return guarded(() => {
        const rig = createRig(world, {
            vanilla: tape.host?.mode === 'vanilla', gateMode: tape.host?.gate_mode ?? 0, exits: tape.host?.exits ?? 'vanilla-arrive',
            maxDivergences: o.maxDivergences,
        });
        rig.boot();
        const events = [
            ...tape.inputs.map((s) => ({ tick: s.from, press: TAPE_KEYS.indexOf(s.key) })),
            ...(tape.grants ?? []).map((g) => ({ tick: g.tick, grant: g.item })),
        ].sort((a, b) => a.tick - b.tick);
        for (const e of events) {
            while (rig.emu.frames < e.tick) rig.frame();
            if (rig.emu.frames !== e.tick) { rig.divergences.push({ at: 'tape', fields: ['tick'], want: e.tick, got: rig.emu.frames }); break; }
            if (e.press !== undefined) {
                if (e.press < 0) throw new Error('runTape: unknown key');
                rig.press(e.press);
            } else rig.grant(e.grant);
            if (rig.divergences.length) break;
        }
        while (rig.emu.frames < tape.tick_count) rig.frame();
        return rig.result({ leg: 'tape' });
    }, 'tape');
}
