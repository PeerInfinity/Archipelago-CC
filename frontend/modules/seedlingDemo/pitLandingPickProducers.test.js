/**
 * seedlingDemo/pitLandingPickProducers.test — ⛓⛓ SEEDLING HAMMER-PHASE PIT PIN: the PAGE producer of the source
 * guard's `pitSiblings` (slice `seedling-hammer-pit-pin`; report `CC/docs/cloud-reports/seedling-hammer-pit-pin.md`).
 *
 * The page's MAIN thread: `realRoomPlaybackMap` (the playback map) → `resolveSeedlingAtlasGoal` (the exit resolve) →
 * `jsRuntimeSolver.solverGoalFor` (the mapper). ON the reach-pit goal carries the AP exit's same-source, same-target
 * pit tiles; OFF no object along the way gains a field. Witness: every pit exit of each committed rules file whose
 * sidecars carry one (found by data; the survey producer is pinned by its census rows, not here).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { realRoomPlaybackMap, resolveSeedlingAtlasGoal } from '../flashPanel/seedlingPlaybackController.js';
import { RANDOMIZER_ARMS } from '../flashPanel/seedlingRandomizerEligibility.js';
import { solverGoalFor } from './jsRuntimeSolver.js';
import { pitExitRows, pitSiblingsFromRules, pitSiblingTiles, withPitLandingPick } from './pitLandingPick.js';
import { bareExitGoal, legRulesPath } from '../../../scripts/procgen/seedling-divergence-bare.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PRESETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../presets');
const LOADED = { eligibility: { eligible: true }, arm: RANDOMIZER_ARMS.ATLAS, entries: [], refused: [] };

/** The committed rules files with a pit exit whose sidecar is a per-region `exit_tiles` row (the page's resolve shape). */
function pitWorlds() {
    const out = [];
    for (const preset of fs.readdirSync(PRESETS).sort()) {
        const pdir = path.join(PRESETS, preset);
        if (!fs.statSync(pdir).isDirectory()) continue;
        for (const seed of fs.readdirSync(pdir).sort()) {
            const sdir = path.join(pdir, seed);
            if (!fs.statSync(sdir).isDirectory()) continue;
            for (const f of fs.readdirSync(sdir).filter((n) => n.endsWith('_rules.json'))) {
                const text = fs.readFileSync(path.join(sdir, f), 'utf8');
                if (!text.includes('"exit_id":"out_pit_') && !text.includes('"exit_id": "out_pit_')) continue;
                out.push({ file: `${preset}/${seed}/${f}`, rules: JSON.parse(text) });
            }
        }
    }
    return out;
}

const WORLDS = pitWorlds();

describe('hammer-phase PIT PIN — the page producer of pitSiblings', () => {
    it('finds a committed world to witness (not vacuous)', () => expect(WORLDS.length).toBeGreaterThan(0));

    it.each(WORLDS.map((w) => [w.file, w]))('%s: ON every pit exit maps to a reach-pit with its own source\'s tiles; OFF none',
        (_f, w) => {
            const rows = pitExitRows(w.rules, '1');
            const off = withPitLandingPick(false, () => realRoomPlaybackMap(LOADED, w.rules));
            const on = withPitLandingPick(true, () => realRoomPlaybackMap(LOADED, w.rules));
            expect('pitExits' in off).toBe(false);
            expect(on.pitExits).toEqual(rows);
            for (const r of rows) {
                const tile = r.tiles[0];
                const resolved = { pit: { tx: tile[0], ty: tile[1] } };
                const gOff = resolveSeedlingAtlasGoal({ kind: 'exit', name: r.name }, off).goal;
                const gOn = resolveSeedlingAtlasGoal({ kind: 'exit', name: r.name }, on).goal;
                expect(gOff).toEqual({ kind: 'exit', level: r.level, tiles: r.tiles, name: r.name });
                expect(gOn).toEqual({ ...gOff, pitSiblings: pitSiblingTiles(rows, r.name) });
                expect(solverGoalFor(gOff, { run: null, resolved }).goal).toEqual({ kind: 'reach-pit',
                    pit: { tx: tile[0], ty: tile[1], x: tile[0] * 16, y: tile[1] * 16 } });
                const mapped = solverGoalFor(gOn, { run: null, resolved }).goal;
                expect(mapped.pitSiblings).toEqual(gOn.pitSiblings);
                // the goal's own tile is in its set, and every tile there leaves from the goal exit's source region
                expect(mapped.pitSiblings).toContainEqual(tile);
                const owners = new Set(mapped.pitSiblings.map(([tx, ty]) => rows.find((q) => q.level === r.level
                    && q.tiles.some(([x, y]) => x === tx && y === ty)).source));
                expect([...owners]).toEqual([r.source]);
            }
        });
});

/**
 * ⛓ slice `seedling-hammer-bare-pit`: the NODE BARE PASS (`seedling-divergence-bare.mjs`) is a third producer. Its exit
 * goal carries, ON, the SAME `pitSiblings` the survey's reach-pit push writes (one helper, `pitSiblingsFromRules`) and
 * the page producer resolves; OFF it is the four-field goal and no rules are read.
 */
describe('hammer-phase PIT PIN — the bare pass\'s pitSiblings equal the survey\'s and the page\'s', () => {
    it.each(WORLDS.map((w) => [w.file, w]))('%s: ON same tiles as the survey and the page for every pit exit; OFF no field, no read',
        (_f, w) => {
            const rows = pitExitRows(w.rules, '1');
            const on = withPitLandingPick(true, () => realRoomPlaybackMap(LOADED, w.rules));
            const preset = w.file.split('/')[0];
            for (const r of rows) {
                const leg = { preset, level: r.level, goal: { kind: 'exit', name: r.name, tiles: r.tiles } };
                const base = { kind: 'exit', level: r.level, tiles: r.tiles, name: r.name };
                const reads = [];
                const rulesOf = (p) => { reads.push(p); return w.rules; };
                expect(withPitLandingPick(false, () => bareExitGoal(leg, rulesOf))).toEqual(base);
                expect(reads).toEqual([]);
                const bare = withPitLandingPick(true, () => bareExitGoal(leg, rulesOf));
                expect(reads).toEqual([preset]);
                const survey = withPitLandingPick(true, () => pitSiblingsFromRules(w.rules, r.name)).pitSiblings;
                const page = resolveSeedlingAtlasGoal({ kind: 'exit', name: r.name }, on).goal.pitSiblings;
                expect(bare).toEqual({ ...base, pitSiblings: survey });
                expect(bare.pitSiblings).toEqual(page);
                expect(bare.pitSiblings).toContainEqual(r.tiles[0]);
            }
        });

    it('a leg with no preset gets no field ON (stricter), and the survey helper is {} OFF', () => {
        const leg = { level: 1, goal: { kind: 'exit', name: 'x', tiles: [[0, 0]] } };
        expect(withPitLandingPick(true, () => bareExitGoal(leg, () => { throw new Error('read'); })))
            .toEqual({ kind: 'exit', level: 1, tiles: [[0, 0]], name: 'x' });
        expect(withPitLandingPick(false, () => pitSiblingsFromRules(WORLDS[0].rules, 'x'))).toEqual({});
    });

    it('the bare pass reads the rules file the legs list builds a leg from (`<preset>/AP_1/AP_1_rules.json`)', () => {
        const pt = WORLDS.find((w) => w.file === 'seedling_playthrough/AP_1/AP_1_rules.json');
        expect(pt).toBeTruthy();
        expect(JSON.parse(fs.readFileSync(legRulesPath(REPO, 'seedling_playthrough'), 'utf8'))).toEqual(pt.rules);
    });
});
