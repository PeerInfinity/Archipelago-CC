/** Acceptance 4 (S1 brief): the feature check refuses seedling_atlas_maze/AP_1 by name (room + feature). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWorldFeatures, ENGINE_FEATURES_V1, featureSet, SCREEN_CELLS, worldFeatures } from './features.js';
import { packWorld } from './packWorld.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const load = (p) => JSON.parse(readFileSync(`${PRESETS}${p}/${p.split('/')[1]}_rules.json`, 'utf8'));
const sidecars = (p) => load(p).preset_sidecars['1'];

const room = (payload) => ({ r: { substrate: 'maze', playable_payload: { width: 8, height: 6, tiles: [], ...payload } } });

describe('nesRom features (acceptance 4)', () => {
    it('the four v1 worlds need only v1 features', () => {
        for (const p of ['procgen_maze/AP_1', 'procgen_maze/AP_2', 'procgen_maze/AP_3', 'procgen_topdown/AP_1']) {
            expect(checkWorldFeatures(sidecars(p)), p).toEqual([...ENGINE_FEATURES_V1].sort());
        }
    });

    it('refuses seedling_atlas_maze/AP_1 by room and feature, and packWorld refuses it before reading a room', () => {
        let err;
        try { checkWorldFeatures(sidecars('seedling_atlas_maze/AP_1')); } catch (e) { err = e; }
        expect(err).toBeDefined();
        expect(err.message).toMatch(/room overworld_start__r1c6 uses scrolling \(20×20 is over one screen \(15×15\); a room that needs scrolling is not supported on the NES\)/);
        expect(err.message).toMatch(/room starting_house uses atlas_art \(payload key "atlas_region"/);
        expect(new Set(err.missing.map((m) => m.feature))).toEqual(new Set(['atlas_art', 'scrolling']));
        // every room is named, not just the first
        expect(new Set(err.missing.map((m) => m.room)).size).toBe(Object.keys(sidecars('seedling_atlas_maze/AP_1')).length);
        expect(() => packWorld(load('seedling_atlas_maze/AP_1'))).toThrow(/uses scrolling/);
        expect(featureSet(sidecars('seedling_atlas_maze/AP_1'))).toContain('atlas_art');
    });

    it(`a room wider than ${SCREEN_CELLS.width} cells is refused by name as not supported on the NES; that width passes (S6, ⚖ the maintainer 469f982b)`, () => {
        // constructed here, never committed: procgen_maze/AP_3 with one room widened (each row padded with walls)
        const widened = (w) => {
            const rules = load('procgen_maze/AP_3');
            const sc = sidecars('procgen_maze/AP_3');
            const room = Object.keys(sc)[0];
            const p = sc[room].playable_payload;
            const rows = Array.from({ length: p.height }, (_, y) => [...p.tiles.slice(y * p.width, (y + 1) * p.width), ...Array(w - p.width).fill(1)]);
            const out = structuredClone(rules);
            Object.assign(out.preset_sidecars['1'][room].playable_payload, { width: w, tiles: rows.flat() });
            return { rules: out, sc: out.preset_sidecars['1'], room, height: p.height };
        };
        expect(SCREEN_CELLS.width).toBe(15);
        const ok = widened(SCREEN_CELLS.width);
        expect(() => checkWorldFeatures(ok.sc)).not.toThrow();
        const wide = widened(SCREEN_CELLS.width + 1);
        let err;
        try { checkWorldFeatures(wide.sc); } catch (e) { err = e; }
        expect(err).toBeDefined();
        expect(err.missing).toEqual([{ room: wide.room, feature: 'scrolling', detail: expect.stringContaining('not supported on the NES') }]);
        expect(err.message).toContain(`room ${wide.room} uses scrolling (${SCREEN_CELLS.width + 1}×${wide.height} is over one screen`);
        expect(() => packWorld(wide.rules)).toThrow(/uses scrolling/);
    });

    it('names each maze mechanism the v1 engine lacks; an empty list is no mechanism', () => {
        const cases = [
            [{ blocks: [{ x: 1, y: 1 }] }, 'blocks'],
            [{ buttons: [{ x: 1, y: 1, id: 'b' }], buttonLib: { b: { holds: 't' } } }, 'buttons'],
            [{ action_lib: { sword: {} } }, 'item_actions'],
            [{ traps: [{}] }, 'arrow_traps'],
            [{ pulls: [{}] }, 'pulls'],
            [{ pulsers: [{}] }, 'pulsers'],
            [{ shared_world: { a: 1 } }, 'shared_world'],
            [{ hazards: [{}] }, 'hazards'],
            [{ consumableTiles: [{}] }, 'consumables'],
            [{ manaTiles: [{}] }, 'mana'],
            [{ entry_gates: [{}] }, 'entry_gates'],
            [{ block_sinks: [{}] }, 'block_sinks'],
            [{ brandNewThing: 1 }, 'payload:brandNewThing'],
            [{ obstacleLib: { rock: { id: 'rock', struck_by: ['sword'] } } }, 'obstacle:struck_by'],
        ];
        for (const [payload, feature] of cases) {
            expect(() => checkWorldFeatures(room(payload)), feature).toThrow(new RegExp(`room r uses ${feature.replace(/[:]/g, '.')}`));
        }
        expect(worldFeatures(room({ blocks: [], hazards: [] })).map((f) => f.feature)).toEqual(['walls', 'walls', 'walls']);
        expect(() => checkWorldFeatures({ r: { substrate: 'textAdventure' } })).toThrow(/uses substrate:textAdventure/);
    });

    it('a concept gate (S4: concept_maze) is a rule gate: its `concept` and `placement` keys need no feature, and every gate the world paints is one', () => {
        const sc = sidecars('concept_maze/AP_1');
        expect(checkWorldFeatures(sc)).toEqual([...ENGINE_FEATURES_V1].sort());
        const conceptGates = Object.values(sc).flatMap((s) => Object.values(s.playable_payload.obstacleLib ?? {}))
            .filter((o) => typeof o.concept === 'string');
        expect(new Set(conceptGates.map((o) => o.concept))).toEqual(new Set(['guardian', 'water']));
        for (const o of conceptGates) expect(o).toMatchObject({ clear_set_type: 'rule', placement: 'gate' });
        // a key beside them that no step reads is still a mechanism, refused by name
        const gate = { ...conceptGates[0], strikes: 2 };
        expect(() => checkWorldFeatures(room({ obstacleLib: { [gate.id]: gate } }))).toThrow(/uses obstacle.strikes/);
    });

    it('an engine that lists a feature accepts it (the list is the engine\'s, not the checker\'s)', () => {
        expect(checkWorldFeatures(room({ blocks: [{ x: 1, y: 1 }] }), [...ENGINE_FEATURES_V1, 'blocks'])).toContain('blocks');
    });
});
