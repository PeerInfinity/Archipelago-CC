/**
 * nightly-manual-summary.js — the nightly manual-batch run's morning read:
 * one row per batch, red when a row failed, the run did not finish its
 * roster, the job went red, or the batch left no results at all.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildSummary, CHECKS_JOB_NAME, DSTAR_JOB_NAME, formatMarkdown, HAND_RULES_JOB_NAME, jobConclusions } from './nightly-manual-summary.js';

const BUDGET = 600_000;
const t0 = Date.parse('2026-11-12T10:40:00Z');
const row = (id, status, startS, endS) => ({
    id, status,
    startTime: new Date(t0 + startS * 1000).toISOString(),
    endTime: endS == null ? undefined : new Date(t0 + endS * 1000).toISOString(),
});

function results(batch, rows, notRunIds = [], extra = {}) {
    return {
        mode: 'test-substrates', batch, flavour: 'unbundled', frozen: { head: 'abcdef0123456789' },
        summary: {
            passedCount: rows.filter((r) => r.status === 'passed').length,
            failedCount: rows.filter((r) => r.status === 'failed').length,
            enabledCount: rows.length + notRunIds.length, notRunIds,
        },
        testDetails: rows, ...extra,
    };
}

let dir;
function put(batch, name, data) {
    const d = path.join(dir, `test-results-${batch}`, 'test-results', 'in-app-tests');
    mkdirSync(d, { recursive: true });
    writeFileSync(path.join(d, name), JSON.stringify(data));
}
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'nightly-summary-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

// The nightly always runs the train-checks job, the Rule K D* ON job and the hand-rule job too; `checks` / `dstar` /
// `handRules` set their conclusions (null = leave the job out).
const jobs = (pairs, checks = 'success', dstar = 'success', handRules = 'success') => ({ jobs: [
    ...pairs.map(([b, c]) => ({ name: `manual / Substrate tests — ${b} batch`, conclusion: c })),
    ...(checks === null ? [] : [{ name: CHECKS_JOB_NAME, conclusion: checks }]),
    ...(dstar === null ? [] : [{ name: DSTAR_JOB_NAME, conclusion: dstar }]),
    ...(handRules === null ? [] : [{ name: HAND_RULES_JOB_NAME, conclusion: handRules }]),
] });

describe('jobConclusions', () => {
    it('maps the called workflow\'s job names (caller prefix and all) to batches; ignores other jobs', () => {
        expect(jobConclusions({ jobs: [
            { name: 'manual / Substrate tests — bot-walks batch', conclusion: 'success' },
            { name: 'manual / Resolve the batch', conclusion: 'success' },
            { name: 'Summary', conclusion: null, status: 'in_progress' },
        ] })).toEqual({ 'bot-walks': 'success' });
    });
});

describe('buildSummary', () => {
    it('all green: counts, OK headroom, not red', () => {
        put('noiz2sa', 'test-results-2026-11-12T10-50-00.json',
            results('noiz2sa', [row('a', 'passed', 0, 10), row('b', 'passed', 11, 20)]));
        const s = buildSummary({ batches: ['noiz2sa'], artifactsDir: dir, jobs: jobs([['noiz2sa', 'success']]), runId: 7, sha: 'abc', ref: 'main', budgetFallbackMs: BUDGET });
        expect(s.red).toBe(false);
        expect(s.batches.noiz2sa).toMatchObject({ result: 'green', passed: 2, total: 2, failing: [], headroom: { verdict: 'ok', spanMs: 20_000 } });
    });

    it('a failed row, a cut-off row and never-started rows are each named; the batch is red', () => {
        put('tutorials', 'test-results-2026-11-12T10-50-00.json', results('tutorials',
            [row('ok', 'passed', 0, 5), row('bad', 'failed', 6, 9), row('mid', 'running', 10)], ['mid', 'n1', 'n2']));
        const s = buildSummary({ batches: ['tutorials'], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET });
        expect(s.batches.tutorials).toMatchObject({ red: true, failing: ['bad'], cutOff: ['mid'], neverStarted: ['n1', 'n2'], headroom: { verdict: 'fail' } });
        expect(s.redBatches).toEqual(['tutorials']);
    });

    it('a red JOB with every row green (a handler error, the cap) still reads red', () => {
        put('cloudberry', 'test-results-2026-11-12T10-50-00.json', results('cloudberry', [row('a', 'passed', 0, 5)]));
        const s = buildSummary({ batches: ['cloudberry'], artifactsDir: dir, jobs: jobs([['cloudberry', 'failure']]), budgetFallbackMs: BUDGET });
        expect(s.batches.cloudberry).toMatchObject({ red: true, passed: 1, total: 1, job: 'failure' });
    });

    it('a batch with no artifact is red as no-results, never silently absent', () => {
        const s = buildSummary({ batches: ['bot-walks'], artifactsDir: dir, jobs: jobs([['bot-walks', 'cancelled']]), budgetFallbackMs: BUDGET });
        expect(s.batches['bot-walks']).toMatchObject({ result: 'no-results', red: true, job: 'cancelled' });
    });

    it('grades the newest unbundled whole-batch file, skipping solo (testIds) and bundled ones', () => {
        put('noiz2sa', 'test-results-2026-11-12T10-50-00.json', results('noiz2sa', [row('a', 'failed', 0, 5)]));
        put('noiz2sa', 'test-results-2026-11-12T10-51-00.json', results('noiz2sa', [row('a', 'passed', 0, 5)]));
        put('noiz2sa', 'test-results-2026-11-12T10-52-00.json', results('noiz2sa', [row('a', 'failed', 0, 5)], [], { testIds: ['a'] }));
        put('noiz2sa', 'test-results-2026-11-12T10-53-00.json', results('noiz2sa', [row('a', 'failed', 0, 5)], [], { flavour: 'bundled' }));
        const s = buildSummary({ batches: ['noiz2sa'], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET });
        expect(s.batches.noiz2sa).toMatchObject({ red: false, file: 'test-results-2026-11-12T10-51-00.json' });
    });
});

describe('the bundled legs (⚖ the maintainer 2026-12-13, Q2: playback-bot on the bundled boot, a signal only)', () => {
    const putBundled = (batch, name, data) => put(`${batch}-bundled`, name, data);
    const bundledJob = (b, c) => ({ name: `manual-bundled / Substrate tests — ${b} batch (bundled boot)`, conclusion: c });

    it('the bundled job name maps to its own key, never the unbundled batch', () => {
        expect(jobConclusions({ jobs: [
            { name: 'manual / Substrate tests — noiz2sa batch', conclusion: 'success' }, bundledJob('playback-bot', 'failure'),
        ] })).toEqual({ noiz2sa: 'success', 'playback-bot (bundled)': 'failure' });
    });

    it('grades the newest BUNDLED file of the -bundled artifact as its own row, named bundled', () => {
        putBundled('playback-bot', 'test-results-2026-11-12T10-50-00.json',
            results('playback-bot', [row('a', 'failed', 0, 5)], [], { flavour: 'bundled' }));
        putBundled('playback-bot', 'test-results-2026-11-12T10-51-00.json',
            results('playback-bot', [row('a', 'passed', 0, 5)], [], { flavour: 'bundled' }));
        putBundled('playback-bot', 'test-results-2026-11-12T10-52-00.json', results('playback-bot', [row('a', 'failed', 0, 5)]));
        const s = buildSummary({ batches: [], bundledBatches: ['playback-bot'], artifactsDir: dir,
            jobs: { jobs: [bundledJob('playback-bot', 'success'), { name: CHECKS_JOB_NAME, conclusion: 'success' },
                { name: DSTAR_JOB_NAME, conclusion: 'success' }, { name: HAND_RULES_JOB_NAME, conclusion: 'success' }] },
            budgetFallbackMs: BUDGET });
        expect(s.red).toBe(false);
        expect(s.batches['playback-bot (bundled)']).toMatchObject({
            batch: 'playback-bot (bundled)', flavour: 'bundled', result: 'green', job: 'success', file: 'test-results-2026-11-12T10-51-00.json',
        });
        expect(formatMarkdown(s)).toContain('| playback-bot (bundled) | 🟢 green | 1/1 |');
    });

    it('a failing bundled row makes the nightly red, named as the bundled leg; no artifact is red as no-results', () => {
        putBundled('playback-bot', 'test-results-2026-11-12T10-50-00.json',
            results('playback-bot', [row('door', 'failed', 0, 5)], [], { flavour: 'bundled' }));
        const s = buildSummary({ batches: [], bundledBatches: ['playback-bot'], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET });
        expect(s.redBatches).toEqual(['playback-bot (bundled)']);
        expect(s.batches['playback-bot (bundled)']).toMatchObject({ failing: ['door'] });
        const none = buildSummary({ batches: [], bundledBatches: ['bot-walks'], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET });
        expect(none.batches['bot-walks (bundled)']).toMatchObject({ result: 'no-results', red: true });
    });

    it('an unbundled batch of the same name never reads the bundled artifact, nor the bundled one the unbundled', () => {
        put('playback-bot', 'test-results-2026-11-12T10-50-00.json', results('playback-bot', [row('a', 'passed', 0, 5)]));
        putBundled('playback-bot', 'test-results-2026-11-12T10-50-00.json',
            results('playback-bot', [row('a', 'failed', 0, 5)], [], { flavour: 'bundled' }));
        const s = buildSummary({ batches: ['playback-bot'], bundledBatches: ['playback-bot'], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET });
        expect(s.batches['playback-bot']).toMatchObject({ red: false });
        expect(s.batches['playback-bot (bundled)']).toMatchObject({ red: true, failing: ['a'] });
    });
});

describe('the Seedling train checks job (⚖ the maintainer 2026-11-17, "Train tier + nightly")', () => {
    it('a red checks job makes the nightly red with every batch green, and the markdown names it', () => {
        put('noiz2sa', 'test-results-2026-11-12T10-50-00.json', results('noiz2sa', [row('a', 'passed', 0, 10)]));
        const s = buildSummary({ batches: ['noiz2sa'], artifactsDir: dir, jobs: jobs([['noiz2sa', 'success']], 'failure'), budgetFallbackMs: BUDGET });
        expect(s.redBatches).toEqual([]);
        expect(s.checks).toMatchObject({ conclusion: 'failure', red: true });
        expect(s.red).toBe(true);
        const md = formatMarkdown(s);
        expect(md).toContain('RED (train checks)');
        expect(md).toContain(`**${CHECKS_JOB_NAME}**`);
    });

    it('checks alone (`only=seedling-checks`: no batches) is green on a green job', () => {
        const s = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([]), budgetFallbackMs: BUDGET });
        expect(s).toMatchObject({ red: false, checks: { conclusion: 'success', red: false } });
    });

    it('under `only=seedling-checks` the skipped hand-rule job is `not run`, never red', () => {
        const s = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', 'skipped', 'skipped'), budgetFallbackMs: BUDGET, only: 'seedling-checks' });
        expect(s).toMatchObject({ red: false, handRules: { conclusion: null, red: false, reason: 'not run (only=seedling-checks)' },
            dstar: { conclusion: null, red: false } });
    });

    it('missing from a job list that was read is red; no job list at all is ungraded, not red', () => {
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], null), budgetFallbackMs: BUDGET }).checks)
            .toMatchObject({ conclusion: 'missing', red: true });
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: null, budgetFallbackMs: BUDGET }).checks)
            .toMatchObject({ conclusion: null, red: false });
    });
});

describe('the maze hand-rule check job (lab slice F7, verify-hand-rules.mjs --fixtures)', () => {
    it('a red hand-rule job makes the nightly red with every batch and the train checks green, and the markdown names it', () => {
        put('noiz2sa', 'test-results-2026-11-12T10-50-00.json', results('noiz2sa', [row('a', 'passed', 0, 10)]));
        const s = buildSummary({ batches: ['noiz2sa'], artifactsDir: dir, jobs: jobs([['noiz2sa', 'success']], 'success', 'success', 'failure'), budgetFallbackMs: BUDGET });
        expect(s).toMatchObject({ red: true, redBatches: [], checks: { red: false }, handRules: { conclusion: 'failure', red: true } });
        const md = formatMarkdown(s);
        expect(md).toContain('RED (hand-rule check)');
        expect(md).toContain(`**${HAND_RULES_JOB_NAME}**`);
    });

    it('alone (`only=hand-rules`): green on a green job, the skipped train checks `not run`', () => {
        const s = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'skipped', 'skipped', 'success'), budgetFallbackMs: BUDGET, only: 'hand-rules' });
        expect(s).toMatchObject({ red: false, handRules: { conclusion: 'success', red: false }, checks: { conclusion: null, red: false },
            dstar: { conclusion: null, red: false } });
        // ⛔ the alone-option skips only the OTHER jobs: its own job missing is still red
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], null, null, null), budgetFallbackMs: BUDGET, only: 'hand-rules' }).red).toBe(true);
    });

    it('under the other alone-options (`seedling-checks`, `rule-k-dstar-on`) the hand-rule job reads `not run`, never red', () => {
        for (const only of ['seedling-checks', 'rule-k-dstar-on']) {
            expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', 'success', null), budgetFallbackMs: BUDGET, only }).handRules)
                .toMatchObject({ conclusion: null, red: false, reason: `not run (only=${only})` });
        }
    });

    it('missing from a job list that was read is red (the nightly always runs it)', () => {
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', 'success', null), budgetFallbackMs: BUDGET }).handRules)
            .toMatchObject({ conclusion: 'missing', red: true });
    });
});

describe('the Rule K D* ON job (⚖ the maintainer 2026-12-08, "Flag, off; nightly check on")', () => {
    it('a red D* job makes the nightly red, named as a signal for the tile arc\'s owner', () => {
        const s = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', 'failure'), budgetFallbackMs: BUDGET });
        expect(s).toMatchObject({ red: true, checks: { red: false }, dstar: { conclusion: 'failure', red: true } });
        const md = formatMarkdown(s);
        expect(md).toContain('RED (Rule K D* ON)');
        expect(md).toContain(`**${DSTAR_JOB_NAME}**`);
        expect(md).toContain('tile arc\'s owner, never landing evidence');
    });
    it('missing from the nightly is red; a dispatch that runs one job alone leaves the other ungraded, not red', () => {
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', null), budgetFallbackMs: BUDGET }).dstar)
            .toMatchObject({ conclusion: 'missing', red: true });
        const alone = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], null, 'success'), budgetFallbackMs: BUDGET, only: 'rule-k-dstar-on' });
        expect(alone).toMatchObject({ red: false, checks: { conclusion: null, red: false }, dstar: { conclusion: 'success', red: false } });
        const checksAlone = buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], 'success', null), budgetFallbackMs: BUDGET, only: 'seedling-checks' });
        expect(checksAlone).toMatchObject({ red: false, dstar: { conclusion: null, red: false } });
        expect(alone.handRules).toMatchObject({ conclusion: null, red: false });
        // ⛔ the alone-option skips only the OTHER job: its own job missing is still red
        expect(buildSummary({ batches: [], artifactsDir: dir, jobs: jobs([], null, null), budgetFallbackMs: BUDGET, only: 'rule-k-dstar-on' }).red).toBe(true);
    });
});

describe('formatMarkdown', () => {
    it('one row per batch with PASSED/total, unfinished counts and the headroom verdict; says signal-only', () => {
        put('noiz2sa', 'test-results-2026-11-12T10-50-00.json', results('noiz2sa', [row('a', 'passed', 0, 10)]));
        const md = formatMarkdown(buildSummary({ batches: ['noiz2sa', 'bot-walks'], artifactsDir: dir, jobs: null, runId: 42, sha: '0123456789abcdef', ref: 'main', budgetFallbackMs: BUDGET }));
        expect(md).toContain('RED (bot-walks)');
        expect(md).toContain('SIGNAL only');
        expect(md).toMatch(/\| noiz2sa \| 🟢 green \| 1\/1 \| — \| 0 \| OK 10 s \/ 600 s \|/);
        expect(md).toMatch(/\| bot-walks \| 🔴 no-results \| 0\/0 \|/);
    });
});
