/**
 * slowShardPlan — every slow-tier file lands in exactly one
 * `JavaScript Unit Tests (slow Vitest shard k/N)` job, so a new `*.slow.test.js`
 * cannot silently drop out of CI (⚖ the maintainer 2026-12-13, "Maybe 4").
 * The planner is the train tier's (trainShardPlan.js); the runner is
 * run-slow-shard.mjs, sharing runTierShard.mjs with run-train-shard.mjs.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import slowConfig from '../../vitest.slow.config.js';
import { checkTrainPartition, loadTrainCosts, planTrainShards, SLOW_COSTS_URL, staleTrainCosts } from './trainShardPlan.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW = readFileSync(join(REPO, '.github/workflows/unittests_frontend.yml'), 'utf8');

function slowFilesOnDisk(dir, out = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) slowFilesOnDisk(path, out);
        else if (entry.name.endsWith('.slow.test.js')) out.push(relative(REPO, path).replaceAll('\\', '/'));
    }
    return out;
}

const slowJob = () => WORKFLOW.slice(WORKFLOW.indexOf('\n  javascript-tests-slow:\n'), WORKFLOW.indexOf('\n  headless-gates:\n'));
const matrixLength = () => JSON.parse(/^ {8}shard: (\[.*\])$/m.exec(slowJob())[1]).length;

// The roots of vitest.slow.config.js's include globs (pinned below).
const SLOW_ROOTS = ['frontend', 'scripts'];

describe('the committed slow tier', () => {
    const files = SLOW_ROOTS.flatMap((r) => slowFilesOnDisk(join(REPO, r)));
    const costs = loadTrainCosts(SLOW_COSTS_URL);
    const shards = planTrainShards({ files, costs, bins: matrixLength() });

    it('the walk above collects what vitest.slow.config.js collects', () => {
        expect(slowConfig.test.include).toEqual(SLOW_ROOTS.map((r) => `${r}/**/*.slow.test.js`));
        expect(files.length).toBeGreaterThan(0);
    });

    it('the workflow runs the slow tier as four shards', () => {
        expect(matrixLength()).toBe(4);
    });

    it('every slow file is in exactly one shard of the workflow matrix', () => {
        expect(checkTrainPartition(shards, files)).toEqual([]);
        expect(shards.flatMap((s) => s.files).sort()).toEqual([...files].sort());
    });

    // Warn, never fail, as for the train tier: cost rows only balance the shards.
    it('reports a cost row with no file and a file with no cost row, without failing', () => {
        for (const f of staleTrainCosts(files, costs)) console.log(`::warning title=slow shard plan::cost row for a file that no longer exists: ${f}`);
        for (const f of shards.flatMap((s) => s.unpriced)) console.log(`::warning title=slow shard plan::no cost row in scripts/test/slow-shard-costs.json: ${f}`);
    });

    it('the workflow runs the planner with the matrix-derived k/N, inside the suite family, never cancelling siblings', () => {
        const job = slowJob();
        expect(job).toContain('name: JavaScript Unit Tests (slow Vitest shard ${{ matrix.shard }}/${{ strategy.job-total }})');
        expect(job).toContain('node scripts/test/run-slow-shard.mjs --shard=${{ matrix.shard }}/${{ strategy.job-total }}');
        expect(job).toMatch(/fail-fast: false/);
    });

    it('package.json keeps the serial slow config behind test:unit:slow', () => {
        expect(JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')).scripts['test:unit:slow'])
            .toBe('vitest run --config vitest.slow.config.js');
        expect(slowConfig.test.fileParallelism).toBe(false);
    });
});
