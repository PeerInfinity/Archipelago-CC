/**
 * ⛓⛓ NES MAZE ROM S4 — **THE MAZE-ONLY CONCEPT WORLD, AND THE COMMITTED `concept_maze` PRESET THAT IS IT.**
 *
 * `CONCEPT_MAZE_STATE` (maze START, seed 1, 5 spheres, maze 5, sword + swim + key_red + key_blue + victory,
 * `concepts: [sword, guardian, swim, water]`), built headless through the panel's own assembly beside its
 * control, the same state with `concepts: []`. Every region is a maze room, so the world converts to an NES ROM
 * (the nesRom tests play it). ⚖ the maintainer 2026-12-10 (Q8, 50a6d2f1): committed as a new preset, like `concept_trial`.
 *
 * Properties only (memory: no literal pins of preset-derived values): the gates are found by their concept, the
 * looks read from the maze's default content set, the items from the state; the measured layout is in the S4
 * as-built.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import { CONCEPT_MAZE_STATE } from './presetDefs.js';
import { buildRunFromState, runPresetHeadless, mergedItemLib } from './presetRun.js';
import { CONCEPTS, conceptOfItem, isConceptRow } from '../procgenCore/concepts.js';
import { MAZE_DEFAULT_CONTENT_PACK, presentedLook } from '../mazeRoom/mazeContent.js';
import { defaultContentSetOf } from './worldContent.js';
import { DEFAULT_ITEMS } from '../shared/procgen/library.js';
import { findRulesFileFromGameSeed } from '../../app/mode/modeDataLoader.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FILE = 'frontend/presets/concept_maze/AP_1/AP_1_rules.json';
const control = { ...CONCEPT_MAZE_STATE, params: { ...CONCEPT_MAZE_STATE.params, concepts: [] } };
/** The document minus its sidecars and minus the recorded concept list (the one metadata difference). */
const logicOf = ({ preset_sidecars: _s, ...rest }) => {
    const out = structuredClone(rest);
    for (const block of Object.values(out.procgen_metadata ?? {})) delete block.concepts;
    return out;
};
const gatesOf = (rj) => Object.entries(rj.preset_sidecars['1']).flatMap(([region, s]) =>
    Object.values(s.playable_payload.obstacleLib ?? {}).map((def) => ({ region, def })));
const needOf = (def) => (def.clear_rule?.rule === 'Has' ? def.clear_rule.args.item_name : null);

describe('NES maze ROM S4 — the maze-only concept world', async () => {
    const world = await runPresetHeadless(buildRunFromState(structuredClone(CONCEPT_MAZE_STATE)));
    const ctrl = await runPresetHeadless(buildRunFromState(control));
    const rj = world.rulesJson;
    const sidecars = rj.preset_sidecars['1'];

    it('builds with the plan-vs-world oracle clean; every region, the START included, is a maze room', () => {
        expect(world.oracleErrors ?? []).toEqual([]);
        const start = rj.regions['1'].Menu.exits[0].connected_region;
        expect(sidecars[start]?.substrate).toBe('maze');
        expect(Object.keys(sidecars).length).toBe(CONCEPT_MAZE_STATE.substrateQuotas.maze);
        expect(Object.values(sidecars).every((s) => s.substrate === 'maze')).toBe(true);
    });

    it('both gate concepts are realised in the maze, each over its item concept\'s Has, in its content-set look', () => {
        const set = defaultContentSetOf([MAZE_DEFAULT_CONTENT_PACK]);
        const concept = gatesOf(rj).filter(({ def }) => typeof def.concept === 'string');
        expect(concept.map(({ def }) => def.concept).sort()).toEqual(['guardian', 'water']);
        const needs = { guardian: 'sword', water: 'swim' };
        for (const { def } of concept) {
            expect(def).toMatchObject({
                placement: 'gate', clear_set_type: 'rule',
                clear_rule: { rule: 'Has', args: { item_name: CONCEPTS[needs[def.concept]].item.id } },
                ...presentedLook(set, 'gate', def.concept),
            });
            expect(def.id.startsWith(`${def.concept}_gate_`)).toBe(true);
        }
        // the control places plain logic gates where the concept gates stand
        expect(gatesOf(ctrl.rulesJson).some(({ def }) => def.concept)).toBe(false);
    });

    it('the coloured keys gate plain rule gates (a parameterised concept is never selected), and each key is placed', () => {
        const keys = Object.keys(CONCEPT_MAZE_STATE.scenario.items).filter((n) => DEFAULT_ITEMS[n]?.color && !conceptOfItem(n, CONCEPTS) && n !== 'victory');
        expect(keys.length).toBeGreaterThan(1);
        const plain = gatesOf(rj).filter(({ def }) => !def.concept);
        for (const k of keys) {
            expect(plain.filter(({ def }) => needOf(def) === k).length, k).toBeGreaterThan(0);
            expect(Object.values(sidecars).some((s) => s.playable_payload.items.some((i) => i.id === k)), k).toBe(true);
        }
        for (const { def } of plain) expect(def.id.startsWith('logic_gate_')).toBe(true);
    });

    it('the compiled logic is the control\'s; the one metadata difference is the recorded concept list', () => {
        expect(logicOf(rj)).toEqual(logicOf(ctrl.rulesJson));
        expect(rj.procgen_metadata['1'].concepts).toEqual([...CONCEPT_MAZE_STATE.params.concepts]);
        expect(ctrl.rulesJson.procgen_metadata['1']).not.toHaveProperty('concepts');
    });

    it('the concept items are marked table rows in the merged library and reach every room\'s itemLib', () => {
        const lib = mergedItemLib(CONCEPT_MAZE_STATE);
        for (const cid of ['sword', 'swim']) {
            const id = CONCEPTS[cid].item.id;
            expect(isConceptRow(lib[id])).toBe(true);
            expect(lib[id].concept).toBe(cid);
            for (const s of Object.values(sidecars)) expect(s.playable_payload.itemLib[id]?.color).toBe(lib[id].color);
        }
    });
});

describe('NES maze ROM S4 — the committed concept_maze preset IS this world', async () => {
    const text = readFileSync(join(ROOT, FILE), 'utf8');
    const fresh = await runPresetHeadless(buildRunFromState(structuredClone(CONCEPT_MAZE_STATE)));

    it('byte for byte a fresh build of CONCEPT_MAZE_STATE (the producer\'s --check, in the suite)', () => {
        expect(text).toBe(JSON.stringify(fresh.rulesJson, null, 2));
    });

    it('is listed: preset_files.json resolves game concept_maze seed 1 to it (not the default preset)', () => {
        const index = JSON.parse(readFileSync(join(ROOT, 'frontend/presets/preset_files.json'), 'utf8'));
        const quiet = { warn() {}, info() {}, debug() {} };
        expect(findRulesFileFromGameSeed(index, 'concept_maze', '1', null, quiet)).toBe(`./${FILE.replace(/^frontend\//, '')}`);
    });
});
