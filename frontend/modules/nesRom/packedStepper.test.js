/**
 * Acceptance 3 (S1 brief): over EVERY reachable (state, input) of every room —
 * BFS from the room's entrance and from every arrival cell — and every
 * inventory of the room's gate-item lattice (passed to `step` as
 * `inventoryOverride`), the packed stepper's next state equals
 * `mazeRoomEngine.step`'s: position, turn, refusal. The location and exit a
 * step lands on are reported as the maze world reports them.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    createState, getExitAt, getItem, INPUT_E, INPUT_N, INPUT_S, INPUT_W, INPUT_WAIT, posKey, step,
} from '../mazeRoom/mazeRoomEngine.js';
import { packWorld, unpackWorld } from './packWorld.js';
import { ruleItemCounts } from './ruleBytecode.js';
import {
    arrive, gateOpen, GATE_MODE_HOST_GATES, IN_E, IN_N, IN_S, IN_W, IN_WAIT, stepPacked,
} from './packedStepper.js';
import { exitName } from './exitTable.js';
import { nesArtSourcesSync } from '../../../scripts/nesrom/nesArt.mjs';

/** packWorld with the world's own art sources (S3c: format 2 carries the art). */
const packArt = (rules, opts = {}) => packWorld(rules, { art: nesArtSourcesSync(rules), ...opts });

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const WORLDS = ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1'];
const INPUTS = [[INPUT_N, IN_N], [INPUT_E, IN_E], [INPUT_S, IN_S], [INPUT_W, IN_W], [INPUT_WAIT, IN_WAIT]];

function* lattice(itemCounts) {
    const names = [...itemCounts.keys()];
    const counts = new Array(names.length).fill(0);
    for (;;) {
        yield new Map(names.map((n, i) => [n, counts[i]]));
        let i = 0;
        while (i < names.length && counts[i] === itemCounts.get(names[i])) { counts[i] = 0; i++; }
        if (i === names.length) return;
        counts[i]++;
    }
}

/** Run the differential over one packed world; returns counts and the divergences. */
function differential(packed) {
    const { bytes, manifest, ids, input, built } = packed;
    const t = unpackWorld(bytes);
    const byId = (table) => new Map(table.map((e) => [e.id, e]));
    const locs = byId(manifest.locations), exits = byId(manifest.exits), items = byId(manifest.items);
    const divergences = [];
    let transitions = 0, refusals = 0, locHits = 0, exitHits = 0, inventories = 0;
    for (const [room, world] of input.rooms) {
        const roomId = ids.regions.get(room);
        const itemCounts = new Map();
        for (const g of built.gatesByRoom.get(room)) ruleItemCounts(g.rule, 'test', itemCounts);
        const starts = manifest.entrances.filter((e) => e.region === roomId).map((e) => arrive(t, e.id));
        starts.push({ room: roomId, x: world.entrance.x, y: world.entrance.y, turn: 0 });
        for (const inv of lattice(itemCounts)) {
            inventories++;
            const mazeInv = new Map([...inv].filter(([, c]) => c > 0));
            const counts = new Uint8Array(t.itemCount + 1);
            for (const [n, c] of inv) counts[ids.items.get(n)] = c;
            const seen = new Set();
            const queue = [];
            for (const s of starts) {
                const k = posKey(s.x, s.y);
                if (!seen.has(k)) { seen.add(k); queue.push({ x: s.x, y: s.y }); }
            }
            while (queue.length) {
                const at = queue.shift();
                const js0 = createState(world);
                js0.player_pos = { x: at.x, y: at.y };
                for (const [jsIn, pkIn] of INPUTS) {
                    transitions++;
                    const js = step(world, js0, jsIn, mazeInv);
                    const pk = stepPacked(t, { room: roomId, x: at.x, y: at.y, turn: 0 }, pkIn, counts);
                    const where = `${room} (${at.x},${at.y}) ${jsIn} ${JSON.stringify([...inv])}`;
                    if ((js === null) !== (pk === null)) { divergences.push(`${where}: step ${js ? 'moves' : 'refuses'}, packed ${pk ? 'moves' : 'refuses'}`); continue; }
                    if (js === null) { refusals++; continue; }
                    if (js.player_pos.x !== pk.x || js.player_pos.y !== pk.y || js.turn !== pk.turn || pk.room !== roomId) {
                        divergences.push(`${where}: step → (${js.player_pos.x},${js.player_pos.y}) t${js.turn}, packed → (${pk.x},${pk.y}) t${pk.turn}`);
                        continue;
                    }
                    if (jsIn !== INPUT_WAIT) {
                        // the location and exit on the landing cell, as the maze world reports them
                        const wantLoc = world.itemLocationNames.get(posKey(pk.x, pk.y)) ?? null;
                        const gotLoc = pk.loc ? locs.get(pk.loc).name : null;
                        if (wantLoc !== gotLoc) divergences.push(`${where}: location ${wantLoc} vs ${gotLoc}`);
                        const wantItem = getItem(world, pk.x, pk.y) ?? null;
                        const roomRow = t.rooms[roomId - 1];
                        let gotItem = null;
                        for (let i = 0; i < roomRow.overlay.n; i++) {
                            if (roomRow.overlay.kind[i] === 2 && roomRow.overlay.arg[i] === pk.loc) gotItem = items.get(roomRow.overlay.arg2[i])?.name ?? null;
                        }
                        if (wantItem !== gotItem) divergences.push(`${where}: item ${wantItem} vs ${gotItem}`);
                        const e = getExitAt(world, pk.x, pk.y);
                        const wantExit = e ? exitName(room, e.exitName ?? e.exit_id) : null;
                        const gotExit = pk.exit ? exits.get(pk.exit).name : null;
                        if (wantExit !== gotExit) divergences.push(`${where}: exit ${wantExit} vs ${gotExit}`);
                        if (wantLoc) locHits++;
                        if (wantExit) {
                            exitHits++;
                            if (exits.get(pk.exit).vanilla_entrance !== pk.exitEntrance) divergences.push(`${where}: vanilla entrance`);
                        }
                    }
                    const k = posKey(pk.x, pk.y);
                    if (!seen.has(k)) { seen.add(k); queue.push({ x: pk.x, y: pk.y }); }
                }
            }
        }
    }
    return { divergences, transitions, refusals, locHits, exitHits, inventories };
}

describe('packedStepper = mazeRoomEngine.step (acceptance 3)', () => {
    for (const p of WORLDS) {
        it(`${p}: every reachable (state, input, inventory), 0 divergences`, () => {
            const r = differential(packArt(load(p)));
            expect(r.divergences).toEqual([]);
            expect(r.transitions).toBeGreaterThan(100);
            expect(r.refusals).toBeGreaterThan(0);
            expect(r.locHits).toBeGreaterThan(0);
            expect(r.exitHits).toBeGreaterThan(0);
        });
    }

    it('HOST_GATES mode reads the gate bits: bits = the bytecode answers give the same step', () => {
        const packed = packArt(load('procgen_topdown/AP_1'));
        const t = unpackWorld(packed.bytes);
        const counts = new Uint8Array(t.itemCount + 1);
        counts[packed.ids.items.get('Yellow Key')] = 1;
        const bits = new Uint8Array((t.gateCount + 7) >> 3);
        for (let g = 1; g <= t.gateCount; g++) if (gateOpen(t, g, counts)) bits[(g - 1) >> 3] |= 1 << ((g - 1) & 7);
        const start = arrive(t, packed.manifest.start_entrance);
        for (const [, d] of INPUTS) {
            expect(stepPacked(t, start, d, new Uint8Array(t.itemCount + 1), GATE_MODE_HOST_GATES, bits))
                .toEqual(stepPacked(t, start, d, counts));
        }
    });

    it('an off-grid or unknown input is refused', () => {
        const packed = packArt(load('procgen_maze/AP_1'));
        const t = unpackWorld(packed.bytes);
        const s = arrive(t, packed.manifest.start_entrance);
        expect(stepPacked(t, s, 9, new Uint8Array(t.itemCount + 1))).toBeNull();
        expect(stepPacked(t, { ...s, x: 0, y: 0 }, IN_N, new Uint8Array(t.itemCount + 1))).toBeNull();
    });
});
