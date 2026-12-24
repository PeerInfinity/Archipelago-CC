/** lab-small-things (⚖ the maintainer 2026-12-24) — what the maze lab's lists show: the name, then the id; the values stay ids. */
import { describe, expect, it } from 'vitest';

import { itemChoicesOf, nameWithId } from './mazeLabNames.js';
import { loadAtlasSchema, loadRulesSchema } from '../procgenCore/jsonSchemaFiles.js';
import { mazeSetBindings } from './mazeSetLab.js';

describe('nameWithId', () => {
    /** ⛔ MUTANTS: the name alone; the id added to a name that is the id. */
    it('is the name with the id in brackets, or the id alone', () => {
        const lib = { key_red: { name: 'Red Key' }, 'Progressive Swim': { name: 'Progressive Swim' }, none: {}, blank: { name: ' ' } };
        expect(['key_red', 'Progressive Swim', 'none', 'blank', 'absent', 'constructor'].map((id) => nameWithId(lib, id)))
            .toEqual(['Red Key (key_red)', 'Progressive Swim', 'none', 'blank', 'absent', 'constructor']);
        expect(nameWithId(undefined, 'key_red')).toBe('key_red');
    });

    it('two locks of one name stay two entries a person can tell apart', () => {
        const itemLib = { gate_1: { name: 'Gate' }, gate_2: { name: 'Gate' } };
        expect(itemChoicesOf({ itemLib }, ['gate_1', 'gate_2'])).toEqual([{ value: 'gate_1', label: 'Gate (gate_1)' }, { value: 'gate_2', label: 'Gate (gate_2)' }]);
    });
});

/** ⛔ MUTANT: the options read the room's own library only: a room that carries none shows ids. */
it('"mark a LOCATION" shows the name, also in a room that carries no library, and an unnamed slot as before', () => {
    const { options } = mazeSetBindings({ atlasSchema: loadAtlasSchema(), rulesSchema: loadRulesSchema() }).locations;
    const items = [{ id: 'key_red', x: 1, y: 1 }, { id: 'slot_1', x: 2, y: 1 }, { id: 'gem', x: 3, y: 1 }];
    expect(options({ payload: { items, itemLib: { gem: { name: 'Gem' } } } })).toEqual([
        { value: '0', label: 'Red Key (key_red) @(1,1)' }, { value: '1', label: 'slot_1 @(2,1)' }, { value: '2', label: 'Gem (gem) @(3,1)' },
    ]);
    expect(options({ payload: { items: items.slice(0, 1) } })[0].label).toBe('Red Key (key_red) @(1,1)');
});
