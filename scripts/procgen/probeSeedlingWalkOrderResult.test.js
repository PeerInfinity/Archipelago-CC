/** probe-seedling-walk-order --result-dir: what a session's result file says (playthroughResult.js). The page is not driven here. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { placesOf, playthroughModeOf, resultOfSession } from './probe-seedling-walk-order.mjs';

const rules = JSON.parse(readFileSync(join(resolve(import.meta.dirname, '../..'), 'frontend/presets/seedling_er/AP_1/AP_1_rules.json'), 'utf8'));
const { names, goal } = placesOf(rules);
const CTX = { preset: 'seedling_er', session: 'J', rules, order: 'sphere-in-order', note: 'cloud session', commit: 'abc', at: new Date('2026-12-28T00:00:00Z') };

describe('a walk-order session as a playthrough', () => {
    it('modes: only the worlds and runtimes the board knows', () => {
        expect([['seedling_er', 'J'], ['seedling_er', 'W'], ['seedling_playthrough', 'J'], ['seedling_playthrough', 'W'], ['seedling', 'J']]
            .map(([p, s]) => playthroughModeOf(p, s))).toEqual(['js-er', null, 'js', 'wasm', null]);
    });
    it('the goal is one of the places, and events are no places', () => {
        expect(names).toContain(goal);
        expect(names.length).toBeLessThan(Object.values(rules.regions['1']).flatMap((r) => r.locations).length);
    });
    it('stopped: places counted without events, the exit named', () => {
        const r = resultOfSession({ checked: [...names.slice(0, 5), 'an event'], region: 'level_99__r2c4',
            status: 'error: level_99__r2c4: the bot cannot walk to exit "level_99__r2c4 -> level_100__r2c3" — x' }, CTX);
        expect(r).toMatchObject({ mode: 'js-er', reached: 5, total: names.length, finished: false, stopped: 'level 99, way out to level 100', seed: 1, commit: 'abc' });
        expect(r.how).toMatch(/original items, stairs shuffled/);
        expect(r).not.toHaveProperty('speed');
        expect(resultOfSession({ checked: [], status: '' }, { ...CTX, speed: 4, seconds: 12.2 })).toMatchObject({ speed: 4, seconds: 12 });
    });
    it('the budget\'s end says so; the goal is the end of the game', () => {
        const stuck = { checked: [], region: 'level_40__r51c46', stalled: true };
        expect(resultOfSession({ ...stuck, status: 'walking to "Level 040 - Chest"' }, CTX).stopped).toBe('nothing moved any more, level 40');
        expect(resultOfSession({ ...stuck, status: 'error: level_40__r51c46: the bot cannot walk to location "Level 040 - Chest" — x' }, CTX).stopped)
            .toBe('level 40, on the way to the Chest in level 40');
        expect(resultOfSession({ checked: [], region: 'level_3', status: 'playing', timedOut: true }, CTX).stopped).toBe('the time ran out, level 3');
        expect(resultOfSession({ checked: [goal], region: 'level_115', status: '' }, CTX)).toMatchObject({ reached: 1, finished: true });
    });
});
