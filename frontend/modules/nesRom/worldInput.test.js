import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readMazeRules } from './worldInput.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));

describe('nesRom worldInput', () => {
    it('reads every room through deserializeMazeWorld and the AP tables beside them', () => {
        const rules = JSON.parse(readFileSync(`${PRESETS}procgen_maze/AP_3/AP_3_rules.json`, 'utf8'));
        const input = readMazeRules(rules);
        expect(input.game).toBe('Procgen Maze');
        expect([...input.rooms.keys()].sort()).toEqual(Object.keys(rules.preset_sidecars['1']).sort());
        expect(input.rooms.get('region_1_1').tiles).toBeInstanceOf(Int8Array);
        expect(input.completion).toEqual({ type: 'item_check', item: 'victory' });
        expect(() => readMazeRules({}, '1')).toThrow(/no preset_sidecars/);
    });
});
