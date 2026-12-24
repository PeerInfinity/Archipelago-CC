/**
 * nes-maze-rom S23 (⚖ the maintainer 2026-12-24, "A: back to JS, say why"): whatever the ROM build refuses about the WORLD is an
 * `NesRomRefusal`, which the Maze panel answers with the JS view and one line that says why; a program error is not one, and stays
 * "Build failed: …". The refusals are marked where they are thrown (`nesRom/worldRefusal.js`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { decodePng } from '../../../scripts/procgen/extract-seedling-masks.mjs';
import { loadEngineRelease, readPresetRules } from '../../../scripts/nesrom/engineRelease.mjs';
import { packsBaseUrl } from '../contentPacks/contentPacks.js';
import { nesFallbackNotice } from '../mazeRoom/mazeRoomUI.js';
import { bankRules, PASS } from '../nesRom/bankWorld.testkit.js';
import { NesArtError } from '../nesRom/chr.js';
import { WorldRefusal } from '../nesRom/worldRefusal.js';
import { buildNesRom, checkNesBuildable, NesRomRefusal } from './nesMazeRom.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const release = loadEngineRelease();
const artIo = {
    base: packsBaseUrl(),
    readJson: async (url) => JSON.parse(readFileSync(new URL(url), 'utf8')),
    decode: async (url) => { const { width, height, rgba } = decodePng(readFileSync(new URL(url)), url); return { width, height, rgba }; },
};
const base = () => structuredClone(readPresetRules(join(PRESETS, 'procgen_maze/AP_1')));
const thrownBy = (rules, o = {}) => buildNesRom({ rules, release, artIo, ...o }).then(() => null, (e) => e);
const slot = (field, max_size) => ({ ...release, layout: { ...release.layout, [field]: { ...release.layout[field], max_size } } });
/** A world whose doors ask `rule`. */
const asking = (rule) => {
    const rules = bankRules();
    for (const { playable_payload: p } of Object.values(rules.preset_sidecars['1'])) {
        for (const o of Object.values(p.obstacleLib ?? {})) Object.assign(o, { clear_set_type: 'rule', clear_rule: rule });
    }
    return rules;
};

describe('what the build refuses about the world goes back to the JS view, with the reason', () => {
    it.each([
        ['a rule the ROM does not check', () => [asking({ rule: 'NoSuchRule', args: {} })], WorldRefusal, /the NES game can't check "NoSuchRule"/],
        ['a rule deeper than the ROM reads', () => {
            let rule = { rule: 'Has', args: { item_name: PASS } };
            for (let i = 0; i < 20; i++) rule = { rule: 'And', children: [{ rule: 'Has', args: { item_name: PASS } }, rule] };
            return [asking(rule)];
        }, WorldRefusal, /^gate \d+: rule needs a stack of \d+, over \d+$/],
        ['more data than the ROM holds', () => [base(), { release: slot('data_slot', 1) }], WorldRefusal, /^this world is too big for an NES ROM: it takes \d+ bytes \(at most 1\)$/],
        ['more checks and locks than their lists hold', () => [base(), { release: slot('mailbox', 1) }], WorldRefusal, /^this world has too many checks and locks for an NES ROM/],
        ['a check the maze has no cell for', () => {
            const rules = base(), region = Object.values(rules.regions['1']).find((r) => r.locations?.length);
            region.locations.push({ ...region.locations[0], name: 'Nowhere' });
            return [rules];
        }, WorldRefusal, /AP location Nowhere .* has no cell in any room/],
    ])('%s', async (_, make, kind, words) => {
        const [rules, o] = make(), e = await thrownBy(rules, o);
        expect(e).toBeInstanceOf(NesRomRefusal);
        expect(e.cause).toBeInstanceOf(kind);
        expect(e.message).toMatch(words);
        expect(nesFallbackNotice(e)).toBe(`NES view unavailable (${e.message}); showing the JS view.`);
    });

    it('every committed top-down world the feature check lets through is a ROM or a refusal in words, and some are refused', async () => {
        const dir = join(PRESETS, 'procgen_topdown'), refused = [];
        for (const name of readdirSync(dir)) {
            const rules = readPresetRules(join(dir, name));
            try { checkNesBuildable(rules, '1', release.layout); } catch (e) { expect(e, name).toBeInstanceOf(NesRomRefusal); continue; }
            const e = await thrownBy(rules);
            if (!e) continue;
            expect(e, `${name}: ${e.stack}`).toBeInstanceOf(NesRomRefusal);
            expect(nesFallbackNotice(e), name).toMatch(/^NES view unavailable \((?!.*(nesRom|packWorld|compile|undefined))\S.*\); showing the JS view\.$/);
            refused.push(e.cause);
        }
        expect(refused.some((c) => c instanceof NesArtError)).toBe(true);
        expect(refused.some((c) => !(c instanceof NesArtError))).toBe(true);
    });
});

describe('a program error is no refusal', () => {
    it.each([
        ['an engine file that is not the one its layout names', () => [base(), { release: { ...release, engine: release.engine.map((b, i) => (i === 100 ? b ^ 1 : b)) } }], /sha256/],
        ['art without its font', () => [base(), { artIo: { ...artIo, decode: async () => ({ width: 1, height: 1, rgba: new Uint8Array(4) }) } }], /has no cell for/],
        ['a TypeError', () => { const rules = base(); Object.defineProperty(rules, 'regions', { get: () => undefined.x }); return [rules]; }, /undefined/],
    ])('%s', async (_, make, words) => {
        const [rules, o] = make(), e = await thrownBy(rules, o);
        expect(e).toBeInstanceOf(Error);
        expect(e).not.toBeInstanceOf(NesRomRefusal);
        expect(e.message).toMatch(words);
    });
});
