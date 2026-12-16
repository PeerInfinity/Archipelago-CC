// mysteryCases.test.js - the `?case=` table against the committed presets (slice MYSTERY-MODE-1).
//
// Read off the presets, not written down: each table entry's preset resolves (through the same
// findRulesFileFromGameSeed the boot uses, seed 1) to rules whose world carries `slot_data.mystery.story` === the id,
// and every story a committed preset carries has an entry.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MYSTERY_CASE_PRESETS, presetForCase, unknownCaseMessage, CASE_PARAM } from './mysteryCases.js';
import { findRulesFileFromGameSeed, resolveRulesOverride } from './modeDataLoader.js';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const presetFiles = JSON.parse(readFileSync(join(FRONTEND, 'presets/preset_files.json'), 'utf8'));
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/** The stories (`slot_data.mystery.story`) a rules file's world carries. */
function storiesOf(rulesPath) {
    const rules = JSON.parse(readFileSync(join(FRONTEND, rulesPath), 'utf8'));
    return Object.values(rules.world ?? {}).map((w) => w?.slot_data?.mystery?.story).filter((s) => typeof s === 'string');
}

describe('?case= → the committed preset of that mystery case', () => {
    it('the param is `case`', () => {
        expect(CASE_PARAM).toBe('case');
    });

    it.each(Object.entries(MYSTERY_CASE_PRESETS))('%s resolves (seed 1) to rules that carry that story', (id, dir) => {
        expect(presetForCase(id)).toBe(dir);
        const rulesFile = findRulesFileFromGameSeed(presetFiles, dir, '1', null, quiet);
        expect(rulesFile, `${dir} has a seed-1 rules file in preset_files.json`).toBeTruthy();
        const rel = rulesFile.replace(/^\.\//, '');
        expect(existsSync(join(FRONTEND, rel))).toBe(true);
        expect(storiesOf(rel)).toEqual([id]);
    });

    it('every story a committed preset carries has an entry', () => {
        const stories = new Set();
        for (const [dir, entry] of Object.entries(presetFiles)) {
            for (const [folder, data] of Object.entries(entry?.folders ?? {})) {
                for (const f of data?.files ?? []) {
                    if (!f.endsWith('_rules.json')) continue;
                    const rel = `presets/${dir}/${folder}/${f}`;
                    if (!existsSync(join(FRONTEND, rel))) continue;
                    for (const s of storiesOf(rel)) stories.add(s);
                }
            }
        }
        expect(stories.size).toBeGreaterThanOrEqual(Object.keys(MYSTERY_CASE_PRESETS).length);
        expect([...stories].filter((s) => !presetForCase(s))).toEqual([]);
    });

    it('an unknown id maps to nothing, and its message names it and the known ids', () => {
        for (const bad of ['no-such-case', '', null, undefined, 'constructor', '__proto__', 'toString']) {
            expect(presetForCase(bad)).toBeNull();
        }
        const msg = unknownCaseMessage('no-such-case');
        expect(msg).toContain('"no-such-case"');
        for (const id of Object.keys(MYSTERY_CASE_PRESETS)) expect(msg).toContain(id);
    });
});

describe('resolveRulesOverride reads ?case= after rules= and game=', () => {
    const fetchJson = async (path) => (path === './presets/preset_files.json' ? presetFiles : null);
    const resolve = (query) => resolveRulesOverride(new URLSearchParams(query), fetchJson, quiet);
    afterEach(() => vi.restoreAllMocks());

    it('a known case opens its preset (seed 1)', async () => {
        const r = await resolve('mode=mystery&case=last-tide');
        expect(r.rulesOverride).toBe(findRulesFileFromGameSeed(presetFiles, 'action_nodes_last_tide', '1', null, quiet));
        expect(r.caseRequested).toBe(true);
    });

    it('game= and rules= win over case=', async () => {
        expect((await resolve('case=last-tide&game=action_nodes_noon_bell')).rulesOverride)
            .toBe(findRulesFileFromGameSeed(presetFiles, 'action_nodes_noon_bell', '1', null, quiet));
        expect((await resolve('case=last-tide&rules=./x_rules.json')).rulesOverride).toBe('./x_rules.json');
    });

    it('an unknown case: a console error naming it, no rules override, and the restore is skipped', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const r = await resolve('mode=mystery&case=no-such-case');
        expect(r.rulesOverride).toBeNull();
        expect(r.caseRequested).toBe(true);
        expect(err).toHaveBeenCalledTimes(1);
        expect(String(err.mock.calls[0][0])).toContain('"no-such-case"');
    });

    it('no case=: nothing changes', async () => {
        const r = await resolve('mode=mystery');
        expect(r.rulesOverride).toBeNull();
        expect(r.caseRequested).toBe(false);
    });
});
