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
import { pitExitRows, pitSiblingTiles, withPitLandingPick } from './pitLandingPick.js';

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
