/**
 * mazeRoom/mazeHandRule — **HAND-ENTERED LOCK RULES, CHECKED AGAINST THE ROOM** (lab slice F7, `lab-maze-hand-rules`;
 * ⚖ the maintainer R8, 0a1abd90 Q2, 60423bc0 "allow hand rules … track which rules haven't been automatically verified",
 * 9696ab76 Q1 (a) / Q2 (b) / Q3 (a) / Q5 (a) and S1–S16, 3ee37669 S15, 4cebe8b7 the interior-exit wording).
 *
 * Every row runs through the REAL loader (`rulesJsonOf` over a one-room region library) unless it names a unit. The
 * MUTANTS are real source mutations: `mutantOf` writes a mutated copy of a module (its relative imports pointed at the
 * real files) to a temp dir and imports it; each mutant must turn its named row's own assertion red.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { compileRegionAtlas } from '../procgenPipeline/regionAtlasCompiler.js';
import { createEditSession } from '../procgenCore/editCore.js';
import { loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { validateRegionLibrary } from '../procgenPipeline/regionLibraryValidator.js';
import { engineMd5 } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';
import { mazeEditAdapter } from './mazeEditAdapter.js';
import { createState, deserializeMazeWorld, detectStepEvents, mazeVisitedKey, step } from './mazeRoomEngine.js';
import { rememberedCells, withoutMemory } from './mazeObstacleMemory.js';
import { RULES } from './tileArrival.fixture.js';
import {
    deriveAtlasOf, deriveExportAtlas, deriveExportAtlasOf, emptyMazeOverlay, engineRulesOf, rulesJsonOf,
} from './mazeAtlasDerivation.js';
import { fromWire } from './mazeExportDerivations.js';
import { exportAnswerOf } from './mazeExportWorker.js';
import { closeRoomSession, createMazeSetAdapter, createSetSession, setRecord } from './mazeSetAdapter.js';
import { validateTileGridLibraryEntry } from './mazeLibraryEntry.js';
import { interiorExportRefusal } from './mazeSetLab.js';
import { ROOMS } from './mazeDerivationStatus.fixture.js';
import { HAND_RULE_FIXTURES, oneRoomLibrary } from './mazeHandRule.fixtures.js';
import { SOUND_ROOMS } from './mazeHandRuleSound.fixtures.js';
import { HAZARD_ROOM_SKIPS } from './mazeHazardLaw.js';
import { hazardReachCells, readableHazards } from './mazeHazardRule.js';
import * as REAL from './mazeHandRule.js';

const {
    HAND_RULE_ENGINE_MD5, HAND_RULE_UNVERIFIED_REASONS, HAND_RULE_VERIFIER_VERSION, checkHandRuleRoom, handRuleDownloadNote,
    handRuleStartsOf, handRuleStampKey, trustedStampOf,
} = REAL;

const HERE = dirname(fileURLToPath(import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'hand-rule-mutants-'));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

/**
 * A mutated copy of `file` (in this directory), its relative imports pointed at the real files (or at `redirect`'s
 * mutated copies). Each `[from, to]` must occur exactly once — a mutant that does not apply is itself a red row.
 */
let mutants = 0;
async function mutantOf(file, edits, redirect = {}) {
    let src = readFileSync(join(HERE, file), 'utf8');
    for (const [from, to] of edits) {
        expect(src.split(from).length - 1, `mutant of ${file}: "${from.slice(0, 60)}" must occur once`).toBe(1);
        src = src.replace(from, to);
    }
    src = src.replace(/from '(\.\.?\/[^']+)'/g, (m, spec) => (redirect[spec]
        ? `from '${redirect[spec]}'` : `from '${pathToFileURL(join(HERE, spec)).href}'`));
    const out = join(TMP, `${file.replace(/\.js$/, '')}.mutant${++mutants}.mjs`);
    writeFileSync(out, src);
    return { url: pathToFileURL(out).href, mod: await import(pathToFileURL(out).href) };
}

const fixture = (name) => structuredClone(HAND_RULE_FIXTURES[name].payload);
/** The starts of a room no link leads into, as a saved result keeps them. */
const startsOf = (p) => [`${p.entrance.x},${p.entrance.y}`];
/** A saved result of `p`, checked while no link led into it. */
const stampAlone = (p, result, mod = REAL) => mod.stampHandRules(p, { ...result, starts: startsOf(p) });
const exportOf = (name, payload, rulesJson = rulesJsonOf) => {
    const library = oneRoomLibrary(name, payload);
    return rulesJson({ record: () => ({ library, overlay: emptyMazeOverlay() }) }, {}, { compileRegionAtlas });
};
const refusalOf = (fn) => {
    try {
        fn();
    } catch (e) {
        return e.message;
    }
    return null;
};

/** The check of one room through `mod`'s own projection and substitution, on the engine's real rules (a unit path). */
function verdictVia(mod, payload, { arrivals = [], gameItems = [], claim = false, starts: landings = [] } = {}) {
    const { payload: P, tokens } = mod.projectHandRules(payload);
    const world = deserializeMazeWorld(payload);
    if (claim) { // every exit claimed, whatever the derivation says
        const claimed = [...world.exits.values()].map((e) => [`${e.x},${e.y}`, { rule: 'True_' }, `exit "${e.exit_id}"`]);
        return mod.checkHandRuleRoom(payload, claimed, { starts: mod.handRuleStartsOf(world, []).starts, gameItems });
    }
    const rules = engineRulesOf(P, { room: 'r', ...(landings.length > 0 ? { origins: landings } : {}) });
    const exitTile = new Map([...world.exits.values()].map((e) => [e.exit_id, `${e.x},${e.y}`]));
    const exported = [
        ...[...rules.exits].map(([id, r]) => [exitTile.get(id), mod.substituteTokens(r, tokens), `exit "${id}"`]),
        ...[...rules.locations].map(([k, r]) => [k, mod.substituteTokens(r, tokens), `location [${k}]`]),
    ];
    const { starts, unknown } = mod.handRuleStartsOf(world, arrivals);
    return mod.checkHandRuleRoom(payload, exported, { starts: [...starts, ...landings], unknownArrival: unknown, gameItems });
}

/**
 * The demo maze pack (a real lab library, edge exits and all) with room 0 given a hand rule through `replace-room`.
 * The rule is carried, not checked: the capture is what is under test here.
 */
const DEMO = JSON.parse(readFileSync(join(HERE, '../../region-libraries/demo-maze-pack.json'), 'utf8'));
function demoSetWithHandRules(createSetSession_, createMazeSetAdapter_, setRecord_) {
    const set = createSetSession_(createMazeSetAdapter_({ rulesSchema: loadRulesSchema() }), setRecord_(structuredClone(DEMO)));
    const payload = { ...set.record().library.entries[0].payload, hand_rules: fixture('trap_false_verified').hand_rules };
    const r = set.apply({ op: 'replace-room', room: 0, payload });
    expect(r.ok, r.description).toBe(true);
    return { set, payload };
}

/* ═══════════════════════ THE ROWS ═══════════════════════ */

/** The C0 island pull (non-monotone: the Suit removes the island, a target reached only by being reeled). */
const islandPull = (rule) => {
    const p = structuredClone(ROOMS.find((r) => r.name === 'pull onto an island across the only corridor (non-monotone)').sc);
    p.hand_rules = [{ id: 'pull_rule', at: { x: 3, y: 3 }, opens_from: null, covers: [{ field: 'pulls', x: 3, y: 1 }, { lib: 'obstacleLib', id: 'pull_3_1' }], rule }];
    return p;
};

describe('⛓⛓⛓ each committed hand-rule room exports through the REAL loader with its verdict TRACKED', () => {
    for (const [name, { expect: want }] of Object.entries(HAND_RULE_FIXTURES)) {
        it(`${name}: ${want.verdict ?? 'not used (derived replaces hand)'}`, () => {
            const out = exportOf(name, fixture(name));
            const json = JSON.stringify(out.rules);
            expect(json.includes('__hand_rule__'), 'a token left the export').toBe(false);
            if (want.verdict === null) {
                expect(out.derivation.handRules).toEqual([]);
                expect(out.rules.provenance).toBeUndefined();
                expect(out.derivation.notes.map((n) => n.message)).toContain(
                    `hand rule "${want.unused[0]}" in room "${name}" is not used: the feature it covers now has a derived rule (derived replaces hand).`);
                return;
            }
            const [h] = out.derivation.handRules;
            expect({ verdict: h.verdict, ...(h.reason ? { reason: h.reason } : {}) }).toEqual(want);
            expect(h.source).toBe('export');
            // ⚖ Q3 (a): the provenance entry, for EVERY verdict (pinned: verified, unverified + reason, looser)
            expect(out.rules.provenance['1'].hand_rules).toEqual(out.derivation.handRules);
            const notes = out.derivation.notes.filter((n) => n.kind?.startsWith('hand_rule_'));
            if (want.verdict === 'verified') expect(notes).toEqual([]);
            else expect(notes.map((n) => n.kind)).toEqual([`hand_rule_${want.verdict}`]);
        });
    }

    it('⚖ Q2 (b): a PROVEN-LOOSER hand rule EXPORTS, marked looser, with S7b in the report', () => {
        const out = exportOf('trap_shield_looser', fixture('trap_shield_looser'));
        expect(out.rules.regions ?? out.rules).toBeTruthy();
        expect(out.derivation.notes.find((n) => n.kind === 'hand_rule_looser').message).toBe(
            'hand rule "trap_rule" is LOOSER than the room (exported, tracked): exit "exit_0" holds under {Progressive Shield} and the room does not reach it');
    });

    it('S10: a stranding the rule CAUSES (no Reset Player) is LOOSER, with its own sentence (⚖ the maintainer c0e00b94 (b))', () => {
        const out = exportOf('pull_pocket_looser', fixture('pull_pocket_looser'));
        expect(out.derivation.notes.find((n) => n.kind === 'hand_rule_looser').message).toBe(
            'hand rule "pull_rule": after reaching [3,3] under {Dark Suit} the room\'s exit "exit_0" can no longer be reached');
    });

    it('the non-monotone pull: looser only at a SUPERSET inventory ({Dark Suit} removes the island)', () => {
        const r = verdictVia(REAL, islandPull({ rule: 'True_' }));
        expect(r).toMatchObject({ verdict: 'looser', reason: 'reach', items: '{Dark Suit}' });
    });
});

describe('⛓ without a hand rule each MUST feature still refuses by name (C0 unchanged)', () => {
    for (const name of ['trap_false_verified', 'pull_suit_verified', 'counted_priced_verified']) {
        it(name, () => {
            const p = fixture(name);
            delete p.hand_rules;
            expect(refusalOf(() => exportOf(name, p))).toMatch(new RegExp(`the room "${name}" cannot be exported: it carries (arrow_trap|lava_pull|rule_gate) \\(`));
        });
    }
});

describe('⛓ UNVERIFIED: the check could not settle it — exported, marked, tracked (⚖ Q1 (a))', () => {
    it('axis over 10 items → unverified "axis", S14 note, provenance', () => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) };
        const out = exportOf('axis', p);
        expect(out.derivation.handRules).toEqual([{ room: 'axis', id: 'trap_rule', verdict: 'unverified', reason: 'axis', source: 'export' }]);
        expect(out.derivation.notes.find((n) => n.kind === 'hand_rule_unverified').message)
            .toMatch(/^hand rule "trap_rule" in room "axis" exported UNVERIFIED: too many items to check \(more than 10\) \(/);
    });

    it('inventories over 1,024 (a counted item) → unverified "inventories"', () => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Has', args: { item_name: 'Coin', count: 1100 } };
        expect(exportOf('inv', p).derivation.handRules[0]).toMatchObject({ verdict: 'unverified', reason: 'inventories' });
    });

    it('another rule the check cannot read → unverified "rule", and the badge and the note say so; too many items keeps its own', () => {
        const base = soundRoom('a pull\'s gate with a rule the check cannot read');
        // the check's own list: the gate of the covered pull. The hazard law's: a rule on a tile no hand rule covers
        const own = verdictVia(REAL, base);
        expect(own).toMatchObject({ verdict: 'unverified', reason: 'rule', detail: 'cannot read the rule of "g" (HasFromList)' });
        const lawRoom = structuredClone(base);
        lawRoom.obstacleLib.g.clear_rule = { rule: 'True_' };
        lawRoom.obstacleLib.water_4_2.clear_rule.args.count = 2;
        const law = verdictVia(REAL, lawRoom, { claim: true });
        expect(law).toMatchObject({ verdict: 'unverified', reason: 'rule', detail: HAZARD_ROOM_SKIPS.axisUnreadable });
        for (const r of [own, law]) {
            expect(REAL.unverifiedText(r.reason)).toBe('Unverified: the check can\'t read another rule in this room');
            expect(REAL.handRuleVerdictNote('h', 'x', r)).toMatch(/^hand rule "h" in room "x" exported UNVERIFIED: the check can't read another rule in this room \(/);
        }
        // the law's OTHER skip: eleven items on the room's own records
        const many = structuredClone(base);
        many.obstacleLib.g.clear_rule = { rule: 'True_' };
        many.obstacleLib.water_4_2.clear_rule = { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) };
        const eleven = verdictVia(REAL, many, { claim: true });
        expect(eleven.detail.startsWith(HAZARD_ROOM_SKIPS.axisTooLarge)).toBe(true);
        expect(REAL.unverifiedText(eleven.reason)).toBe('Unverified: too many items to check (more than 10)');
    });

    it('every reason has a text, and every text a reason', () => {
        expect(Object.keys(REAL.HAND_RULE_REASON_TEXT).sort()).toEqual([...HAND_RULE_UNVERIFIED_REASONS].sort());
    });

    /**
     * ⛓ The same two bounds through the export WORKER (lab-maze-bundled-door R5, design-16 C1 / N1; the worker's other
     * worker-equals-export rows are in `mazeExportDerivations.test.js`). Each room EXPORTS, marked for its own reason,
     * so a room that was simply refused would fail here.
     */
    it.each([
        ['axis', { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) }],
        ['inventories', { rule: 'Has', args: { item_name: 'Coin', count: 1100 } }],
    ])('over the %s bound through the worker: the export\'s bytes, unverified for that reason', (reason, rule) => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = rule;
        const record = { library: oneRoomLibrary(reason, p), overlay: emptyMazeOverlay() };
        const sync = deriveExportAtlasOf(record, {}, {});
        const back = fromWire(structuredClone(exportAnswerOf(record).wire)); // ⛓ as it crosses postMessage
        expect(JSON.stringify(back)).toBe(JSON.stringify(sync));
        for (const out of [sync, back]) {
            expect(out.derivation.refused).toBe(null);
            expect(out.derivation.handRules).toEqual([{ room: reason, id: 'trap_rule', verdict: 'unverified', reason, source: 'export' }]);
        }
    });

    it('⛔ NO CLOCK (lab-maze-export-worker): an export option other than `ignoreStamps` — a clock — refuses by name', () => {
        const p = fixture('trap_false_verified');
        const library = oneRoomLibrary('slow', p);
        const atlas = deriveAtlasOf({ library, overlay: emptyMazeOverlay() }).atlas;
        for (const opts of [{ now: () => 0 }, { handBudgetMs: 10_000 }, { ignoreStamps: true, now: () => 0 }]) {
            expect(refusalOf(() => deriveExportAtlas(atlas, library.entries, emptyMazeOverlay(), opts)))
                .toMatch(/^deriveExportAtlas: unknown option\(s\) "(now|handBudgetMs)" — the export has no clock and takes only "ignoreStamps", "onProgress", "gatesOnly"$/);
        }
        expect(HAND_RULE_UNVERIFIED_REASONS).not.toContain('time');
    });

    /**
     * ⛓ design-16 C2 (b): the check with NO budget — the only form left, and the form every stamp was written by — gives
     * byte-equal results at base 6e7b2f3f62 and now, over every fixture (the heavy room's is the slow tier's). If this row
     * ever moves, HAND_RULE_VERIFIER_VERSION's bump is owed (the comment beside it).
     */
    it('⛓ C2: checkHandRuleRoom with no budget is byte-equal to base 6e7b2f3f62 over every fixture', () => {
        for (const name of Object.keys(HAND_RULE_FIXTURES)) {
            expect(verdictVia(REAL, fixture(name)), name).toEqual(BASE_FIXTURE_CHECKS[name]);
        }
        expect(Object.keys(BASE_FIXTURE_CHECKS)).toEqual(Object.keys(HAND_RULE_FIXTURES));
    });

    /** ⛓ design-16 C2 (a): the export path never writes a stamp (only the Full check's page code does, `stampHandRules`). */
    it('⛓ C2: the export never writes a stamp — its input is untouched and its provenance carries no `checked`', () => {
        const p = fixture('trap_false_verified');
        const library = oneRoomLibrary('nostamp', p);
        const before = JSON.stringify(library);
        const out = exportOf('nostamp', p);
        expect(JSON.stringify(library)).toBe(before);
        expect(JSON.stringify(out.rules)).not.toContain('"checked"');
        expect(readFileSync(join(HERE, 'mazeAtlasDerivation.js'), 'utf8')).not.toMatch(/stampHandRules/);
    });

    it('a spawn cell play could not stand on → unverified "arrival"', () => {
        const p = fixture('trap_false_verified');
        const r = verdictVia(REAL, p, { arrivals: [{ x: 0, y: 0, exitId: 'exit_0' }] });
        expect(r).toMatchObject({ verdict: 'unverified', reason: 'arrival' });
    });
});

describe('⛓ structural refusals (nothing to check) stay refusals', () => {
    it('S6: a Seedling-derived room cannot carry hand rules (export + library check)', () => {
        const p = fixture('trap_false_verified');
        p.level = 'level_1';
        expect(refusalOf(() => exportOf('derived', p))).toContain('Seedling-derived rooms cannot carry hand rules. Make an editable copy first.');
        const entry = oneRoomLibrary('derived', p).entries[0];
        expect(validateTileGridLibraryEntry(entry, { deserialize: deserializeMazeWorld }).errors).toContain('Seedling-derived rooms cannot carry hand rules. Make an editable copy first.');
    });

    it('S9: a Not (or any non-monotone kind) is refused by name', () => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Not', child: { rule: 'True_' } };
        expect(refusalOf(() => exportOf('not', p))).toContain('hand rule "trap_rule" uses Not; a hand rule may only use Has, HasAll, HasAny, And, Or, True_ and False_');
    });

    it('S11: a hand rule covering nothing is refused by name', () => {
        const p = fixture('trap_false_verified');
        p.hand_rules[0].covers = [];
        expect(refusalOf(() => exportOf('none', p))).toContain('hand rule "trap_rule" covers no feature the export refuses');
    });

    it('E5 / ⚖ 4cebe8b7: a room with interior exits still refuses, hand rules or not', () => {
        const p = fixture('trap_false_verified');
        p.exits = [...p.exits, { exit_id: 'tele', x: 2, y: 1, side: null }];
        const entry = { ...oneRoomLibrary('interior', p).entries[0], interior_exits: 1 };
        expect(interiorExportRefusal([entry])).toMatch(/until interior-exit export lands\.$/);
    });
});

describe('⛓ the capture keeps hand rules byte-equal (mazeLabCapture (7))', () => {
    const RULES_SCHEMA = loadRulesSchema();
    it('replace-room and a room session\'s close both carry them; the entry counts them; the library validates', () => {
        const { set, payload } = demoSetWithHandRules(createSetSession, createMazeSetAdapter, setRecord);
        const room = createEditSession(mazeEditAdapter, deserializeMazeWorld(set.record().library.entries[0].payload));
        closeRoomSession(set, room, 0);
        const entry = set.record().library.entries[0];
        expect(JSON.stringify(entry.payload.hand_rules)).toBe(JSON.stringify(payload.hand_rules));
        expect(Object.keys(entry.payload).at(-1)).toBe('hand_rules');
        expect(entry.hand_rules).toBe(1);
        // an edited set's library is restamped at download; here only the hand-rule checks must be quiet
        expect(validateRegionLibrary(set.record().library).errors.filter((e) => /hand_rules|hand rule/.test(e))).toEqual([]);
        const deps = { deserialize: deserializeMazeWorld };
        expect(validateTileGridLibraryEntry(entry, deps).errors).toEqual([]);
        expect(validateTileGridLibraryEntry({ ...entry, hand_rules: 2 }, deps).errors)
            .toEqual(['hand_rules 2 contradicts the payload\'s 1 hand rule(s)']);
        const badCount = structuredClone(set.record().library);
        badCount.entries[0].hand_rules = 0;
        expect(validateRegionLibrary(badCount).errors.join(' ')).toMatch(/hand_rules/);
    });
});

describe('⛓ starts = where the FINISHED world puts the player: the linked exit\'s tile (lab-hand-rule-landing; its rows: mazeHandRuleLanding.test.js)', () => {
    it('the entrance, then each arrival\'s tile once; a saved result keeps them sorted, an unknown one by its exit', () => {
        const world = deserializeMazeWorld(fixture('trap_false_verified'));
        const exit = world.exits.get('exit_0');
        const got = handRuleStartsOf(world, [{ x: exit.x, y: exit.y, exitId: 'exit_0' }, { x: exit.x, y: exit.y, exitId: 'exit_0' }]);
        expect(got).toEqual({ starts: [{ ...world.entrance }, { x: exit.x, y: exit.y }], unknown: null });
        expect(REAL.savedStartsOf(got)).toEqual([`${world.entrance.x},${world.entrance.y}`, `${exit.x},${exit.y}`].sort());
        expect(REAL.savedStartsOf(handRuleStartsOf(world, [{ x: 0, y: 0, exitId: 'exit_0' }]))).toEqual([`${world.entrance.x},${world.entrance.y}`, '?exit_0']);
    });
});

describe('⛓ stranding follows PLAY (⚖ design-16: fix (i) pinned from play\'s code; (ii) C1 the room on re-entry)', () => {
    it('(i) play\'s detectStepEvents: a spawn/stay ON an exit tile fires nothing; stepping off and back on fires it', () => {
        const p = fixture('start_exit_gated_verified');
        delete p.obstacles; delete p.obstacleLib; // the way back OPEN, so the step back on is a legal move
        const w = deserializeMazeWorld(p);
        const crosses = (from, to) => detectStepEvents(w, from, to, new Set()).filter((e) => e.type === 'exit_cross');
        expect(crosses({ x: 0, y: 1 }, { x: 0, y: 1 })).toEqual([]); // standing on it (the spawn) never fires
        expect(crosses({ x: 0, y: 1 }, { x: 1, y: 1 })).toEqual([]); // stepping off
        expect(crosses({ x: 1, y: 1 }, { x: 0, y: 1 })).toHaveLength(1); // and back on: it fires
    });
    it('(ii) C1: play reloads a region FRESH — mazeRoomUI\'s region load rebuilds the state, and createState reads the payload, never a visit', () => {
        const ui = readFileSync(join(HERE, 'mazeRoomUI.js'), 'utf8');
        const load = ui.slice(ui.indexOf('resetHazards(payload?.world?.hazards);'), ui.indexOf('mazeSpawn(this.world, payload.arrivedFrom'));
        expect(load, 'stranding continuation assumes play resets the room; re-examine mazeHandRule').toContain('this.state = this._freshState(this.world, payload.region_id ?? null);');
        // ⛓ OBSTACLE MEMORY: `_freshState` is `createState` plus the remembered rocks, and only a MARKED obstacle is ever
        //   remembered. Marks stand on the playthrough preset's own rooms, which have no hand rules, and every copy drops them.
        const fresh = ui.slice(ui.indexOf('    _freshState(world, regionId) {'), ui.indexOf('    _takeChestNames(regionId) {'));
        expect(fresh).toContain('const state = createState(world);');
        expect(fresh).toContain('openCells(state, rememberedCells(world, regionId, mazeObstacleMemory.has))');
        const rooms = Object.entries(RULES.preset_sidecars['1']).filter(([, s]) => s.playable_payload).map(([region, s]) => [region, s.playable_payload]);
        const marked = rooms.filter(([, r]) => Object.values(r.obstacleLib ?? {}).some((e) => e.memory));
        expect(marked.length).toBeGreaterThan(0);
        expect(marked.filter(([, r]) => r.hand_rules?.length > 0)).toEqual([]);
        for (const [region, r] of marked) {
            expect(rememberedCells(deserializeMazeWorld(withoutMemory(r)), region, () => true), region).toEqual([]);
        }
        // a push changes the STATE, never the world: the next visit's createState has the block back where it started
        const p = { width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 },
            exits: [{ exit_id: 'e', x: 3, y: 1 }], obstacles: [], items: [], blocks: [{ x: 2, y: 1 }] };
        const w = deserializeMazeWorld(p);
        const pushed = step(w, createState(w), 'E');
        expect(pushed?.blocks, 'stranding continuation assumes play resets the room; re-examine mazeHandRule').toEqual(['3,1']);
        expect(createState(w).blocks, 'stranding continuation assumes play resets the room; re-examine mazeHandRule').toEqual(['2,1']);
    });
    it('(ii) C1 pin: a block pushed shut behind the player strands only if there is no exit left to take; with the way back it is a FRESH room', async () => {
        // the ROOM's own stranding, read with (b) off (under (b) a room with no hand rule has none counted against it)
        const { mod } = await mutantOf('mazeHandRule.js', [['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']]);
        // P(1,1) in an open room, B(2,2), the exit X(3,3) below (3,2) — its only neighbour. Push B east onto (3,2)
        // and the exit is shut for THIS visit: (4,2) is wall, so B never moves off it again. Leaving by a way back ON
        // the start tile and coming in again finds B at (2,2) again (play's reset, C1): verified.
        const rows = ['######', '#P...#', '#.B.##', '###X##'];
        const p = { width: 6, height: 4, tiles: rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))), entrance: { x: 1, y: 1 },
            exits: [{ exit_id: 'exit_0', x: 3, y: 3, side: 'S' }], obstacles: [], items: [], blocks: [{ x: 2, y: 2 }] };
        expect(verdictVia(mod, { ...p, exits: [...p.exits, { exit_id: 'back', x: 1, y: 1, side: null }] }).verdict).toBe('verified');
        // no way back: the pushed block is a real stranding (Reset Player is no move)
        expect(verdictVia(mod, p)).toMatchObject({ verdict: 'looser', reason: 'stranding' });
        expect(verdictVia(REAL, p).verdict).toBe('verified'); // (b): the room's own, not a rule's
    });
});

describe('⛓ the Full-check stamp (⚖ Q5 (a); design-16 E-a)', () => {
    it('a stamp under the current key is trusted (provenance source "stamp")', () => {
        const stamped = stampAlone(fixture('trap_shield_looser'), { verdict: 'looser', reason: 'reach', detail: 'x' });
        expect(trustedStampOf(stamped, startsOf(stamped))).toMatchObject({ verdict: 'looser' });
        expect(exportOf('stamped', stamped).derivation.handRules[0]).toMatchObject({ verdict: 'looser', source: 'stamp' });
    });
    it('a STALE stamp (the room edited after the check) is ignored: the export re-checks', () => {
        const stamped = stampAlone(fixture('trap_false_verified'), { verdict: 'verified', detail: 'x' });
        stamped.hand_rules[0].rule = { rule: 'Has', args: { item_name: 'Progressive Shield' } };
        expect(trustedStampOf(stamped, startsOf(stamped))).toBeNull();
        expect(exportOf('stale', stamped).derivation.handRules[0]).toMatchObject({ verdict: 'looser', source: 'export' });
    });
    it('a stamp of the version before is not trusted: the room is checked again', () => {
        const stamped = stampAlone(fixture('trap_false_verified'), { verdict: 'looser', reason: 'reach', detail: 'x' });
        const [rule] = stamped.hand_rules;
        rule.checked.key = rule.checked.key.replace(/^v\d+:/, `v${HAND_RULE_VERIFIER_VERSION - 1}:`);
        expect(trustedStampOf(stamped, startsOf(stamped))).toBeNull();
        expect(exportOf('older', stamped).derivation.handRules[0]).toMatchObject({ verdict: 'verified', source: 'export' });
    });
    it('the key carries the room, the check\'s version and the engine md5', () => {
        expect(handRuleStampKey(fixture('trap_false_verified'))).toMatch(new RegExp(`^v${HAND_RULE_VERIFIER_VERSION}:${HAND_RULE_ENGINE_MD5}:[0-9a-f]{8}$`));
    });
    it('⛔ HAND_RULE_ENGINE_MD5 is the live engine closure md5 (an engine change re-records it: every stamp goes stale)', () => {
        expect(engineMd5()).toBe(HAND_RULE_ENGINE_MD5);
    });
    it('⛔ the check\'s source md5 is recorded against HAND_RULE_VERIFIER_VERSION (a change without a bump is red)', () => {
        const md5 = createHash('md5');
        for (const f of ['mazeHandRule.js', 'mazeHazardRule.js', 'mazeHazardLaw.js', 'mazeForcedPush.js']) md5.update(readFileSync(join(HERE, f)));
        expect({ version: HAND_RULE_VERIFIER_VERSION, md5: md5.digest('hex') }).toEqual(VERIFIER_SOURCE);
    });
});

describe('⛓ provenance.hand_rules is OPAQUE: nothing at play or generation reads it (js-39 binding)', () => {
    /**
     * Every file under frontend/ (the `shared` submodule aside), worlds/, exporter/, world_generator/ and scripts/ that
     * names `hand_rules` is one of F7's own: the lab writes, checks and tracks it; the export writes it; no rules
     * reader, generator, world or exporter reads it. A new reader must be added here, deliberately.
     */
    const REPO = join(HERE, '../../..');
    const F7 = [
        'frontend/modules/mazeRoom/mazeAtlasDerivation.js', 'frontend/modules/mazeRoom/mazeCarriedArms.test.js', 'frontend/modules/mazeRoom/mazeFeatureEditHalf.js',
        'frontend/modules/mazeRoom/mazeFeatureEditHalf.test.js', 'frontend/modules/mazeRoom/mazeHandRule.fixtures.js',
        'frontend/modules/mazeRoom/mazeHandRule.js', 'frontend/modules/mazeRoom/mazeHandRule.slow.test.js', 'frontend/modules/mazeRoom/mazeHandRule.test.js',
        'frontend/modules/mazeRoom/mazeHandRuleSound.fixtures.js', 'frontend/modules/mazeRoom/mazeHandRuleTool.js', 'frontend/modules/mazeRoom/mazeHandRuleTool.test.js',
        'frontend/modules/mazeRoom/mazeLabCapture.js', 'frontend/modules/mazeRoom/mazeLibraryEntry.js',
        'frontend/modules/procgenPipeline/regionLibraryValidator.js', 'frontend/modules/tests/testCases/labMazeHandRuleTests.js',
        'frontend/schema/region-library.schema.json', 'scripts/procgen/verifyHandRules.test.js',
        // ⛓ lab-hand-rule-landing: the check's starts, and which links a saved result counts for
        'frontend/modules/mazeRoom/mazeHandRuleLanding.test.js',
        // ⛓ lab-maze-export-worker: the export-worker row reads rules.json's provenance verdicts (the heavy room's nine)
        'frontend/modules/tests/testCases/labMazeExportWorkerTests.js',
        // a placed copy would not use them, so a room with hand rules is refused (⚖ the maintainer 2026-12-19)
        'frontend/modules/mazeRoom/mazeLostParts.test.js', 'frontend/modules/mazeRoom/mazeUnusedRecords.test.js', 'frontend/modules/procgenPipeline/libraryEntryLoss.test.js',
        // ⛓ lab-maze-rule-locks: its rows give a room a hand rule and ask the export; the lab's form reads them by `HAND_RULES_FIELD`
        'frontend/modules/mazeRoom/mazeRuleLocks.test.js', 'frontend/modules/mazeRoom/mazeLabRuleLockTools.test.js', 'frontend/modules/tests/testCases/labMazeRuleLockTests.js',
        // ⛓ lab-erased-stays-erased: a row gives a room a hand rule, which the lab is never given, and asks that a visit keeps it
        'frontend/modules/mazeRoom/mazeErasedStaysErased.test.js',
        // ⛓ lab-and-or-args: hand rules whose And and Or have their parts under `args`
        'frontend/modules/mazeRoom/mazeRuleParts.test.js',
    ];
    // ⛓ `frontend/dist` is untracked build output (`npm run build`): a bundle names everything the sources do.
    it('the only files naming `hand_rules` are F7\'s own', () => {
        const found = [];
        const walk = (rel) => {
            for (const d of readdirSync(join(REPO, rel), { withFileTypes: true })) {
                const r = `${rel}/${d.name}`;
                if (d.isDirectory()) {
                    if (d.name === 'node_modules' || d.name === '__pycache__' || r === 'frontend/modules/shared' || r === 'frontend/presets' || r === 'frontend/dist' || d.name.startsWith('.')) continue;
                    walk(r);
                } else if (/\.(js|mjs|py|json)$/.test(d.name) && readFileSync(join(REPO, r), 'latin1').includes('hand_rules')) {
                    found.push(r);
                }
            }
        };
        for (const top of ['frontend', 'worlds', 'exporter', 'world_generator', 'scripts']) walk(top);
        expect(found.sort()).toEqual([...F7].sort());
    });
    it('no committed preset carries a hand rule (they never reach a preset or a Seedling room)', () => {
        const P = join(REPO, 'frontend/presets');
        const hits = [];
        for (const game of readdirSync(P, { withFileTypes: true }).filter((d) => d.isDirectory())) {
            for (const seed of readdirSync(join(P, game.name), { withFileTypes: true }).filter((d) => d.isDirectory())) {
                for (const f of readdirSync(join(P, game.name, seed.name))) {
                    if (f.endsWith('.json') && readFileSync(join(P, game.name, seed.name, f), 'latin1').includes('hand_rule')) hits.push(`${game.name}/${seed.name}/${f}`);
                }
            }
        }
        expect(hits).toEqual([]);
    });
});

/**
 * ⛓ Re-recorded with a bump of HAND_RULE_VERIFIER_VERSION whenever the check's sources change.
 * ⛓ lab-maze-export-worker (⚖ design-16 C2, 2026-12-13): RE-RECORDED WITHOUT A BUMP — the clock left the check. The
 * premise is held by two rows in this file: "C2: checkHandRuleRoom with no budget is byte-equal to base" (and its
 * heavy-room twin in the slow tier) and "C2: the export never writes a stamp". Any future source change that moves
 * those outputs owes the bump.
 * ⛓ pi-clean-engine (2026-12-16): RE-RECORDED WITHOUT A BUMP — a comment-only change (plus the HAND_RULE_ENGINE_MD5
 * value) re-records this md5 and owes no bump: the check's code is token-identical.
 * ⛓ tile-carried-arms (2026-12-16): version 2 — the check tries the carried names that fire a trap or start a pulser.
 * ⛓ tile-forced-push (2026-12-16): version 3 — the check tries the items that open a door a block could be knocked
 * through; `mazeForcedPush.js`, which names them, joins the sources.
 * ⛓ rule-page-python-ops (2026-12-19): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value changed.
 * ⛓ tile-maze-obstacle-memory (2026-12-19): RE-RECORDED WITHOUT A BUMP — one comment (how play rebuilds a room on entry).
 * ⛓ rule-page-count-filter (2026-12-20): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value changed.
 * ⛓ hand-rule-check-pulls (2026-12-20): version 5 — the check tries every item the engine can ask for, and holds a stranding
 * against the room without the covered records, no longer against the room with the rule's tile shut. Of its sources, `mazeHazardRule.js` gains two options and answers the same without them.
 * ⛓ lab-maze-older-issues (2026-12-21): version 6 — a rule the check cannot read is its own reason (`rule`), no longer `axis`. No verdict moves.
 * ⛓ rule-page-any-all-filter (2026-12-21): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value changed.
 * ⛓ rules-checker-fixes (2026-12-20): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value changed (the certifier
 *   and `deriveLevelWorldLogic.js` are in the engine closure); the check's code is byte-identical, so no verdict can move.
 * ⛓ rules-near-side-fixes (2026-12-21): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value and its comment changed
 *   (`deriveTileLogic.js` reads an event's `raised_from`); the check's code is token-identical, so no verdict can move.
 *   Part 2 re-records it again, the same way (`certifyPlaythroughMaze.js` reads an event's credits).
 * ⛓ rules-pole-credits (2026-12-22): RE-RECORDED WITHOUT A BUMP — the same two lines, for the same reason (the certifier's reader).
 * ⛓ lab-hand-rule-landing (2026-12-22): version 7 — the check starts on the linked exit's own tile, where the finished world puts the player, and a saved
 *   result keeps the starts it was checked from and counts only while they are the room's.
 * ⛓ maze-exit-free-tile (2026-12-22): RE-RECORDED WITHOUT A BUMP — the same two lines (the placer changed; the check never places).
 * ⛓ maze-finished-promises (2026-12-23): version 8 — the check's code is unchanged; the rules it judges now also ask for the item gates in the way.
 * ⛓ topdown-way-back (2026-12-23): RE-RECORDED WITHOUT A BUMP — `mazeHazardLaw.js` got a question of its own for ways back (`hazardsBlock`);
 *   nothing the check calls changed. And the export's hazard step reads conditions as items: the check doesn't call that step either.
 * ⛓ seedling-maze-mana1 (2026-12-24): RE-RECORDED WITHOUT A BUMP — only the HAND_RULE_ENGINE_MD5 value and its note moved: `mazeRoomEngine.js` copies
 *   `loopModeMana` into the world, and nothing the check calls reads it.
 */
const VERIFIER_SOURCE = Object.freeze({ version: 8, md5: '39f6c15a159d61742d8f958ad75a0bdd' });

/** ⛓ design-16 C2 (b): `checkHandRuleRoom` with no budget at base 6e7b2f3f62 (`verdictVia`, every fixture); the witness of the two pull rooms re-recorded at version 5: with no item those rooms strand by themselves. */
const BASE_FIXTURE_CHECKS = Object.freeze({
    "trap_false_verified": {
        "verdict": "verified",
        "detail": "1 inventories × 1 start(s)",
        "states": 2,
        "inventories": 1
    },
    "trap_shield_looser": {
        "verdict": "looser",
        "reason": "reach",
        "target": "exit \"exit_0\"",
        "items": "{Progressive Shield}",
        "detail": "exit \"exit_0\" holds under {Progressive Shield} and the room does not reach it",
        "states": 2,
        "inventories": 2
    },
    "trap_priced_unused": {
        "verdict": "verified",
        "detail": "1 inventories × 1 start(s)",
        "states": 2,
        "inventories": 1
    },
    "pull_suit_verified": {
        "verdict": "verified",
        "detail": "2 inventories × 1 start(s)",
        "states": 7,
        "inventories": 2
    },
    "pull_true_verified": {
        "verdict": "verified",
        "detail": "2 inventories × 1 start(s)",
        "states": 7,
        "inventories": 2
    },
    "counted_priced_verified": {
        "verdict": "verified",
        "detail": "3 inventories × 1 start(s)",
        "states": 8,
        "inventories": 3
    },
    "counted_priced_looser": {
        "verdict": "looser",
        "reason": "reach",
        "target": "exit \"exit_0\"",
        "items": "{Progressive Shield}",
        "detail": "exit \"exit_0\" holds under {Progressive Shield} and the room does not reach it",
        "states": 4,
        "inventories": 3
    },
    "stranding_room_own_verified": {
        "verdict": "verified",
        "detail": "1 inventories × 1 start(s)",
        "states": 10,
        "inventories": 1
    },
    "block_room_own_verified": {
        "verdict": "verified",
        "detail": "3 inventories × 1 start(s)",
        "states": 25,
        "inventories": 3
    },
    "pull_pocket_looser": {
        "verdict": "looser",
        "reason": "stranding",
        "target": "[3,3]",
        "items": "{Dark Suit}",
        "exit": "exit_0",
        "detail": "after reaching [3,3] under {Dark Suit} the room's exit \"exit_0\" can no longer be reached",
        "states": 14,
        "inventories": 2
    },
    "block_a_pull_b_looser": {
        "verdict": "looser",
        "reason": "stranding",
        "target": "[6,1]",
        "items": "{Dark Suit}",
        "exit": "exit_A",
        "detail": "after reaching [6,1] under {Dark Suit} the room's exit \"exit_A\" can no longer be reached",
        "states": 65,
        "inventories": 2
    },
    "start_exit_gated_verified": {
        "verdict": "verified",
        "detail": "1 inventories × 1 start(s)",
        "states": 3,
        "inventories": 1
    }
});

describe('⛓ S15: the download note (⚖ 3ee37669: looser first, then unverified; each singular/plural; none at 0)', () => {
    const h = (...vs) => vs.map((verdict) => ({ verdict }));
    it.each([
        [[], null],
        [h('verified'), null],
        [h('unverified'), '1 hand rule in this export is unverified. It is listed in the report.'],
        [h('unverified', 'unverified'), '2 hand rules in this export are unverified. They are listed in the report.'],
        [h('looser'), '1 hand rule in this export is LOOSER than the room. It is listed in the report.'],
        [h('looser', 'looser', 'looser'), '3 hand rules in this export are LOOSER than the room. They are listed in the report.'],
        [h('unverified', 'looser'), '1 hand rule in this export is LOOSER than the room. It is listed in the report. 1 hand rule in this export is unverified. It is listed in the report.'],
    ])('%j → %s', (rules, text) => expect(handRuleDownloadNote(rules)).toBe(text));
});

/* ═══════════════════════ SOUNDNESS (hand-rule-check-pulls) ═══════════════════════ */

const soundRoom = (name) => structuredClone(SOUND_ROOMS[name].payload);
const soundVerdict = (mod, name) => verdictVia(mod, soundRoom(name), SOUND_ROOMS[name]);
/** An open corridor that holds `item`: another room of the set. */
const roomGiving = (id) => ({ width: 5, height: 3, tiles: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1], entrance: { x: 1, y: 1 },
    exits: [{ exit_id: 'exit_0', x: 4, y: 1, side: 'E' }], obstacles: [], obstacleLib: {}, items: [{ x: 2, y: 1, id }] });
/** The set of `rooms`, the second room's item marked as a location of the game. */
const setOf = (rooms) => ({
    library: { ...oneRoomLibrary('r0', rooms[0]), entries: rooms.map((p, i) => oneRoomLibrary(`r${i}`, p).entries[0]) },
    overlay: { ...emptyMazeOverlay(), start: 0, ...(rooms[1] ? { rooms: { 1: { locations: [{ item: 0, name: 'r1 item', vanilla_item: rooms[1].items[0].id }] } } } : {}) },
});
const QUESTIONS = '[roomWithoutCharge, stepCharge]';

describe('⛓⛓⛓ "verified" means it: every shape a hand rule once got past the check in', () => {
    it.each(Object.keys(SOUND_ROOMS))('%s', (name) => {
        const { want, items } = SOUND_ROOMS[name];
        expect(soundVerdict(REAL, name)).toMatchObject({ ...want, ...(items ? { items } : {}) });
    });
    /** ⛓ The names alone, because several rooms above would be charged at another item list too. */
    it.each([
        ['a door on the rule\'s tile, the room\'s own record', ['K']],
        ['a built-in door on the rule\'s tile', ['key_red']],
        ['an entry gate on the rule\'s tile, replaced by opens_from', ['K']],
        ['a strike item: a rock before the pocket', ['Sword']],
        ['a pull\'s gate is a latching button\'s signal', ['Swim', 'pressed']],
        ['a pull\'s gate is a signal nobody can carry', ['Swim']],
        ['a pull\'s gate is a rope\'s signal', ['RopeItem', 'Swim']],
        ['a pull\'s gate is a lock\'s event, held since an earlier visit', ['Swim', 'key_blue', 'lk']],
        ['control: a pull\'s gate is a lock\'s own name', ['Swim', 'key_blue']],
    ])('the engine asks for: %s', (name, names) => {
        expect(REAL.askedNames(deserializeMazeWorld(soundRoom(name)))).toEqual(names);
    });
    it('a lock event\'s own rule is asked too', () => {
        const p = soundRoom('control: a pull\'s gate is a lock\'s own name');
        p.obstacleLib.o.events[0].rule = { rule: 'Has', args: { item_name: 'Gem' } };
        expect(REAL.askedNames(deserializeMazeWorld(p))).toContain('Gem');
    });
    it.each([
        ['HasAllCounts', { item_counts: { K: 2, Q: 1 } }], ['HasAllCounts', { items: { K: 2, Q: 1 } }], ['HasAnyCount', { item_counts: { K: 2, Q: 1 } }],
    ])('a gate that counts is read at its counts: %s %j', (rule, args) => {
        const p = soundRoom('a pull\'s gate, its record not covered');
        p.obstacleLib.g.clear_rule = { rule, args };
        const { items, unreadable } = REAL.askedItems(deserializeMazeWorld(p));
        expect([Object.fromEntries(items), unreadable]).toEqual([{ K: 2, Q: 1, Swim: 1 }, []]);
        expect(verdictVia(REAL, p)).toMatchObject({ verdict: 'looser', reason: 'reach' });
    });
    it('a gate the check cannot read is named in the answer, never skipped', () => {
        const name = 'a pull\'s gate with a rule the check cannot read';
        expect(soundVerdict(REAL, name).detail).toBe('cannot read the rule of "g" (HasFromList)');
        // two gates: the first is named, the rest counted
        const p = soundRoom(name);
        p.obstacleLib.g2 = { ...p.obstacleLib.g, id: 'g2' };
        p.entry_gates = [{ x: 8, y: 1, dir: 'W', gate: 'g2' }];
        const world = deserializeMazeWorld(p);
        expect(REAL.handRuleAxis(world, p.hand_rules, [], { projectedWorld: deserializeMazeWorld(soundRoom('control: the rule says no')) }).detail)
            .toMatch(/^cannot read the rule of "g2?" \(HasFromList\) and 1 more$/);
    });
    it('⛔ a stamp is not trusted when ANOTHER room\'s item opens a pull\'s gate', () => {
        const name = 'the same signal, also an item of the game';
        const pull = stampAlone(soundRoom(name), { verdict: 'verified', detail: 'x' });
        expect(trustedStampOf(pull, startsOf(pull))).not.toBeNull();
        const answerOf = (mod, rooms) => {
            const out = mod.deriveExportAtlasOf(setOf(rooms), {}, {});
            return out.derivation.refused ? out.derivation.refused.message : out.derivation.handRules.map((h) => `${h.verdict} ${h.source}`);
        };
        expect(answerOf({ deriveExportAtlasOf }, [pull])).toEqual(['verified stamp']);
        expect(answerOf({ deriveExportAtlasOf }, [pull, roomGiving(SOUND_ROOMS[name].gameItems[0])])).toEqual(['looser export']);
    });
});

describe('⛓⛓ a search that goes on from another search\'s states (hazardReachCells `graph: \'states\'`, `seeds`)', () => {
    const search = (name, opts) => {
        const world = deserializeMazeWorld(soundRoom(name));
        return hazardReachCells(world, world.entrance, new Set(), readableHazards(world).hazards, opts);
    };
    const HAZARD = 'the hazard sends the player home';
    it('⛔ without the options nothing is added, and the states change no answer', () => {
        const plain = search(HAZARD);
        expect(Object.keys(plain).sort()).toEqual(['capped', 'cells', 'states'].filter((k) => k in plain).sort());
        const { graph, ...rest } = search(HAZARD, { graph: true });
        expect(rest).toEqual(plain);
        expect(Object.keys(graph)).toEqual(['at', 'lands', 'next']);
        const kept = search(HAZARD, { graph: 'states' });
        expect({ ...kept, graph: { at: kept.graph.at, lands: kept.graph.lands, next: kept.graph.next } }).toEqual({ ...rest, graph });
    });
    it('a seed keeps its own phase, equal seeds share one state, and the start stays state 0', () => {
        const { graph } = search(HAZARD, { graph: 'states' });
        const [state, phase] = graph.states.find(([, t]) => t > 0);
        const period = 4; // a 3-cell hazard going there and back
        const again = search(HAZARD, { graph: 'states', seeds: [[state, phase], [state, phase + period], [state, (phase + 1) % period]] }).graph;
        const [a, b, c] = again.seeds;
        expect(b).toBe(a);
        expect(c).not.toBe(a);
        expect(again.states[a][1]).toBe(phase);
        expect(again.states[0]).toEqual(graph.states[0]);
    });
    it('every seed counts against the one state limit', () => {
        const whole = search(HAZARD, { graph: 'states' });
        const far = search('only the hazard\'s place at that moment saves the player', { graph: 'states' }).graph.states.at(-1);
        expect(search(HAZARD, { maxStates: whole.states }).capped).toBeFalsy();
        expect(search(HAZARD, { graph: true, maxStates: whole.states, seeds: [[{ ...far[0], player_pos: { x: 7, y: 5 } }, 1], far] }).capped).toBe(true);
        expect(search(HAZARD, { graph: true, maxStates: 1, seeds: [far] })).toEqual({ capped: true, states: 2 });
    });
    it('a state carried into the room without the covered records is one of that room\'s own states', () => {
        for (const name of Object.keys(SOUND_ROOMS)) {
            const payload = soundRoom(name);
            const real = deserializeMazeWorld(payload);
            const without = deserializeMazeWorld(REAL.withoutCoveredRecords(payload));
            const start = createState({ ...without, entrance: real.entrance });
            const carry = REAL.carriedInto(without, start, real);
            const moved = createState(real);
            expect(carry(moved).map(mazeVisitedKey), name).toEqual([mazeVisitedKey(start)]);
            // the armed pulls: the covered ones go, the others stay
            const pulls = (payload.pulls ?? []).map((p) => `${p.x},${p.y}`);
            const covered = new Set(payload.hand_rules.flatMap((h) => h.covers).filter((c) => c.field === 'pulls').map((c) => `${c.x},${c.y}`));
            const [s] = carry({ ...moved, pullArmed: pulls });
            expect(s.pullArmed ?? [], name).toEqual(start.pullArmed ? pulls.filter((k) => !covered.has(k)) : []);
        }
    });
    it('a covered block is taken out of a carried state in every way it could be', () => {
        const payload = soundRoom('control: a block of the room\'s own shuts the way');
        payload.blocks.push({ x: 4, y: 2 });
        const real = deserializeMazeWorld(payload);
        const without = deserializeMazeWorld({ ...payload, blocks: payload.blocks.slice(0, 1) });
        const ways = REAL.carriedInto(without, createState(without), real)({ ...createState(real), blocks: ['5,1', '6,1'] });
        expect(ways.map((s) => s.blocks)).toEqual([['6,1'], ['5,1']]);
    });
});

/* ═══════════════════════ THE MUTANTS ═══════════════════════ */

describe('⛔ MUTANTS: each turns its row red', () => {
    it('a check that skips the axis (checks {} only) calls trap_shield_looser verified', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['const inventories = handRuleInventories(axis.items);', 'const inventories = [new Set()];']]);
        expect(verdictVia(mod, fixture('trap_shield_looser')).verdict).not.toBe('looser');
    });
    it('a check that visits only the minimal inventories misses the non-monotone pull', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['const inventories = handRuleInventories(axis.items);', 'const inventories = handRuleInventories(axis.items).filter((i) => i.size === 0);']]);
        expect(verdictVia(mod, islandPull({ rule: 'True_' })).verdict).toBe('verified');
    });
    it('a check that labels VERIFIED at the bound', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['if (axis.unverified) return unverified(axis.unverified, axis.detail);', 'if (axis.unverified) return { verdict: \'verified\', detail: \'\' };']]);
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Or', children: Array.from({ length: 11 }, (_, i) => ({ rule: 'Has', args: { item_name: `Item ${i}` } })) };
        expect(verdictVia(mod, p).verdict).toBe('verified');
    });
    it('a check that labels VERIFIED with a start unknown', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['if (unknownArrival !== null) return unverified(\'arrival\', `the arrival through "${unknownArrival}" has no known landing tile`);', '']]);
        const r = verdictVia(mod, fixture('trap_false_verified'), { arrivals: [{ x: 0, y: 0, exitId: 'exit_0' }] });
        expect(r.verdict).toBe('verified');
    });
    it('a check that counts Reset Player as a move misses the stranding', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['graph.next.forEach((succ, i) => { for (const j of succ) prev[j].push(i); });', 'graph.next.forEach((succ, i) => { for (const j of succ) prev[j].push(i); prev[0].push(i); });']]);
        expect(verdictVia(mod, fixture('pull_pocket_looser')).verdict).toBe('verified');
    });
    it('a check without the stranding step misses it', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['const s = strandingIn(g, heldExits);', 'const s = null;']]);
        expect(verdictVia(mod, fixture('pull_pocket_looser')).verdict).toBe('verified');
    });
    it('design-16\'s SET tightening: the room can lose an exit on its own, the rule\'s pull loses both with the Dark Suit: charged with that; a BOOLEAN (b) misses it', async () => {
        const out = exportOf('block_a_pull_b_looser', fixture('block_a_pull_b_looser'));
        expect(out.derivation.notes.find((n) => n.kind === 'hand_rule_looser').message).toBe(
            'hand rule "pull_rule": after reaching [6,1] under {Dark Suit} the room\'s exit "exit_A" can no longer be reached');
        // the boolean version ("the baseline strands at all → not the rule's"): the baseline loses A, so B is missed —
        // which also proves the room really does lose A on its own
        const { mod } = await mutantOf('mazeHandRule.js', [[
            'const charged = [...lost].find(([exitCell]) => baseHeld.includes(exitCell) && !baseLost.has(exitCell));',
            'const charged = baseLost.size > 0 ? null : [...lost][0];',
        ], ['[roomWithoutCharge, stepCharge]', '[roomWithoutCharge]']]);
        expect(verdictVia(mod, fixture('block_a_pull_b_looser')).verdict).toBe('verified');
    });
    it('the same room with exit B listed first: B is the exit named, and the BOOLEAN (b) misses it too', async () => {
        const p = fixture('block_a_pull_b_looser');
        p.exits.reverse();
        expect(verdictVia(REAL, p)).toMatchObject({ verdict: 'looser', reason: 'stranding', exit: 'exit_B', items: '{Dark Suit}', target: '[6,1]' });
        const { mod } = await mutantOf('mazeHandRule.js', [[
            'const charged = [...lost].find(([exitCell]) => baseHeld.includes(exitCell) && !baseLost.has(exitCell));',
            'const charged = baseLost.size > 0 ? null : [...lost][0];',
        ], ['[roomWithoutCharge, stepCharge]', '[roomWithoutCharge]']]);
        expect(verdictVia(mod, p).verdict).toBe('verified');
    });
    it('(b) OFF — a stranding counted whether or not the rule causes it — calls the room\'s own strandings looser', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']]);
        expect(verdictVia(mod, fixture('block_room_own_verified'))).toMatchObject({ verdict: 'looser', reason: 'stranding' });
        expect(verdictVia(mod, fixture('stranding_room_own_verified'))).toMatchObject({ verdict: 'looser', reason: 'stranding' });
        expect(verdictVia(REAL, fixture('block_room_own_verified')).verdict).toBe('verified');
        expect(verdictVia(REAL, fixture('stranding_room_own_verified')).verdict).toBe('verified');
    });
    it('a check that counts a start ON an exit tile as taking it (strands the procgen way-back rooms)', async () => {
        // with (b) off too: under (b) the false stranding shows in the baseline as well and cancels — the fix is the
        // stranding computation's own, and (b) must not be what hides its defect
        const { mod } = await mutantOf('mazeHandRule.js', [['if (graph.at[i] !== exit && cells.includes(exit))', 'if (cells.includes(exit))'], ['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']]);
        const off = await mutantOf('mazeHandRule.js', [['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']]);
        expect(verdictVia(off.mod, fixture('start_exit_gated_verified')).verdict).toBe('verified');
        expect(verdictVia(mod, fixture('start_exit_gated_verified'))).toMatchObject({ verdict: 'looser', reason: 'stranding' });
    });
    it('a check where LEAVING by an exit is losing (no edge back to the start) strands a way back on the start tile', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['if (cells.some((c) => c !== graph.at[i] && exitCells.has(c))) prev[0].push(i);', ''], ['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']]);
        const p = fixture('trap_false_verified');
        delete p.traps; delete p.trapLib; delete p.hand_rules; // an open corridor: exit_0 IS reached
        // the way back ON the start tile (1,1), OPEN — stepping onto it leaves — with a pocket (0,1) west of it: from
        // the pocket the only route to exit_0 crosses the start tile, i.e. leaves the room and comes back in
        p.tiles[1 * p.width + 0] = 0;
        p.entrance = { x: 1, y: 1 };
        p.exits.push({ exit_id: 'exit_back', x: 1, y: 1, side: null });
        expect(verdictVia((await mutantOf('mazeHandRule.js', [['if (!charged) continue;', 'charged ??= { exit: s.exit, cell: g.at[s.state] };']])).mod, p).verdict).toBe('verified');
        expect(verdictVia(mod, p)).toMatchObject({ verdict: 'looser', reason: 'stranding' });
    });
    it('a check that accepts a Not', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [["export const HAND_RULE_KINDS = Object.freeze(['True_',", "export const HAND_RULE_KINDS = Object.freeze(['Not', 'True_',"]]);
        const p = fixture('trap_false_verified');
        p.hand_rules[0].rule = { rule: 'Not', child: { rule: 'True_' } };
        expect(mod.handRuleShapeErrors(p)).toEqual([]);
    });
    it('a check whose verdict text moves turns the C2 base-equality row red', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['inventories × ${starts.length} start(s)', 'inventories over ${starts.length} start(s)']]);
        expect(verdictVia(mod, fixture('trap_false_verified'))).not.toEqual(BASE_FIXTURE_CHECKS.trap_false_verified);
    });
    it('a stamp trusted without its key is trusted stale', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['isPlainObject(s) && s.key === key && ', 'isPlainObject(s) && ']]);
        const stamped = stampAlone(fixture('trap_false_verified'), { verdict: 'verified', detail: 'x' }, mod);
        stamped.hand_rules[0].rule = { rule: 'Has', args: { item_name: 'Progressive Shield' } };
        expect(mod.trustedStampOf(stamped, startsOf(stamped))).not.toBeNull();
    });
    it('a Seedling-derived room\'s hand rules let through', async () => {
        const { mod } = await mutantOf('mazeHandRule.js', [['    if (payload.level !== undefined) {\n        errors.push', '    if (false) {\n        errors.push']]);
        const p = fixture('trap_false_verified');
        p.level = 'level_1';
        expect(mod.handRuleShapeErrors(p)).toEqual([]);
    });
    it('an export that tracks no non-verified verdict (no note, no provenance)', async () => {
        const { mod } = await mutantOf('mazeAtlasDerivation.js', [['handRules.push({ room, id, verdict: result.verdict', 'if (result.verdict === \'verified\') handRules.push({ room, id, verdict: result.verdict'], ["                if (result.verdict === 'verified') continue;", '                continue;']]);
        const out = exportOf('trap_shield_looser', fixture('trap_shield_looser'), mod.rulesJsonOf);
        expect(out.rules.provenance).toBeUndefined();
        expect(out.derivation.notes.filter((n) => n.kind === 'hand_rule_looser')).toEqual([]);
    });
    it('derived NOT replacing hand: a hand rule on a deriving feature is projected anyway', async () => {
        const { mod } = await mutantOf('mazeAtlasDerivation.js', [['(features.some((f) => refusedFeatures.has(f)) ? used : unused).push(h.id);', 'used.push(h.id);']]);
        const out = exportOf('trap_priced_unused', fixture('trap_priced_unused'), mod.rulesJsonOf);
        expect(out.derivation.handRules.length).toBe(1);
    });
    it('a capture that drops hand rules', async () => {
        const cap = await mutantOf('mazeLabCapture.js', [['    if (!Array.isArray(rules) || rules.length === 0) return payload;', '    return payload;']]);
        const { mod } = await mutantOf('mazeSetAdapter.js', [], { './mazeLabCapture.js': cap.url });
        const { set } = demoSetWithHandRules(mod.createSetSession, mod.createMazeSetAdapter, mod.setRecord);
        expect(set.record().library.entries[0].payload.hand_rules).toBeUndefined();
    });
    /* ⛓ hand-rule-check-pulls: each question, what they ask about, each thing the engine can ask for */
    const isWrong = async (name, edits, wrong) => {
        const { mod } = await mutantOf('mazeHandRule.js', edits);
        expect(soundVerdict(mod, name).verdict).toBe(wrong);
        expect(soundVerdict(REAL, name)).toMatchObject(SOUND_ROOMS[name].want);
    };
    it.each([
        ['without the room-without question', 'pull room 1814', [[QUESTIONS, '[stepCharge]']], 'verified'],
        ['without the step question', 'a real pull hidden by the room\'s own block (2)', [[QUESTIONS, '[roomWithoutCharge]']], 'verified'],
        ['an exit no rule promises', 'control: the rule says no', [["t === tile && evaluateRuleAgainstInventory(rule, inventory)", 't === tile']], 'looser'],
        ['an exit no rule promises, links included', 'control: the covered trap takes away an exit the rule never promised (9759)', [["t === tile && evaluateRuleAgainstInventory(rule, inventory)", 't === tile']], 'looser'],
        ['a pull\'s gate not asked', 'a pull\'s gate, its record not covered', [[', ...(world.pulls ?? []).map((p) => p.gate)]);', ']);']], 'verified'],
        ['a placed obstacle not asked', 'a built-in door on the rule\'s tile', [['const gates = new Set([...(world.obstacles?.values() ?? []), ', 'const gates = new Set([']], 'verified'],
        ['an entry gate not asked', 'an entry gate on the rule\'s tile, replaced by opens_from', [[' ...(world.entryGates?.values() ?? []), ...(world.pulls', ' ...(world.pulls']], 'verified'],
        ['a strike item not asked', 'a strike item: a rock before the pocket', [['for (const action of Object.values(world.actionLib ?? {})) actionItems(action).forEach(put);', '']], 'verified'],
        ['a count read as one', 'a pull\'s gate that counts', [['items.set(n, Math.max(items.get(n) ?? 0, c));', 'items.set(n, 1);']], 'verified'],
        ['a rule it cannot read, skipped', 'a pull\'s gate with a rule the check cannot read', [['if (kinds.length > 0) unreadable.push', 'if (false) unreadable.push']], 'looser'],
        ['the game\'s items not asked', 'the same signal, also an item of the game', [['const given = new Set([...gameItems, ', 'const given = new Set([']], 'verified'],
        ['an event of the room not brought in', 'a pull\'s gate is a lock\'s event, held since an earlier visit', [['(e.local ? made : given).add(e.name)', 'made.add(e.name)']], 'verified'],
    ])('%s: %s', (_, name, edits, wrong) => isWrong(name, edits, wrong));
    it.each([
        ['a latching button\'s event', 'a pull\'s gate is a latching button\'s signal', 'pressed', '        put(entry.latch.event);\n'],
        ['what keeps a rope cut', 'a pull\'s gate is a rope\'s signal', 'RopeItem', '        put(ropeLatch(entry));\n'],
    ])('%s not asked', async (_, name, item, line) => {
        const { mod } = await mutantOf('mazeHandRule.js', [[line, '']]);
        expect(mod.askedNames(deserializeMazeWorld(soundRoom(name)))).not.toContain(item);
    });
    const withHazardMutant = async (edits) => {
        const hazard = await mutantOf('mazeHazardRule.js', edits);
        return (await mutantOf('mazeHandRule.js', [], { './mazeHazardRule.js': hazard.url })).mod;
    };
    it('a teleport that goes to the first seed, not to the start', async () => {
        const mod = await withHazardMutant([['const HOME = 0;', 'const HOME = seeds.length > 0 ? 1 : 0;']]);
        expect(soundVerdict(mod, 'the hazard sends the player home').verdict).toBe('looser');
    });
    it('a seed started at phase 0', async () => {
        const mod = await withHazardMutant([['const t = phase % period;', 'const t = 0;']]);
        expect(soundVerdict(mod, 'only the hazard\'s place at that moment saves the player').verdict).toBe('verified');
    });
    it('⛔ a search the seeds push over the state limit is "unverified", never "verified"', async () => {
        const mod = await withHazardMutant([['{ maxStates = HAZARD_RULE_MAX_STATES, graph = false, seeds = [] } = {}) {', '{ graph = false, seeds = [] } = {}) {\n    const maxStates = seeds.length > 0 ? 1 : HAZARD_RULE_MAX_STATES;']]);
        expect(soundVerdict(mod, 'a real pull hidden by the room\'s own block (2)')).toMatchObject({ verdict: 'unverified', reason: 'states' });
    });
    it('an export that trusts a stamp another room\'s item makes stale', async () => {
        const { mod } = await mutantOf('mazeAtlasDerivation.js', [['[carriedClosingNames, knockingItems, askedNames]', '[carriedClosingNames, knockingItems]']]);
        const name = 'the same signal, also an item of the game';
        const rooms = [stampAlone(soundRoom(name), { verdict: 'verified', detail: 'x' }), roomGiving(SOUND_ROOMS[name].gameItems[0])];
        expect(mod.deriveExportAtlasOf(setOf(rooms), {}, {}).derivation.handRules[0].source).toBe('stamp');
    });
});
