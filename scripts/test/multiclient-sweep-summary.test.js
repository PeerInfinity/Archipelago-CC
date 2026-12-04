import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gradeGame, summarize, toMarkdown, shardFile, presetHasArchipelago, parseExcluded, parseArgs } from './multiclient-sweep-summary.js';

const ok = (n) => ({
    generation: { success: true, processing_time_seconds: 2 },
    multiclient_test: {
        success: true, client1_passed: true, client2_passed: true,
        client1_locations_checked: n, client1_total_locations: n,
        client2_locations_received: n, client2_total_locations: n, processing_time_seconds: 20,
    },
    world_info: { world_directory: 'g' },
});

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'mc-sum-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

function writeShard(k, results) {
    const f = shardFile(dir, k);
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ metadata: {}, results }));
}

describe('gradeGame', () => {
    it('passes a game both clients completed', () => {
        const g = gradeGame('Adventure.yaml', ok(25));
        expect(g.pass).toBe(true);
        expect(g.client2).toBe('25/25');
        expect(g.seconds).toBe(22);
    });

    it('names the short client of a red game (the 24/25 stall shape)', () => {
        const r = ok(25);
        Object.assign(r.multiclient_test, { success: false, client2_passed: false, client2_locations_received: 24, return_code: 1 });
        const g = gradeGame('Adventure.yaml', r);
        expect(g.pass).toBe(false);
        expect(g.reason).toBe('client 2 24/25');
    });

    it('reds a generation failure even with no multiclient block', () => {
        const g = gradeGame('X.yaml', { generation: { success: false, return_code: 1 } });
        expect(g.pass).toBe(false);
        expect(g.reason).toMatch(/generation failed/);
    });

    it('does not read --test-only\'s skipped generation as a failure', () => {
        const r = ok(3);
        r.generation = { success: false, note: 'Skipped in test-only mode' };
        expect(gradeGame('A.yaml', r).verdict).toBe('PASS');
    });

    it('SKIPs a failed game whose preset has no committed .archipelago', () => {
        const g = gradeGame('S.yaml', { generation: { success: false, note: 'Skipped in test-only mode' }, multiclient_test: { success: false, return_code: 1 } }, { hasPreset: false });
        expect(g.verdict).toBe('SKIP');
    });

    it('reds a failed run that carries no per-client verdict by its rc', () => {
        const g = gradeGame('X.yaml', { generation: { success: true }, multiclient_test: { success: false, return_code: 1 } });
        expect(g.reason).toBe('rc 1');
    });
});

describe('presetHasArchipelago', () => {
    it('looks for an .archipelago in the game\'s seed dir', () => {
        const d = path.join(dir, 'frontend', 'presets', 'g', 'AP_1');
        mkdirSync(d, { recursive: true });
        expect(presetHasArchipelago(dir, 'g', 'AP_1')).toBe(false);
        writeFileSync(path.join(d, 'AP_1.archipelago'), '');
        expect(presetHasArchipelago(dir, 'g', 'AP_1')).toBe(true);
        expect(presetHasArchipelago(dir, 'h', 'AP_1')).toBe(false);
    });
});

describe('summarize', () => {
    it('keeps a SKIP out of the red and lists it', () => {
        const lost = { generation: { success: false, note: 'Skipped in test-only mode' }, multiclient_test: { success: false, return_code: 1 }, world_info: { world_directory: 'sc2' }, seed_id: 'AP_1' };
        const good = { ...ok(3), seed_id: 'AP_1' };
        mkdirSync(path.join(dir, 'frontend', 'presets', 'g', 'AP_1'), { recursive: true });
        writeFileSync(path.join(dir, 'frontend', 'presets', 'g', 'AP_1', 'AP_1.archipelago'), '');
        writeShard(1, { 'A.yaml': good, 'SC2.yaml': lost });
        const s = summarize(dir, 1, { root: dir });
        expect(s.red).toBe(false);
        expect(toMarkdown(s)).toMatch(/\*\*1\/1\*\* games passed; 1 skipped \(no committed \.archipelago\): sc2/);
    });

    it('still reds a failed game whose .archipelago IS committed', () => {
        const bad = { ...ok(3), seed_id: 'AP_1' };
        bad.multiclient_test = { ...bad.multiclient_test, success: false, client2_passed: false, client2_locations_received: 2 };
        mkdirSync(path.join(dir, 'frontend', 'presets', 'g', 'AP_1'), { recursive: true });
        writeFileSync(path.join(dir, 'frontend', 'presets', 'g', 'AP_1', 'AP_1.archipelago'), '');
        writeShard(1, { 'A.yaml': bad, 'B.yaml': { ...ok(3), seed_id: 'AP_1' } });
        expect(summarize(dir, 1, { root: dir }).red).toBe(true);
    });

    it('is green when every shard reported and every game passed', () => {
        writeShard(1, { 'A.yaml': ok(3) });
        writeShard(2, { 'B.yaml': ok(4) });
        const s = summarize(dir, 2);
        expect(s.red).toBe(false);
        expect(s.games.map((g) => g.template)).toEqual(['A.yaml', 'B.yaml']);
    });

    it('is red when a shard has no results file, and names it', () => {
        writeShard(1, { 'A.yaml': ok(3) });
        const s = summarize(dir, 2);
        expect(s.red).toBe(true);
        expect(s.shards[1]).toEqual({ k: 2, present: false, games: 0 });
        expect(toMarkdown(s)).toMatch(/no results file: 2/);
    });

    it('is red with zero games (nothing was graded)', () => {
        writeShard(1, {});
        expect(summarize(dir, 1).red).toBe(true);
    });

    it('lists each red game in the markdown', () => {
        const bad = ok(5);
        Object.assign(bad.multiclient_test, { success: false, client1_passed: false, client1_locations_checked: 2 });
        writeShard(1, { 'A.yaml': ok(3), 'W.yaml': bad });
        const s = summarize(dir, 1);
        expect(s.red).toBe(true);
        const md = toMarkdown(s, { runId: '1', sha: 'abcdef1234567', ref: 'main' });
        expect(md).toMatch(/\*\*1\/2\*\* games passed/);
        expect(md).toMatch(/\*\*W\.yaml\*\*.*client 1 2\/5/);
        expect(md).toMatch(/never landing evidence/);
    });
});

// slice sdc-nightly-skip-seedling: a template the nightly leaves out on purpose stays VISIBLE.
describe('excluded templates', () => {
    const SP = 'Seedling Playthrough.yaml';
    const WHY = "put back once seedling_playthrough's single-client playthrough passes";

    it('parses repeatable --excluded=<template>::<reason> flags', () => {
        const a = parseArgs(['--artifacts=x', `--excluded=${SP}::${WHY}`, '--excluded=B.yaml', '--shards=4']);
        expect(a.shards).toBe('4');
        expect(parseExcluded(a.excluded)).toEqual([{ template: SP, reason: WHY }, { template: 'B.yaml', reason: null }]);
        expect(parseExcluded(parseArgs([]).excluded)).toEqual([]);
        expect(parseExcluded([''])).toEqual([]);
    });

    it('lists an EXCLUDED row with its reason, pass null, and keeps the run green', () => {
        writeShard(1, { 'A.yaml': ok(3) });
        const s = summarize(dir, 1, { excluded: [{ template: SP, reason: WHY }] });
        expect(s.red).toBe(false);
        expect(s.leaked).toEqual([]);
        const row = s.games.find((g) => g.template === SP);
        expect(row).toMatchObject({ verdict: 'EXCLUDED', pass: null, reason: WHY });
        const md = toMarkdown(s);
        expect(md).toMatch(/\*\*1\/1\*\* games passed; 1 excluded from this sweep: Seedling Playthrough \(put back once/);
        expect(md).toMatch(/\| Seedling Playthrough \| — \| — \| 0 \| EXCLUDED — put back once/);
    });

    it('with no exclusions, adds no row (unchanged behaviour)', () => {
        writeShard(1, { 'A.yaml': ok(3) });
        const s = summarize(dir, 1);
        expect(s.games.map((g) => g.verdict)).toEqual(['PASS']);
        expect(toMarkdown(s)).not.toMatch(/excluded/);
    });

    it('is red by name when an excluded template was played anyway', () => {
        writeShard(1, { 'A.yaml': ok(3), [SP]: ok(92) });
        const s = summarize(dir, 1, { excluded: [{ template: SP, reason: WHY }] });
        expect(s.red).toBe(true);
        expect(s.leaked).toEqual([SP]);
        expect(s.games.filter((g) => g.template === SP)).toHaveLength(1);
        expect(toMarkdown(s)).toMatch(/exclusion did not take: Seedling Playthrough\.yaml/);
    });

    it('an EXCLUDED row alone is not a PASS (zero graded games stays red)', () => {
        writeShard(1, {});
        expect(summarize(dir, 1, { excluded: [{ template: SP, reason: WHY }] }).red).toBe(true);
    });
});
