/**
 * mazeLabCapture — the Maze Lab's capture deps (lab-maze-refused-rooms-fix, ⚖ Robert 2026-12-04), and the hub's
 * `mazeRegionRoundTrip` behaviour they must NOT move (⚖ js-32: the APWorld editor still refuses what the engine refuses;
 * `save` = `savePayload` + the derivation, same bytes). The whole-corpus pins are in `mazeLoadedRoomDoor.slow.test.js`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
    LAB_CAPTURE_DEPS, captureExtract, captureSerialize, countedRequirements, countedRequirementsNote, namesOnlyExtraction,
} from './mazeLabCapture.js';
import { mazeRegionRoundTrip } from './mazeRegionRoundTrip.js';
import { MAZE_CAPTURE_DEPS, closeRoomSession, createMazeSetAdapter, createSetSession } from './mazeSetAdapter.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { extractPathsAndObstacles } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { deserializeMazeWorldWithKinds } from './mazeTileKinds.js';
import { rulesJsonOf } from './mazeAtlasDerivation.js';
import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { readdirSync, statSync } from 'node:fs';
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
        const { action_lib: _a, ...rest } = lab;
        expect(bytes(rest)).toBe(bytes(serializeMazeWorld(struck, ex)));
        const byOnly = worldOf('level_28__r0c6');
        const ex2 = extractPathsAndObstacles(byOnly, { regionId: 'level_28__r0c6' });
        expect(bytes(captureSerialize(byOnly, ex2))).toBe(bytes(serializeMazeWorld(byOnly, ex2)));
    });

    it('the lab\'s set arm and the door share the triple', () => {
        expect(MAZE_CAPTURE_DEPS.serialize).toBe(LAB_CAPTURE_DEPS.serialize);
        expect(MAZE_CAPTURE_DEPS.extract).toBe(LAB_CAPTURE_DEPS.extract);
        expect(MAZE_CAPTURE_DEPS.substrate).toBe('maze');
    });
});

describe('⛔ the hub\'s round trip is unmoved (⚖ js-32)', () => {
    it('open() without captureDeps still refuses a counted room with the engine\'s sentence', () => {
        expect(() => mazeRegionRoundTrip.open({ regionId: 'level_53__r2c2', payload: payloadOf('level_53__r2c2') }))
            .toThrow(SHIELD);
    });

    it('open() without captureDeps still hands the lab a struck_from room WITHOUT its action_lib (today\'s capture)', () => {
        const { session } = mazeRegionRoundTrip.open({ regionId: 'level_62', payload: payloadOf('level_62') });
        expect(Object.hasOwn(session.record.entries[0].payload, 'action_lib')).toBe(false);
    });

    it('save() still derives, and refuses a counted room by the engine\'s sentence; savePayload derives nothing', () => {
        const ctx = { regionId: 'level_53__r2c2', payload: payloadOf('level_53__r2c2') };
        const saved = noEditClose(mazeRegionRoundTrip.open(ctx, { captureDeps: LAB_CAPTURE_DEPS }).session.record);
        expect(() => mazeRegionRoundTrip.save(saved, ctx)).toThrow(SHIELD);
        // ⛓ F1 lab-maze-interior-exits: a room with interior exits saves VIEW-ONLY against the OPENER's capture, so the
        //   payload-only save names the lab's triple (as the door's own ctx does); under the hub's it is refused by the
        //   engine's sentence above, quoted
        const p = mazeRegionRoundTrip.savePayload(saved, { ...ctx, captureDeps: LAB_CAPTURE_DEPS });
        expect(Object.keys(p).sort()).toEqual(['payload', 'world']);
        expect(() => mazeRegionRoundTrip.savePayload(saved, ctx)).toThrow(SHIELD);
    });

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
        expect(importers).toEqual([
            'frontend/modules/mazeRoom/mazeLabView.js',
            'frontend/modules/mazeRoom/mazeLoadedRoomDoor.js',
            'frontend/modules/mazeRoom/mazeSetAdapter.js',
        ]);
    });
});
