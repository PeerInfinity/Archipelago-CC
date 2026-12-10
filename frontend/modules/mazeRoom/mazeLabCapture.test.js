/**
 * mazeLabCapture — the Maze Lab's capture deps (lab-maze-refused-rooms-fix, ⚖ Robert 2026-12-04), and the hub's
 * `mazeRegionRoundTrip` behaviour they must NOT move (⚖ js-32: the APWorld editor still refuses what the engine refuses;
 * `save` = `savePayload` + the derivation, same bytes). The whole-corpus pins are in `mazeLoadedRoomDoor.slow.test.js`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
    LAB_CAPTURE_DEPS, authoredEntryGates, captureExtract, captureSerialize, captureSerializeCore, countedRequirements, countedRequirementsNote, namesOnlyExtraction,
} from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import {
    MAZE_CAPTURE_DEPS, closeRoomSession, createMazeSetAdapter, createSetSession, viewOnlyRefusal,
} from './mazeSetAdapter.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession } from '../procgenCore/editCore.js';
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

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const rulesOf = (rel) => JSON.parse(readFileSync(PRESETS + rel, 'utf8'));
const bytes = (o) => JSON.stringify(o);
const SPM = rulesOf('seedling_playthrough_maze/AP_1/AP_1_rules.json').preset_sidecars['1'];
const payloadOf = (region) => SPM[region].playable_payload;
const worldOf = (region) => deserializeMazeWorldWithKinds(payloadOf(region));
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
    it('a room the extractor accepts: captureExtract IS the extractor (same output)', () => {
        const world = worldOf('level_62');
        expect(bytes(captureExtract(world, { regionId: 'level_62' })))
            .toBe(bytes(extractPathsAndObstacles(world, { regionId: 'level_62' })));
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
        const [addedStruck, restStruck] = underneath(lab, serializeMazeWorld(struck, ex), payloadOf('level_62'));
        expect(addedStruck).toContain('action_lib');
        expect(restStruck).toBe(today(struck, ex));
        const byOnly = worldOf('level_28__r0c6');
        const ex2 = extractPathsAndObstacles(byOnly, { regionId: 'level_28__r0c6' });
        const [addedBy, restBy] = underneath(captureSerialize(byOnly, ex2), serializeMazeWorld(byOnly, ex2), payloadOf('level_28__r0c6'));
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
            'frontend/modules/mazeRoom/mazeLabView.js',
            'frontend/modules/mazeRoom/mazeLoadedRoomDoor.js',
            'frontend/modules/mazeRoom/mazeRegionRoundTrip.js',
            'frontend/modules/mazeRoom/mazeSetAdapter.js',
        ]);
        const code = (rel) => readFileSync(join(ROOT, rel), 'latin1').split('\n')
            .map((l) => l.replace(/\/\/.*$/, '')).filter((l) => !/^\s*\/?\*/.test(l));
        expect(code('frontend/modules/mazeRoom/mazeRegionRoundTrip.js').filter((l) => l.includes('LAB_CAPTURE_DEPS'))
            .map((l) => l.trim())).toEqual([
            "import { LAB_CAPTURE_DEPS } from './mazeLabCapture.js';",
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
