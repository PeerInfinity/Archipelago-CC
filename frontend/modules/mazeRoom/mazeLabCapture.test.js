/**
 * mazeLabCapture — the Maze Lab's capture deps (lab-maze-refused-rooms-fix, ⚖ the maintainer 2026-12-04), and the hub's
 * `mazeRegionRoundTrip` behaviour they must NOT move (⚖ js-32: the APWorld editor still refuses what the engine refuses;
 * `save` = `savePayload` + the derivation, same bytes). The whole-corpus pins are in `mazeLoadedRoomDoor.slow.test.js`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
    LAB_CAPTURE_DEPS, ROOM_ENTITY_FIELDS, authoredEntryGates, captureExtract, captureSerialize, captureSerializeCore, countedRequirements,
    carryArrivalTiles, countedRequirementsNote, isDerivedWorld, levelWorldFields, namesOnlyExtraction, roomEntityFields,
} from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import {
    MAZE_CAPTURE_DEPS, closeRoomSession, createMazeSetAdapter, createSetSession, viewOnlyRefusal,
} from './mazeSetAdapter.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { derivedRoomCopyOf } from './mazeDerivedCopy.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { rulesJsonOf } from './mazeAtlasDerivation.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { readdirSync, statSync } from 'node:fs';
import { census, room } from './mazeDerivationStatus.fixture.js';
import { captureTileGridLibraryEntry } from './mazeLibraryEntry.js';
import { deserializeMazeWorld } from './mazeRoomEngine.js';
import { emptyMazeOverlay } from './mazeAtlasDerivation.js';
import { join, relative } from 'node:path';
import './mazeRoomLibrary.js'; // the registry's maze entry: the lab loader's capability check runs as in the app
import { mazeSetBindings } from './mazeSetLab.js';
import { parseRegionLibrary } from '../procgenPipeline/regionLibraryLoader.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const rulesOf = (rel) => JSON.parse(readFileSync(PRESETS + rel, 'utf8'));
const bytes = (o) => JSON.stringify(o);
const SPM = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json').preset_sidecars['1'];
const payloadOf = (region) => SPM[region].playable_payload;
const worldOf = (region) => deserializeMazeWorldWithKinds(payloadOf(region));
/** ⛓ (6) A capture with its exits' landing tiles taken off (they are pinned on their own: `arrivalsOf`). */
const withoutArrivals = (out) => ({ ...out, exits: out.exits.map(({ arrivalTile: _a, ...e }) => e) });
/** ⛓ (6) `[exit_id, arrivalTile]` for every exit that holds one. */
const arrivalsOf = (payload) => payload.exits.filter((e) => e.arrivalTile !== undefined).map((e) => [e.exit_id, e.arrivalTile]);
const SHIELD = /needs 2× 'Progressive Shield' — the block-world search holds a SET inventory/;

/** The hosted lab's no-edit close of an opened document. */
function noEditClose(record) {
    const set = createSetSession(createMazeSetAdapter(), { library: record, overlay: {} });
    const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
    closeRoomSession(set, createEditSession(mazeEditAdapter, world), 0);
    return set.record();
}

describe('⛓ countedRequirements — derived from the extractor\'s own refusal, never a room list (⚖ rules-15)', () => {
    it('the three Dark Shield rooms name their gates; the extractor refuses each with its own sentence', () => {
        const want = {
            level_53__r2c2: ['atlas_gate_1~L53 flag 2: lock@144,208 cleared'],
            level_71__r0c6: ['atlas_gate_3~L71 flag 2: shieldlock@288,256 cleared'],
            level_73__r0c4: ['atlas_gate_1', 'atlas_gate_2'],
        };
        for (const [region, gates] of Object.entries(want)) {
            const world = worldOf(region);
            const c = countedRequirements(world);
            expect(c.map((r) => r.obstacleId).sort(), region).toEqual(gates.sort());
            expect(c.every((r) => r.item === 'Progressive Shield' && r.count === 2)).toBe(true);
            expect(() => extractPathsAndObstacles(world, { regionId: region }), region).toThrow(SHIELD);
        }
    });

    it('⛔ a counted rule on a room the block-world search does NOT run on is not a counted requirement', () => {
        const world = worldOf('level_53__r2c2');
        const plain = { ...world, actionLib: {}, blocks: new Map(), buttons: new Map() };
        expect(countedRequirements(plain)).toEqual([]);
    });

    it('the lab\'s sentence names each gate and says the requirements travel unchanged', () => {
        expect(countedRequirementsNote(worldOf('level_73__r0c4'))).toBe(
            '⚠ This room\'s access is not analysed in the Maze Lab: \'atlas_gate_1\' needs 2× \'Progressive Shield\'; '
            + '\'atlas_gate_2\' needs 2× \'Progressive Shield\', which the lab\'s block-world search cannot count. '
            + 'Its requirements travel unchanged.');
        expect(countedRequirementsNote(worldOf('level_62'))).toBeNull();
    });
});

describe('⛓ captureExtract / captureSerialize — today\'s functions on every room today\'s accept', () => {
    it('⛓ S5: a Seedling level\'s room is captured with names only, and the SAVED BYTES are the full extraction\'s', () => {
        // level_10 has an item: its location's name is what the serializer takes from the extraction
        for (const region of ['level_62', 'level_10']) {
            const world = worldOf(region);
            const names = captureExtract(world, { regionId: region });
            const full = extractPathsAndObstacles(world, { regionId: region });
            expect(names).toEqual(namesOnlyExtraction(world, { regionId: region }));
            expect(bytes(captureSerialize(world, names)), region).toBe(bytes(captureSerialize(world, full)));
            // ⛔ not vacuous: without the names the bytes move
            if (region === 'level_10') {
                expect(bytes(captureSerialize(world, { ...names, locations: [] }))).not.toBe(bytes(captureSerialize(world, full)));
            }
        }
    });

    it('⛔ S5: the same room without its level (an editable copy) takes the full extraction, paths and all', () => {
        const { entry } = derivedRoomCopyOf(payloadOf('level_62'), { regionId: 'level_62' });
        const world = deserializeMazeWorldWithKinds(entry.payload);
        expect(isDerivedWorld(world)).toBe(false);
        const x = captureExtract(world, { regionId: 'level_62' });
        expect(bytes(x)).toBe(bytes(extractPathsAndObstacles(world, { regionId: 'level_62' })));
        expect(x.exits.some((e) => e.paths?.length > 0)).toBe(true);
    });

    it('⛔ a counted room: names only — no path, no access_rule, nothing to read as a requirement', () => {
        const world = worldOf('level_53__r2c2');
        const x = captureExtract(world, { regionId: 'level_53__r2c2' });
        expect(x).toEqual(namesOnlyExtraction(world, { regionId: 'level_53__r2c2' }));
        for (const t of [...x.exits, ...x.locations]) {
            expect(Object.keys(t).some((k) => k === 'paths' || k === 'access_rule')).toBe(false);
        }
    });

    it('a struck_from room gains the world\'s WHOLE action_lib; a struck_by-only room\'s capture is today\'s', () => {
        const struck = worldOf('level_62');
        const ex = extractPathsAndObstacles(struck, { regionId: 'level_62' });
        const lab = captureSerialize(struck, ex);
        expect(bytes(lab.action_lib)).toBe(bytes(payloadOf('level_62').action_lib));
        // ⛓ F2 lab-maze-derived-view-copy: both rooms have INTERIOR exits (Seedling-derived), so each also keeps its
        //   level-world fields (`mazeLabCapture` (3)), each byte-equal to the room's own payload; underneath, the
        //   capture is today's bytes. A room WITHOUT interior exits is pinned unmoved below and corpus-wide in
        //   `mazeLoadedRoomDoor.slow.test.js` (`captureMoves`).
        const today = (world, x) => bytes(serializeMazeWorld(world, x));
        const underneath = (out, was, payload) => {
            const added = Object.keys(out).filter((k) => !Object.hasOwn(was, k));
            for (const k of added) expect(bytes(out[k]), k).toBe(bytes(payload[k]));
            return [added, bytes(Object.fromEntries(Object.entries(out).filter(([k]) => !added.includes(k))))];
        };
        //   ⛓ (6) lab-maze-capture-complete: and each exit keeps its landing tile, byte-equal (pinned in its own block below).
        expect(bytes(arrivalsOf(lab))).toBe(bytes(arrivalsOf(payloadOf('level_62'))));
        const [addedStruck, restStruck] = underneath(withoutArrivals(lab), serializeMazeWorld(struck, ex), payloadOf('level_62'));
        expect(addedStruck).toContain('action_lib');
        expect(restStruck).toBe(today(struck, ex));
        const byOnly = worldOf('level_28__r0c6');
        const ex2 = extractPathsAndObstacles(byOnly, { regionId: 'level_28__r0c6' });
        const [addedBy, restBy] = underneath(withoutArrivals(captureSerialize(byOnly, ex2)), serializeMazeWorld(byOnly, ex2), payloadOf('level_28__r0c6'));
        expect(addedBy).toContain('level');
        expect(restBy).toBe(today(byOnly, ex2));
    });

    it('the lab\'s set arm and the door share the triple', () => {
        expect(MAZE_CAPTURE_DEPS.serialize).toBe(LAB_CAPTURE_DEPS.serialize);
        expect(MAZE_CAPTURE_DEPS.extract).toBe(LAB_CAPTURE_DEPS.extract);
        expect(MAZE_CAPTURE_DEPS.substrate).toBe('maze');
    });
});

/**
 * ⛓ F2 lab-maze-derived-view-copy (⚖ js-35 Q1, 2026-12-07) — js-32's pins, NARROWED to their subject: a room WITHOUT
 * interior exits opens through the hub's own triple, unmoved. Every counted / struck_from room in the corpus is
 * Seedling-derived (it HAS interior exits), so the unmoved subject is the same room with its exits given an edge side —
 * a room the hub would open exactly as before F2. The derived rooms themselves get the NEW pins below.
 */
const asEdgeRoom = (payload) => ({ ...payload, exits: payload.exits.map((x) => ({ ...x, side: 'N' })) });

describe('⛔ the hub\'s round trip is unmoved for a room WITHOUT interior exits (⚖ js-32, narrowed by ⚖ js-35 Q1)', () => {
    it('open() without captureDeps still refuses a counted room with the engine\'s sentence', () => {
        expect(() => mazeRegionRoundTrip.open({ regionId: 'level_53__r2c2', payload: asEdgeRoom(payloadOf('level_53__r2c2')) }))
            .toThrow(SHIELD);
    });

    it('open() without captureDeps still hands the lab a struck_from room WITHOUT its action_lib (today\'s capture)', () => {
        const { session } = mazeRegionRoundTrip.open({ regionId: 'level_62', payload: asEdgeRoom(payloadOf('level_62')) });
        expect(Object.hasOwn(session.record.entries[0].payload, 'action_lib')).toBe(false);
    });
});

describe('⛓ F2 — a room WITH interior exits opens through the lab\'s triple on every surface (⚖ js-35 Q1)', () => {
    it.each(['level_53__r2c2', 'level_71__r0c6', 'level_73__r0c4'])(
        'the counted room %s opens VIEW-ONLY through the hub (no captureDeps), keeping its level-world fields', (region) => {
            const { session } = mazeRegionRoundTrip.open({ regionId: region, payload: payloadOf(region) });
            const entry = session.record.entries[0];
            expect(entry.payload.level).toBe(payloadOf(region).level);
            expect(viewOnlyRefusal(entry, 0)).toMatch(/VIEW-ONLY/);
        },
    );

    it('a struck_from room\'s hub capture carries its WHOLE action_lib, byte-equal', () => {
        const { session } = mazeRegionRoundTrip.open({ regionId: 'level_62', payload: payloadOf('level_62') });
        expect(bytes(session.record.entries[0].payload.action_lib)).toBe(bytes(payloadOf('level_62').action_lib));
    });

    it('save() still derives, and refuses a counted room by the engine\'s sentence; savePayload derives nothing', () => {
        const ctx = { regionId: 'level_53__r2c2', payload: payloadOf('level_53__r2c2') };
        const saved = noEditClose(mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS }).session.record);
        expect(() => mazeRegionRoundTrip.save(saved, ctx)).toThrow(SHIELD);
        // ⛓ the payload-only save is the view-only save: the ORIGINAL payload, verbatim (⚖ design-13 b1), under the
        //   opener's triple and under the hub's default alike (F1 refused the latter by the engine's sentence)
        for (const c of [{ ...ctx, captureDeps: LAB_CAPTURE_DEPS }, ctx]) {
            const p = mazeRegionRoundTrip.savePayload(saved, c);
            expect(Object.keys(p).sort()).toEqual(['payload', 'world']);
            expect(bytes(p.payload)).toBe(bytes(ctx.payload));
        }
    });
});

describe('⛔ the hub\'s save() = savePayload() + the derivation (⚖ js-32)', () => {
    it.each([
        'procgen_maze/AP_1/AP_1_rules.json', 'tile_kinds_demo/AP_1/AP_1_rules.json', 'meta_trial/AP_1/AP_1_rules.json',
    ])('%s: save() = savePayload() + the derivation — the same payload bytes, for every maze room', (rel) => {
        const sidecars = rulesOf(rel).preset_sidecars['1'];
        const rooms = Object.entries(sidecars).filter(([, e]) => e.substrate === 'maze' && e.playable_payload);
        expect(rooms.length).toBeGreaterThan(0);
        for (const [regionId, e] of rooms) {
            const ctx = { regionId, payload: e.playable_payload };
            const saved = noEditClose(mazeRegionRoundTrip.open(ctx).session.record);
            const full = mazeRegionRoundTrip.save(saved, ctx);
            expect(Object.keys(full)).toEqual(['payload', 'exits', 'locations']);
            expect(bytes(full.payload), regionId).toBe(bytes(mazeRegionRoundTrip.savePayload(saved, ctx).payload));
        }
    });
});

describe('⛔ no derivation path accepts a counted room, and none reaches the names-only extract (⚖ lab-14 / js-32 (i))', () => {
    /**
     * ⛓ The lab's own rules.json / atlas: `rulesJsonOf` → `deriveAtlasOf` → the REAL `compileRegionAtlas`, on the lab
     * record the door opens. MEASURED 2026-12-05 at the slice tip: each of the 3 refuses, with today's sentences (the
     * grid projection never reads obstacles; it refuses these rooms for their geometry and their ids — see the as-built's
     * "Pre-existing: the lab's grid projection drops every obstacle gate").
     */
    it.each([
        ['level_53__r2c2', /floor splits into more than one component/],
        ['level_71__r0c6', /floor splits into more than one component/],
        ['level_73__r0c4', /region_id must not contain "__"/],
    ])('%s: the lab\'s rules.json through the real compileRegionAtlas REFUSES', (region, says) => {
        const { session } = mazeRegionRoundTrip.open({ regionId: region, payload: payloadOf(region) },
            { captureDeps: LAB_CAPTURE_DEPS });
        const set = createSetSession(createMazeSetAdapter(), { library: session.record, overlay: {} });
        expect(() => rulesJsonOf(set, {}, { compileRegionAtlas })).toThrow(says);
    });

    /** ⛓ A source scan: `MAZE_CAPTURE_DEPS` is USED (not named in a comment) only in mazeSetAdapter.js, and there never
     *  beside an instantiate / derive call — its three call sites are the capture's (names only). */
    it('MAZE_CAPTURE_DEPS reaches only the capture\'s three call sites', () => {
        const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
        const files = [];
        const walk = (dir) => {
            for (const name of readdirSync(dir)) {
                const p = join(dir, name);
                if (name === 'node_modules' || name.startsWith('.')) continue;
                const st = statSync(p);
                if (st.isDirectory()) walk(p);
                else if (/\.(m?js)$/.test(name) && !/\.test\.js$/.test(name)) files.push(p);
            }
        };
        for (const d of ['frontend/modules', 'scripts']) walk(join(ROOT, d));
        const uses = [];
        for (const f of files) {
            const lines = readFileSync(f, 'latin1').split('\n');
            lines.forEach((line, i) => {
                const code = line.replace(/\/\/.*$/, '');
                if (/^\s*\*/.test(code) || !code.includes('MAZE_CAPTURE_DEPS')) return;
                uses.push(`${relative(ROOT, f)}:${i + 1}: ${code.trim()}`);
            });
        }
        expect(uses.length).toBeGreaterThan(0);
        expect(uses.filter((u) => !u.startsWith('frontend/modules/mazeRoom/mazeSetAdapter.js:'))).toEqual([]);
        expect(uses.filter((u) => /instantiate|derive|compile/i.test(u))).toEqual([]);
        expect(uses.map((u) => u.replace(/^[^:]*:\d+: /, '')).filter((u) => u.includes('.extract'))).toEqual([
            'extract: MAZE_CAPTURE_DEPS.extract,',
        ]);
        // ⛔ and the lab's deps are imported only by the lab's own doors — never by a rule-deriving module
        //   (`mazeRoomLibrary`'s instantiate / atlas extractor, the hub, the pipeline)
        const importers = files.filter((f) => /from\s*['"][^'"]*mazeLabCapture\.js['"]/.test(readFileSync(f, 'latin1')))
            .map((f) => relative(ROOT, f)).sort();
        // ⛓ F2 (⚖ js-35 Q1/Q4): `mazeRegionRoundTrip` takes the lab's triple for a room WITH interior exits, for its
        //   CAPTURE only (`depsFor` → `open` / `viewOnlySave`); `mazeDerivedCopy` captures a copy with the lab's serializer.
        //   ⛔ Neither derives with it: the hub's `save` derives with `extractPathsAndObstacles` on the saved world.
        expect(importers).toEqual([
            'frontend/modules/mazeRoom/mazeDerivedCopy.js',
            // a test's fixture: it opens a room as the Maze Room panel does
            'frontend/modules/mazeRoom/mazeEditDoors.fixture.js',
            'frontend/modules/mazeRoom/mazeLabView.js',
            'frontend/modules/mazeRoom/mazeLoadedRoomDoor.js',
            // lab-maze-pull-edits: the capture's serializer alone, to ask a set's loader about the room after a press; it derives nothing
            'frontend/modules/mazeRoom/mazePressRefusal.js',
            'frontend/modules/mazeRoom/mazeRegionRoundTrip.js',
            'frontend/modules/mazeRoom/mazeSetAdapter.js',
            // pipeline-edit-lost-parts: the whole room, to compare with what the world's file keeps; it derives nothing
            'frontend/modules/mazeRoom/mazeWorldLoss.js',
        ]);
        const code = (rel) => readFileSync(join(ROOT, rel), 'latin1').split('\n')
            .map((l) => l.replace(/\/\/.*$/, '')).filter((l) => !/^\s*\/?\*/.test(l));
        expect(code('frontend/modules/mazeRoom/mazeRegionRoundTrip.js').filter((l) => l.includes('LAB_CAPTURE_DEPS'))
            .map((l) => l.trim())).toEqual([
            "import { LAB_CAPTURE_DEPS, namesOnlyExtraction } from './mazeLabCapture.js';",
            '?? (interiorExitCount(payload?.exits) > 0 ? LAB_CAPTURE_DEPS : CAPTURE_DEPS);',
        ]);
        // ⛓ F2 (the press): the word "derived" as the view-only KIND (`'derived'`), in the ruled sentences ("derived from
        //   Seedling level N", "a Seedling-derived room") and in `derivedBannerOf` is not a derivation — named, not a regex
        //   wildcard, so a real derive call on any of those lines still reds
        expect(code('frontend/modules/mazeRoom/mazeDerivedCopy.js').filter((l) => /instantiate|derive|compile|extractPaths/i
            .test(l.replace(/'derived'|derived from (Seedling|the Seedling)|Seedling-derived|derivedBannerOf/g, ''))
            && !/derivedRoomCopyOf|isDerivedPayload/.test(l))).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ F3 lab-maze-exits-entry-gates — (4) AN AUTHORED ENTRY GATE IS KEPT (⚖ js-37 / lab-16, Phase 0 § 2.1)
 * ══════════════════════════════════════════════════════════════════════ */

const ruleGate = (id, rule) => ({ [id]: { id, clear_set_type: 'rule', clear_rule: rule } });
const hasItem = (item_name) => ({ rule: 'Has', args: { item_name } });
/** Edge-exit-only hand rooms (the exits carry their geometric side): the rooms a maze-native author can draw. */
const edged = (sc) => {
    for (const e of sc.exits) e.side = e.x === sc.width - 1 ? 'E' : e.x === 0 ? 'W' : e.y === 0 ? 'N' : 'S';
    return sc;
};
const GATE_ROOMS = Object.freeze({
    'gated (Has Feather)': () => edged(room(['#######', 'P.c.L.X', '#######'], {},
        { obstacleLib: ruleGate('climb', hasItem('Feather')), entry_gates: [{ x: 2, y: 1, dir: 'E', gate: 'climb' }] })),
    'one-way (null) + door loop': () => edged(room(['######', 'P.a.LX', '.###.#', '..R..#', '######'], { R: { obstacle: 'door_red' } },
        { entry_gates: [{ x: 2, y: 1, dir: 'E', gate: null }] })),
});
const gateLibrary = (entries) => ({ library_id: 'f3-gates', name: 'f3 gates', entries });
const markAllLocations = (payload) => ({
    ...emptyMazeOverlay(),
    rooms: { 0: { locations: (payload.items ?? []).map((_, item) => ({ item, name: `r0_loc_${item}`, vanilla_item: null })) } },
});
const exportedTargets = (entry) => {
    const out = rulesJsonOf({ record: () => ({ library: gateLibrary([entry]), overlay: markAllLocations(entry.payload) }), ops: () => [] },
        {}, { compileRegionAtlas });
    const r = out.atlas.regions[0];
    return JSON.stringify({ exits: r.exits.map((e) => [e.exit_id, e.access_rule ?? null]), locations: r.locations.map((l) => [l.tile, l.access_rule ?? null]), stricter: out.derivation.rooms.map((x) => x.stricter) });
};
const captured = (sc) => captureTileGridLibraryEntry({ playable_payload: deserializeMazeWorld(JSON.parse(JSON.stringify(sc))), region_id: 'r0' },
    { entry_id: 'r0' }, LAB_CAPTURE_DEPS);

describe('⛓⛓ F3 (4) — an authored entry gate on a room WITHOUT interior exits survives the capture', () => {
    /** ⛔ MUTANT: (4) removed — the gate is dropped and the room exports `True_` (LOOSER): both rows red. */
    it.each(Object.keys(GATE_ROOMS))('%s: the gate is kept byte-equal, and the export equals the same payload from a file', (name) => {
        const sc = GATE_ROOMS[name]();
        const entry = captured(sc);
        expect(entry.interior_exits).toBeUndefined();
        expect(entry.payload.entry_gates).toEqual(sc.entry_gates);
        const fromFile = { entry_id: 'r0', substrate: 'maze', payload: JSON.parse(JSON.stringify(sc)) };
        expect(exportedTargets(entry)).toBe(exportedTargets(fromFile));
        expect(exportedTargets(entry)).not.toMatch(/"exit_0",null/); // a real gate, not the dropped-gate `True_`
        // ⛓ never looser than native `step()` (design-11 condition 4, step 2's census)
        expect(census(deserializeMazeWorld(JSON.parse(JSON.stringify(sc)))).verdict).toBe('DERIVES');
    });

    it('⛔ the branch writes nothing for a room with no gate, nor where the field is already written (tile kinds, interior rooms)', () => {
        const plain = edged(room(['#####', 'P...X', '#####']));
        const world = deserializeMazeWorld(plain);
        expect(authoredEntryGates(world, captureSerializeCore(world, extractPathsAndObstacles(world)))).toBeNull();
        expect(authoredEntryGates({ entryGates: new Map([['1,1,E', null]]) }, { entry_gates: [] })).toBeNull();
        const sc = GATE_ROOMS['gated (Has Feather)']();
        const w = deserializeMazeWorld(sc);
        expect(Object.hasOwn(captureSerializeCore(w, extractPathsAndObstacles(w)), 'entry_gates')).toBe(false);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ lab-maze-capture-complete — (5) A ROOM'S BLOCKS, BUTTONS, BUTTON ACTIONS AND TRAPS ARE KEPT (⚖ the maintainer 02b836f8, b397e2bd)
 * ══════════════════════════════════════════════════════════════════════ */

const SPEAR_ACTION = { spear: { item: 'Spear', primitive: 'strike', condition: 'strikes' } };
const SWORD_ACTION = { sword: { item: 'Progressive Sword', primitive: 'strike', condition: 'strikes' } };
const BUTTON_A = { button_A: { kind: 'button', holds: 'sw_A' } };
const DOOR_A = { door_A: { kind: 'door', clear_set: [['sw_A']] } };
const ROCK = { rock: { kind: 'rock', clear_set: [], struck_by: ['sword'] } };
const ARROW_T = (fires) => ({ t: { kind: 'arrow_trap', active: 'sw_T', fires } });
const SUIT_PULL = (id) => ({ [id]: { id, kind: 'pull', clear_set_type: 'rule', clear_rule: hasItem('Dark Suit') } });
/** Rooms WITHOUT interior exits (one edge exit) holding the licensed fields. */
const ENTITY_ROOMS = Object.freeze({
    'spear block in a corridor': () => edged(room(['#######', '#P.S.LX', '#######'], { S: { block: 'spear' } },
        { action_lib: SPEAR_ACTION, block_lib: { spear: { walk: false, struck_by: ['spear'] } } })),
    'rock struck by the sword (no struck_from)': () => edged(room(['#######', '#P.r.LX', '#######'], { r: { obstacle: 'rock' } },
        { action_lib: SWORD_ACTION, obstacleLib: ROCK })),
    'block onto a button opens a door': () => edged(room(['#######', '#P..ALX', '#.B.###', '#.b.###', '#...###', '#######'],
        { A: { obstacle: 'door_A' }, b: { button: 'button_A' } }, { buttonLib: BUTTON_A, obstacleLib: DOOR_A })),
    'all five': () => edged(room(['#########', '#P.S.rALX', '#.C.#####', '#.b.#####', '#...#####', '#########'],
        { S: { block: 'spear' }, C: { block: 'crate' }, r: { obstacle: 'rock' }, A: { obstacle: 'door_A' }, b: { button: 'button_A' } },
        {
            action_lib: { ...SWORD_ACTION, ...SPEAR_ACTION },
            block_lib: { spear: { walk: false, struck_by: ['spear'] }, crate: { walk: true } },
            buttonLib: BUTTON_A, obstacleLib: { ...DOOR_A, ...ROCK },
        })),
    'arrow trap always armed over the corridor': () => edged(room(['#######', '#P...LX', '#######'], {},
        { trapLib: ARROW_T('unless_active'), traps: [{ x: 3, y: 0, id: 't', label: 't', lane: [{ x: 3, y: 1 }, { x: 4, y: 1 }] }] })),
    'arrow trap silenced by a held button': () => edged(room(['#######', '#P..L.X', '#B.####', '#b#####', '#######'],
        { b: { button: 'button_T' } },
        { buttonLib: { button_T: { kind: 'button', holds: 'sw_T' } }, trapLib: ARROW_T('unless_active'), traps: [{ x: 3, y: 0, id: 't', label: 't', lane: [{ x: 3, y: 1 }] }] })),
    'block sinks into water': () => edged(room(['#######', '#P.Bw.X', '#####L#', '#######'], { w: { obstacle: 'water' } },
        { obstacleLib: { water: { id: 'water', kind: 'water', clear_set: [['Progressive Swim']] } }, block_sinks: [{ x: 4, y: 1 }] })),
    'pull with passes (WAIT reel)': () => edged(room(['#######', '#P..#L#', '#X#####'], {},
        { obstacleLib: SUIT_PULL('pull_5_1'), pulls: [{ x: 5, y: 1, from: [{ x: 3, y: 1 }, { x: 4, y: 1 }], gate: 'pull_5_1', passes: [{ from: { x: 2, y: 1 }, to: { x: 3, y: 1 } }] }] })),
    'pulser lane while a button is held': () => edged(room(['###Q###', '#Pb.L.X', '#######'], { Q: { wall: true }, b: { button: 'button_Q' } },
        { buttonLib: { button_Q: { kind: 'button', holds: 'sw_Q' } }, pulsers: [{ x: 3, y: 0, token: 'sw_Q', reach: [{ x: 3, y: 1 }] }] })),
});
const ENTITY_FIELDS = ['blocks', 'block_lib', 'buttons', 'buttonLib', 'action_lib', 'traps', 'trapLib', 'block_sinks', 'pulls', 'pulsers'];
const fieldsOf = (payload) => Object.fromEntries(ENTITY_FIELDS.filter((k) => Object.hasOwn(payload, k)).map((k) => [k, payload[k]]));
const entityLibrary = (entries) => ({ library_id: 'capture-complete', name: 'capture complete', entries });

/** The room's export through BOTH arms the lab exports by: the bare derivation and the set binding. A refusal by its sentence. */
function exportedBoth(entry) {
    const out = {};
    for (const [arm, fn] of [
        ['derivation', (ss) => rulesJsonOf(ss, {}, { compileRegionAtlas })],
        ['binding', (ss) => mazeSetBindings({}).adapterFns.rulesJsonOf(ss, {}, { compileRegionAtlas })],
    ]) {
        const ss = createSetSession(createMazeSetAdapter(),
            { library: entityLibrary([JSON.parse(bytes(entry))]), overlay: markAllLocations(entry.payload) });
        try {
            const o = fn(ss);
            const r = o.atlas.regions[0];
            out[arm] = { exits: r.exits.map((e) => [e.exit_id, e.access_rule ?? null]), locations: r.locations.map((l) => [l.tile, l.access_rule ?? null]) };
        } catch (e) {
            out[arm] = `refused: ${e.message}`;
        }
    }
    return bytes(out);
}
const fromFile = (sc) => ({ entry_id: 'r0', substrate: 'maze', payload: JSON.parse(bytes(sc)) });

/** The lab's own path: open (the lab's triple) → the no-edit close → Lab sets save → load through the REAL loader. */
function labSetsRoundTrip(sc) {
    const doc = mazeRegionRoundTrip.open({ regionId: 'r0', payload: JSON.parse(bytes(sc)) }, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
    const closed = noEditClose(doc);
    const loaded = parseRegionLibrary(bytes(closed.library));
    expect(loaded.errors).toEqual([]);
    return { opened: doc.entries[0], loaded: loaded.library.entries[0] };
}

describe('⛓⛓ (5) — a room WITHOUT interior exits keeps its blocks, buttons, button actions and traps', () => {
    /** ⛔ MUTANTS: `buttons` dropped; `action_lib` dropped where no struck_from names one; `block_lib` without `blocks`; `traps` dropped. */
    it.each(Object.keys(ENTITY_ROOMS))('%s: the capture keeps each licensed field byte-equal', (name) => {
        const sc = ENTITY_ROOMS[name]();
        const entry = captured(sc);
        expect(entry.interior_exits).toBeUndefined();
        expect(Object.keys(fieldsOf(sc)).length).toBeGreaterThan(0);
        expect(bytes(fieldsOf(entry.payload))).toBe(bytes(fieldsOf(sc)));
    });

    it.each(Object.keys(ENTITY_ROOMS))('%s: open, edit-close, Lab sets save and load keep each field byte-equal', (name) => {
        const sc = ENTITY_ROOMS[name]();
        const { opened, loaded } = labSetsRoundTrip(sc);
        expect(bytes(fieldsOf(opened.payload))).toBe(bytes(fieldsOf(sc)));
        expect(bytes(fieldsOf(loaded.payload))).toBe(bytes(fieldsOf(sc)));
    });

    it.each(Object.keys(ENTITY_ROOMS))('%s: export(capture) equals export(the same payload from a file), both arms', (name) => {
        const sc = ENTITY_ROOMS[name]();
        const { loaded } = labSetsRoundTrip(sc);
        expect(exportedBoth(captured(sc))).toBe(exportedBoth(fromFile(sc)));
        expect(exportedBoth({ ...loaded, payload: loaded.payload })).toBe(exportedBoth(fromFile(sc)));
    });

    it('the export the capture keeps is the room\'s own, not True_: the spear block still needs the Spear', () => {
        const exported = JSON.parse(exportedBoth(captured(ENTITY_ROOMS['spear block in a corridor']())));
        expect(exported.binding.locations).toEqual([[[5, 1], { rule: 'Has', args: { item_name: 'Spear' } }]]);
        const rock = JSON.parse(exportedBoth(captured(ENTITY_ROOMS['rock struck by the sword (no struck_from)']())));
        expect(rock.binding.locations).toEqual([[[5, 1], { rule: 'Has', args: { item_name: 'Progressive Sword' } }]]);
    });

    it('⛔ the always-armed arrow trap corridor exports as the file does after the capture, never the dropped trap\'s True_', () => {
        const sc = ENTITY_ROOMS['arrow trap always armed over the corridor']();
        const { loaded } = labSetsRoundTrip(sc);
        const file = exportedBoth(fromFile(sc));
        expect(exportedBoth(captured(sc))).toBe(file);
        expect(exportedBoth(loaded)).toBe(file);
        const { traps: _t, trapLib: _l, ...dropped } = JSON.parse(bytes(sc));
        expect(exportedBoth(fromFile(dropped))).not.toBe(file); // the drop this slice closes: the room without its trap
    });

    it('an EDIT wins: the capture is the edited world\'s blocks and buttons, never the original\'s', () => {
        const sc = ENTITY_ROOMS['block onto a button opens a door']();
        const doc = mazeRegionRoundTrip.open({ regionId: 'r0', payload: JSON.parse(bytes(sc)) }, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
        const set = createSetSession(createMazeSetAdapter(), { library: doc, overlay: {} });
        const world = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
        const roomSession = createEditSession(mazeEditAdapter, world);
        expect(roomSession.apply({ op: 'clearEntity', x: 2, y: 3 }).ok).toBe(true); // the button
        expect(roomSession.apply({ op: 'setBlock', x: 3, y: 4 }).ok).toBe(true);
        closeRoomSession(set, roomSession, 0);
        const out = set.record().library.entries[0].payload;
        expect(out.buttons).toBeUndefined();
        expect(out.blocks).toEqual([{ x: 2, y: 2 }, { x: 3, y: 4 }]);
        expect(sc.blocks).toEqual([{ x: 2, y: 2 }]);
        expect(Object.keys(sc.buttonLib)).toHaveLength(1);
        expect(out.buttonLib).toBeUndefined(); // ⛓ F5 (⚖ the maintainer 1f216e17 Q2): an erased button takes its own record
    });

    it('⛔ a kindless block in a block_lib room (no op makes one since F4) is refused at close by name, as (3) already refuses it, never dropped', () => {
        const sc = ENTITY_ROOMS['all five']();
        const doc = mazeRegionRoundTrip.open({ regionId: 'r0', payload: JSON.parse(bytes(sc)) }, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
        const set = createSetSession(createMazeSetAdapter(), { library: doc, overlay: {} });
        const held = deserializeMazeWorldWithKinds(set.record().library.entries[0].payload);
        held.blocks.set('3,4', true);
        const roomSession = createEditSession(mazeEditAdapter, held);
        expect(() => closeRoomSession(set, roomSession, 0)).toThrow(/block at \(3,4\) names kind undefined, which the block_lib does not hold/);
        expect(bytes(set.record().library.entries[0].payload)).toBe(bytes(doc.entries[0].payload));
    });

    it('a hand-written payload in a non-canonical spelling comes back canonical: set-equal, export-equal, the spelling pinned', () => {
        const sc = edged(room(['########', '#P.S.SLX', '#.....##', '########'], { S: { block: 'spear' } },
            { action_lib: SPEAR_ACTION, block_lib: { spear: { struck_by: ['spear'], walk: false } }, buttonLib: {} }));
        sc.blocks = [...sc.blocks].reverse();
        Object.assign(sc, { trapLib: ARROW_T('while_active'), traps: [{ x: 6, y: 2, id: 't', lane: [{ x: 6, y: 1 }] }] });
        const out = captured(sc).payload;
        // a trap without a label gains the engine's default, its id
        expect(out.traps).toEqual([{ ...sc.traps[0], label: 't' }]);
        expect(bytes(out.trapLib)).toBe(bytes(sc.trapLib));
        // the canonical spelling: blocks row-major, block_lib keys walk → struck_by, the empty buttonLib omitted
        expect(out.blocks).toEqual([{ x: 3, y: 1, kind: 'spear' }, { x: 5, y: 1, kind: 'spear' }]);
        expect(bytes(out.blocks)).not.toBe(bytes(sc.blocks));
        expect(bytes(out.block_lib)).toBe(bytes({ spear: { walk: false, struck_by: ['spear'] } }));
        expect(Object.hasOwn(out, 'buttonLib')).toBe(false);
        expect(bytes(out.action_lib)).toBe(bytes(sc.action_lib));
        // …the same set, the same export
        const setOf = (list) => list.map((b) => bytes(b)).sort();
        expect(setOf(out.blocks)).toEqual(setOf(sc.blocks));
        expect(out.block_lib).toEqual(sc.block_lib);
        expect(exportedBoth(captured(sc))).toBe(exportedBoth(fromFile(sc)));
    });

    it('a room WITH interior exits keeps exactly (3): (5) never runs there', () => {
        const world = worldOf('level_62');
        const ex = extractPathsAndObstacles(world, { regionId: 'level_62' });
        const core = captureSerializeCore(world, ex);
        const out = captureSerialize(world, ex);
        expect(bytes(withoutArrivals(out))).toBe(bytes({ ...core, ...levelWorldFields(world) }));
        expect(bytes(arrivalsOf(out))).toBe(bytes(arrivalsOf(payloadOf('level_62')))); // (6), which runs on every room
    });

    /** ⛔ MUTANT: (3) applied to an edge-only room — the capture gains `level`. */
    it('⛔ only these: an edge-only room gets no shared_world or level, and its gates stay (4)\'s', () => {
        expect(levelWorldFields(deserializeMazeWorld(JSON.parse(bytes(ENTITY_ROOMS['all five']()))))).toBeNull();
        const trap = { ...ENTITY_ROOMS['arrow trap silenced by a held button'](), level: 7 };
        const world = deserializeMazeWorld(JSON.parse(bytes(trap)));
        expect(world.atlas?.level).toBe(7);
        expect(levelWorldFields(world)).toBeNull();
        const out = captured(trap).payload;
        expect(Object.keys(out).filter((k) => !Object.hasOwn(captureSerializeCore(world, extractPathsAndObstacles(world)), k)).sort())
            .toEqual(['blocks', 'buttonLib', 'buttons', 'trapLib', 'traps']);
        expect(Object.keys(roomEntityFields(world, {})).sort()).toEqual(['blocks', 'buttonLib', 'buttons', 'trapLib', 'traps']);
        const gated = GATE_ROOMS['gated (Has Feather)']();
        expect(roomEntityFields(deserializeMazeWorld(JSON.parse(bytes(gated))), {})).toBeNull();
        expect(ROOM_ENTITY_FIELDS).toEqual(ENTITY_FIELDS);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓ lab-maze-capture-complete — (6) AN EXIT'S LANDING TILE IS KEPT (⚖ the maintainer b773b462)
 * ══════════════════════════════════════════════════════════════════════ */

/** Seedling-derived rooms whose exits carry landing tiles (the whole corpus: `mazeLoadedRoomDoor.slow`'s `captureMoves`). */
const ARRIVAL_ROOMS = ['level_62', 'level_28__r0c6', 'level_71__r0c6'];

describe('⛓⛓ (6) — every exit keeps its landing tile (arrivalTile)', () => {
    /** ⛔ MUTANT: (6) removed — every row below is red (each room loses its landing tiles). */
    it('a derived room keeps each landing tile byte-equal through the lab\'s open, close, save and load', () => {
        for (const region of ARRIVAL_ROOMS) {
            expect(arrivalsOf(payloadOf(region)).length, region).toBeGreaterThan(0);
            const want = bytes(arrivalsOf(payloadOf(region)));
            const doc = mazeRegionRoundTrip.open({ regionId: region, payload: payloadOf(region) }, { captureDeps: LAB_CAPTURE_DEPS }).session.record;
            expect(bytes(arrivalsOf(doc.entries[0].payload)), region).toBe(want);
            const loaded = parseRegionLibrary(bytes(noEditClose(doc).library));
            expect(loaded.errors, region).toEqual([]);
            expect(bytes(arrivalsOf(loaded.library.entries[0].payload)), region).toBe(want);
        }
    });

    it('an authored room\'s edge exit keeps its landing tile, and its export equals the file\'s', () => {
        const sc = ENTITY_ROOMS['spear block in a corridor']();
        sc.exits[0].arrivalTile = { x: 2, y: 3 };
        const entry = captured(sc);
        expect(arrivalsOf(entry.payload)).toEqual([['exit_0', { x: 2, y: 3 }]]);
        const { loaded } = labSetsRoundTrip(sc);
        expect(arrivalsOf(loaded.payload)).toEqual([['exit_0', { x: 2, y: 3 }]]);
        expect(exportedBoth(entry)).toBe(exportedBoth(fromFile(sc)));
    });

    it('an exit without one gains none, and an exit already spelled with one is left as it is', () => {
        const plain = ENTITY_ROOMS['spear block in a corridor']();
        expect(arrivalsOf(captured(plain).payload)).toEqual([]);
        const world = deserializeMazeWorld(JSON.parse(bytes({ ...plain, exits: [{ ...plain.exits[0], arrivalTile: { x: 2, y: 3 } }] })));
        const payload = { exits: [{ exit_id: 'exit_0', arrivalTile: { x: 9, y: 9 } }, { exit_id: 'exit_9' }] };
        expect(carryArrivalTiles(world, payload)).toBe(0);
        expect(payload.exits).toEqual([{ exit_id: 'exit_0', arrivalTile: { x: 9, y: 9 } }, { exit_id: 'exit_9' }]);
    });
});
