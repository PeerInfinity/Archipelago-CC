import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gradeGame, summarize, toMarkdown, shardFile } from './multiclient-sweep-summary.js';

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

    it('reds a failed run that carries no per-client verdict by its rc', () => {
        const g = gradeGame('X.yaml', { generation: { success: true }, multiclient_test: { success: false, return_code: 1 } });
        expect(g.reason).toBe('rc 1');
    });
});

describe('summarize', () => {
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
