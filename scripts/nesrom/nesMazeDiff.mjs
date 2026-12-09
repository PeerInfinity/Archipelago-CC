/**
 * nesMazeDiff.mjs — the ROM differential (nes-maze-rom S3a; S2's harness/diff.mjs, ported
 * into Archipelago-CC over the nesEmulator adapter).
 *
 * The ROM (engine release + world, built by nesRom/romImage.js) runs in the emulator; the
 * SAME inputs go to two references:
 *   (1) nesRom/packedStepper.js over the same packed bytes (the engine's executable spec);
 *   (2) mazeRoom/mazeRoomEngine.js `step(world, state, input, inventoryOverride)` (the JS
 *       maze engine, the arc's reference), one room world per region.
 * After every input the ROM's debug mirror must equal both: room, x, y, step counter,
 * refusal; and packedStepper's location/exit report, the room's gate_open bits and the
 * held inventory. Walls and gates only (S3a): items, the ring, exits-as-protocol and the
 * goal are S3b. An accepted step onto an exit is answered by the host with ARRIVE(the
 * exit's vanilla entrance), a forced warp (spec §6.2), so the walk covers other rooms.
 *
 * Per inventory of the lattice (every count 0..max of every item a gate names; the
 * all-zero inventory first) and gate mode, one fresh boot: BOOTING -> BOOT_WAIT, the spec
 * §6.1 host side (loc_known, gate_mode, gates, the harness inventory, items_sent = 0,
 * host_ack LAST), AWAIT_ARRIVAL, ARRIVE(start) -> PLAYING, then N seeded inputs
 * (mulberry32), one joypad press each.
 *
 * Node only (the adapter imports jsnes); no browser, no box lock.
 */
import { createNesEmulator, SPACE_PRG_RAM } from '../../frontend/modules/nesEmulator/nesEmulator.js';
import { buildRomImage } from '../../frontend/modules/nesRom/romImage.js';
import { unpackWorld } from '../../frontend/modules/nesRom/packWorld.js';
import { arrive, gateOpen, IN_WAIT, stepPacked } from '../../frontend/modules/nesRom/packedStepper.js';
import { ruleItemCounts, OP_AND, OP_HAS, OP_OR, OP_TRUE } from '../../frontend/modules/nesRom/ruleBytecode.js';
import { KIND_GATE } from '../../frontend/modules/nesRom/dataFormat.js';
import {
    createState, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, step,
} from '../../frontend/modules/mazeRoom/mazeRoomEngine.js';

const INPUT_NAMES = ['N', 'E', 'S', 'W', 'WAIT'];
const JS_INPUTS = [INPUT_N, INPUT_E, INPUT_S, INPUT_W, INPUT_WAIT];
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
        const s = arrive(t, t.startEntrance, 0);
        const room = t.rooms[s.room - 1];
        const cell = s.y * room.width + s.x + 1;
        if (room.walls[cell]) throw new Error('wallBit mutant: the cell east of the start is already a wall');
        const wallsOff = readWallsOffset(built.packed.bytes, s.room);
        const at = layout.image.data_slot_file_offset + wallsOff + (cell >> 3);
        const out = Uint8Array.from(image);
        out[at] ^= 1 << (cell & 7);
        return { image: out, what: `room ${s.room} cell ${cell} (east of the start) floor -> wall, data byte ${wallsOff + (cell >> 3)}` };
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

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let x = a;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * @param {{ engine: Uint8Array, layout: object, rules: object, moves?: number, seed?: number,
 *           gateModes?: number[], maxInventories?: number, mutant?: string, maxDivergences?: number }} o
 */
export function runDifferential(o) {
    const { engine, layout: L, rules } = o;
    const MOVES = o.moves ?? 1000;
    const SEED = o.seed ?? 1;
    const GATE_MODES = o.gateModes ?? [0];
    const MAX_DIV = o.maxDivergences ?? 5;
    const built = buildRomImage({ engine, layout: L, rules });
    let rom = built.bytes;
    let mutation = null;
    if (o.mutant) {
        if (!MUTANTS[o.mutant]) throw new Error(`runDifferential: unknown mutant ${o.mutant}`);
        ({ image: rom, what: mutation } = MUTANTS[o.mutant](rom, built, L));
    }
    const { packed } = built;
    const t = unpackWorld(packed.bytes);
    const mbl = built.mailbox;
    const MBF = Object.fromEntries(Object.entries(L.mailbox.fixed).map(([k, v]) => [k, num(v)]));
    const DBF = Object.fromEntries(Object.entries(L.debug_mirror.fields).map(([k, v]) => [k, num(v)]));
    const RS = L.rom_states;
    const MB = num(L.mailbox.offset), DBG = num(L.debug_mirror.offset), HINV = num(L.harness_inventory.offset);

    // the JS maze worlds, by packed room id
    const roomWorld = new Map();
    for (const [name, world] of packed.input.rooms) roomWorld.set(packed.ids.regions.get(name), world);

    // the inventory lattice
    const gateItems = new Map();
    for (const g of packed.manifest.gates) ruleItemCounts(g.rule, 'nesMazeDiff', gateItems);
    const latticeItems = [...gateItems.entries()].map(([name, max]) => ({ name, id: packed.ids.items.get(name), max }))
        .sort((a, b) => a.id - b.id);
    const inventories = [];
    (function walk(i, acc) {
        if (i === latticeItems.length) { inventories.push([...acc]); return; }
        for (let c = 0; c <= latticeItems[i].max; c++) { acc.push(c); walk(i + 1, acc); acc.pop(); }
    })(0, []);
    const invs = inventories.slice(0, o.maxInventories || Infinity);

    function runOne(invIndex, inv, gateMode) {
        const counts = new Uint8Array(t.itemCount + 1);
        latticeItems.forEach((it, k) => { counts[it.id] = inv[k]; });
        const override = new Map(latticeItems.filter((it, k) => inv[k] > 0).map((it) => [it.name, counts[it.id]]));
        const gateBits = new Uint8Array(Math.max(1, (t.gateCount + 7) >> 3));
        for (let id = 1; id <= t.gateCount; id++) if (gateOpen(t, id, counts)) gateBits[(id - 1) >> 3] |= 1 << ((id - 1) & 7);

        const emu = createNesEmulator(rom);
        const mb = (off) => emu.readMem(SPACE_PRG_RAM, MB + off);
        const mb16 = (off) => mb(off) | (mb(off + 1) << 8);
        const mb32 = (off) => (mb16(off) | (mb16(off + 2) << 16)) >>> 0;
        const setMb = (off, v) => emu.writeMem(SPACE_PRG_RAM, MB + off, v & 0xFF);
        const dbg = (off) => emu.readMem(SPACE_PRG_RAM, DBG + off);
        const dbg16 = (off) => dbg(off) | (dbg(off + 1) << 8);
        const dbg32 = (off) => (dbg16(off) | (dbg16(off + 2) << 16)) >>> 0;
        const divergences = [];
        const transitions = [];
        let lastState = -1;
        const frame = () => {
            emu.frame();
            const s = mb(MBF.rom_state);
            if (s !== lastState) { transitions.push({ frame: emu.frames, state: s, tick: mb32(MBF.tick) }); lastState = s; }
        };
        const until = (cond, max, what) => {
            for (let i = 0; i < max; i++) { if (cond()) return; frame(); }
            if (!cond()) throw new Error(`timed out after ${max} frames waiting for ${what} (rom_state ${mb(MBF.rom_state)}, engine_error ${dbg(DBF.engine_error)})`);
        };
        const stableMirror = () => (dbg(DBF.seq) & 1) === 0;

        until(() => mb(MBF.rom_state) === RS.BOOT_WAIT, 30, 'BOOT_WAIT');
        const nonce = mb(MBF.boot_nonce);
        const boot = { nonce, magic: String.fromCharCode(mb(0), mb(1), mb(2), mb(3)), layout: mb(MBF.mb_layout) };
        if (boot.magic !== 'APMB' || boot.layout !== 1 || nonce === 0) divergences.push({ at: 'boot', boot });
        for (let i = 0; i < mbl.sizes.loc_known; i++) setMb(mbl.offsets.loc_known + i, 0);
        setMb(MBF.gate_mode, gateMode);
        if (gateMode === 1) for (let i = 0; i < mbl.sizes.gates; i++) setMb(mbl.offsets.gates + i, gateBits[i]);
        emu.writeMem(SPACE_PRG_RAM, HINV, num(L.harness_inventory.enable_magic));
        for (let id = 1; id <= t.itemCount; id++) emu.writeMem(SPACE_PRG_RAM, HINV + id, counts[id]);
        setMb(MBF.items_sent, 0); setMb(MBF.items_sent + 1, 0);
        setMb(MBF.host_ack, nonce);
        until(() => mb(MBF.rom_state) === RS.AWAIT_ARRIVAL, 5, 'AWAIT_ARRIVAL');

        let cmdSeq = 0;
        const sendArrive = (entrance) => {
            setMb(MBF.cmd_arg, entrance & 0xFF); setMb(MBF.cmd_arg + 1, entrance >> 8);
            setMb(MBF.cmd, 1);
            cmdSeq = (cmdSeq + 1) & 0xFF;
            setMb(MBF.cmd_seq, cmdSeq);
            until(() => mb(MBF.cmd_ack) === cmdSeq && stableMirror(), 10, `cmd_ack ${cmdSeq}`);
            frame();
        };
        // the JS maze state: one room world at a time; the step counter carries across rooms
        const jsArrive = (st) => {
            const js = createState(roomWorld.get(st.room));
            js.player_pos = { x: st.x, y: st.y };
            js.turn = st.turn;
            return js;
        };

        let s = arrive(t, t.startEntrance, 0);
        let js = jsArrive(s);
        sendArrive(t.startEntrance);
        if (mb(MBF.rom_state) !== RS.PLAYING) divergences.push({ at: 'arrive(start)', rom_state: mb(MBF.rom_state) });

        const expectGateBits = (room) => {
            const bits = new Uint8Array(num(L.debug_mirror.fields.gate_bits_size));
            const ov = t.rooms[room - 1].overlay;
            for (let i = 0; i < ov.n; i++) {
                if (ov.kind[i] !== KIND_GATE) continue;
                const id = ov.arg[i];
                if (gateOpen(t, id, counts, gateMode, gateBits)) bits[(id - 1) >> 3] |= 1 << ((id - 1) & 7);
            }
            return bits;
        };
        const compare = (k, label, expect, jsState) => {
            const got = {
                rom_state: dbg(DBF.rom_state), room: dbg16(DBF.room), x: dbg(DBF.x), y: dbg(DBF.y), step: dbg32(DBF.step),
                refused: dbg(DBF.last_refused), loc: dbg16(DBF.last_loc), exit: dbg16(DBF.last_exit), exitEntrance: dbg16(DBF.last_exit_entrance),
                gate_mode: dbg(DBF.gate_mode), engine_error: dbg(DBF.engine_error),
                mb_step: mb32(MBF.step), mb_region: mb16(MBF.region_id), mb_x: mb(MBF.player_x), mb_y: mb(MBF.player_y), mb_state: mb(MBF.rom_state),
            };
            const want = {
                rom_state: RS.PLAYING, room: expect.room, x: expect.x, y: expect.y, step: expect.turn,
                refused: expect.refused, loc: expect.loc, exit: expect.exit, exitEntrance: expect.exitEntrance,
                gate_mode: gateMode, engine_error: 0,
                mb_step: expect.turn, mb_region: expect.room, mb_x: expect.x, mb_y: expect.y, mb_state: RS.PLAYING,
            };
            const bad = Object.keys(want).filter((f) => got[f] !== want[f]);
            // reference (2): the JS maze engine's state
            if (jsState.player_pos.x !== got.x || jsState.player_pos.y !== got.y) bad.push('step:pos');
            if (jsState.turn !== got.step) bad.push('step:turn');
            const gb = expectGateBits(expect.room);
            for (let i = 0; i < gb.length; i++) if (dbg(DBF.gate_bits + i) !== gb[i]) { bad.push(`gate_bits[${i}]`); break; }
            for (let id = 1; id <= 255; id++) {
                const w = id <= t.itemCount ? counts[id] : 0;
                if (dbg(DBF.inventory + id) !== w) { bad.push(`inventory[${id}]`); break; }
            }
            if (bad.length) divergences.push({ k, label, fields: bad, got, want, js: { ...jsState.player_pos, turn: jsState.turn } });
        };
        compare(0, 'arrive(start)', { ...s, refused: 0, loc: 0, exit: 0, exitEntrance: 0 }, js);

        const r = mulberry32((SEED * 0x9E3779B1 + invIndex * 7919 + gateMode * 104729) >>> 0);
        const gateCellOf = (st, input) => {
            if (input > 3) return 0;
            const room = t.rooms[st.room - 1];
            const nx = st.x + [0, 1, 0, -1][input], ny = st.y + [-1, 0, 1, 0][input];
            if (nx < 0 || ny < 0 || nx >= room.width || ny >= room.height) return 0;
            const c = ny * room.width + nx;
            if (room.walls[c]) return 0;
            for (let i = 0; i < room.overlay.n; i++) if (room.overlay.cell[i] === c && room.overlay.kind[i] === KIND_GATE) return 1;
            return 0;
        };
        const tally = { moves: 0, accepted: 0, refused: 0, waits: 0, gate_passes: 0, gate_refusals: 0, warps: 0, step_refusal_agree: 0, rooms: new Set([s.room]) };
        for (let k = 1; k <= MOVES; k++) {
            const input = Math.floor(r() * 5);
            const want = stepPacked(t, s, input, counts, gateMode, gateBits);
            const jsNext = step(roomWorld.get(s.room), js, JS_INPUTS[input], override);
            if ((want === null) !== (jsNext === null)) {
                divergences.push({ k, label: INPUT_NAMES[input], fields: ['step:refusal'], packed: want, js: jsNext && { ...jsNext.player_pos, turn: jsNext.turn } });
            } else tally.step_refusal_agree += 1;
            if (gateCellOf(s, input)) { if (want === null) tally.gate_refusals += 1; else tally.gate_passes += 1; }
            const before = dbg16(DBF.inputs);
            const btn = L.inputs.buttons[INPUT_NAMES[input]];
            emu.setButtons([btn]); frame();
            emu.setButtons([]); frame();
            until(() => dbg16(DBF.inputs) === ((before + 1) & 0xFFFF) && stableMirror(), 10, `input ${k}`);
            tally.moves += 1;
            if (input === IN_WAIT) tally.waits += 1;
            if (want === null) {
                tally.refused += 1;
                compare(k, `${INPUT_NAMES[input]} (refused)`, { ...s, refused: 1, loc: 0, exit: 0, exitEntrance: 0 }, js);
            } else {
                tally.accepted += 1;
                if (jsNext) js = jsNext;
                compare(k, INPUT_NAMES[input], { ...want, refused: 0 }, js);
                s = { room: want.room, x: want.x, y: want.y, turn: want.turn };
                if (want.exit && want.exitEntrance) {
                    s = arrive(t, want.exitEntrance, s.turn);
                    js = jsArrive(s);
                    sendArrive(want.exitEntrance);
                    tally.warps += 1;
                    tally.rooms.add(s.room);
                    compare(k, `warp ARRIVE(${want.exitEntrance})`, { ...s, refused: 0, loc: want.loc, exit: want.exit, exitEntrance: want.exitEntrance }, js);
                }
            }
            if (divergences.length >= MAX_DIV) break;
        }
        const stateNames = Object.fromEntries(Object.entries(RS).map(([n, v]) => [v, n]));
        return {
            inventory: Object.fromEntries(latticeItems.map((it, i) => [it.name, inv[i]])),
            gate_mode: gateMode === 1 ? 'HOST_GATES' : 'ROM_RULES',
            boot, transitions: transitions.map((x) => `${stateNames[x.state]}@frame${x.frame}/tick${x.tick}`),
            ...tally, rooms: tally.rooms.size, frames: emu.frames, divergences,
        };
    }

    const runs = [];
    const total = { runs: 0, moves: 0, accepted: 0, refused: 0, gate_passes: 0, gate_refusals: 0, warps: 0, step_refusal_agree: 0, divergences: 0 };
    for (const gm of GATE_MODES) {
        invs.forEach((inv, i) => {
            let res;
            try { res = runOne(i, inv, gm); } catch (e) { res = { inventory: inv, gate_mode: gm, error: e.message, divergences: [{ error: e.message }] }; }
            runs.push(res);
            total.runs += 1;
            for (const f of ['moves', 'accepted', 'refused', 'gate_passes', 'gate_refusals', 'warps', 'step_refusal_agree']) total[f] += res[f] ?? 0;
            total.divergences += res.divergences.length;
            o.onRun?.(res);
        });
    }
    return {
        rom_id: built.manifest.rom_id,
        data_bytes: packed.bytes.length,
        data_slot_capacity: num(L.data_slot.max_size),
        header_prg_offset: built.scan.offset,
        mailbox_bytes: mbl.total,
        mutation,
        lattice_items: latticeItems.map((x) => `${x.name}#${x.id}<=${x.max}`),
        inventories: invs.length,
        total,
        runs,
    };
}
