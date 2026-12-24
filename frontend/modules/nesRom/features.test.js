/** Acceptance 4 (S1 brief): the feature check refuses a world by name (room + feature); the room sizes (S6, S7, S10). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWorldFeatures, ENGINE_FEATURES_V1, ROOM_LIMIT, SCREEN_CELLS, worldFeatures } from './features.js';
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

    it('seedling_atlas_maze/AP_1: an engine without `scrolling` refuses it, naming every room over one screen; one with it takes the world (S10)', () => {
        const sc = sidecars('seedling_atlas_maze/AP_1');
        let err;
        try { checkWorldFeatures(sc); } catch (e) { err = e; }
        expect(err).toBeDefined();
        expect(err.message).toMatch(/room overworld_start__r1c6 uses scrolling \(20×20 is over one screen \(at most 15 wide and 14 tall\)\)/);
        // S7 (⚖ the maintainer 2026-12-14 181d7db6 Q2): the atlas provenance keys are inert in the plain look
        expect(err.message).not.toMatch(/atlas_art/);
        expect(new Set(err.missing.map((m) => m.feature))).toEqual(new Set(['scrolling']));
        const over = Object.entries(sc).filter(([, r]) => {
            const p = r.playable_payload;
            return p.width > SCREEN_CELLS.width || p.height > SCREEN_CELLS.height;
        }).map(([n]) => n);
        expect(over.length).toBeGreaterThan(0);
        expect(over.length).toBeLessThan(Object.keys(sc).length);
        expect(new Set(err.missing.map((m) => m.room))).toEqual(new Set(over));
        expect(() => packWorld(load('seedling_atlas_maze/AP_1'))).toThrow(/uses scrolling/);
        expect(checkWorldFeatures(sc, [...ENGINE_FEATURES_V1, 'scrolling'])).toContain('scrolling');
    });

    /** a w × h room of floor, as a sidecar map */
    const sized = (w, h) => room({ width: w, height: h, tiles: Array(w * h).fill(0) });
    const WITH_SCROLLING = [...ENGINE_FEATURES_V1, 'scrolling'];

    it('one screen: at 15 × 14 a room needs no scrolling, a column or a row more does', () => {
        expect(SCREEN_CELLS).toEqual({ width: 15, height: 14 });
        expect(() => checkWorldFeatures(sized(15, 14))).not.toThrow();
        for (const [w, h] of [[16, 14], [15, 15]]) {
            expect(() => checkWorldFeatures(sized(w, h))).toThrow(new RegExp(`room r uses scrolling \\(${w}×${h} is over one screen`));
            expect(() => checkWorldFeatures(sized(w, h), WITH_SCROLLING)).not.toThrow();
        }
    });

    it('the size limit (the largest room measured, S22: 3,480 cells, 64 a side; ⚖ the maintainer 2026-12-23): at it a room passes, one over it is refused by name', () => {
        expect(ROOM_LIMIT).toEqual({ cells: 3480, side: 64 });
        for (const [w, h] of [[40, 30], [60, 58], [58, 60], [64, 54], [54, 64]]) expect(() => checkWorldFeatures(sized(w, h), WITH_SCROLLING), `${w}×${h}`).not.toThrow();
        for (const [w, h] of [[59, 59], [65, 15], [15, 65], [64, 55], [60, 59]]) {
            let err;
            try { checkWorldFeatures(sized(w, h), WITH_SCROLLING); } catch (e) { err = e; }
            expect(err, `${w}×${h}`).toBeDefined();
            expect(err.missing).toEqual([{ room: 'r', feature: 'room_size',
                detail: `${w}×${h} is ${w * h} cells, too big for the NES (at most 3480 cells and 64 a side)` }]);
        }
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
            // S7: a struck obstacle is an item action (the rock), any other obstacle kind is refused by its kind
            [{ obstacleLib: { rock: { id: 'rock', struck_by: ['sword'] } } }, 'item_actions'],
            [{ obstacleLib: { cannon: { id: 'cannon', kind: 'cannon' } } }, 'obstacle:kind=cannon'],
            [{ action_lib: { sword: { item: 'Sword', push: 1 } } }, 'action:push'],
        ];
        for (const [payload, feature] of cases) {
            expect(() => checkWorldFeatures(room(payload)), feature).toThrow(new RegExp(`room r uses ${feature.replace(/[:=]/g, '.')}`));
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

    it('the maze page\'s obstacle memory: `memory: true` needs obstacle_events, any other value is refused by name', () => {
        const gate = (memory) => room({ obstacleLib: { g: { id: 'g', clear_set_type: 'rule', clear_rule: { rule: 'Has', args: { item_name: 'x' } }, memory } } });
        const marked = worldFeatures(gate(true)).map((f) => f.feature);
        expect(marked).not.toContain('obstacle:memory');
        expect(() => checkWorldFeatures(gate(true))).toThrow(/room r uses obstacle_events \(obstacle g is remembered\)/);
        expect(() => checkWorldFeatures(gate(true), [...ENGINE_FEATURES_V1, 'obstacle_events'])).not.toThrow();
        for (const other of [false, null, 1, 'yes', { on: true }]) {
            expect(() => checkWorldFeatures(gate(other)), JSON.stringify(other)).toThrow(/room r uses obstacle:memory \(obstacle g key "memory"\)/);
        }
        // inside an `events` entry it is no such mark
        const inside = room({ obstacleLib: { g: { id: 'g', clear_set: [], events: [{ name: 'e', memory: true }] } } });
        expect(worldFeatures(inside).map((f) => f.feature)).toContain('obstacle:event_memory');
    });

    it('an engine that lists a feature accepts it (the list is the engine\'s, not the checker\'s)', () => {
        expect(checkWorldFeatures(room({ blocks: [{ x: 1, y: 1 }] }), [...ENGINE_FEATURES_V1, 'blocks'])).toContain('blocks');
    });
});
