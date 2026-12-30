/**
 * mazeLoadedRoomDoor — THE WHOLE CORPUS (slow tier: every committed maze payload's door baseline).
 *
 * MEASURED 2026-12-04 at ec4603435b: 38 presets, 1,192 maze payloads in their main rules files (+6 more in the
 * multiworld `_P*` per-player copies of the same rooms). S4's door opened 1,179 of the 1,192 and refused 13 BY NAME, all
 * in `seedling_playthrough_maze` — a count taken WITHOUT the hosted lab's load check. lab-maze-refused-rooms-fix
 * (⚖ the maintainer 2026-12-04; ⚖ lab-14 2026-12-05 refuse-by-name) fixed the 13's round trip and added the lab's own load check
 * (`labLoadRefusal`, the real `validateRegionLibrary`): the door opens **1,066** and refuses **126** BY NAME — every
 * Seedling-derived room (116 `seedling_playthrough_maze` + 10 `seedling_atlas_maze`), whose exits ALL have no boundary
 * side, which a region library cannot declare. Every row is the door's own `roomBaseline`: the lab's load check, then
 * open → the Maze Lab's no-edit close → save → the three corrections, byte-equal to the payload or refused. And every
 * room — the 126 included (⚖ design-11) — round-trips byte-equal through `labRoundTrip`.
 *
 * ⛓ The same sweep pins the lab's capture deps (`mazeLabCapture.js`) against today's on the whole corpus
 * (⚖ lab-14 / rules-15 / design-11): `countedRequirements` is non-empty EXACTLY where the engine's extractor refuses
 * (by its sentence); the names-only extraction equals the extractor's minus its derived fields wherever the extractor
 * accepts; and the capture serializer adds `action_lib` to EXACTLY the payloads whose carried `struck_from` names an
 * action — every other room's capture is byte-identical to `serializeMazeWorld`'s.
 *
 * ⛓⛓ F1 lab-maze-interior-exits (⚖ the maintainer R3 "Allow interior exits"; ⚖ design-13 STOP B): a region library declares
 * interior exits (`exit_sides` edge sides only, `interior_exits` counted), so the door opens **all 1,192** and refuses
 * **0** — the 126 VIEW-ONLY. The same sweep pins, through the REAL loader (`parseRegionLibrary` →
 * `validateRegionLibrary` with the registry's capability check): every Seedling-derived room in a one-entry library AND
 * in its whole preset's library; the 340 `side: null` exits byte-equal through capture → entry → load → save; and the
 * view-only save hands back the ORIGINAL payload, verbatim, from either capture (the hub's and the lab's) — never a
 * re-serialisation of a capture that drops `shared_world` / `entry_gates` / `traps` (⚖ design-13 b1).
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import './mazeRoomLibrary.js'; // the registry's maze entry: the lab loader's capability check runs as in the app
import { labRoundTrip, roomBaseline } from './mazeLoadedRoomDoor.js';
import {
    LAB_CAPTURE_DEPS, authoredEntryGates, captureExtract, captureSerialize, captureSerializeCore, countedRequirements, isDerivedWorld, levelWorldFields, namesOnlyExtraction,
} from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';
import { stampLibraryIdentity } from '../procgenPipeline/regionLibraryValidator.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { NATIVE_MARKER, isDerivedPayload, viewOnlyKindOf } from './mazeDerivedCopy.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
/** ⛓ F3 — every committed region library and atlas pool: the entries that carry `maze_native` (expected none). */
function committedMarked() {
    const marked = [];
    let scanned = 0;
    for (const dir of ['../../region-libraries/', '../../atlas-pools/']) {
        const d = fileURLToPath(new URL(dir, import.meta.url));
        for (const f of readdirSync(d).filter((n) => n.endsWith('.json')).sort()) {
            const doc = JSON.parse(readFileSync(join(d, f), 'utf8'));
            for (const e of doc.entries ?? []) {
                scanned += 1;
                if (Object.hasOwn(e, 'maze_native')) marked.push(`${f} ${e.entry_id}`);
            }
        }
    }
    return { scanned, marked };
}
/** ⛓ F3 — the committed maze rooms whose payload names no Seedling level (measured by the sweep, not prose). */
const NON_DERIVED_ROOMS = 1071; // nes-maze-rom S4: 1,066 + concept_maze's 5
let interiorRoomCount = 0;
const interiorRoomsChecked = () => interiorRoomCount;

/** ⛓ Every main rules file (`<game>/<seed>/<seed>_rules.json`) — the roster is read off the directory. */
function rulesFiles() {
    const out = [];
    for (const game of readdirSync(PRESETS).sort()) {
        const g = join(PRESETS, game);
        if (!statSync(g).isDirectory()) continue;
        for (const seed of readdirSync(g).sort()) {
            const f = join(g, seed, `${seed}_rules.json`);
            if (existsSync(f)) out.push([`${game}/${seed}`, f]);
        }
    }
    return out;
}

/** ⛓ F1: no room is refused (fix-13 refused the 126 Seedling-derived rooms here, by the lab's sentence). */
const REFUSED_PRESETS = Object.freeze({});
/** ⛓ F1: the rooms with interior exits — exactly the Seedling-derived presets' rooms, every exit side-null. */
const INTERIOR_PRESETS = Object.freeze({ 'seedling_playthrough_maze/AP_1': 115, 'seedling_atlas_maze/AP_1': 10 }); // 116 until level94-one-level1
const INTERIOR_EXITS = 340; // 342 until level94-one-level1 (⚖ the maintainer 2026-12-30): L94's strip r3c4 took both exits of its crossing with it

/** ⛓ The 3 rooms whose counted requirement the extractor refuses, and the 11 payloads whose capture gains action_lib. */
const COUNTED = Object.freeze(['level_53__r2c2', 'level_71__r0c6', 'level_73__r0c4']
    .map((r) => `seedling_playthrough_maze/AP_1 ${r}`).sort());
const GAINS_ACTION_LIB = Object.freeze(['level_0__r2c13', 'level_3__r0c4', 'level_15__r1c5', 'level_16__r1c1',
    'level_30__r0c4', 'level_53__r2c2', 'level_62', 'level_63__r0c1', 'level_65__r0c2', 'level_92__r1c7',
    'level_101__r0c6'].map((r) => `seedling_playthrough_maze/AP_1 ${r}`).sort());

/**
 * ⛓ F2 (⚖ design-13 Q2) — the rooms whose pull `passes` the engine's emitter writes in canonical order: the engine holds
 * them as a Set (`mazeRoomEngine.js` stepKey from>to) and reads them by membership only.
 */
const PASSES_REORDERED = Object.freeze(['level_77__r2c0', 'level_78__r0c2', 'level_80__r0c2']
    .map((r) => `seedling_playthrough_maze/AP_1 ${r}`).sort());
const stepsOf = (list) => (list ?? []).map((s) => JSON.stringify(s));
/** Same pulls, `passes` compared as a set of the SAME length (no duplicate collapsed); every other key byte-equal. */
function pullsSetEqual(want, got) {
    if (!Array.isArray(want) || !Array.isArray(got) || want.length !== got.length) return false;
    return want.every((w, i) => {
        const { passes: pw, ...rw } = w;
        const { passes: pg, ...rg } = got[i];
        const a = stepsOf(pw);
        const b = stepsOf(pg);
        return JSON.stringify(rw) === JSON.stringify(rg) && a.length === b.length && new Set(a).size === a.length
            && JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    });
}

/** The extractor's output without its derived fields: what the capture reads. */
const namesOf = (x) => JSON.stringify({
    region_id: x.region_id,
    entrance: x.entrance,
    exits: x.exits.map(({ id, position, target_region }) => ({ id, position, target_region })),
    locations: x.locations.map(({ id, position, item }) => ({ id, position, item })),
});

describe('⛓⛓ every committed maze payload: the door opens it byte-equal, or refuses it by name', () => {
    it('the corpus, swept', { timeout: 900_000 }, () => {
        const opened = [];
        const refused = {};
        const presets = new Set();
        const counted = [];
        const extractorRefuses = [];
        const namesDiffer = [];
        const gainsActionLib = [];
        const captureMoves = [];
        const levelReadingsDiffer = [];
        const derivedMoves = [];
        let derivedCompared = 0;
        const levelWorldOnPlain = [];
        const authoredGatesOnPlain = [];
        const thingsMove = [];
        let thingsKept = 0;
        const levelWorldMoves = [];
        const arrivalsMove = [];
        let arrivalsKept = 0;
        const passesReordered = [];
        const roundTripMoves = [];
        const interiorBy = {};
        let interiorExits = 0;
        const oneEntryRefused = [];
        const sidesMove = [];
        const viewOnlyMoves = [];
        const nativeMarked = [];
        let nonDerived = 0;
        const nonDerivedInterior = [];
        const setAdapter = createMazeSetAdapter({ rulesSchema: loadRulesSchema() });
        const wholePreset = {};
        for (const [name, file] of rulesFiles()) {
            const rules = JSON.parse(readFileSync(file, 'utf8'));
            for (const [player, sidecars] of Object.entries(rules.preset_sidecars ?? {})) {
                for (const [region, entry] of Object.entries(sidecars ?? {})) {
                    if (entry?.substrate !== 'maze' || entry.playable_payload === undefined) continue;
                    presets.add(name);
                    const key = player === '1' ? `${name} ${region}` : `${name} p${player} ${region}`;
                    // ⛓ F3 (⚖ design-15) — the premise the mark rests on: a committed room that is not Seedling-derived has
                    //   NO interior exit, so no close of it can be marked (the writer needs interior_exits > 0)
                    if (!isDerivedPayload(entry.playable_payload)) {
                        nonDerived += 1;
                        if ((entry.playable_payload.exits ?? []).some((x) => x.side === null)) nonDerivedInterior.push(key);
                    }
                    const world = deserializeMazeWorldWithKinds(entry.playable_payload);
                    if (countedRequirements(world).length > 0) counted.push(key);
                    // ⛓ S5 — the capture asks the WORLD for its Seedling level, the door the PAYLOAD: the same rooms
                    if (isDerivedWorld(world) !== isDerivedPayload(entry.playable_payload)) levelReadingsDiffer.push(key);
                    let extracted = null;
                    try {
                        extracted = extractPathsAndObstacles(world, { regionId: region });
                    } catch (e) {
                        extractorRefuses.push(key);
                        expect(e.message, key).toMatch(/needs \d+× '.*' — the block-world search holds a SET inventory/);
                    }
                    // ⛓ S5 — names only on a Seedling level's room moves nothing: the document the lab is handed and the
                    //   bytes a close captures are those of the full extraction (the counted rooms never had one)
                    if (extracted && isDerivedPayload(entry.playable_payload)) {
                        derivedCompared += 1;
                        const ctx = { regionId: region, payload: entry.playable_payload };
                        const docBy = (deps) => JSON.stringify(mazeRegionRoundTrip.open({ ...ctx, captureDeps: deps }, { captureDeps: deps }).session.record);
                        if (docBy(LAB_CAPTURE_DEPS) !== docBy({ ...LAB_CAPTURE_DEPS, extract: () => extracted })) derivedMoves.push(`${key} (document)`);
                        if (JSON.stringify(captureSerialize(world, captureExtract(world, { regionId: region })))
                            !== JSON.stringify(captureSerialize(world, extracted))) derivedMoves.push(`${key} (close)`);
                    }
                    if (extracted) {
                        if (namesOf(extracted) !== namesOf(namesOnlyExtraction(world, { regionId: region }))) namesDiffer.push(key);
                        const today = serializeMazeWorld(world, extracted);
                        const lab = captureSerializeCore(world, extracted);
                        if (Object.hasOwn(lab, 'action_lib') && !Object.hasOwn(today, 'action_lib')) gainsActionLib.push(key);
                        const { action_lib: _a, ...rest } = lab;
                        if (JSON.stringify(rest) !== JSON.stringify(today)) captureMoves.push(key);
                    } else if (Object.hasOwn(captureSerializeCore(world, namesOnlyExtraction(world, { regionId: region })), 'action_lib')) {
                        gainsActionLib.push(key);
                    }
                    // ⛓ F2 — (3) the level-world fields: NONE on a room without interior exits; on one with them, each
                    //   field byte-equal to the room's own payload (pull `passes` set-equal, same length, on the rooms named)
                    {
                        const lw = levelWorldFields(world);
                        const interior = (entry.playable_payload.exits ?? []).some((x) => x.side === null);
                        if (!interior && lw !== null) levelWorldOnPlain.push(key);
                        // ⛓ F3 — (4) the authored-gate branch writes on NO committed room: a room without interior exits
                        //   either holds no gate or its tile kinds already wrote them (the five `tile_kinds_demo` rooms)
                        if (!interior) {
                            // the capture keeps the room's characters, objects and notes as they stand; set aside for the comparison
                            const { things = [], ...plain } = captureSerialize(world, extracted ?? namesOnlyExtraction(world, { regionId: region }));
                            const had = entry.playable_payload.things ?? [];
                            if (JSON.stringify(things) !== JSON.stringify(had)) thingsMove.push(key);
                            thingsKept += had.length;
                            const core = captureSerializeCore(world, extracted ?? namesOnlyExtraction(world, { regionId: region }));
                            if (authoredEntryGates(world, core) !== null || JSON.stringify(plain) !== JSON.stringify(core)) {
                                authoredGatesOnPlain.push(key);
                            }
                        }
                        if (interior) {
                            const core = captureSerializeCore(world, extracted ?? namesOnlyExtraction(world, { regionId: region }));
                            const full = captureSerialize(world, extracted ?? namesOnlyExtraction(world, { regionId: region }));
                            // ⛓ lab-maze-capture-complete (6): every exit keeps its landing tile, byte-equal; set aside for the composition
                            const arrivals = (p) => JSON.stringify((p.exits ?? []).filter((x) => x.arrivalTile !== undefined).map((x) => [x.exit_id, x.arrivalTile]));
                            if (arrivals(full) !== arrivals(entry.playable_payload)) arrivalsMove.push(key);
                            else arrivalsKept += (entry.playable_payload.exits ?? []).filter((x) => x.arrivalTile !== undefined).length;
                            const bare = { ...full, exits: full.exits.map(({ arrivalTile: _t, ...x }) => x) };
                            if (JSON.stringify(bare) !== JSON.stringify({ ...core, ...lw })) levelWorldMoves.push(`${key} (composition)`);
                            for (const [k, v] of Object.entries(lw ?? {})) {
                                const want = entry.playable_payload[k];
                                if (JSON.stringify(v) === JSON.stringify(want)) continue;
                                if (k === 'pulls' && pullsSetEqual(want, v)) { passesReordered.push(key); continue; }
                                levelWorldMoves.push(`${key} ${k}`);
                            }
                        }
                    }
                    if (JSON.stringify(labRoundTrip(region, entry.playable_payload)) !== JSON.stringify(entry.playable_payload)) {
                        roundTripMoves.push(key);
                    }
                    // ⛓ F1 — a room with interior exits: the real loader, the 340 sides, the view-only save
                    const nulls = (entry.playable_payload.exits ?? []).filter((x) => x.side === null);
                    if (nulls.length > 0 && player === '1') {
                        interiorBy[name] = (interiorBy[name] ?? 0) + 1;
                        interiorExits += nulls.length;
                        const ctx = { regionId: region, payload: entry.playable_payload };
                        const doc = mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
                        const loaded = parseRegionLibrary(JSON.stringify(doc));
                        if (!loaded.ok) oneEntryRefused.push(`${key}: ${loaded.errors.join(' · ')}`);
                        (wholePreset[name] ??= []).push(doc.entries[0]);
                        // ⛓ F3 (⚖ design-15 condition 1) — no derived room carries `maze_native`: not the lab's capture,
                        //   and not after an unedited close through the set session (the only writer), which stays view-only
                        {
                            interiorRoomCount += 1;
                            if (Object.hasOwn(doc.entries[0], NATIVE_MARKER)) nativeMarked.push(`${key} (capture)`);
                            const ses = createSetSession(setAdapter, setRecord(JSON.parse(JSON.stringify(doc))));
                            const r = ses.apply({ op: 'replace-room', room: 0, payload: doc.entries[0].payload });
                            const after = ses.record().library.entries[0];
                            if (!r.ok || Object.hasOwn(after, NATIVE_MARKER) || viewOnlyKindOf(after) === null) {
                                nativeMarked.push(`${key} (close${r.ok ? '' : `: ${r.description}`})`);
                            }
                        }
                        // capture → entry → load → save: the side-null exits come back byte-equal
                        const back = mazeRegionRoundTrip.savePayload({ library: loaded.library ?? doc, overlay: {} },
                            { ...ctx, captureDeps: LAB_CAPTURE_DEPS }).payload;
                        const sides = (p) => JSON.stringify((p.exits ?? []).map((x) => [x.exit_id, x.side]));
                        if (sides(back) !== sides(entry.playable_payload)) sidesMove.push(key);
                        // …and the LOADED entry itself carries every one, side null (not only the save's copy)
                        if (loaded.ok && sides(loaded.library.entries[0].payload) !== sides(entry.playable_payload)) {
                            sidesMove.push(`${key} (loaded entry)`);
                        }
                        // ⛓ b1 — the view-only save is the ORIGINAL, whether the opener names the capture or not
                        for (const deps of [undefined, LAB_CAPTURE_DEPS]) {
                            let hub;
                            try { hub = mazeRegionRoundTrip.open(ctx, deps ? { captureDeps: deps } : {}); } catch { continue; }
                            const saved = mazeRegionRoundTrip.savePayload(hub.unedited, deps ? { ...ctx, captureDeps: deps } : ctx).payload;
                            if (JSON.stringify(saved) !== JSON.stringify(entry.playable_payload)) viewOnlyMoves.push(key);
                        }
                    }
                    const r = roomBaseline(region, entry.playable_payload);
                    if (r.ok) opened.push(key);
                    else refused[key] = r.why;
                }
            }
        }
        // ⛔ non-vacuity: the sweep really read the corpus
        // ⛓ nes-maze-rom S4 concept_maze (2026-12-10): 38 -> 39 presets, 1,192 -> 1,197 rooms, all opened; non-derived 1,066 -> 1,071
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): 1,197 -> 1,196 rooms, L94's strip r3c4 is pruned
        expect(presets.size).toBe(39);
        expect(opened.length + Object.keys(refused).length).toBe(1196);
        // ⛔ F1: a refusal now is a regression, and it is printed whole
        expect(refused).toEqual(REFUSED_PRESETS);
        expect(opened.length).toBe(1196);
        // ⛓ F1 — the interior-exit rooms, through the REAL loader, one-entry and whole-preset
        expect(interiorBy).toEqual(INTERIOR_PRESETS);
        expect(interiorExits).toBe(INTERIOR_EXITS);
        expect(oneEntryRefused).toEqual([]);
        expect(sidesMove).toEqual([]);
        expect(viewOnlyMoves).toEqual([]);
        for (const [preset, entries] of Object.entries(wholePreset)) {
            const lib = stampLibraryIdentity({ schema_version: 1, library_id: 'whole', name: preset, entries });
            const loaded = parseRegionLibrary(JSON.stringify(lib));
            expect(loaded.errors, preset).toEqual([]);
            expect(loaded.library.entries.length, preset).toBe(INTERIOR_PRESETS[preset]);
            expect(loaded.library.entries.every((e) => e.exit_sides.length === 0 && e.interior_exits > 0), preset).toBe(true);
        }
        // ⛓ the round trip is byte-faithful on EVERY room, the 125 the lab cannot load included (⚖ design-11)
        expect(roundTripMoves).toEqual([]);
        // ⛓ the capture deps, pinned on the corpus
        expect(counted.sort()).toEqual(COUNTED);
        expect(extractorRefuses.sort()).toEqual(COUNTED);
        expect(namesDiffer).toEqual([]);
        expect(gainsActionLib.sort()).toEqual(GAINS_ACTION_LIB);
        // ⛓ (1)/(2) are measured on `captureSerializeCore` — the capture as it was before F2 — on every room the extractor
        //   accepts, with `action_lib` set aside (`gainsActionLib` pins it). ⛔ So this pin covers only the rooms the
        //   extractor accepts, and it strips `action_lib`.
        expect(captureMoves).toEqual([]);
        // ⛓ S5
        expect(levelReadingsDiffer).toEqual([]);
        expect(derivedMoves).toEqual([]);
        expect(derivedCompared + COUNTED.length).toBe(125);
        // ⛓ F2 lab-maze-derived-view-copy — (3): a room WITHOUT interior exits gets no level-world field, so its capture is
        //   (1)/(2)'s, byte for byte (with `captureMoves` above: the 1,066 non-derived captures do not move); a room WITH
        //   them keeps each field byte-equal to its payload, the pull `passes` of the rooms named set-equal (⚖ design-13 Q2)
        expect(levelWorldOnPlain).toEqual([]);
        expect(arrivalsMove).toEqual([]);
        expect(arrivalsKept).toBeGreaterThan(0);
        expect(authoredGatesOnPlain).toEqual([]);
        expect(thingsMove).toEqual([]);
        expect(thingsKept).toBeGreaterThan(0);
        // ⛓ F3 (⚖ design-15 condition 1) — 0 of the 125 derived rooms carry the mark, captured or closed, and 0 committed
        //   region libraries or atlas pools do (the F1-era and every other committed capture)
        expect(nativeMarked).toEqual([]);
        expect(interiorRoomsChecked()).toBe(125);
        expect(nonDerivedInterior).toEqual([]);
        expect(nonDerived).toBe(NON_DERIVED_ROOMS);
        const committed = committedMarked();
        expect(committed.scanned).toBeGreaterThan(0);
        expect(committed.marked).toEqual([]);
        expect(levelWorldMoves).toEqual([]);
        expect([...new Set(passesReordered)].sort()).toEqual(PASSES_REORDERED);
    });
});
