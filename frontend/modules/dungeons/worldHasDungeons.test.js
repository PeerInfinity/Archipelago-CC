import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldHasDungeons } from './worldHasDungeons.js';

const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'presets');

function firstRules(dir) {
    const root = join(PRESETS, dir);
    if (!existsSync(root)) return null;
    for (const seed of readdirSync(root)) {
        const sub = join(root, seed);
        let files;
        try { files = readdirSync(sub); } catch { continue; }
        const f = files.find((n) => /^AP_\d+_rules\.json$/.test(n));
        if (f) return JSON.parse(readFileSync(join(sub, f), 'utf8'));
    }
    return null;
}

describe('worldHasDungeons', () => {
    it('reads the proxy Map, the worker array and the per-player object', () => {
        expect(worldHasDungeons({ dungeons: new Map([['Eastern Palace', {}]]) })).toBe(true);
        expect(worldHasDungeons({ dungeons: new Map() })).toBe(false);
        expect(worldHasDungeons({ dungeons: [['Eastern Palace', {}]] })).toBe(true);
        expect(worldHasDungeons({ dungeons: [] })).toBe(false);
        expect(worldHasDungeons({ dungeons: { 2: { 'Eastern Palace': {} } } }, 2)).toBe(true);
        expect(worldHasDungeons({ dungeons: { 2: { 'Eastern Palace': {} } } }, 1)).toBe(false);
    });

    it('is false with no data', () => {
        expect(worldHasDungeons(null)).toBe(false);
        expect(worldHasDungeons({})).toBe(false);
        expect(worldHasDungeons({ dungeons: null })).toBe(false);
    });

    it('is true for the committed ALttP preset and false for Adventure (no game-name list)', () => {
        const alttp = firstRules('alttp');
        const adventure = firstRules('adventure');
        expect(alttp, 'an alttp preset is committed').toBeTruthy();
        expect(adventure, 'an adventure preset is committed').toBeTruthy();
        const alttpPlayer = Object.keys(alttp.player_names ?? { 1: '' })[0];
        expect(worldHasDungeons(alttp, alttpPlayer)).toBe(true);
        expect(worldHasDungeons(alttp)).toBe(true);
        expect(worldHasDungeons(adventure)).toBe(false);
        expect(worldHasDungeons(adventure, 1)).toBe(false);
    });
});
