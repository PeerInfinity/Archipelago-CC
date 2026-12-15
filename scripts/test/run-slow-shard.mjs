#!/usr/bin/env node
/**
 * run-slow-shard.mjs — run one shard of the slow Vitest tier.
 *
 *   node scripts/test/run-slow-shard.mjs --shard=k/N [--dry-run]
 *
 * ⚖ the maintainer 2026-12-13 ("Maybe 4"): the slow tier runs as a matrix of
 * serial jobs, planned the train tier's way: vitest.slow.config.js's files,
 * longest-first off scripts/test/slow-shard-costs.json (trainShardPlan.js), each
 * shard's files through `npm run test:unit:slow` (`fileParallelism: false` stays).
 * A new `*.slow.test.js` with no cost row still runs, in the lightest shard.
 */
import { runTierShard } from './runTierShard.mjs';
import { SLOW_COSTS_URL } from './trainShardPlan.js';

process.exit(runTierShard({
    label: 'slow shard plan', tag: 'SLOW-SHARD', config: 'vitest.slow.config.js', suffix: '.slow.test.js',
    costsUrl: SLOW_COSTS_URL, costsPath: 'scripts/test/slow-shard-costs.json', npmScript: 'test:unit:slow',
    argv: process.argv.slice(2),
}));
