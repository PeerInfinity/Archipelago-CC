/** playthroughResult — the one result file per whole-game run: its words, its keys, its rename. */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { ERROR_MAX, errorText, levelOf, playthroughResult, resultDirOf, runSeconds, speedOf, stoppedText, writePlaythroughResult } from './playthroughResult.js';

const dirs = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const AT = new Date('2026-12-28T23:59:01.789Z');

describe('stopped, in plain words', () => {
    it('an exit the bot could not walk to: the level and the level behind it', () => {
        const status = 'error: level_99__r2c4: the bot cannot walk to exit "level_99__r2c4 -> level_100__r2c3" — the JS runtime\'s walk failed';
        expect(stoppedText({ status, region: 'level_99__r2c4' })).toBe('level 99, way out to level 100');
    });
    it('an exit into the same level', () => {
        const status = 'error: level_61__r0c7: the bot cannot walk to exit "level_61__r0c7 -> level_61__r6c12" — no';
        expect(stoppedText({ status, region: 'level_61__r0c7' })).toBe('level 61, way to another part of the level');
    });
    it('a place: its own name, without the map coordinates', () => {
        expect(stoppedText({ status: 'error: level_71__r0c6: the bot cannot walk to location "Level 071 - Chest" — x', region: 'level_71__r0c6' }))
            .toBe('level 71, on the way to the Chest in level 71');
        expect(stoppedText({ status: 'Sphere 3.1 → playing', region: 'level_12__r0c19', head: 'Level 040 - Totem Part 160,640' }))
            .toBe('level 12, on the way to the Totem Part in level 40');
    });
    it('an obstacle\'s event is said without its code name', () => {
        const status = 'error: level_58__r3c3: the bot cannot walk to location "L58 flag 1: yeti@56,56 cleared" — no-verb';
        expect(stoppedText({ status, region: 'level_58__r3c3', head: 'Level 089 - Feather' })).toBe('level 58, on the way to an obstacle in level 58');
    });
    it('a time limit and a stall say so first; nothing known says so', () => {
        expect(stoppedText({ region: 'level_19', head: 'Level 019 - Boss Key 0', limit: 'time' })).toBe('the time ran out, level 19, on the way to the Boss Key 0 in level 19');
        expect(stoppedText({ region: 'level_19', limit: 'stall' })).toBe('nothing moved any more, level 19');
        expect(stoppedText()).toBe('not known');
    });
    it('levelOf', () => { expect([levelOf('level_099__r1c1'), levelOf('level_7'), levelOf('level_0__r7c6'), levelOf('Menu'), levelOf(null)]).toEqual([99, 7, 0, null, null]); });
});

describe('the file', () => {
    it('keys: unknown ones are left out; a finished run has no stop and no error', () => {
        expect(playthroughResult({ mode: 'js', at: AT, reached: 45, total: 48, finished: false, stopped: 'level 99', error: 'error: x', how: 'h', seed: 1 }))
            .toEqual({ mode: 'js', at: '2026-12-28T23:59:01Z', reached: 45, total: 48, finished: false, stopped: 'level 99', error: 'error: x', how: 'h', seed: 1 });
        expect(playthroughResult({ mode: 'maze', at: AT, reached: 48, total: 48, finished: true, stopped: 'x', error: 'finished' }))
            .toEqual({ mode: 'maze', at: '2026-12-28T23:59:01Z', reached: 48, total: 48, finished: true });
        expect(() => playthroughResult({ mode: 'flash' })).toThrow(/unknown mode/);
    });
    it('seconds are whole; a speed of 1 is left out', () => {
        const row = (o) => playthroughResult({ mode: 'js', at: AT, finished: true, ...o });
        expect(row({ seconds: 61.6, speed: 4 })).toMatchObject({ seconds: 62, speed: 4 });
        expect(row({ seconds: NaN, speed: 1 })).toEqual({ mode: 'js', at: '2026-12-28T23:59:01Z', finished: true });
    });
    it('seconds: a stall counts to the last movement, any other end to the end', () => {
        const run = { playedAt: 1000, endedAt: 512000, movedAt: 92000 };
        expect([runSeconds({ ...run, stalled: true }), runSeconds({ ...run, stalled: false }), runSeconds(run)]).toEqual([91, 511, 511]);
    });
    it('--speed=: unset is 1, the setting\'s own range, JS only', () => {
        expect([speedOf(undefined, { js: false }), speedOf(null, { js: true }), speedOf('16', { js: true }), speedOf('1', { js: false })]).toEqual([1, 1, 16, 1]);
        expect(() => speedOf('', { js: true })).toThrow(/no number/);
        expect(() => speedOf('32', { js: true })).toThrow(/--speed=32: .*maximum/);
        expect(() => speedOf('4', { js: false })).toThrow(/JS runtime only/);
    });
    it('error: one line, no home folder, cut', () => {
        expect(errorText('a\n  b at /somewhere/me/x', '/somewhere/me')).toBe('a b at ~/x');
        expect(errorText('y'.repeat(ERROR_MAX * 2))).toHaveLength(ERROR_MAX);
        expect(errorText('')).toBeUndefined();
    });
    it('--result-dir: unset is off, ~/ is the home folder', () => {
        expect(resultDirOf('')).toBeNull();
        expect(resultDirOf(undefined)).toBeNull();
        expect(resultDirOf('~/a/b', '/h')).toBe('/h/a/b');
        expect(resultDirOf('/x/y', '/h')).toBe('/x/y');
    });
    it('written once, whole, under a name that ends in .json and sorts by time; nothing else is left behind', () => {
        const dir = mkdtempSync(join(tmpdir(), 'playthrough-')); dirs.push(dir);
        const result = playthroughResult({ mode: 'js-er', at: AT, finished: false, stopped: 'level 3' });
        const file = writePlaythroughResult(join(dir, 'new'), result);
        expect(readdirSync(join(dir, 'new'))).toEqual(['20261228T235901Z-js-er.json']);
        expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(result);
    });
});
