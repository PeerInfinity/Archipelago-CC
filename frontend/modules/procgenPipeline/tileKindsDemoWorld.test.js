/**
 * ⛓⛓ CONTENT SETS GEN-2 — **THE "RANDOMLY PLACED TILES" DEMO WORLD: KINDS PLACED, LOGIC UNMOVED.**
 *
 * `TILE_KINDS_DEMO_STATE` (top-down over the committed Adventure seed-1 preset, every region a 16×12 maze room, the
 * packs `furniture` and (GEN-5) `ledges` under "what exists", the per-room mix scattered 2 : classic 1) is built headless through the
 * panel's own assembly (`prepareRunFromState` → `runPresetHeadless`, the packs read from disk) with the SOURCE its
 * recipe row names (`make-seedling-spiral-room-preset.mjs`'s `topDownContextOf`). Beside it, its control: the same
 * state built all-`classic` (no `mazeBiome`). It must:
 *   · compile the control's logic: `rules.json` minus `preset_sidecars` and the recorded maze settings is the
 *     control's, string for string;
 *   · hold the law in every furnished room, read off the FINAL rooms (not the generator's own bookkeeping): the floor
 *     reach is the control room's less the pillar cells, the walk length and the region's compiled rules are the
 *     control room's; a rug changes no tile, a pillar is a wall; (GEN-5) a ledge changes no tile, owns exactly the
 *     `gate: null` entries its pack's `dirs` shut, and the gate-aware walk (`tileKindWalk`) is the control room's;
 *   · place every kind of every named pack (so the equalities are not vacuous), and show both halves of the mix: each room's
 *     biome is the hash pick of (seed, region), and both biomes occur;
 *   · BE the committed `tile_kinds_demo` preset, byte for byte (the producer's `--check`, in the suite), registered
 *     as a dev preset that `?game=tile_kinds_demo&seed=1` resolves to;
 *   · draw from the packs: the composite map's art stack for its rooms is the maze's pack then the `exists` packs;
 *   · (⛓ CROSS-1) put the ledges where the walks go: a floor on the autopaths between two ends that step onto one.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { PRESETS, topDownContextOf } from '../../../scripts/procgen/make-seedling-spiral-room-preset.mjs';
import { TILE_KINDS_DEMO_STATE, SHIPPED_PRESETS } from './presetDefs.js';
import { prepareRunFromState, runPresetHeadless } from './presetRun.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { findRulesFileFromGameSeed } from '../../app/mode/modeDataLoader.js';
import { MAZE_BIOME_KEY, MAZE_BIOME_SEED_KEY, TILE_KINDS_KEY, normalizeMazeBiomeSetting, pickMazeBiome } from '../mazeRoom/mazeRegionBiomes.js';
import { deserializeMazeWorld, extractPathsAndObstacles, getTile, step, TILE_FLOOR, TILE_WALL } from '../mazeRoom/mazeRoomEngine.js';
import { computeLongestShortestPath } from '../mazeRoom/mazeGeometry.js';
import { routeEnds, tileKindWalk } from '../mazeRoom/mazeTileKindsGen.js';
import { findPath } from '../mazeRoom/mazeAutopather.js';
import { deserializeMazeWorldWithKinds, kindRotations } from '../mazeRoom/mazeTileKinds.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { mazeCompositeStackOf } from '../mazeRoom/mazeCompositeMap.js';
import { substrateRegistryEntry } from '../mazeRoom/mazeRoomLibrary.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const ROW = Object.values(PRESETS).find((p) => p.stateExport === 'TILE_KINDS_DEMO_STATE');
const GAME = ROW.gameId;
const PRESET_FILE = `frontend/presets/${GAME}/AP_1/AP_1_rules.json`;
const PACKS = TILE_KINDS_DEMO_STATE.params.exists;
const PACK_STRUCTURE = Object.assign({}, ...PACKS.map((id) => readJson(`frontend/packs/${id}/structure/manifest.json`).entries));
const PACK_CONCEPTS = Object.assign({}, ...PACKS.map((id) => readJson(`frontend/packs/${id}/concepts/manifest.json`).concepts));
const terrainOf = (kind) => PACK_STRUCTURE[PACK_CONCEPTS[kind].presents];
const passOf = (kind) => terrainOf(kind).pass;
const ALL_DIRS = ['N', 'E', 'S', 'W'];

const build = async (state) => runPresetHeadless(await prepareRunFromState(structuredClone(state),
    { io: nodePackIo(), ...topDownContextOf(ROW) }));
const control = () => {
    const { [MAZE_BIOME_KEY]: _mix, ...params } = TILE_KINDS_DEMO_STATE.params;
    return { ...structuredClone(TILE_KINDS_DEMO_STATE), params: structuredClone(params) };
};
const SETTING_KEYS = [MAZE_BIOME_KEY, MAZE_BIOME_SEED_KEY, TILE_KINDS_KEY];
const logicOf = (rj) => {
    const out = structuredClone(rj);
    delete out.preset_sidecars;
    for (const m of Object.values(out.procgen_metadata ?? {})) for (const k of SETTING_KEYS) delete m[k];
    return JSON.stringify(out);
};
const mazeRooms = (rj) => Object.entries(rj.preset_sidecars['1']).filter(([, s]) => s.substrate === 'maze');
const compiled = (w, region) => JSON.stringify(compileRegion(extractPathsAndObstacles(w, { regionId: region }), { obstacleLib: w.obstacleLib }));
function floorReach(w) {
    const seen = new Set([`${w.entrance.x},${w.entrance.y}`]);
    const queue = [[w.entrance.x, w.entrance.y]];
    while (queue.length) {
        const [x, y] = queue.pop();
        for (const [dx, dy] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
            const nx = x + dx;
            const ny = y + dy;
            const k = `${nx},${ny}`;
            if (nx < 0 || ny < 0 || nx >= w.width || ny >= w.height || seen.has(k) || getTile(w, nx, ny) !== TILE_FLOOR) continue;
            seen.add(k);
            queue.push([nx, ny]);
        }
    }
    return seen;
}

const world = await build(TILE_KINDS_DEMO_STATE);
const ctrl = await build(control());

describe('GEN-2 — the demo world beside its all-classic control', () => {
    it('is the shipped preset tile-kinds-demo\'s state', () => {
        expect(SHIPPED_PRESETS.find((p) => p.id === 'shipped:tile-kinds-demo')?.state).toBe(TILE_KINDS_DEMO_STATE);
    });

    it('builds clean, every region a maze room, and records its settings', () => {
        expect(world.oracleErrors ?? []).toEqual([]);
        expect(mazeRooms(world.rulesJson).length).toBe(Object.keys(world.rulesJson.preset_sidecars['1']).length);
        const meta = world.rulesJson.procgen_metadata['1'];
        expect(meta.exists).toEqual(PACKS);
        expect(meta[MAZE_BIOME_KEY]).toEqual(TILE_KINDS_DEMO_STATE.params.mazeBiome);
        expect(meta[MAZE_BIOME_SEED_KEY]).toBe(TILE_KINDS_DEMO_STATE.params.seed);
        expect(ctrl.rulesJson.procgen_metadata['1'][MAZE_BIOME_KEY]).toBeUndefined();
    });

    it('THE LAW, world-wide: rules.json minus the sidecars and the maze settings is the control\'s, string for string', () => {
        expect(logicOf(world.rulesJson)).toBe(logicOf(ctrl.rulesJson));
    });

    it('THE LAW, room by room, on the final rooms: reach less the pillars, walk length and compiled rules unmoved', () => {
        const ctrlRooms = new Map(mazeRooms(ctrl.rulesJson));
        const placed = {};
        for (const [region, s] of mazeRooms(world.rulesJson)) {
            const c = ctrlRooms.get(region);
            const kinds = s.playable_payload.tileKinds ?? [];
            if (s.biome.id === 'classic') {
                expect(kinds, region).toEqual([]);
                expect(s.playable_payload, region).toEqual(c.playable_payload);
                continue;
            }
            const w = deserializeMazeWorld(s.playable_payload);
            const cw = deserializeMazeWorld(c.playable_payload);
            const blockedCells = new Set();
            const ownedGates = [];
            for (const k of kinds) {
                expect(k.pass ?? 'walkable', `${region} ${k.kind}`).toBe(passOf(k.kind));
                if (passOf(k.kind) === 'one-way') {
                    // ⛓ GEN-5, LEDGE-2 — one of the kind's turnings (the pack's `dirs` turned as its `rotate` allows), baked;
                    // every other way in is an owned `gate: null` entry, and no more.
                    expect(kindRotations(terrainOf(k.kind)).map((r) => r.dirs), `${region} ${k.kind} dirs`).toContainEqual(k.dirs);
                    const owned = (s.playable_payload.entry_gates ?? []).filter((g) => g.x === k.x && g.y === k.y);
                    expect(owned.map((g) => [g.dir, g.gate ?? null]).sort(), `${region} ${k.kind} owned gates`)
                        .toEqual(ALL_DIRS.filter((d) => !k.dirs.includes(d)).sort().map((d) => [d, null]));
                    ownedGates.push(...owned);
                }
                placed[k.kind] = (placed[k.kind] ?? 0) + 1;
                expect(getTile(cw, k.x, k.y), `${region} ${k.kind} sits on control floor`).toBe(TILE_FLOOR);
                if (passOf(k.kind) === 'blocked') {
                    blockedCells.add(`${k.x},${k.y}`);
                    expect(getTile(w, k.x, k.y), `${region} ${k.kind} walls its cell`).toBe(TILE_WALL);
                } else {
                    expect(getTile(w, k.x, k.y), `${region} ${k.kind} changes no tile`).toBe(TILE_FLOOR);
                }
            }
            const want = [...floorReach(cw)].filter((cell) => !blockedCells.has(cell)).sort();
            expect([...floorReach(w)].sort(), `${region}: no floor cut off`).toEqual(want);
            expect(computeLongestShortestPath(w), `${region}: walk length`).toBe(computeLongestShortestPath(cw));
            expect(compiled(w, region), `${region}: compiled rules`).toBe(compiled(cw, region));
            // ⛓ GEN-5 — the control room has no entry gate; every one in the furnished room is a ledge's.
            expect(c.playable_payload.entry_gates ?? [], `${region}: control has no entry gate`).toEqual([]);
            expect((s.playable_payload.entry_gates ?? []).length, `${region}: every entry gate is a ledge's`).toBe(ownedGates.length);
            expect(tileKindWalk(deserializeMazeWorldWithKinds(s.playable_payload)), `${region}: gate-aware walk`)
                .toEqual(tileKindWalk(cw));
        }
        console.log(`tile_kinds_demo: placed ${JSON.stringify(placed)}`);
        // every kind every named pack offers is placed somewhere (the equalities above are not vacuous): both furniture
        // kinds and at least one ledge (⚖ planner, GEN-5)
        expect(Object.keys(placed).sort()).toEqual(Object.keys(PACK_CONCEPTS).sort());
        expect(Object.keys(placed).filter((k) => passOf(k) === 'one-way').length).toBeGreaterThanOrEqual(1);
    });

    it('LEDGE-2 — the ledges are placed in at least two different turns (the pack\'s rotate reaches the preset)', () => {
        const turns = new Set();
        for (const [, s] of mazeRooms(world.rulesJson)) {
            for (const k of (s.playable_payload.tileKinds ?? []).filter((t) => passOf(t.kind) === 'one-way')) {
                turns.add(k.dirs.join());
            }
        }
        expect(kindRotations(terrainOf('ledges:terrain/ledge')).length, 'the pack declares more than one turning').toBeGreaterThan(1);
        expect(turns.size, `distinct ledge dirs: ${[...turns].join(' | ')}`).toBeGreaterThanOrEqual(2);
    });

    it('CROSS-1 — the walks through the rooms cross the ledges: ≥ 15 autopaths between two ends step onto one', () => {
        // ⚖ the maintainer 2026-12-02 "Ledges on the bot's routes": the generator tries a one-way kind on the room's routes first,
        // turned to the way they go. Measured at CROSS-1: 34 of the 314 ordered pairs of ends (entrance, exits, items) in
        // the 9 rooms walk over a ledge with the Playback Bot's planner (`findPath`, `excludeOtherExits`); 18 at LEDGE-2,
        // before the preference (MUTANTS: the route-first ranking or the turn removed → under the floor). A floor, not the
        // number: a re-record may move it.
        // ⛓ HFIX-1 (⚖ planner ruling, test only): re-floored 30 → 15. At HFIX-1's tip 17 of 314; 53 just before it. The
        // drop is D1's room set (the biome pick by `hashIndex`: Overworld and WhiteCastlePreVaultPeek bare, BlackCastleVault
        // furnished; ledges 20 → 12), not a weaker preference: over seeds 1..40 the old and new formulas give the same
        // distribution (mean 26.8 vs 26.6, median 24 vs 24.5, ≥ 30 at 15/40 for both). 30 sat above the median either way.
        let pairs = 0;
        let crossing = 0;
        const rooms = new Set();
        for (const [region, s] of mazeRooms(world.rulesJson)) {
            const w = deserializeMazeWorld(s.playable_payload);
            const oneWay = new Set((s.playable_payload.tileKinds ?? []).filter((t) => passOf(t.kind) === 'one-way').map((t) => `${t.x},${t.y}`));
            const ends = routeEnds(w);
            for (const a of ends) {
                for (const b of ends) {
                    if (a === b) continue;
                    pairs++;
                    const steps = findPath(w, a, { kind: 'tile', x: b.x, y: b.y }, { excludeOtherExits: true })?.steps ?? [];
                    if (steps.some((q) => oneWay.has(`${q.x},${q.y}`))) {
                        crossing++;
                        rooms.add(region);
                    }
                }
            }
        }
        console.log(`tile_kinds_demo: ${crossing} of ${pairs} autopaths cross a ledge, in ${[...rooms].sort().join(', ')}`);
        expect(crossing, `${crossing} of ${pairs}`).toBeGreaterThanOrEqual(15);
        expect(rooms.size, [...rooms].join()).toBeGreaterThanOrEqual(3);
    });

    it('GEN-5 — PLAY: each ledge is entered by a move in its dirs from a floor neighbour, and by no other move', () => {
        const MOVE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
        let ledges = 0;
        for (const [region, s] of mazeRooms(world.rulesJson)) {
            const w = deserializeMazeWorld(s.playable_payload);
            for (const k of (s.playable_payload.tileKinds ?? []).filter((t) => passOf(t.kind) === 'one-way')) {
                ledges++;
                let entered = 0;
                for (const [dir, [dx, dy]] of Object.entries(MOVE)) {
                    const from = { x: k.x - dx, y: k.y - dy };
                    if (from.x < 0 || from.y < 0 || from.x >= w.width || from.y >= w.height || getTile(w, from.x, from.y) !== TILE_FLOOR) continue;
                    const landed = step(w, { player_pos: from, inventory: [], cleared: [] }, dir)?.player_pos;
                    const onIt = landed?.x === k.x && landed?.y === k.y;
                    expect(onIt, `${region} (${k.x},${k.y}) moving ${dir}`).toBe(k.dirs.includes(dir));
                    if (onIt) entered++;
                }
                expect(entered, `${region} (${k.x},${k.y}) can be entered at all`).toBeGreaterThan(0);
            }
        }
        expect(ledges).toBeGreaterThan(0);
    });

    it('THE MIX: each room\'s biome is the hash pick of (seed, region), and both biomes occur', () => {
        const setting = normalizeMazeBiomeSetting(TILE_KINDS_DEMO_STATE.params.mazeBiome);
        const ids = new Set();
        for (const [region, s] of mazeRooms(world.rulesJson)) {
            const want = pickMazeBiome(setting, TILE_KINDS_DEMO_STATE.params.seed, region)?.id ?? 'classic';
            expect(s.biome, region).toEqual({ id: want });
            ids.add(want);
        }
        expect([...ids].sort()).toEqual(['classic', 'scattered']);
    });
});

describe('GEN-2 — the committed tile_kinds_demo preset IS this world', () => {
    const text = readFileSync(join(ROOT, PRESET_FILE), 'utf8');

    it('byte for byte a fresh build of TILE_KINDS_DEMO_STATE (the producer\'s --check, in the suite)', () => {
        expect(text).toBe(JSON.stringify(world.rulesJson, null, 2));
    });

    it('is listed as a dev preset, and ?game=tile_kinds_demo&seed=1 resolves to its own rules, never the default', () => {
        const index = readJson('frontend/presets/preset_files.json');
        expect(index[GAME]?.folders?.AP_1?.files).toEqual(['AP_1_rules.json']);
        const preserved = readFileSync(join(ROOT, 'scripts/release/preserved-dev-presets.txt'), 'utf8')
            .split('\n').map((l) => l.trim().split(/\s+/)[0]);
        expect(preserved).toContain(GAME);
        const quiet = { warn() {}, info() {}, debug() {} };
        expect(findRulesFileFromGameSeed(index, GAME, '1', null, quiet)).toBe(`./presets/${GAME}/AP_1/AP_1_rules.json`);
    });

    it('carries its sphere log (the spoiler test and the bot read it)', () => {
        expect((world.rulesJson.sphere_log ?? []).length).toBeGreaterThan(0);
    });

    it('its rooms draw from the packs: the composite map\'s art stack is the maze pack then the exists packs', () => {
        const [[region, s]] = mazeRooms(world.rulesJson);
        expect(mazeCompositeStackOf({ ...s, id: region }, { rules: world.rulesJson, playerId: '1' }))
            .toEqual([substrateRegistryEntry.defaultContentPack, ...PACKS]);
    });
});
