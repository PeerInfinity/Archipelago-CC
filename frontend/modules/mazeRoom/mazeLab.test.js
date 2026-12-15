/**
 * mazeLab — the maze lab page's headless half.
 *
 * CONSTRUCTIVE-MODE arc, slice 3. ⛔ The standing law these are written against:
 * **a round-trip fixed point tests SELF-CONSISTENCY, never correctness** (⚖
 * kickoff §5). Every parameter's VALUE therefore gets an independently produced
 * answer beside its round trip — a writer that dropped `anchortries` and a
 * reader that defaulted it would round-trip perfectly and generate a different
 * level.
 */

import { describe, expect, it } from 'vitest';

import {
    DEFAULT_MAZE_BIOME, MazeLabError, MazeRoomEditor, PALETTE_TYPES, SOURCES,
    agreementWithPayload, applyDirective, applyEdit, certify, describeState, generateStep,
    applyEdits, generateWithDirectives, labCatalogue, labPayload, loadPayload, planCells,
    planFrames,
    readLabParams, SKELETON_KIND_NAMES, DEFAULT_SKELETON, serializeMazeLevel,
    skeletonCatalogue, solveState, stepFromParams, undoEdit, writeLabParams,
    certifyInto, editBaseTag, openEditSession, projectSession, readRoomParam,
    frameOf, framesForActions,
    identityFields, labReadoutIdentity, labUrlFields,
    DEFAULT_WALL_MAZE_BIOME, WALL_MAZE_KNOBS, formatWallMaze, generateWallMaze, parseWallMaze,
    wallMazeOfState, wallMazeStatsLine,
} from './mazeLab.js';
import { generateMaze } from './mazeRoomEngine.js';
import { serializeMazeWorld } from './mazeSerializer.js';
import { BIOMES, DEFAULT_BIOME_ID } from './mazeRoomBiomeLibrary.js';
import { deserializeMazeLevel, mazeOracle, startStateFor } from './procgenMaze.js';
import { TILE_FLOOR, TILE_WALL, getTile, step } from './mazeRoomEngine.js';
import { locationCheckEntry, moveEntry, waitEntry } from './mazeKeys.js';
import { UrlParamsError } from '../procgenCore/urlParams.js';
import { describeKeptKind } from '../procgenCore/labView.js';

const ROOM = { width: 5, height: 5 };
const step0 = (seed = 1, over = {}) => generateStep({ seed, step: 0, ...ROOM, ...over });

describe('mazeLab — the URL, ONE reader and ONE writer', () => {
    it('reads the WHOLE grammar and every default is stated', () => {
        const p = readLabParams('');
        expect(p.source).toBe(SOURCES.GENERATE);
        expect(p.seed).toBe(1);
        expect(p.biome).toBe(DEFAULT_MAZE_BIOME);
        expect(p.width).toBe(11);
        expect(p.height).toBe(11);
        expect(p.bounds).toEqual({
            obstacleTarget: 6, triesPerStep: 8, saturationK: 3, anchorTriesPerCandidate: 1,
        });
        expect(p.budget).toEqual({ maxExpansions: 20000 });
        expect(p.roster).toBe(null);
        expect(p.run).toBe(false);
    });

    it('⛓ every parameter\'s VALUE is read INDEPENDENTLY of any round trip', () => {
        // ⛔ Each number here is a different, non-default literal, so a reader
        // that ignored one and defaulted it would be caught by that one row.
        const p = readLabParams('?source=solve&seed=42&biome=maze-v1&width=7&height=9'
            + '&count=5&tries=4&k=2&anchortries=3&expansions=77&run=1');
        expect(p.source).toBe('solve');
        expect(p.seed).toBe(42);
        expect(p.width).toBe(7);
        expect(p.height).toBe(9);
        expect(p.bounds.obstacleTarget).toBe(5);
        expect(p.bounds.triesPerStep).toBe(4);
        expect(p.bounds.saturationK).toBe(2);
        expect(p.bounds.anchorTriesPerCandidate).toBe(3);
        expect(p.budget.maxExpansions).toBe(77);
        expect(p.run).toBe(true);
        expect(stepFromParams(p)).toBe(5);
    });

    it('⛔ refuses an unknown ?source= rather than falling back to GENERATE', () => {
        expect(() => readLabParams('?source=drive')).toThrow(MazeLabError);
        expect(() => readLabParams('?source=drive'))
            .toThrow(/is not one of \[generate, edit, solve, set, manual\]/);
    });

    /**
     * ⛓⛓⛓ EDITOR v3 E2c — **THE FOURTH ARM JOINS THE ENUM**, which is why the
     * row above now names four. ⛔ MUTANT: `?source=set` reached by bypassing
     * the enum (a page-side `if (raw === 'set')` before the refusal) — the arm
     * would open and a TYPO would still fall through to GENERATE, so the row
     * asserts the ACCEPT and the REFUSAL against the SAME reader.
     */
    it('⛓ `?source=set` is the FOURTH arm and it is read by the same enum', () => {
        expect(SOURCES.SET).toBe('set');
        expect(readLabParams('?source=set').source).toBe(SOURCES.SET);
        expect(readLabParams('?source=SET').source).toBe(SOURCES.SET);
        expect(Object.values(SOURCES))
            .toEqual(['generate', 'edit', 'solve', 'set', 'manual']);
        // ⛔ …and a near-miss still refuses, naming all five.
        expect(() => readLabParams('?source=sets'))
            .toThrow(/\[generate, edit, solve, set, manual\]/);
    });

    /**
     * ⛓⛓⛓ SLICE S2b — **AND THE FIFTH JOINS IT THE SAME WAY.** ⛔ The same
     * ACCEPT-and-REFUSE pair against the SAME reader: a page that reached
     * `manual` around the enum (a page-side `if (raw === 'manual')`) would open
     * the arm while a typo still fell through to GENERATE, and only asserting
     * both halves can tell those apart.
     */
    it('⛓ `?source=manual` is the FIFTH arm and it is read by the same enum', () => {
        expect(SOURCES.MANUAL).toBe('manual');
        expect(readLabParams('?source=manual').source).toBe(SOURCES.MANUAL);
        expect(readLabParams('?source=MANUAL').source).toBe(SOURCES.MANUAL);
        expect(() => readLabParams('?source=manuel'))
            .toThrow(/\[generate, edit, solve, set, manual\]/);
    });

    /**
     * ⛓⛓ EDITOR v3 E2c — **`?library=` IS `?gen=`'s SIBLING.** ⛔ It is READ and
     * COPIED FORWARD, never rewritten: it is not a parameter this page OWNS, and
     * the writer's law is *"it rewrites the ones it owns and copies the rest"*.
     * A press must not silently drop the address of the document the SET arm is
     * holding — nor claim to own it.
     */
    it('⛓ `?library=` is read, survives a press, and duplicates still refuse', () => {
        expect(readLabParams('').library).toBe(null);
        expect(readLabParams('?library=/frontend/region-libraries/demo-maze-pack.json').library)
            .toBe('/frontend/region-libraries/demo-maze-pack.json');
        const q = new URLSearchParams(writeLabParams('?source=set&library=/x/y.json&seed=3', {
            source: SOURCES.SET,
            seed: 3,
            biome: DEFAULT_MAZE_BIOME,
            width: 11,
            height: 11,
            bounds: {
                obstacleTarget: 2, triesPerStep: 4, saturationK: 2, anchorTriesPerCandidate: 3,
            },
            budget: { maxExpansions: 20000 },
            step: 0,
        }));
        expect(q.get('library')).toBe('/x/y.json');
        expect(q.get('source')).toBe('set');
        expect(() => readLabParams('?library=/a.json&library=/b.json'))
            .toThrow(/\?library= appears TWICE/);
    });

    it('⛔ refuses an unknown ?biome= and a non-integer bound BY NAME', () => {
        expect(() => readLabParams('?biome=pre-sword')).toThrow(/is not one of \[maze-v1\]/);
        expect(() => readLabParams('?count=2.5')).toThrow(UrlParamsError);
        expect(() => readLabParams('?count=2.5')).toThrow(/\?count="2\.5" is not an integer/);
        expect(() => readLabParams('?width=1.5')).toThrow(/\?width="1\.5" is not an integer/);
    });

    it('⛔ the roster grammar: BOTH axes refuse, an EMPTY value refuses, absent is whole', () => {
        expect(readLabParams('').roster).toBe(null);
        expect(readLabParams('?families=wall').roster)
            .toEqual({ axis: 'families', names: ['wall'] });
        expect(() => readLabParams('?families=wall&templates=wall-segment'))
            .toThrow(/BOTH present.*two spellings of one setting/s);
        expect(() => readLabParams('?families=')).toThrow(/names nothing/);
        expect(() => readLabParams('?families=kill')).toThrow(/does not offer/);
    });

    /**
     * ⛓⛓⛓ SLICE 12 — THE READER ROW BECAME A REFUSAL ROW (⚖ §3.9, trap 62/199:
     * replace, never relax). Slice 3's version parsed `?directed=` against the
     * palette; the GRAMMAR it called still runs, in `urlParams.test.js` and in
     * this file's own directive rows. What this asserts is that the address bar
     * is not a channel for it on the maze page either.
     */
    /**
     * ⛔⛔ PROCGEN DOCS · P5 — the query's own SHAPE, in the one spelling both
     * pages speak. `run=1&run=1` used to be accepted silently by both readers
     * (arc 3 §17.15(3)); only a REFUSING reader tells the person holding the
     * link, because the writer repairs it silently on the way out.
     */
    it('⛔ a DUPLICATED key REFUSES BY NAME, and names the key and the page', () => {
        expect(() => readLabParams('?source=generate&seed=1&run=1&run=1'))
            .toThrow(/\?run= appears TWICE/);
        expect(() => readLabParams('?source=generate&seed=1&run=1&run=1'))
            .toThrow(/the maze lab page reads only the first/);
        expect(() => readLabParams('?source=generate&seed=1&seed=2'))
            .toThrow(/\?seed= appears TWICE/);
        /* ⛓ a clean URL is untouched, and `?directed=` still answers first */
        expect(() => readLabParams('?source=generate&seed=1&run=1')).not.toThrow();
        expect(() => readLabParams('?directed=x@1&run=1&run=1'))
            .toThrow(/no longer a URL parameter/);
    });

    it('⛔ ?directed= REFUSES BY NAME, whatever it says, and names the way in', () => {
        expect(() => readLabParams('?directed=wall-segment(ori=v,len=3)@12d'))
            .toThrow(/no longer a URL parameter/);
        // ⛓ A value the OLD parser would have refused for its own reason now
        // refuses for THIS one — an old link gets the sentence that helps.
        expect(() => readLabParams('?directed=water-pool@12d'))
            .toThrow(/no longer a URL parameter/);
        expect(() => readLabParams('?directed=')).toThrow(/no longer a URL parameter/);
        expect(() => readLabParams('?directed=x@1d')).toThrow(/directives ride the PAYLOAD/);
        expect(() => readLabParams('?directed=x@1d')).toThrow(/the maze lab page/);
    });

    it('⛔ the WRITER never emits ?directed=, and a DIRECTED state writes the ladder\'s bar',
        () => {
            const base = generateStep({ seed: 6, step: 0, ...ROOM });
            const directed = applyDirective(base, {
                template: 'wall-segment', params: { ori: 'v', len: 2 }, anchor: null,
                bound: 4,
            }, 0);
            expect(directed.directives).toHaveLength(1);
            const args = (st) => ({
                seed: st.seed, biome: st.biome, width: st.width, height: st.height,
                bounds: st.bounds, budget: st.budget, step: st.step, roster: st.roster,
                skeleton: st.skeleton, areas: st.areas, require: st.require,
            });
            expect(writeLabParams('', args(directed))).toBe(writeLabParams('', args(base)));
            expect(writeLabParams('', args(directed))).not.toMatch(/directed/);
            /**
             * ⛔⛔ AND A CALLER THAT STILL PASSES `directives` GETS NOTHING FOR
             * IT — the row the mutant table needed: without it a build that
             * took the option back is invisible to every headless gate.
             */
            const withOption = writeLabParams('', {
                ...args(base), directives: directed.directives,
            });
            expect(new URLSearchParams(withOption).get('directed')).toBeNull();
            expect(withOption).not.toMatch(/directed/);
            // ⛓ a stale key is DROPPED, so what the writer produces the reader reads.
            const cleaned = writeLabParams('?directed=wall-segment(ori=v,len=2)@4s',
                args(directed));
            expect(new URLSearchParams(cleaned).get('directed')).toBeNull();
            expect(() => readLabParams(cleaned)).not.toThrow();
        });

    it('⛓ writer -> reader is an INVERSE, and the written string names the literals', () => {
        const st = generateStep({
            seed: 12, step: 2, width: 7, height: 9,
            bounds: {
                obstacleTarget: 2, triesPerStep: 4, saturationK: 2, anchorTriesPerCandidate: 3,
            },
            budget: { maxExpansions: 555 },
        });
        const search = writeLabParams('', {
            source: SOURCES.EDIT,
            seed: st.seed,
            biome: st.biome,
            width: st.width,
            height: st.height,
            bounds: st.bounds,
            budget: st.budget,
            step: st.step,
        });
        // ⛔ THE LITERALS, asserted — not just that a round trip agrees.
        const q = new URLSearchParams(search);
        expect(q.get('source')).toBe('edit');
        expect(q.get('seed')).toBe('12');
        expect(q.get('width')).toBe('7');
        expect(q.get('height')).toBe('9');
        expect(q.get('count')).toBe('2');
        expect(q.get('tries')).toBe('4');
        expect(q.get('k')).toBe('2');
        expect(q.get('anchortries')).toBe('3');
        expect(q.get('expansions')).toBe('555');
        expect(q.get('run')).toBe('1');
        const back = readLabParams(search);
        expect(back.seed).toBe(12);
        expect(back.width).toBe(7);
        expect(back.height).toBe(9);
        expect(back.bounds).toEqual(st.bounds);
        expect(back.budget).toEqual(st.budget);
        expect(stepFromParams(back)).toBe(2);
    });

    it('⛓ the round trip REGENERATES the same level (the fixed point, beside the values)', () => {
        const args = {
            seed: 4, step: 3, ...ROOM,
            bounds: {
                obstacleTarget: 3, triesPerStep: 6, saturationK: 2, anchorTriesPerCandidate: 2,
            },
        };
        const st = generateStep(args);
        const search = writeLabParams('', {
            seed: st.seed,
            biome: st.biome,
            width: st.width,
            height: st.height,
            bounds: st.bounds,
            budget: st.budget,
            step: st.step,
        });
        const p = readLabParams(search);
        const again = generateStep({
            seed: p.seed,
            biome: p.biome,
            step: stepFromParams(p),
            bounds: p.bounds,
            budget: p.budget,
            width: p.width,
            height: p.height,
        });
        expect(serializeMazeLevel(again.record)).toEqual(serializeMazeLevel(st.record));
        // …and the string is a FIXED POINT.
        expect(writeLabParams(search, {
            seed: p.seed,
            biome: p.biome,
            width: p.width,
            height: p.height,
            bounds: p.bounds,
            budget: p.budget,
            step: stepFromParams(p),
        })).toBe(search);
    });

    it('⛔ ?run= is DELETED at step 0, never written run=0', () => {
        const st = step0();
        const s = writeLabParams('', {
            seed: st.seed,
            biome: st.biome,
            width: st.width,
            height: st.height,
            bounds: st.bounds,
            budget: st.budget,
            step: 0,
        });
        expect(new URLSearchParams(s).has('run')).toBe(false);
        expect(stepFromParams(readLabParams(s))).toBe(0);
    });

    it('⚠ every parameter this page does not own SURVIVES a rewrite', () => {
        const st = step0();
        const s = writeLabParams('?mine=keepme&tick=7', {
            seed: st.seed,
            biome: st.biome,
            width: st.width,
            height: st.height,
            bounds: st.bounds,
            budget: st.budget,
            step: 0,
        });
        const q = new URLSearchParams(s);
        expect(q.get('mine')).toBe('keepme');
        expect(q.get('tick')).toBe('7');
    });
});

describe('mazeLab — GENERATE', () => {
    it('step 0 is the SKELETON and its goal is the ladder\'s goal at every step', () => {
        const zero = step0(3);
        const three = generateStep({ seed: 3, step: 3, ...ROOM });
        expect(zero.model.goalCell).toEqual(three.model.goalCell);
        expect(zero.trace).toEqual([]);
        expect(zero.summary).toBe(null);
        // an untouched skeleton is all floor
        expect([...zero.record.tiles].every((t) => t === TILE_FLOOR)).toBe(true);
    });

    it('⛓ a step-k level is the CLI\'s own --count=k output (the prefix property)', () => {
        // The page's STEP is "obstacleTarget = k, re-run", so a run to k is a
        // strict PREFIX of a run to k+1. Asserted rather than argued.
        const four = generateStep({ seed: 2, step: 4, ...ROOM });
        const five = generateStep({ seed: 2, step: 5, ...ROOM });
        expect(five.trace.slice(0, four.trace.length)).toEqual(four.trace);
    });

    it('a generated level is CERTIFIED; a skeleton nobody solved is not', () => {
        expect(step0(3).certification).toBe(null);
        expect(generateStep({ seed: 3, step: 3, ...ROOM }).certification).toBeTruthy();
    });

    it('⛓ the ROOM is a real parameter — §9.6\'s reverts only exist in a small one', () => {
        /**
         * ⛓ THE MEASUREMENT THIS PARAMETER EXISTS FOR (slice 2 §9.6): the
         * DEFAULT room never exercises the revert path at all, so a page
         * without `?width=` would show a palette that appears to refuse
         * nothing. ⚠ Swept over seeds rather than asserted on one — "seed 1
         * reverts" is a fact about seed 1 and would expire the next time a
         * draw order moved; "the small room reverts and the big one does not"
         * is the claim.
         */
        const reverted = (s) => s.trace.filter((r) => r.outcome === 'REVERTED').length;
        const over = (w, h) => [...Array(12).keys()]
            .reduce((n, i) => n + reverted(generateStep({
                seed: i + 1, step: 12, width: w, height: h,
            })), 0);
        expect(over(11, 11)).toBe(0);
        expect(over(5, 5)).toBeGreaterThan(0);
    });

    it('the catalogue is built FROM the roster and names both families', () => {
        const cat = labCatalogue(DEFAULT_MAZE_BIOME);
        expect(cat.groups.map((g) => g.family).sort()).toEqual(['door', 'wall']);
        expect(cat.counts.templates).toBe(2);
        expect(cat.groups.every((g) => g.templates.every((t) => t.selectable))).toBe(true);
    });

    it('RESTRICT reaches the loop — the run draws only from the named family', () => {
        const roster = { axis: 'families', names: ['wall'] };
        const st = generateStep({ seed: 7, step: 4, ...ROOM, roster });
        const drawn = new Set(st.trace.filter((r) => r.family !== 'skeleton')
            .map((r) => r.family));
        expect([...drawn]).toEqual(['wall']);
        expect(st.palette.name).toBe('maze-v1[families:wall]');
        expect(st.roster).toEqual(roster);
    });

    /**
     * ⛓⛓⛓ **RE-PINNED BY THE RETIREMENT — arc 5, slice 5 (⚖ arc-5 ruling 4).**
     * This row read *"a directive on a VERBLESS palette is NO_VERB, never
     * solved-only"* and pinned `keptKind === 'solved-no-verb'`. It is REWRITTEN
     * rather than deleted, because the DEFECT it locks down is still real and
     * the reason it can no longer happen is the point:
     *
     * ⛓ THE DEFECT (found by `check-maze-lab.mjs`): `applyDirective` first
     * passed `discharges: () => false`, which claims every maze family HAS a
     * verb no solve used. `levelGenerator` reads `null` as "no verb" and
     * `false` as "has one, not discharged", and the difference is not cosmetic:
     * under `false`, `take = solved && kind !== SOLVED_ONLY` REVERTS the first
     * solving anchor and keeps searching for a discharge that cannot happen.
     *
     * ⇒ the predicate is GONE with the policy, `keptKind` is `null`, and the
     * COST the old row measured — one anchor walked, not twelve — is what this
     * one still asserts, because that is the observable the defect moved.
     */
    it('⛓⛓ a maze directive runs under FIRST_SOLVED — `keptKind` is null, the walk is ONE',
        () => {
            const st = generateStep({ seed: 5, step: 2, width: 11, height: 11 });
            const out = applyDirective(st, {
                template: 'door-key', params: { dir: 'S', dist: 1 }, anchor: null, bound: 12,
            }, 0);
            const d = out.directives[0];
            expect(d.outcome).toBe('KEPT');
            expect(d.keepPolicy).toBe('first-solved');
            expect(d.keptKind).toBeNull();
            expect(d.anchorsWalked).toBe(1);
            expect(describeKeptKind(d)).toMatch(/the keep policy was first-SOLVED/);
            expect(describeKeptKind(d)).not.toMatch(/solved-only/);
        });

    /**
     * ⛔ AND AN OLD SPEC CARRYING THE RETIRED POLICY REFUSES BY NAME rather
     * than being answered under the surviving one — 4c's rule on the Seedling
     * side, one substrate over: the two were different questions.
     */
    it('⛔ a directive asking for `prefer-discharge` REFUSES by name', () => {
        const st = generateStep({ seed: 5, step: 2, width: 11, height: 11 });
        expect(() => applyDirective(st, {
            template: 'door-key', params: { dir: 'S', dist: 1 }, keepPolicy: 'prefer-discharge',
        }, 0)).toThrow(/0 of 1944 directed attempts/);
    });

    it('generateWithDirectives is the ONE replay path — batch == one at a time', () => {
        const specs = [
            { template: 'wall-segment', params: { ori: 'v', len: 3 }, anchor: null, bound: 12 },
            { template: 'door-key', params: { dir: 'E', dist: 1 }, anchor: null, bound: 12 },
        ];
        const batch = generateWithDirectives({ seed: 6, step: 2, ...ROOM, directed: specs });
        let one = generateStep({ seed: 6, step: 2, ...ROOM });
        specs.forEach((s, i) => { one = applyDirective(one, s, i); });
        expect(serializeMazeLevel(batch.record)).toEqual(serializeMazeLevel(one.record));
        expect(batch.directives).toEqual(one.directives);
    });
});

describe('mazeLab — EDIT (⚖ ruling 8 + §3.8)', () => {
    const editorFor = (state, type) => {
        const e = new MazeRoomEditor({
            itemLib: { key_red: {} }, obstacleLib: { door_red: {} },
        });
        e.selectType(type);
        return e;
    };
    /**
     * ⛔ THE TARGET CELL IS ASKED FOR, NEVER GUESSED. A hard-coded (3,3) is a
     * cell the generator may already have walled or gated, and the editor would
     * REFUSE it — the row would then assert about a refusal while claiming to
     * assert about an edit. `model.isFree` is the loop's own adjudication.
     */
    const freeCell = (state) => {
        const hit = state.model.allCells(state.record)
            .find((c) => state.model.isFree(state.record, c.tx, c.ty));
        if (!hit) throw new Error('no free cell — the fixture cannot test an edit');
        return hit;
    };

    it('⛔ an edit lands on a CLONE — the state it was applied to is untouched', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const c = freeCell(st);
        const before = serializeMazeLevel(st.record);
        const { state: after } = applyEdit(st, editorFor(st, PALETTE_TYPES.WALL), c.tx, c.ty);
        expect(serializeMazeLevel(st.record)).toEqual(before);
        expect(getTile(after.record, c.tx, c.ty)).toBe(TILE_WALL);
        expect(after.record).not.toBe(st.record);
    });

    it('⚖ §3.8: an edit UNCERTIFIES, and `null` is not `false`', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        expect(st.certification).toBeTruthy();
        const c = freeCell(st);
        const { state } = applyEdit(st, editorFor(st, PALETTE_TYPES.WALL), c.tx, c.ty);
        expect(state.certification).toBe(null);
        /**
         * ⛓⛓⛓ SLICE 12 — THE TRI-STATE, IN SEEDLING'S SPELLING. An edit leaves
         * `null` (*nobody has asked*), NEVER `false` (*the oracle said no*).
         * ⚠ This page used to publish `Boolean(certification)` across the
         * bridge and therefore said `false` here, which is the merge trap 262
         * is about; §16.2 named this page as the side to move.
         */
        expect(state.certified).toBe(null);
        expect(state.edits).toHaveLength(1);
        expect(describeState(state)).toMatch(/1 manual edit\(s\)/);
        expect(describeState(state)).toMatch(/UNCERTIFIED/);
        expect(describeState(state))
            .toMatch(/the URL is NOT a reproduction of this construction/);
    });

    /**
     * ⛓⛓⛓ SLICE S2b — **THE WITNESS CLAUSE IS A THIRD ARGUMENT AND NOTHING
     * MORE.** ⛔ `describeState` decides WHERE the sentence goes and never what
     * it says (that is `mazeLabWalk.witnessOf`'s, pinned in its own file), and it
     * touches `certified` in neither direction — the tri-state and the clause
     * are two facts and the line carries both.
     */
    it('⛓ the WITNESS clause rides on `describeState`\'s third argument, and '
        + 'the certification is untouched', () => {
        const state = generateStep({ seed: 3, step: 3, ...ROOM });
        expect(state.certified).toBe(true);
        expect(describeState(state)).not.toMatch(/a witness/);
        expect(describeState(state, null, { clause: null })).not.toMatch(/a witness/);
        const withWalk = describeState(state, null,
            { clause: 'walked to the goal by hand in 7 move(s) — a witness, not the '
                + "oracle's certification" });
        expect(withWalk).toMatch(/walked to the goal by hand in 7 move\(s\)/);
        expect(withWalk).toMatch(/CERTIFIED — the oracle walked/);
        expect(state.certified).toBe(true);
    });

    /**
     * ⛓⛓ AND `false` IS REACHABLE IN EXACTLY ONE PLACE — `certify` on a REFUSED
     * verdict. ⛔ The pair is the claim: without the second half a build that
     * returned `null` everywhere would pass the first.
     */
    it('⛓ the tri-state: null after an edit, false only when the ORACLE said no', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        expect(st.certified).toBe(true);
        const ed = editorFor(st, PALETTE_TYPES.WALL);
        // ⛓ SEAL the entrance — its two orthogonal neighbours — so the oracle
        // has something to REFUSE. The cells are asserted free first, so this
        // is the sealing case rather than two refused clicks.
        let cur = st;
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
            const x = cur.record.entrance.x + dx;
            const y = cur.record.entrance.y + dy;
            cur = applyEdit(cur, ed, x, y).state;
        }
        expect(cur.edits.length).toBeGreaterThan(0);
        expect(cur.certified).toBe(null);
        const answered = certify(cur);
        expect(answered.lastSolve.verdict).toBe('REFUSED');
        expect(answered.certified).toBe(false);
        expect(answered.certification).toBe(null);
        // …and a SOLVED answer puts `true` back.
        expect(certify(generateStep({ seed: 3, step: 2, ...ROOM })).certified).toBe(true);
    });

    it('⛔ a REFUSED edit changes NOTHING — not the world, not the certification', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const ed = editorFor(st, PALETTE_TYPES.WALL);
        // The entrance is protected by the editor.
        const out = applyEdit(st, ed, st.record.entrance.x, st.record.entrance.y);
        expect(out.result.ok).toBe(false);
        expect(out.result.description).toMatch(/Cannot place wall on the entrance/);
        expect(out.state).toBe(st);
        expect(out.state.certification).toBeTruthy();
    });

    it('⛔ an edit that CHANGED NOTHING is not an edit either', () => {
        /**
         * ⛓ THE DEFECT THIS ROW LOCKS DOWN: `MazeRoomEditor._setTile` reports
         * `{ok: true, type: 'tile'}` for "Tile (x,y) already floor." — `'noop'`
         * is reserved for its REFUSALS — so a guard on `ok`/`type` counted a
         * click that did nothing as a manual edit: the count bumped, the
         * CERTIFICATION dropped and the identity line announced that the URL
         * had stopped being a reproduction. `applyEdit` now asks the WORLD.
         */
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        expect(st.certification).toBeTruthy();
        const c = freeCell(st);
        const out = applyEdit(st, editorFor(st, PALETTE_TYPES.FLOOR), c.tx, c.ty);
        expect(out.result.ok).toBe(true);
        expect(out.result.description).toMatch(/already floor/);
        expect(out.state).toBe(st);
        expect(out.state.edits).toHaveLength(0);
        expect(out.state.certification).toBeTruthy();
        expect(describeState(out.state)).not.toMatch(/manual edit/);
    });

    it('UNDO pops the world stack and stays UNCERTIFIED', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const before = serializeMazeLevel(st.record);
        const { state: a } = applyEdit(st, editorFor(st, PALETTE_TYPES.WALL),
            freeCell(st).tx, freeCell(st).ty);
        const c2 = freeCell(a);
        const { state: b } = applyEdit(a, editorFor(a, PALETTE_TYPES.WALL), c2.tx, c2.ty);
        expect(b.edits).toHaveLength(2);
        const back = undoEdit(undoEdit(b));
        expect(back.edits).toHaveLength(0);
        expect(serializeMazeLevel(back.record)).toEqual(before);
        // ⛔ Still uncertified: nobody has solved the world now on screen.
        expect(back.certification).toBe(null);
        // …and undoing past the bottom is a no-op, not a throw.
        expect(undoEdit(back)).toBe(back);
    });

    it('⛔ applyEdit refuses anything that is not a MazeRoomEditor', () => {
        expect(() => applyEdit(step0(), { applyAt: () => ({ ok: true }) }, 1, 1))
            .toThrow(/needs a MazeRoomEditor/);
    });
});

describe('mazeLab — SOLVE and the certification law', () => {
    it('SOLVE on a generated level agrees with the loop\'s own certification', () => {
        const st = generateStep({ seed: 3, step: 3, ...ROOM });
        const solved = solveState(st);
        expect(solved.verdict).toBe('SOLVED');
        expect(solved.ticks).toBe(st.certification.steps);
    });

    it('⛓ a SEALED entrance is REFUSED with the oracle\'s own text, and stays uncertified', () => {
        let st = step0(1);
        for (const [x, y] of [[1, 0], [0, 1]]) {
            const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
            e.selectType(PALETTE_TYPES.WALL);
            st = applyEdit(st, e, x, y).state;
        }
        const after = certify(st);
        expect(after.lastSolve.verdict).toBe('REFUSED');
        expect(after.lastSolve.reasonText).toMatch(/no route from the entrance/);
        // ⛔ A REFUSAL IS A NO, NOT A RECORD.
        expect(after.certification).toBe(null);
        expect(describeState(after)).toMatch(/UNCERTIFIED/);
    });

    it('certify() on a still-solvable world puts the certification back', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.WALL);
        /**
         * ⚠ ONE stray wall in an open 5x5 room cannot disconnect it (the room
         * is 2-connected everywhere the model calls free), so the level is
         * still solvable — which is the point: the certification came back
         * because the ORACLE said so, not because the edit was cosmetic.
         */
        const c = st.model.allCells(st.record)
            .find((p) => st.model.isFree(st.record, p.tx, p.ty));
        const edited = applyEdit(st, e, c.tx, c.ty).state;
        expect(edited.certification).toBe(null);
        expect(getTile(edited.record, c.tx, c.ty)).toBe(TILE_WALL);
        expect(certify(edited).certification).toBeTruthy();
    });

    it('⛔ planCells REPLAYS through the engine\'s own step, and ends on the goal', () => {
        const st = generateStep({ seed: 3, step: 3, ...ROOM });
        const solved = solveState(st);
        const cells = planCells(st, solved);
        expect(cells).toHaveLength(solved.plan.length + 1);
        expect(cells[0]).toEqual({ x: st.record.entrance.x, y: st.record.entrance.y });
        expect(cells[cells.length - 1]).toEqual(st.model.goalPos);
        // every step is one orthogonal move — a page-side movement model would
        // not be constrained to that
        for (let i = 1; i < cells.length; i += 1) {
            const d = Math.abs(cells[i].x - cells[i - 1].x)
                + Math.abs(cells[i].y - cells[i - 1].y);
            expect(d).toBe(1);
        }
        expect(planCells(st, { plan: [] })).toBe(null);
    });
});

describe('mazeLab — the payload (⚖ ruling 9)', () => {
    it('⛓ serialize -> deserialize is a ROUND TRIP', () => {
        const st = generateStep({ seed: 8, step: 4, width: 7, height: 7 });
        const level = serializeMazeLevel(st.record);
        expect(serializeMazeLevel(deserializeMazeLevel(level))).toEqual(level);
    });

    it('⛓⛓ …and a HAND-WRITTEN payload loads to the world a reader would predict', () => {
        /**
         * ⛔ THE INDEPENDENT-VALUE HALF. The round trip above is a fixed point
         * and would pass against a consistently-wrong writer; this payload was
         * typed here, and every claim below is about what a person reading it
         * expects to see.
         */
        const hand = {
            width: 3,
            height: 2,
            //  (0,0) floor  (1,0) WALL   (2,0) floor
            //  (0,1) floor  (1,1) floor  (2,1) floor
            tiles: [0, 1, 0, 0, 0, 0],
            entrance: { x: 0, y: 0 },
            exits: [{ exit_id: 'goal', x: 2, y: 0 }],
            obstacles: [{ x: 1, y: 1, id: 'door_red' }],
            items: [{ x: 0, y: 1, id: 'key_red' }],
        };
        const w = deserializeMazeLevel(hand);
        expect(w.width).toBe(3);
        expect(w.height).toBe(2);
        expect(getTile(w, 1, 0)).toBe(TILE_WALL);
        expect(getTile(w, 0, 0)).toBe(TILE_FLOOR);
        expect(getTile(w, 2, 1)).toBe(TILE_FLOOR);
        expect(w.entrance).toEqual({ x: 0, y: 0 });
        expect([...w.exits.values()][0]).toMatchObject({ exit_id: 'goal', x: 2, y: 0 });
        expect(w.obstacles.get('1,1')).toBe('door_red');
        expect(w.items.get('0,1')).toBe('key_red');
        expect(w.obstacles.size).toBe(1);
        expect(w.items.size).toBe(1);
    });

    it('⛔ deserialize REFUSES a malformed payload BY NAME, and never repairs one', () => {
        const ok = {
            width: 2, height: 2, tiles: [0, 0, 0, 0],
            entrance: { x: 0, y: 0 }, exits: [{ exit_id: 'goal', x: 1, y: 1 }],
        };
        expect(() => deserializeMazeLevel({ ...ok, tiles: [0, 0, 0] }))
            .toThrow(/PADDED WITH ZEROS/);
        expect(() => deserializeMazeLevel({ ...ok, tiles: [0, 0, 0, 7] }))
            .toThrow(/grid vocabulary is TILE_FLOOR/);
        expect(() => deserializeMazeLevel({ ...ok, entrance: { x: 9, y: 0 } }))
            .toThrow(/"entrance" is at .* not a cell of the 2x2 grid/);
        expect(() => deserializeMazeLevel({ ...ok, exits: [] }))
            .toThrow(/a room with no exit has no goal/);
        expect(() => deserializeMazeLevel({ ...ok, exits: [{ x: 1, y: 1 }] }))
            .toThrow(/no "exit_id"/);
        expect(() => deserializeMazeLevel(null)).toThrow(/expected an object/);
    });

    it('the payload carries the edits and the certification; the URL carries neither', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.WALL);
        const c = st.model.allCells(st.record)
            .find((p) => st.model.isFree(st.record, p.tx, p.ty));
        const edited = applyEdit(st, e, c.tx, c.ty).state;
        const pay = labPayload(edited);
        expect(pay.edits).toHaveLength(1);
        // ⛓ SLICE 12 — the payload carries the TRI-STATE, so an edited level
        // reports `null` (*nobody has asked*) where it used to report `false`.
        expect(pay.certified).toBe(null);
        const search = writeLabParams('', {
            seed: edited.seed,
            biome: edited.biome,
            width: edited.width,
            height: edited.height,
            bounds: edited.bounds,
            budget: edited.budget,
            step: edited.step,
        });
        expect(search).not.toMatch(/edit/);
    });

    it('⛓ a LOADED level is UNCERTIFIED whatever the file claimed', () => {
        const st = generateStep({ seed: 3, step: 3, ...ROOM });
        const pay = { ...labPayload(st), certified: true };
        const back = loadPayload(pay);
        expect(back.certification).toBe(null);
        // ⛓ SLICE 12 — and `null` on the tri-state: nobody has asked THIS page.
        expect(back.certified).toBe(null);
        expect(serializeMazeLevel(back.record)).toEqual(pay.level);
        // …and it solves, because it is the same world.
        expect(certify(back).lastSolve.verdict).toBe('SOLVED');
    });

    it('⛓⛓ loadPayload binds the model to the LOADED world\'s exit, not the seed\'s', () => {
        /**
         * ⛔ A payload may have been EDITED and its exit MOVED. A model whose
         * `goalPos` came from the seed would solve for a cell this world has no
         * exit on — the solve would answer about a different level and say
         * nothing about it.
         */
        const st = generateStep({ seed: 3, step: 0, ...ROOM });
        const level = serializeMazeLevel(st.record);
        const moved = {
            ...level,
            exits: [{ exit_id: 'goal', x: ROOM.width - 1, y: ROOM.height - 1 }],
        };
        const back = loadPayload({ level: moved, seed: 3, biome: DEFAULT_MAZE_BIOME });
        expect(back.model.goalPos).toEqual({ x: ROOM.width - 1, y: ROOM.height - 1 });
        expect(certify(back).lastSolve.certification.endedAt)
            .toEqual({ x: ROOM.width - 1, y: ROOM.height - 1 });
    });

    it('agreementWithPayload REPRODUCES, and says so when it agrees', () => {
        const st = generateStep({ seed: 3, step: 3, ...ROOM });
        const again = generateStep({ seed: 3, step: 3, ...ROOM });
        const a = agreementWithPayload(labPayload(st), again);
        expect(a).toMatchObject({ checked: true, agrees: true, differences: [] });
    });

    it('⛓ …and names WHICH field diverged rather than reporting "the level differs"', () => {
        const st = generateStep({ seed: 3, step: 3, ...ROOM });
        const other = generateStep({ seed: 4, step: 3, ...ROOM });
        const a = agreementWithPayload(labPayload(st), other);
        expect(a.agrees).toBe(false);
        expect(a.differences).toContain('seed');
        expect(a.differences).toContain('level');
    });

    /**
     * ⛓⛓⛓ SLICE 12 — **A DIRECTED PAYLOAD IS REPRODUCED**, which is the whole
     * point of taking `?directed=` off the bar: with the URL gone, the payload
     * is the only channel a directive list has into this page, so `?gen=` must
     * replay it. ⛔ This is the unit twin of `mazeLabView`'s `?gen=` path —
     * same `generateWithDirectives`, same list, same indices.
     */
    it('⛓⛓ a DIRECTED payload is REPRODUCED from its own `directives`', () => {
        const spec = {
            template: 'wall-segment', params: { ori: 'v', len: 2 }, anchor: null, bound: 6,
        };
        const built = applyDirective(generateStep({ seed: 6, step: 1, ...ROOM }), spec, 0);
        const pay = JSON.parse(JSON.stringify(labPayload(built)));
        expect(pay.directives).toHaveLength(1);
        const replayed = generateWithDirectives({
            seed: pay.seed,
            biome: pay.biome,
            step: pay.bounds.obstacleTarget,
            bounds: pay.bounds,
            budget: pay.budget,
            width: pay.width,
            height: pay.height,
            roster: pay.roster ?? null,
            directed: pay.directives,
            skeleton: pay.skeleton,
            areas: pay.areas,
            require: pay.require ?? null,
        });
        expect(agreementWithPayload(pay, replayed))
            .toMatchObject({ checked: true, agrees: true, differences: [] });
        /**
         * ⛔ AND THE LADDER ALONE IS **NOT** THE PAYLOAD — without this the
         * claim above would hold over a build that dropped the directives on
         * both sides. `directives` and `level` are the two fields that move.
         */
        const ladderOnly = generateStep({
            seed: 6, step: 1, ...ROOM, bounds: pay.bounds, budget: pay.budget,
        });
        const miss = agreementWithPayload(pay, ladderOnly);
        expect(miss.agrees).toBe(false);
        expect(miss.differences).toContain('directives');
        expect(miss.differences).toContain('level');
    });

    /**
     * ⛓⛓⛓ **REPLACED, NEVER RELAXED** (arc 2 slice 4). Slice 12's row asserted
     * that an EDITED payload is NOT reproduced and that the sentence named its
     * forcing line — *"a maze edit is a DESCRIPTION, not an op"*. This slice
     * REMOVED that forcing line rather than arguing it away (constructive
     * §18.2's residue), so the claim is now the opposite one AND the old
     * refusal is kept for the payloads it is still true of.
     */
    it('⛓⛓⛓ an EDITED payload IS reproduced now that an edit is an OP — folded in '
        + 'order, and byte-identical', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.WALL);
        const c = st.model.allCells(st.record)
            .find((p) => st.model.isFree(st.record, p.tx, p.ty));
        const edited = applyEdit(st, e, c.tx, c.ty).state;
        expect(edited.edits[0].op).toEqual({ op: 'setTile', x: c.tx, y: c.ty, tile: 'wall' });
        const payload = labPayload(edited);
        // ⛔ THE REPLAY GOES THROUGH THE PAGE'S OWN FOLD, from the LADDER state
        // the payload's seed/bounds name — which is what `?gen=` does.
        const replayed = applyEdits(generateStep({ seed: 3, step: 2, ...ROOM }), payload.edits);
        expect(JSON.stringify(serializeMazeLevel(replayed.record)))
            .toBe(JSON.stringify(payload.level));
        const a = agreementWithPayload(payload, replayed);
        expect(a.checked).toBe(true);
        expect(a.agrees).toBe(true);
        // ⛓ …and the UNFOLDED state still DIFFERS, so the row above is not
        // passing because the edit did nothing.
        const miss = agreementWithPayload(payload, st);
        expect(miss.agrees).toBe(false);
        expect(miss.differences).toContain('edits');
        expect(miss.differences).toContain('level');
    });

    it('⛓⛓ …and the ID-BEARING ops replay their id, which is the defect the op '
        + 'shape exists to end', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const cells = st.model.allCells(st.record)
            .filter((p) => st.model.isFree(st.record, p.tx, p.ty));
        const e = new MazeRoomEditor({
            itemLib: { key_red: { id: 'key_red' }, key_blue: { id: 'key_blue' } },
            obstacleLib: {},
        });
        e.selectType(PALETTE_TYPES.ITEM);
        e.selectItemId('key_blue');            // ⛔ NOT the first key in the lib
        const edited = applyEdit(st, e, cells[0].tx, cells[0].ty).state;
        expect(edited.edits[0].op).toEqual({
            op: 'setItem', x: cells[0].tx, y: cells[0].ty, id: 'key_blue',
        });
        /**
         * ⛔ THE REPLAY USES A FRESH EDITOR WITH NO SELECTION — which is the
         * whole point. Under the DESCRIPTION record the fold would have used
         * whatever `selectedItemId` happened to be (`key_red`, the first key in
         * the library) and produced a different level with the same edit count.
         */
        const replayed = applyEdits(generateStep({ seed: 3, step: 2, ...ROOM }),
            labPayload(edited).edits);
        expect(serializeMazeLevel(replayed.record).items)
            .toContainEqual({ x: cells[0].tx, y: cells[0].ty, id: 'key_blue' });
    });

    it('⛓⛓ a BUTTON op replays the index that was ALLOCATED, not "the next free one"', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const free = st.model.allCells(st.record)
            .filter((p) => st.model.isFree(st.record, p.tx, p.ty));
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.BUTTON);
        let edited = applyEdit(st, e, free[0].tx, free[0].ty).state;
        edited = applyEdit(edited, e, free[1].tx, free[1].ty).state;
        expect(edited.edits.map((x) => x.op.index)).toEqual([0, 1]);
        const replayed = applyEdits(generateStep({ seed: 3, step: 2, ...ROOM }),
            labPayload(edited).edits);
        expect([...replayed.record.buttons.values()]).toEqual(['button_A0', 'button_A1']);
    });

    it('⛔ a payload whose edits PREDATE the op shape refuses BY NAME, and the fold '
        + 'throws rather than guessing', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const stale = {
            ...labPayload(st),
            // constructive slice 12's record, verbatim: a DESCRIPTION.
            edits: [{ n: 1, type: 'item', at: { tx: 1, ty: 1 }, palette: 'item',
                description: 'Placed item key_red at (1,1).' }],
        };
        const a = agreementWithPayload(stale, st);
        expect(a.checked).toBe(false);
        expect(a.why).toMatch(/recorded BEFORE/);
        expect(a.why).toMatch(/different body at the right cell/);
        expect(a.why).toMatch(/Use LOAD/);
        expect(() => applyEdits(st, stale.edits)).toThrow(MazeLabError);
        expect(() => applyEdits(st, stale.edits)).toThrow(/carries no `op`/);
    });

    it('⛔ a fold whose op is REFUSED throws rather than skipping it', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        expect(() => applyEdits(st, [{ n: 1, op: { op: 'setTile', x: 99, y: 99, tile: 'wall' } }]))
            .toThrow(/REFUSED on replay/);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ `?skeleton=` ON THE MAZE LAB PAGE — CONSTRUCTIVE-MODE SLICE 5
 * ══════════════════════════════════════════════════════════════════════ */

describe('mazeLab — the skeleton kind', () => {
    const base = { seed: 3, biome: DEFAULT_MAZE_BIOME, step: 0 };

    it('renamed the open room to `empty` — one vocabulary, both substrates', () => {
        // ⛔ A LITERAL, not the constant it came from: a half-done rename would
        // still satisfy a comparison against the constant.
        expect(DEFAULT_SKELETON.kind).toBe('empty');
        expect(SKELETON_KIND_NAMES).toContain('winding');
        expect(SKELETON_KIND_NAMES).toContain('corridor');
    });

    it('carries the kind onto every state and defaults to the open room', () => {
        expect(generateStep(base).skeleton).toEqual({ kind: 'empty' });
        expect(generateStep({ ...base, skeleton: { kind: 'winding' } }).skeleton)
            .toEqual({ kind: 'winding' });
        expect(generateStep({ ...base, step: 2, skeleton: { kind: 'rooms' } }).skeleton)
            .toEqual({ kind: 'rooms' });
    });

    /**
     * ⛔ THE VALUE IS CHECKED AGAINST A LITERAL THIS FILE STATES, never against
     * a round trip — a fixed point tests self-consistency and never
     * correctness (⚖ kickoff §5).
     */
    it('reads and writes ?skeleton= — the literal value, and ABSENCE at the default', () => {
        expect(readLabParams('?seed=3').skeleton).toEqual({ kind: 'empty' });
        expect(readLabParams('?seed=3&skeleton=rooms').skeleton).toEqual({ kind: 'rooms' });
        const st = generateStep({ ...base, skeleton: { kind: 'winding' } });
        const url = writeLabParams('', {
            seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: 0, skeleton: st.skeleton,
        });
        expect(url).toContain('skeleton=winding');
        expect(writeLabParams('', {
            seed: 3, biome: DEFAULT_MAZE_BIOME, width: 11, height: 11,
            bounds: st.bounds, budget: st.budget, step: 0,
        })).not.toContain('skeleton');
    });

    it('REFUSES an unknown kind at READ time, with the whole vocabulary', () => {
        expect(() => readLabParams('?skeleton=spiral'))
            .toThrow(/\?skeleton="spiral".*is not a skeleton kind/s);
    });

    /** ⛓ The maze can run every kind, INCLUDING the two Seedling refuses. */
    it('accepts the simulator-bound kinds the Seedling page refuses', () => {
        expect(readLabParams('?skeleton=corridor').skeleton).toEqual({ kind: 'corridor' });
        expect(generateStep({ ...base, skeleton: { kind: 'classic' } }).skeleton)
            .toEqual({ kind: 'classic' });
    });

    /** ⛓ The fixed point, AFTER the independent value check above. */
    it('round-trips: what the writer wrote, the reader reads back', () => {
        const st = generateStep({ ...base, skeleton: { kind: 'bushy' } });
        const url = writeLabParams('', {
            seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: 0, skeleton: st.skeleton,
        });
        expect(readLabParams(`?${url}`).skeleton).toEqual({ kind: 'bushy' });
    });

    it('the payload carries the block, and an old `open-room` payload DIVERGES BY NAME', () => {
        const st = generateStep({ ...base, step: 2, skeleton: { kind: 'winding' } });
        expect(labPayload(st).skeleton).toEqual({ kind: 'winding' });
        const old = { ...labPayload(st), skeleton: { kind: 'open-room' } };
        const check = agreementWithPayload(old, st);
        expect(check.differences).toContain('skeleton');
        expect(check.agrees).toBe(false);
        // …and the same payload with its own block agrees.
        expect(agreementWithPayload(labPayload(st), st).agrees).toBe(true);
    });

    it('names the kind in the identity line — and only when it is carved', () => {
        expect(describeState(generateStep(base))).not.toMatch(/skeleton: /);
        const line = describeState(generateStep({ ...base, skeleton: { kind: 'rooms' } }));
        expect(line).toMatch(/skeleton: rooms \(CARVED, not the open room\)/);
        expect(line).toMatch(/the SKELETON — a rooms CARVE and its goal/);
    });

    it('lists the kinds as their OWN catalogue section, not as roster rows', () => {
        const rows = skeletonCatalogue({ simulator: true });
        expect(rows).toHaveLength(SKELETON_KIND_NAMES.length);
        expect(rows.every((r) => r.offered)).toBe(true);
        expect(rows.find((r) => r.kind === 'winding').description).toMatch(/dead end/);
        // ⛔ …and NOT in the template catalogue, which is what a RUN draws from.
        expect(labCatalogue(DEFAULT_MAZE_BIOME).groups
            .flatMap((g) => g.templates.map((t) => t.name))).not.toContain('winding');
    });

    it('a LOADED payload keeps the kind that produced it', () => {
        const st = generateStep({ ...base, step: 1, skeleton: { kind: 'loopy' } });
        expect(loadPayload(labPayload(st)).skeleton).toEqual({ kind: 'loopy' });
    });

    /* ══════════════════════════════════════════════════════════════════
     * ⛓⛓⛓ SLICE 7 — THE KIND PARAMETERS ON THIS PAGE
     * ══════════════════════════════════════════════════════════════════ */

    it('READS a `;` clause to the expected OBJECT and WRITES the expected STRING', () => {
        expect(readLabParams('?seed=3&skeleton=rooms;minRoom=2').skeleton)
            .toEqual({ kind: 'rooms', params: { minRoom: 2 } });
        expect(readLabParams('?skeleton=winding;chambers=2').skeleton)
            .toEqual({ kind: 'winding', params: { chambers: 2 } });
        const st = generateStep({
            ...base, skeleton: { kind: 'rooms', params: { minRoom: 2, chambers: 1 } },
        });
        const url = writeLabParams('', {
            seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: 0, skeleton: st.skeleton,
        });
        expect(new URLSearchParams(url).get('skeleton')).toBe('rooms;minRoom=2;chambers=1');
        // ⛔ …and a value AT its default is not written at all.
        expect(new URLSearchParams(writeLabParams('', {
            seed: 3, biome: DEFAULT_MAZE_BIOME, width: 11, height: 11,
            bounds: st.bounds, budget: st.budget, step: 0,
            skeleton: { kind: 'rooms', params: { minRoom: 3 } },
        })).get('skeleton')).toBe('rooms');
    });

    it('the state carries the NORMALIZED block; the fixed point holds after', () => {
        expect(generateStep({ ...base, skeleton: { kind: 'rooms', params: { minRoom: 3 } } })
            .skeleton).toEqual({ kind: 'rooms' });
        const st = generateStep({
            ...base, skeleton: { kind: 'winding', params: { chambers: 3 } },
        });
        const url = writeLabParams('', {
            seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: 0, skeleton: st.skeleton,
        });
        expect(readLabParams(`?${url}`).skeleton)
            .toEqual({ kind: 'winding', params: { chambers: 3 } });
    });

    /**
     * ⛓⛓ A VALUE CLAIM, NOT AN ECHO (trap 269): the parameter must change the
     * ROOM, and the subject is the tile count of step 0 — computed here, from
     * the record the page produced.
     */
    it('`chambers=2` really opens more FLOOR than the same seed without it', () => {
        const floor = (st) => [...st.record.tiles].filter((t) => t === 0).length;
        const bare = generateStep({ ...base, skeleton: { kind: 'winding' } });
        const wide = generateStep({
            ...base, skeleton: { kind: 'winding', params: { chambers: 2 } },
        });
        expect(floor(wide)).toBeGreaterThan(floor(bare));
        // ⛔ and the DEFAULT value is byte-inert — the same room, tile for tile.
        const zero = generateStep({
            ...base, skeleton: { kind: 'winding', params: { chambers: 0 } },
        });
        expect([...zero.record.tiles]).toEqual([...bare.record.tiles]);
    });

    it('names the non-default PARAMETERS in the identity line, and only those', () => {
        expect(describeState(generateStep({ ...base, skeleton: { kind: 'rooms' } })))
            .toMatch(/skeleton: rooms \(CARVED/);
        expect(describeState(generateStep({
            ...base, skeleton: { kind: 'rooms', params: { minRoom: 2, chambers: 1 } },
        }))).toMatch(/skeleton: rooms;minRoom=2;chambers=1 \(CARVED/);
        // ⛔ a value at its default is NOT named — the clause stays readable.
        expect(describeState(generateStep({
            ...base, skeleton: { kind: 'rooms', params: { minRoom: 3 } },
        }))).toMatch(/skeleton: rooms \(CARVED/);
    });

    /**
     * ⛔ THE DISCRIMINATING SUBJECT IS A PAYLOAD THAT SPELLS ITS DEFAULTS OUT.
     * "An old payload with no `params` agrees" is INERT — the state has no
     * `params` either, so that comparison passes whether or not either side is
     * normalized. What only the normalization can carry is the payload that
     * says `{minRoom:3, chambers:0}` where the state says nothing: the same
     * room, two spellings.
     */
    it('a payload spelling its DEFAULTS still AGREES; one naming a value DIVERGES', () => {
        const st = generateStep({ ...base, step: 2, skeleton: { kind: 'rooms' } });
        expect(st.skeleton).toEqual({ kind: 'rooms' });
        const spelled = {
            ...labPayload(st), skeleton: { kind: 'rooms', params: { minRoom: 3, chambers: 0 } },
        };
        expect(agreementWithPayload(spelled, st).agrees).toBe(true);
        const bare = { ...labPayload(st), skeleton: { kind: 'rooms' } };
        expect(agreementWithPayload(bare, st).agrees).toBe(true);
        const other = generateStep({
            ...base, step: 2, skeleton: { kind: 'rooms', params: { minRoom: 2 } },
        });
        expect(agreementWithPayload(labPayload(st), other).differences).toContain('skeleton');
    });

    it('REFUSES an undeclared key and an out-of-domain value at READ time', () => {
        expect(() => readLabParams('?skeleton=winding;minRoom=2'))
            .toThrow(/"winding" has no parameter "minRoom"/);
        expect(() => readLabParams('?skeleton=rooms;minRoom=9'))
            .toThrow(/declared domain \[2, 3, 4\]/);
    });

    it('the CATALOGUE carries each kind\'s schema, for the page\'s form', () => {
        const rows = skeletonCatalogue({ simulator: true });
        expect(rows.find((r) => r.kind === 'rooms').params.map((p) => p.key))
            .toEqual(['minRoom', 'chambers']);
        expect(rows.find((r) => r.kind === 'classic').params).toEqual([]);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ THE AREA GRAPH AND THE DIRECTIVE — ELEMENTS ARC 1, SLICE 3
 * ══════════════════════════════════════════════════════════════════════ */

describe('mazeLab — ?areas= and ?require=', () => {
    /** ⛓ 15x15 `rooms` at one key: where the acceptance table says a graph runs. */
    const BIG = { width: 15, height: 15, skeleton: { kind: 'rooms' } };
    const BOUNDS = {
        obstacleTarget: 2, triesPerStep: 4, saturationK: 3, anchorTriesPerCandidate: 1,
    };

    it('READS both parameters, and their ABSENCE is the default', () => {
        const bare = readLabParams('?seed=3');
        expect(bare.areas).toEqual({ keys: 0 });
        expect(bare.require).toBe(null);
        const p = readLabParams('?seed=3&areas=2%3Bgraphify%3D0.5&require=K0,K1');
        expect(p.areas).toEqual({ keys: 2, params: { graphify: 0.5 } });
        expect(p.require).toEqual(['K0', 'K1']);
    });

    it('WRITES the LITERAL values, and DELETES both at their defaults', () => {
        const args = {
            source: SOURCES.GENERATE, seed: 3, biome: DEFAULT_MAZE_BIOME, width: 11, height: 11,
            bounds: { obstacleTarget: 2, triesPerStep: 8, saturationK: 3,
                anchorTriesPerCandidate: 1 },
            budget: { maxExpansions: 20000 }, step: 0,
        };
        const q = new URLSearchParams(writeLabParams('', {
            ...args, areas: { keys: 2, params: { graphify: 0.5 } }, require: ['K0', 'K1'],
        }));
        expect(q.get('areas')).toBe('2;graphify=0.5');
        expect(q.get('require')).toBe('K0,K1');
        const bare = new URLSearchParams(writeLabParams('?areas=2&require=K0', args));
        expect(bare.get('areas')).toBe(null);
        expect(bare.get('require')).toBe(null);
    });

    /**
     * ⛓⛓⛓ THE VALUE CLAIM, NOT THE ECHO (trap 269 / §12.8's defect): the spec
     * has to reach the MODEL, and what says so is DOORS ON THE GRID — a page
     * that read the parameter and generated the same room would pass every
     * readout claim and fail this one.
     */
    it('⛓⛓ the spec reaches the MODEL — the level gains DOORS and a KEY', () => {
        const off = generateStep({ seed: 1, step: 0, ...BIG, bounds: BOUNDS });
        const on = generateStep({ seed: 1, step: 0, ...BIG, areas: { keys: 1 }, bounds: BOUNDS });
        expect(off.model.areas.ran).toBe(false);
        expect(on.model.areas.ran).toBe(true);
        const doors = [...on.record.obstacles.values()].filter((id) => id.startsWith('door_K'));
        const keys = [...on.record.items.values()].filter((id) => id.startsWith('key_K'));
        expect(doors.length).toBe(on.model.areas.doors.length);
        expect(doors.length).toBeGreaterThan(0);
        expect(keys).toEqual(['key_K0']);
        // ⛔ …and the room WITHOUT areas carries none of them, so the row above
        // is about the spec rather than about the carve.
        expect([...off.record.obstacles.values()].some((id) => id.startsWith('door_K')))
            .toBe(false);
        expect(JSON.stringify(serializeMazeLevel(on.record)))
            .not.toBe(JSON.stringify(serializeMazeLevel(off.record)));
    });

    it('⛓ the DIRECTIVE is answered at step 0 AND at a ladder rung, with the same proof', () => {
        const zero = generateStep({
            seed: 1, step: 0, ...BIG, areas: { keys: 1 }, require: ['K0'], bounds: BOUNDS,
        });
        const three = generateStep({
            seed: 1, step: 3, ...BIG, areas: { keys: 1 }, require: ['K0'], bounds: BOUNDS,
        });
        for (const st of [zero, three]) {
            expect(st.requireResult.refused).toBe(null);
            expect(st.requireResult.met[0].grade).toBe('STRONG');
            expect(st.requireResult.met[0].planWithoutKey).toBe(null);
        }
        // ⛔ and NO directive means NO result object at all
        expect(generateStep({ seed: 1, step: 0, ...BIG, areas: { keys: 1 }, bounds: BOUNDS })
            .requireResult).toBe(null);
    });

    it('⛔ a REFUSED directive is reported BY NAME on the state, at both rungs', () => {
        for (const step of [0, 2]) {
            const st = generateStep({
                seed: 1, step, ...BIG, areas: { keys: 1 }, require: ['K1'], bounds: BOUNDS,
            });
            expect(st.requireResult.refused.reason)
                .toBe('no-key-level-admits-this-symbol-within-maxkeys');
            expect(st.requireResult.met).toEqual([]);
        }
    });

    it('the IDENTITY LINE names the spec and the directive, and stays SILENT at the default', () => {
        const st = generateStep({
            seed: 1, step: 0, ...BIG, areas: { keys: 1 }, require: ['K0'], bounds: BOUNDS,
        });
        const line = describeState(st);
        expect(line).toMatch(/areas: 1/);
        expect(line).toMatch(/requires: K0/);
        expect(line).toMatch(/require K0 MET — K0 STRONG/);
        expect(line).toMatch(/areas: \d+ area\(s\), 1 symbol\(s\) \[K0\]/);
        const plain = describeState(generateStep({ seed: 1, step: 0, ...ROOM }));
        expect(plain).not.toMatch(/areas:/);
        expect(plain).not.toMatch(/requires:/);
    });

    it('⛔ the identity line prints the module\'s OWN refusal, verbatim', () => {
        /** ⛓ 11x11 at two keys — the honest refusal the acceptance table found. */
        const st = generateStep({
            seed: 2, step: 0, width: 11, height: 11, skeleton: { kind: 'rooms' },
            areas: { keys: 2 }, bounds: BOUNDS,
        });
        expect(st.model.areas.ran).toBe(false);
        expect(describeState(st)).toContain(`⛔ the area graph REFUSED: `
            + `${st.model.areas.refused.reason}`);
    });

    it('the PAYLOAD carries both, and `agreementWithPayload` REPORTS a mismatch by name', () => {
        const st = generateStep({
            seed: 1, step: 2, ...BIG, areas: { keys: 1 }, require: ['K0'], bounds: BOUNDS,
        });
        const payload = labPayload(st);
        expect(payload.areas).toEqual({ keys: 1 });
        expect(payload.require).toEqual(['K0']);
        expect(agreementWithPayload(payload, st).agrees).toBe(true);
        // ⛓ a payload built with a DIFFERENT graph is a reported difference,
        // named — not a silent agreement and not a throw.
        const other = agreementWithPayload({ ...payload, areas: { keys: 2 } }, st);
        expect(other.agrees).toBe(false);
        expect(other.differences).toContain('areas');
        // ⛔ …and a payload naming a value THIS BUILD does not declare is
        // REPORTED rather than thrown at (§14.7's lesson, on the second spec).
        const retired = agreementWithPayload(
            { ...payload, areas: { keys: 1, params: { partition: 'grid' } } }, st);
        expect(retired.agrees).toBe(false);
        expect(retired.differences).toContain('areas');
        // ⛓ a payload written BEFORE this slice carries neither field and still
        // AGREES with a page at the defaults (the both-sides default).
        const old = labPayload(generateStep({ seed: 1, step: 2, ...BIG, bounds: BOUNDS }));
        delete old.areas;
        delete old.require;
        expect(agreementWithPayload(old, generateStep({
            seed: 1, step: 2, ...BIG, bounds: BOUNDS,
        })).agrees).toBe(true);
    });

    it('a LOADED payload reports the graph it names, and derives nothing', () => {
        const st = generateStep({
            seed: 1, step: 1, ...BIG, areas: { keys: 1 }, require: ['K0'], bounds: BOUNDS,
        });
        const back = loadPayload(labPayload(st));
        expect(back.areas).toEqual({ keys: 1 });
        expect(back.require).toEqual(['K0']);
        // ⛔ nothing is re-derived: the loaded model is built at the OPEN room
        // without areas, so there is no graph to draw and no proof to claim.
        expect(back.requireResult).toBe(null);
        expect(back.model.areas.ran).toBe(false);
    });

    it('the URL round trip is a FIXED POINT — asserted only after the literals above', () => {
        const search = 'source=generate&seed=1&biome=maze-v1&width=15&height=15&count=2'
            + '&tries=4&k=3&anchortries=1&skeleton=rooms&areas=1&require=K0&expansions=20000';
        const p = readLabParams(`?${search}`);
        const st = generateWithDirectives({ ...p, step: stepFromParams(p) });
        const written = writeLabParams(`?${search}`, {
            source: p.source, seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: st.step, roster: st.roster,
            directives: st.directives, skeleton: st.skeleton, areas: st.areas,
            require: st.require,
        });
        const again = readLabParams(`?${written}`);
        expect(again.areas).toEqual(p.areas);
        expect(again.require).toEqual(p.require);
        expect(JSON.stringify(serializeMazeLevel(
            generateWithDirectives({ ...again, step: stepFromParams(again) }).record,
        ))).toBe(JSON.stringify(serializeMazeLevel(st.record)));
    });

    it('⛔ REFUSES a malformed value BY NAME, naming the parameter', () => {
        expect(() => readLabParams('?areas=9')).toThrow(UrlParamsError);
        expect(() => readLabParams('?areas=9')).toThrow(/\?areas="9"/);
        expect(() => readLabParams('?require=key_red')).toThrow(/\?require="key_red"/);
        expect(() => readLabParams('?require=')).toThrow(/an EMPTY `require` list/);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ `?elements=` AND THE SOLVE REPLAY — PROCGEN ELEMENTS ARC 2, SLICE 4
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⛔ THE SUBJECT IS MEASURED, NOT PICKED. `guard;len=2;turns=1` on `rooms` at
 * 15x15 places on about 57% of seeds (§10.1's census) — seed 6 places AND
 * guards K0; seed 1 REFUSES at the same size, which is the honest majority
 * state. Both are asserted as such below before anything rests on them.
 */

const GUARD_SPEC = { name: 'guard', params: { len: 2, turns: 1 } };
const GUARD_ROOM = {
    width: 15, height: 15, skeleton: { kind: 'rooms' }, areas: { keys: 1 },
};
const guarded = (over = {}) => generateStep({
    seed: 6, step: 2, ...GUARD_ROOM, elements: GUARD_SPEC, ...over,
});

describe('mazeLab — the element spec reaches the MODEL', () => {
    it('⛔ THE NON-VACUITY GUARD: the subject really places and guards, and the '
        + 'refusal subject really refuses', () => {
        const st = guarded();
        expect(st.model.elements.ran).toBe(true);
        expect(st.model.elements.placed[0].guards).toBe('K0');
        const no = generateStep({ seed: 1, step: 0, ...GUARD_ROOM, elements: GUARD_SPEC });
        expect(no.model.elements.ran).toBe(false);
        expect(no.model.elements.refused.reason).toBe('the-entry-port-cannot-be-joined');
    });

    it('⛓⛓ a VALUE claim, not an echo — the LEVEL carries the gadget\'s entities, '
        + 'and at `none` it carries none of them', () => {
        const withGadget = serializeMazeLevel(guarded().record);
        expect(withGadget.blocks).toHaveLength(1);
        expect(withGadget.buttons).toEqual([expect.objectContaining({ id: 'button_A0' })]);
        expect(withGadget.buttonLib.button_A0.holds).toBe('sw_A0');
        expect(withGadget.obstacles.some((o) => o.id === 'door_A0')).toBe(true);
        expect(withGadget.items.some((i) => i.id === 'flag_K0')).toBe(true);
        const without = serializeMazeLevel(guarded({ elements: undefined }).record);
        expect(without.blocks).toBeUndefined();
        expect(without.buttons).toBeUndefined();
        expect(without.obstacles.some((o) => o.id === 'door_A0')).toBe(false);
        // ⛓ …and the key is a KEY again, not a flag: `flag_K0` is scoped to the
        // symbol a GADGET guards (§10.4), which is the whole delta.
        expect(without.items.some((i) => i.id === 'key_K0')).toBe(true);
    });

    it('reads ?elements= into the params and REFUSES a bad one BY NAME', () => {
        expect(readLabParams('').elements).toEqual({ name: 'none' });
        expect(readLabParams('?elements=guard%3Blen%3D2%3Bturns%3D1').elements)
            .toEqual(GUARD_SPEC);
        expect(() => readLabParams('?elements=hammer')).toThrow(UrlParamsError);
        expect(() => readLabParams('?elements=hammer')).toThrow(/\?elements="hammer"/);
    });

    /**
     * ⛓⛓⛓ **THE WHOLE-GRAMMAR ROUND TRIP, WITH THE LEVEL AS THE ANCHOR.** A
     * fixed point tests self-consistency only, so the row does not stop at
     * "the bar says the same thing" — it REGENERATES from the re-read bar and
     * compares the SERIALIZED LEVEL byte for byte, which is what a writer that
     * dropped `?elements=` would move.
     */
    it('writer → reader is an INVERSE, and the level it names is the same bytes', () => {
        const search = 'source=generate&seed=6&biome=maze-v1&width=15&height=15&count=2'
            + '&tries=8&k=3&anchortries=1&skeleton=rooms&areas=1'
            + '&elements=guard%3Blen%3D2%3Bturns%3D1&expansions=20000';
        const p = readLabParams(`?${search}`);
        const st = generateWithDirectives({ ...p, step: stepFromParams(p) });
        const written = writeLabParams(`?${search}`, {
            source: p.source, seed: st.seed, biome: st.biome, width: st.width, height: st.height,
            bounds: st.bounds, budget: st.budget, step: st.step, roster: st.roster,
            skeleton: st.skeleton, areas: st.areas, require: st.require, elements: st.elements,
        });
        const again = readLabParams(`?${written}`);
        expect(again.elements).toEqual(GUARD_SPEC);
        expect(JSON.stringify(serializeMazeLevel(
            generateWithDirectives({ ...again, step: stepFromParams(again) }).record,
        ))).toBe(JSON.stringify(serializeMazeLevel(st.record)));
        // ⛔ AND THE PARAMETER IS ABSENT AT THE DEFAULT — not `elements=none`.
        expect(new URLSearchParams(writeLabParams('', {
            seed: 1, biome: 'maze-v1', width: 11, height: 11, bounds: st.bounds,
            budget: st.budget, step: 0,
        })).get('elements')).toBe(null);
    });

    it('⛓ the IDENTITY LINE names the spec and what the binding DID, or its REFUSAL', () => {
        const st = guarded();
        expect(describeState(st)).toContain('elements: guard;len=2;turns=1');
        expect(describeState(st)).toMatch(/elements: reverse-pull-block\(len=2,turns=1\) at /);
        expect(describeState(st)).toContain('GUARDS K0');
        const no = generateStep({ seed: 1, step: 0, ...GUARD_ROOM, elements: GUARD_SPEC });
        expect(describeState(no)).toContain('⛔ the element REFUSED: '
            + 'the-entry-port-cannot-be-joined');
        // ⛔ AND NOT A WORD AT `none` — a clause on every level trains a reader
        // to skip it, which is the one time it matters.
        expect(describeState(guarded({ elements: undefined }))).not.toContain('elements:');
    });

    it('⛓ the PAYLOAD carries the spec and `agreementWithPayload` compares it', () => {
        const st = guarded();
        const payload = labPayload(st);
        expect(payload.elements).toEqual(GUARD_SPEC);
        expect(agreementWithPayload(payload, st).agrees).toBe(true);
        // ⛓ a payload written BEFORE elements existed carries none, and the
        // both-sides default makes it AGREE with a page at `none`.
        const plain = guarded({ elements: undefined });
        const old = { ...labPayload(plain) };
        delete old.elements;
        expect(agreementWithPayload(old, plain).agrees).toBe(true);
        // ⛔ …and a payload naming a DIFFERENT gadget is REPORTED by name.
        const wrong = { ...payload, elements: { name: 'guard', params: { len: 4 } } };
        expect(agreementWithPayload(wrong, st).differences).toContain('elements');
    });

    /**
     * ⛓⛓ **THE TWO SHAPES UNDER ONE KEY.** This page's payload carries the
     * SPEC; `generate-maze-level.mjs --json` carries `elementSummaryOf`'s block
     * (`{spec, ran, placed, refused}`). ⛔ `elementSpecOf` is the ONE reader
     * that knows both, so a CLI payload is read back rather than throwing on
     * its own report.
     */
    it('⛓⛓ a CLI-shaped `elements` block is read back through the ONE accessor', () => {
        const st = guarded();
        const cliShaped = {
            ...labPayload(st),
            elements: { spec: GUARD_SPEC, ran: true, placed: [], refused: null },
        };
        expect(agreementWithPayload(cliShaped, st).differences).not.toContain('elements');
        expect(loadPayload(cliShaped).elements).toEqual(GUARD_SPEC);
    });

    it('a LOADED level says which spec produced it and re-derives NOTHING', () => {
        const st = guarded();
        const back = loadPayload(labPayload(st));
        expect(back.elements).toEqual(GUARD_SPEC);
        expect(back.model.elements.ran).toBe(false);
        // ⛓ …but the level's own blocks and buttons DID come back, because
        // `deserializeMazeLevel` restores them: a loaded gadget is playable
        // even though the MODEL that built it is gone.
        expect(back.record.blocks.size).toBe(1);
        expect([...back.record.buttons.values()]).toEqual(['button_A0']);
        expect(back.certified).toBe(null);
    });
});

describe('mazeLab — planFrames, the SOLVE replay (⚖ design ruling 6 fn. 3)', () => {
    it('⛓⛓⛓ THE BLOCK MOVES — the frames are the engine\'s own `state.blocks`, '
        + 'and the plan visits more than one layout', () => {
        const st = guarded();
        const solved = solveState(st);
        expect(solved.verdict).toBe('SOLVED');
        const frames = planFrames(st, solved);
        expect(frames).toHaveLength(solved.plan.length + 1);
        expect(frames[0].player).toEqual({ x: st.record.entrance.x, y: st.record.entrance.y });
        const layouts = new Set(frames.map((f) => JSON.stringify(f.blocks)));
        expect(layouts.size).toBeGreaterThan(1);
        // ⛔ AND THE BLOCK ENDS ON ITS BUTTON — the mechanism, stated as the
        // mechanism (§9.4): the door is held because something is standing on
        // the button, not because a push happened somewhere.
        const btn = st.model.elements.placed[0].button;
        expect(frames[frames.length - 1].blocks).toContain(`${btn.x},${btn.y}`);
        expect(frames[0].blocks).not.toContain(`${btn.x},${btn.y}`);
    });

    it('⛓ every frame\'s inventory GROWS and never shrinks — a flag is a LATCH', () => {
        const st = guarded();
        const frames = planFrames(st, solveState(st));
        for (let i = 1; i < frames.length; i += 1) {
            for (const id of frames[i - 1].inventory) {
                expect(frames[i].inventory).toContain(id);
            }
        }
        expect(frames[frames.length - 1].inventory).toContain('flag_K0');
    });

    it('⛓ `blocks` is `null` on a world that has none — ⚖ ruling 5\'s ABSENCE, kept', () => {
        const st = generateStep({ seed: 3, step: 1, ...ROOM });
        const frames = planFrames(st, solveState(st));
        expect(frames[0].blocks).toBe(null);
    });

    it('⛔ and `null` for a plan there is none of', () => {
        const st = guarded();
        expect(planFrames(st, null)).toBe(null);
        expect(planFrames(st, { plan: [] })).toBe(null);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ SLICE S1 — ONE STEPPER, ONE BOOT (dedup M1 + M2)
 * ══════════════════════════════════════════════════════════════════════ */

describe('mazeLab — `startStateFor` is the boot the ORACLE certifies from (M1)', () => {
    /**
     * ⛔ THE DISCRIMINATOR IS A DOOR THE PLAYER ALREADY HAS THE KEY TO.
     * A `startStateFor` that dropped the starting items would still be a
     * plausible-looking boot on every level the v1 palette generates, because
     * that palette starts the player EMPTY-handed (`MAZE_PALETTE.items: null`)
     * — the two constructions would agree and the test would prove nothing.
     * With `key_red` in hand the oracle plans STRAIGHT THROUGH `door_red`, and
     * that plan is illegal from an empty start: `step` refuses at the door.
     * Measured at seed 1 / step 2 / 5x5 — plan `SESS`, door at (1,2).
     */
    const doorKey = () => generateStep({ seed: 1, step: 2, ...ROOM });

    it('⛔ carries the starting items, and the oracle\'s plan REPLAYS from it', () => {
        const st = doorKey();
        expect([...st.record.obstacles.values()]).toContain('door_red');
        const solved = mazeOracle({ model: st.model, items: ['key_red'] }).solve(st.record);
        expect(solved.verdict).toBe('SOLVED');
        let s = startStateFor(st.record, ['key_red']);
        expect([...s.inventory]).toEqual(['key_red']);
        for (const input of solved.plan) {
            const next = step(st.record, s, input);
            expect(next).not.toBe(null);
            s = next;
        }
        expect(s.player_pos).toEqual(st.model.goalPos);
    });

    it('⛔⛔ …and the SAME plan is ILLEGAL from a boot that dropped them — which is '
        + 'what makes the row above a claim and not a tautology', () => {
        const st = doorKey();
        const solved = mazeOracle({ model: st.model, items: ['key_red'] }).solve(st.record);
        let s = startStateFor(st.record, null);
        let refusedAt = null;
        for (const [i, input] of solved.plan.entries()) {
            const next = step(st.record, s, input);
            if (!next) { refusedAt = i; break; }
            s = next;
        }
        expect(refusedAt).not.toBe(null);
    });

    it('⛓ `null` items and no items are the same empty boot', () => {
        const st = doorKey();
        expect([...startStateFor(st.record).inventory]).toEqual([]);
        expect([...startStateFor(st.record, null).inventory]).toEqual([]);
    });
});

describe('mazeLab — `framesForActions`, the ONE stepper (M1 + M2)', () => {
    const walked = () => generateStep({ seed: 3, step: 3, ...ROOM });

    it('⛔⛔ AGREES WITH THE HAND LOOP IT REPLACED, frame for frame — the walk did '
        + 'not move when the stepper did', () => {
        for (const st of [walked(), guarded()]) {
            const solved = solveState(st);
            const frames = planFrames(st, solved);
            /**
             * ⛓ THE OLD LOOP, SPELLED OUT HERE ON PURPOSE: `createState` +
             * palette items + `step` per plan letter, which is exactly what
             * `planFrames` and `planCells` each carried before S1. The three
             * fields it produced are pinned; `turn` and `input` are what S1
             * ADDED, and the row below names them.
             */
            let s = startStateFor(st.record, st.palette?.items ?? null);
            const hand = [s].concat(solved.plan.map((input) => {
                s = step(st.record, s, input);
                return s;
            })).map((t) => ({
                player: { x: t.player_pos.x, y: t.player_pos.y },
                blocks: t.blocks === undefined ? null : [...t.blocks],
                inventory: [...t.inventory].sort(),
            }));
            expect(frames.map((f) => ({
                player: f.player, blocks: f.blocks, inventory: f.inventory,
            }))).toEqual(hand);
        }
    });

    it('⛓ a frame carries FIVE fields — the three it always had, plus the ENGINE\'s '
        + '`turn` and the ENTRY that produced it; frame 0\'s input is `null`', () => {
        const st = walked();
        const frames = planFrames(st, solveState(st));
        expect(Object.keys(frames[0]).sort())
            .toEqual(['blocks', 'input', 'inventory', 'player', 'turn']);
        expect(frames[0].input).toBe(null);
        expect(frames[0].turn).toBe(0);
        expect(frames[1].input).toMatchObject({ actionType: 'move', substrate: 'maze' });
        // ⛓ every move costs exactly one engine turn, so on a plan of moves the
        //   two numbers agree — and `turn` is the one that keeps agreeing when
        //   a hand walk (S2b) puts a `locationCheck` in the middle.
        frames.forEach((f, i) => expect(f.turn).toBe(i));
    });

    it('⛓⛓ `planFrames` IS `framesForActions` over one `moveEntry` per plan letter — '
        + 'the letters ARE the directions', () => {
        const st = walked();
        const solved = solveState(st);
        expect(framesForActions(st, solved.plan.map((d) => moveEntry(d))))
            .toEqual(planFrames(st, solved));
    });

    it('⛓⛓ `planCells` is a PROJECTION of the frames, not a second replay (M2)', () => {
        const st = walked();
        const solved = solveState(st);
        expect(planCells(st, solved)).toEqual(planFrames(st, solved).map((f) => f.player));
    });

    it('⛔ a WAIT passes a turn and moves nobody — the ENGINE\'s answer (S2a), not '
        + 'a page-side one', () => {
        const st = walked();
        const frames = framesForActions(st, [moveEntry('S'), waitEntry(), moveEntry('S')]);
        expect(frames).toHaveLength(4);
        expect(frames[2].player).toEqual(frames[1].player);
        expect(frames[2].turn).toBe(frames[1].turn + 1);
        expect(frames[3].player).not.toEqual(frames[2].player);
    });

    it('⛓ a `locationCheck` costs a FRAME and no engine TURN — which is why `turn` '
        + 'is on the frame and the index is not enough', () => {
        const st = walked();
        const frames = framesForActions(st, [moveEntry('S'), locationCheckEntry('loc_1')]);
        expect(frames).toHaveLength(3);
        expect(frames[2].player).toEqual(frames[1].player);
        expect(frames[2].turn).toBe(frames[1].turn);
        expect(frames[2].input.actionType).toBe('locationCheck');
    });

    it('⛓⛓ `loops` is EXPANDED — a folded recording and the live queue it was '
        + 'folded from give the same frames', () => {
        const st = walked();
        const folded = framesForActions(st, [moveEntry('S', 2)]);
        const flat = framesForActions(st, [moveEntry('S'), moveEntry('S')]);
        expect(folded).toEqual(flat);
        expect(folded).toHaveLength(3);
    });

    it('⛔⛔ A REFUSAL IS `null` — an oracle plan that does not replay is a SEAM '
        + 'DEFECT and an animation is not where one is discovered', () => {
        const st = walked();
        // ⛓ NORTH out of the entrance at (0,0) — off the grid, refused by `step`.
        expect(framesForActions(st, [moveEntry('N')])).toBe(null);
        expect(framesForActions(st, [moveEntry('S'), moveEntry('N'), moveEntry('N')])).toBe(null);
    });

    it('⛔⛔ …UNLESS THE ENTRY SAYS IT WAS REFUSED WHEN IT WAS RECORDED (plan §28, '
        + 'R2) — then the frame REPEATS the previous engine state', () => {
        const st = walked();
        // ⛓ WEST from (0,1) is off the grid; NORTH would walk BACK to the
        //   entrance, which is legal and would test nothing.
        const refused = { ...moveEntry('W'), params: { refused: true } };
        const frames = framesForActions(st, [moveEntry('S'), refused, moveEntry('S')]);
        expect(frames).toHaveLength(4);
        expect(frames[2].player).toEqual(frames[1].player);
        expect(frames[2].blocks).toEqual(frames[1].blocks);
        expect(frames[2].inventory).toEqual(frames[1].inventory);
        // ⚠ `turn` REPEATS TOO: `step` returned nothing, so the engine's counter
        //   did not advance. The turn a refusal costs is the PANEL's (hazards
        //   tick either way) and is not this state's to spend.
        expect(frames[2].turn).toBe(frames[1].turn);
        expect(frames[2].input.params.refused).toBe(true);
        expect(frames[3].player).not.toEqual(frames[2].player);
    });

    it('⛓ `null` for nothing to replay, and for a state with no world', () => {
        const st = walked();
        expect(framesForActions(st, [])).toBe(null);
        expect(framesForActions(st, null)).toBe(null);
        expect(framesForActions(st, [moveEntry('S', 0)])).toBe(null);
        expect(framesForActions({}, [moveEntry('S')])).toBe(null);
    });

    it('⛓ `frameOf` freezes what it publishes — a caller cannot edit the frame the '
        + 'picture was drawn from', () => {
        const st = walked();
        const f = frameOf(startStateFor(st.record, ['key_red']), moveEntry('S'));
        expect(Object.isFrozen(f)).toBe(true);
        expect(Object.isFrozen(f.player)).toBe(true);
        expect(f.inventory).toEqual(['key_red']);
        expect(f.input.actionId).toBe('S');
        expect(frameOf(startStateFor(st.record)).input).toBe(null);
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ EDITOR v3 SLICE A2 — THE SESSION, THE BASE TAG, AND WHAT `LOAD` IS
 * ══════════════════════════════════════════════════════════════════════ */

describe('mazeLab — the edit SESSION (editor v3 slice A2)', () => {
    const edited = () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.WALL);
        const c = st.model.allCells(st.record).find((p) => st.model.isFree(st.record, p.tx, p.ty));
        return applyEdit(st, e, c.tx, c.ty).state;
    };

    /**
     * ⛓⛓⛓ **THE TRI-STATE HAS ONE HOME AND ONE `false` SITE.** ⛓ MUTANT: have
     * `certifyInto` write `state.certified` instead of the session's — the
     * projection then overwrites it with the session's stale `null` and this
     * row goes RED on the `false`.
     */
    it('certifyInto writes the ORACLE\'s answer into the SESSION, and `false` lives there', () => {
        // ⛓ SEAL the entrance so the oracle has something to REFUSE.
        let st = step0(1);
        const e = new MazeRoomEditor({ itemLib: {}, obstacleLib: {} });
        e.selectType(PALETTE_TYPES.WALL);
        for (const [x, y] of [[1, 0], [0, 1]]) st = applyEdit(st, e, x, y).state;
        const session = openEditSession(st);
        expect(session.certified).toBe(null);
        const answered = certifyInto(st, session);
        expect(session.certified).toBe(false);
        expect(answered.certified).toBe(false);
        expect(answered.lastSolve.verdict).toBe('REFUSED');
        // …and a SOLVED answer puts `true` back, through the same one bridge.
        const ok = generateStep({ seed: 3, step: 2, ...ROOM });
        const okSession = openEditSession(ok);
        expect(certifyInto(ok, okSession).certified).toBe(true);
        expect(okSession.certified).toBe(true);
    });

    /** ⛓ MUTANT: have an applied op leave `certified` alone — an edited level
     *  then still claims the oracle said yes about a level it never saw. */
    it('an edit through the session puts the tri-state back to `null`', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        expect(st.certified).toBe(true);
        const session = openEditSession(st);
        expect(session.certified).toBe(true);
        const c = st.model.allCells(st.record).find((p) => st.model.isFree(st.record, p.tx, p.ty));
        expect(session.apply({ op: 'setTile', x: c.tx, y: c.ty, tile: 'wall' }))
            .toMatchObject({ ok: true, applied: true });
        expect(session.certified).toBe(null);
        const out = projectSession(st, session);
        expect(out.certified).toBe(null);
        expect(out.certification).toBe(null);
    });

    /**
     * ⛓⛓ **A GROUP IS ONE EDIT, ONE UNDO AND ONE LINE.** ⛓ MUTANT: have the
     * page apply a stroke's members one at a time — `edits` reads 3, the
     * identity line says `3 manual edit(s)` with no parenthesis, and ONE undo
     * leaves two cells painted. ⛔ The row asserts all three, because the
     * RECORD alone cannot tell the two builds apart (⚠ trap 586).
     */
    it('a `group` is ONE entry, ONE undo, and the identity line names its size', () => {
        const st = generateStep({ seed: 3, step: 2, ...ROOM });
        const free = st.model.allCells(st.record)
            .filter((p) => st.model.isFree(st.record, p.tx, p.ty)).slice(0, 3);
        const session = openEditSession(st);
        const res = session.apply({
            op: 'group',
            label: 'stroke of 3 cell(s)',
            ops: free.map((p) => ({ op: 'setTile', x: p.tx, y: p.ty, tile: 'wall' })),
        });
        expect(res).toMatchObject({ ok: true, applied: true });
        const out = projectSession(st, session);
        expect(out.edits).toHaveLength(1);
        expect(out.edits[0].op.op).toBe('group');
        expect(describeState(out)).toMatch(/1 manual edit\(s\) \(1 group of 3\)/);
        for (const p of free) expect(getTile(out.record, p.tx, p.ty)).toBe(TILE_WALL);
        const back = undoEdit(out);
        expect(back.edits).toHaveLength(0);
        for (const p of free) expect(getTile(back.record, p.tx, p.ty)).toBe(TILE_FLOOR);
    });

    /**
     * ⛓⛓ **THE PAYLOAD CARRIES THE IDENTITY TAG.** ⛓ MUTANT: drop `base` from
     * `labPayload` — an edited payload then says what was done but not what it
     * was done TO, and a reader has to diff two levels to find out.
     */
    it('labPayload carries `base`, and it is NOT compared as a difference', () => {
        const st = edited();
        const pay = labPayload(st);
        expect(pay.base).toMatchObject({
            kind: 'maze-lab', seed: 3, step: 2, width: 5, height: 5,
        });
        expect(editBaseTag(st)).toEqual(pay.base);
        // ⛔ a payload whose tag says something else still AGREES: every field
        //   in the tag is compared ONE BY ONE elsewhere, and comparing the tag
        //   too would report one divergence twice.
        const relabelled = { ...pay, base: { ...pay.base, kind: 'something-else' } };
        expect(agreementWithPayload(relabelled, st).differences).not.toContain('base');
    });

    /**
     * ⛓⛓⛓ **A LOADED LEVEL HAS NO EDIT LIST, AND SAYS THE URL IS NOT A
     * REPRODUCTION ANYWAY.**
     *
     * ⛓ MUTANT: have `loadPayload` keep `payload.edits` — its `baseRecord` is
     * the payload's ALREADY-EDITED level, so the first UNDO folds the list onto
     * a world that already has it and the wall appears twice over. The row
     * asserts the LEVEL is unchanged by an undo, which is what sees it.
     */
    it('a LOADED level carries no edits, is its own base, and still warns about the URL', () => {
        const st = edited();
        const back = loadPayload(labPayload(st));
        expect(back.edits).toEqual([]);
        expect(back.baseRecord).toBe(back.record);
        expect(back.loaded).toBe(true);
        expect(serializeMazeLevel(back.record)).toEqual(serializeMazeLevel(st.record));
        // ⛔ an UNDO on a loaded level changes NOTHING — there is nothing to
        //   fold back to, and a build that folded the payload's list would
        //   produce a different level here.
        expect(undoEdit(back)).toBe(back);
        expect(describeState(back)).toMatch(/LOADED from a payload/);
        expect(describeState(back))
            .toMatch(/the URL is NOT a reproduction of this construction/);
    });

    /** ⛓ MUTANT: have `openEditSession` open on `state.record` — a state that
     *  already carries edits then folds them onto a world that has them. */
    it('openEditSession replays a state\'s own edits and lands on its own world', () => {
        const st = edited();
        const session = openEditSession(st);
        expect(session.ops()).toHaveLength(1);
        expect(serializeMazeLevel(session.record()))
            .toEqual(serializeMazeLevel(st.record));
        expect(session.undo()).toBe(true);
        expect(serializeMazeLevel(session.record()))
            .toEqual(serializeMazeLevel(generateStep({ seed: 3, step: 2, ...ROOM }).record));
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * EDITOR INTEGRATION W3 — `?room=`
 * ══════════════════════════════════════════════════════════════════════ */

describe('mazeLab — `?room=`, the SET arm\'s room selector', () => {
    it('⛓ absent is `null`, and `null` is NOT `0`', () => {
        expect(readLabParams('?source=set').room).toBe(null);
        expect(readLabParams('?source=set&library=x.json').room).toBe(null);
        expect(readLabParams('?source=set&room=0').room).toBe(0);
    });

    it('reads a non-negative integer INDEX', () => {
        for (const n of [0, 1, 7, 42]) {
            expect(readLabParams(`?source=set&room=${n}`).room).toBe(n);
        }
    });

    it('⛔ REFUSES anything that is not one, by name — a typo that silently opened a '
        + 'different room would edit one room under a link naming another', () => {
        // ⛓ `UrlParamsError`, not `MazeLabError`: the PARSE is shared with
        //   watch.html (`urlParams.readRoomParam`), because two copies of "is
        //   this a room index" would be two answers.
        for (const bad of ['x', '-1', '1.5', '', ' ', '1e2', '0x2']) {
            expect(() => readLabParams(`?source=set&room=${encodeURIComponent(bad)}`))
                .toThrow(UrlParamsError);
        }
        expect(() => readLabParams('?source=set&room=x')).toThrow(/room INDEX/);
    });

    it('⛓ `readRoomParam` takes the RAW value, so the reader keeps its ONE `q.get`', () => {
        expect(readRoomParam(null)).toBe(null);
        expect(readRoomParam(undefined)).toBe(null);
        expect(readRoomParam('3')).toBe(3);
        expect(readRoomParam(' 3 ')).toBe(3);
    });

    it('⛓⛓ the WRITER copies it forward — it is not a parameter this page OWNS, and '
        + '`?library=`\'s own rule applies', () => {
        const out = writeLabParams('?source=set&room=2&library=packs%2Fdemo.json', {
            source: SOURCES.SET,
            seed: 1,
            biome: DEFAULT_MAZE_BIOME,
            width: 11,
            height: 11,
            bounds: readLabParams('').bounds,
            budget: readLabParams('').budget,
            step: 0,
        });
        expect(new URLSearchParams(out).get('room')).toBe('2');
        expect(readLabParams(`?${out}`).room).toBe(2);
    });

    it('⛔ a duplicate `?room=` is refused by the query-shape check, like every other '
        + 'parameter', () => {
        expect(() => readLabParams('?source=set&room=1&room=2')).toThrow();
    });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ DEDUP M4 — THE IDENTITY FIELD LIST, AND THE ROWS THAT MAKE THE
 * RECORDED DEFECT UNREPEATABLE
 * ══════════════════════════════════════════════════════════════════════
 *
 * The defect: the list was restated FIVE times, and when `elements` was added
 * it reached four of them and missed `mazeLabView.writeUrl` — the bar named no
 * element, *"a link to a level it does not describe"*. Every row below is
 * DERIVED over `Object.keys(identityFields(state))` rather than typed, so a
 * field added to the projection is a field these rows immediately ask about.
 * ⛔ A COUNT would not do it: four of five copies having a field is a count of
 * four either way.
 */
describe('mazeLab — ONE identity field list, and every reader is a projection', () => {
    const IDENTITY_FIXTURES = () => [
        ['a plain ladder state', generateStep({ seed: 3, step: 2, ...ROOM })],
        ['a DIRECTED state', applyDirective(generateStep({ seed: 6, step: 0, ...ROOM }), {
            template: 'wall-segment', params: { ori: 'v', len: 2 }, anchor: null, bound: 4,
        }, 0)],
        ['a state naming every spec', guarded()],
        ['a LOADED state', loadPayload(labPayload(guarded()))],
    ];

    it('⛔ the PAYLOAD carries every identity field — at the top level, or on `base` for '
        + 'exactly the two that cannot be believed there', () => {
        for (const [what, st] of IDENTITY_FIXTURES()) {
            const fields = Object.keys(identityFields(st));
            const pay = labPayload(st);
            const top = Object.keys(pay);
            const base = Object.keys(pay.base);
            expect(fields.filter((k) => !top.includes(k) && !base.includes(k)), what).toEqual([]);
            /**
             * ⛔ …and the two on `base` ALONE are named. `loadPayload` puts a
             * loaded level at step 0 and marks it `loaded: true`, so a
             * top-level `step` would be a number no reader may believe — the
             * absence is a decision, and this row is where it is stated.
             */
            expect(fields.filter((k) => !top.includes(k)), what).toEqual(['step', 'loaded']);
        }
    });

    it('⛔ the READOUT block carries every identity field and nothing else', () => {
        for (const [what, st] of IDENTITY_FIXTURES()) {
            expect(Object.keys(labReadoutIdentity(st)).sort(), what)
                .toEqual(Object.keys(identityFields(st)).sort());
        }
    });

    it('⛔ the BAR omits EXACTLY `directives` and `loaded`, and adds nothing', () => {
        for (const [what, st] of IDENTITY_FIXTURES()) {
            const fields = Object.keys(identityFields(st));
            const bar = Object.keys(labUrlFields(st));
            expect(fields.filter((k) => !bar.includes(k)), what).toEqual(['directives', 'loaded']);
            expect(bar.filter((k) => !fields.includes(k)), what).toEqual([]);
        }
    });

    it('⛓⛓ …and `elements` — the field that DID drift — moves the bar it is written on', () => {
        const url = (st) => writeLabParams('', { source: SOURCES.GENERATE, ...labUrlFields(st) });
        const withGadget = guarded();
        const without = guarded({ elements: undefined });
        expect(url(withGadget)).toMatch(/elements=/);
        expect(url(without)).not.toMatch(/elements=/);
        expect(url(withGadget)).not.toBe(url(without));
        // ⛓ …and the bar READS BACK as the level it describes, which is the
        //   claim the missing line broke.
        expect(readLabParams(`?${url(withGadget)}`).elements)
            .toEqual(identityFields(withGadget).elements);
    });

    it('⛔ the BASE TAG omits `bounds`, `budget` and `roster` — NAMED RESIDUE, not drift', () => {
        /**
         * ⚠ `roster` is the one that bites: two runs of one seed and step under
         * different rosters draw from different palettes and make different
         * levels, and this tag calls them the same base. Adding a field would
         * move every committed payload's `base` block, which is the byte gate
         * D1 is written under — so the omission is ASSERTED rather than fixed
         * silently, and a slice that fixes it will red this row on purpose.
         */
        for (const [what, st] of IDENTITY_FIXTURES()) {
            const tag = editBaseTag(st);
            expect(Object.keys(identityFields(st)).filter((k) => !(k in tag)), what)
                .toEqual(['bounds', 'budget', 'roster']);
        }
    });

    it('⛓ every reader agrees on the VALUE, not only on the key — the five copies did not',
        () => {
            /**
             * ⛔ The readout used to say `state.skeleton ?? null` where the
             * payload said `?? DEFAULT_SKELETON`: two spellings of one field,
             * which is how a drift starts. One projection, one default arm.
             */
            for (const [what, st] of IDENTITY_FIXTURES()) {
                const id = identityFields(st);
                const pay = labPayload(st);
                for (const k of ['skeleton', 'areas', 'elements', 'require', 'roster']) {
                    expect(pay[k], `${what} — payload.${k}`).toEqual(id[k]);
                    expect(labReadoutIdentity(st)[k], `${what} — readout.${k}`).toEqual(id[k]);
                    expect(labUrlFields(st)[k], `${what} — bar.${k}`).toEqual(id[k]);
                }
            }
        });
});

/* ══════════════════════════════════════════════════════════════════════
 * ⛓⛓⛓ `?wallmaze=` — THE PANEL'S WALL GENERATOR ON THE LAB (maze panel redesign S2)
 * ══════════════════════════════════════════════════════════════════════
 *
 * ⛔ The ANSWER beside every round trip is `mazeRoomEngine.generateMaze` called DIRECTLY with the panel's argument
 * shape (`mazeRoomUI._runGeneration`'s), then `serializeMazeWorld` — never the panel's DOM and never the lab's own
 * function, so a lab path that drifted from the panel's call goes red here.
 */
describe('mazeLab — ?wallmaze=, the panel\'s wall generator', () => {
    const SIZE = { width: 16, height: 12 };
    /** The panel's own call: `generateMaze` → `serializeMazeWorld`, nothing of the lab's. */
    const panelRoom = (biome, seed, params = {}) => {
        const { world, stats } = generateMaze({ ...SIZE, seed, biome: { id: biome }, params });
        return { room: serializeMazeWorld(world), stats };
    };
    /** The lab, from the URL, the way the page boots it. */
    const fromUrl = (search) => {
        const p = readLabParams(search);
        return generateWallMaze({
            biome: p.wallMaze.biome, seed: p.seed, width: p.width, height: p.height, params: p.wallMaze.params,
        });
    };

    it.each(Object.keys(BIOMES))('%s: a ?wallmaze= link opened twice is byte-equal, and it IS the panel\'s room',
        (biome) => {
            const search = `?wallmaze=${biome}&seed=3&width=${SIZE.width}&height=${SIZE.height}`;
            const a = JSON.stringify(labPayload(fromUrl(search)));
            const b = JSON.stringify(labPayload(fromUrl(search)));
            expect(a).toBe(b);
            const { room } = panelRoom(biome, 3);
            const level = JSON.parse(a).level;
            // the lab's level codec over the panel's room …
            expect(level).toEqual(serializeMazeLevel(deserializeMazeLevel(room)));
            // … and, independently of that codec, the panel's own fields.
            expect(level.tiles).toEqual(room.tiles);
            expect(level.entrance).toEqual(room.entrance);
            expect(level.exits.map(({ x, y }) => ({ x, y }))).toEqual(room.exits.map(({ x, y }) => ({ x, y })));
            expect(level.obstacles).toEqual(room.obstacles.map(({ x, y, id }) => ({ x, y, id })));
            expect(level.items.map(({ x, y, id }) => ({ x, y, id })))
                .toEqual(room.items.map(({ x, y, id }) => ({ x, y, id })));
            expect(JSON.parse(a).wall_maze).toMatchObject({ biome, seed: 3, ...SIZE, params: {} });
        });

    it('opens in EDIT when the bar names no arm, keeps a named arm, and is null without the key', () => {
        expect(readLabParams('?wallmaze=rooms').source).toBe(SOURCES.EDIT);
        expect(readLabParams('?wallmaze=rooms&source=solve').source).toBe(SOURCES.SOLVE);
        const plain = readLabParams('?seed=3');
        expect(plain.wallMaze).toBeNull();
        expect(plain.source).toBe(SOURCES.GENERATE);
        expect(DEFAULT_WALL_MAZE_BIOME).toBe(DEFAULT_BIOME_ID);
    });

    it('refuses an unknown biome BY NAME, listing the table as it stands', () => {
        let msg = '';
        try { readLabParams('?wallmaze=spiral'); } catch (e) { msg = e.message; }
        expect(msg).toContain('"spiral" is not a wall biome');
        expect(msg).toContain(`[${Object.keys(BIOMES).join(', ')}]`);
        expect(() => readLabParams('?wallmaze=spiral')).toThrow(MazeLabError);
    });

    it('refuses an unknown knob, a repeated one and an out-of-range value, each by name', () => {
        expect(() => parseWallMaze('classic;speed=3'))
            .toThrow(`[${WALL_MAZE_KNOBS.map((k) => k.key).join(', ')}]`);
        const [k] = WALL_MAZE_KNOBS;
        expect(() => parseWallMaze(`classic;${k.key}=5;${k.key}=6`)).toThrow(/twice/);
        expect(() => parseWallMaze(`classic;${k.key}=${k.max + 1}`)).toThrow(/integer in/);
        expect(() => parseWallMaze(`classic;${k.key}=x`)).toThrow(/integer in/);
    });

    it('refuses beside ?gen= and ?preset= — a link that names two rooms', () => {
        expect(() => readLabParams('?wallmaze=classic&gen=x.json')).toThrow(/\?wallmaze= and \?gen=/);
        expect(() => readLabParams('?wallmaze=classic&preset=p&region=r')).toThrow(/\?wallmaze= and \?preset=/);
    });

    /** ⛓ The knob pin: a measured seed and size, on the biome that reads the knobs (`classic` = `random_walls`). */
    const KNOB_CASE = { biome: 'classic', seed: 1, ...SIZE };
    it.each(WALL_MAZE_KNOBS.map((k) => [k.key, k]))('knob %s is read by generateMaze, and the URL carries it',
        (key, knob) => {
            const { biome, seed } = KNOB_CASE;
            const dflt = panelRoom(biome, seed);
            const set = panelRoom(biome, seed, { [key]: knob.min });
            // the generator reads it (the declared list is not a list of dead keys) …
            expect(set.stats.iterations).not.toBe(dflt.stats.iterations);
            expect(set.room.tiles).not.toEqual(dflt.room.tiles);
            // … and the lab reaches it from the bar, through the writer and back.
            const st = generateWallMaze({ ...KNOB_CASE, params: { [key]: knob.min } });
            const bar = writeLabParams('', { ...labUrlFields(st), wallMaze: wallMazeOfState(st) });
            expect(new URLSearchParams(bar).get('wallmaze')).toBe(`${biome};${key}=${knob.min}`);
            const again = fromUrl(`?${bar}`);
            expect(JSON.stringify(labPayload(again))).toBe(JSON.stringify(labPayload(st)));
            expect(labPayload(again).level.tiles).toEqual(set.room.tiles);
            expect(again.wallMaze.stats).toEqual(set.stats);
        });

    it('the stats line is the GENERATOR\'s, in the panel\'s words, and the identity line carries it', () => {
        const st = generateWallMaze({ biome: 'classic', seed: 3, ...SIZE });
        const { stats } = panelRoom('classic', 3);
        expect(st.wallMaze.stats).toEqual(stats);
        const line = wallMazeStatsLine(st.wallMaze.stats);
        expect(line).toBe(wallMazeStatsLine(stats));
        expect(line).toContain(`iter ${stats.iterations}`);
        expect(line).toContain(`accepted ${stats.accepted}`);
        expect(line).toContain(`path ${stats.shortestPath}`);
        expect(line.startsWith(`biome ${stats.biome}`)).toBe(true);
        const id = describeState(st);
        expect(id).toContain(`WALL MAZE ${formatWallMaze(st.wallMaze)}`);
        expect(id).toContain(line);
        expect(id).not.toMatch(/NOT a reproduction/);
    });

    it('a downloaded wall-maze payload LOADs back equal; an EDITED one loads without the recipe', () => {
        const st = generateWallMaze({ biome: 'rooms', seed: 5, ...SIZE });
        const saved = JSON.parse(JSON.stringify(labPayload(st)));
        const back = loadPayload(saved);
        expect(JSON.stringify(labPayload(back))).toBe(JSON.stringify(saved));
        expect(wallMazeOfState(back)).not.toBeNull();
        const edited = { ...saved, edits: [{ n: 1, op: { type: 'setTile' }, description: 'x' }] };
        expect(wallMazeOfState(loadPayload(edited))).toBeNull();
        expect(labPayload(loadPayload(edited)).wall_maze).toBeUndefined();
    });

    it('is UNCERTIFIED until SOLVE, and the panel\'s room SOLVES', () => {
        const st = generateWallMaze({ biome: 'winding', seed: 2, ...SIZE });
        expect(st.certified).toBeNull();
        expect(solveState(st).verdict).toBe('SOLVED');
    });

    it('a ladder state carries no recipe: no wall_maze in the payload, no wallmaze in the bar', () => {
        const st = generateStep({ seed: 3, step: 2, width: 11, height: 11 });
        expect(wallMazeOfState(st)).toBeNull();
        expect('wall_maze' in labPayload(st)).toBe(false);
        const bar = writeLabParams('?wallmaze=classic&seed=3', { ...labUrlFields(st) });
        expect(new URLSearchParams(bar).has('wallmaze')).toBe(false);
        expect(writeLabParams('?seed=3', { ...labUrlFields(st) })).not.toContain('wallmaze');
    });
});
