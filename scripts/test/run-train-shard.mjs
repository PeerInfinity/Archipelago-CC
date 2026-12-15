#!/usr/bin/env node
/**
 * run-train-shard.mjs — run one shard of the train Vitest tier.
 *
 *   node scripts/test/run-train-shard.mjs --shard=k/N [--dry-run]
 *
 * Asks vitest itself which files vitest.train.config.js collects, partitions them
 * with trainShardPlan.js, fails on an unsound partition, then runs this shard's
 * files through `npm run test:unit:train`. `--dry-run` prints every shard and stops.
 * The body is runTierShard.mjs, shared with run-slow-shard.mjs.
 */
import { runTierShard } from './runTierShard.mjs';
import { TRAIN_COSTS_URL } from './trainShardPlan.js';

process.exit(runTierShard({
    label: 'train shard plan', tag: 'TRAIN-SHARD', config: 'vitest.train.config.js', suffix: '.train.test.js',
    costsUrl: TRAIN_COSTS_URL, costsPath: 'scripts/test/train-shard-costs.json', npmScript: 'test:unit:train',
    argv: process.argv.slice(2),
}));
