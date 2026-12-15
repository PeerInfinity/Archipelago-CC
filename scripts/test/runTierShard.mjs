/**
 * runTierShard.mjs — run one shard of a planned, serial Vitest tier (the train
 * tier, the slow tier). Shared by run-train-shard.mjs and run-slow-shard.mjs.
 *
 * Asks vitest itself which files the tier's config collects, partitions them
 * with trainShardPlan.js off the tier's committed cost table, fails on an
 * unsound partition, then runs this shard's files through the tier's npm script.
 * `--dry-run` prints every shard and stops.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkTrainPartition, loadTrainCosts, parseShardArg, planTrainShards, staleTrainCosts } from './trainShardPlan.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function collectedFiles(config, suffix) {
    const r = spawnSync('npx', ['vitest', 'list', '--config', config, '--filesOnly'],
        { cwd: REPO, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`vitest list exited ${r.status}:\n${r.stdout}\n${r.stderr}`);
    // eslint-disable-next-line no-control-regex
    const lines = r.stdout.replace(/\x1b\[[0-9;]*m/g, '').split('\n').map((l) => l.trim());
    return lines.filter((l) => l.endsWith(suffix));
}

/**
 * @param {{label: string, tag: string, config: string, suffix: string,
 *   costsUrl: URL, costsPath: string, npmScript: string, argv: string[]}} tier
 *   label: the `::error title=` text; tag: the plan line prefix (`TRAIN-SHARD`).
 */
export function runTierShard({ label, tag, config, suffix, costsUrl, costsPath, npmScript, argv }) {
    const { k, n } = parseShardArg(argv.find((a) => a.startsWith('--shard='))?.slice('--shard='.length));
    const files = collectedFiles(config, suffix);
    if (!files.length) {
        console.error(`::error title=${label}::vitest collected no ${suffix} file`);
        return 1;
    }
    const costs = loadTrainCosts(costsUrl);
    const shards = planTrainShards({ files, costs, bins: n });
    for (const s of shards) {
        console.log(`${tag} ${s.shard}/${n}: ${s.files.length} file(s), ~${s.seconds}s planned`);
        for (const f of s.files) console.log(`  ${f}${s.unpriced.includes(f) ? '  (no cost row: placed in the lightest shard)' : ''}`);
    }
    const problems = checkTrainPartition(shards, files);
    if (problems.length) {
        for (const p of problems) console.error(`::error title=${label}::${p}`);
        return 1;
    }
    for (const f of staleTrainCosts(files, costs)) console.log(`::warning title=${label}::cost row for a file that no longer exists: ${f}`);
    for (const f of shards.flatMap((s) => s.unpriced)) console.log(`::warning title=${label}::no cost row in ${costsPath}: ${f}`);
    if (argv.includes('--dry-run')) return 0;

    const r = spawnSync('npm', ['run', npmScript, '--', ...shards[k - 1].files], { cwd: REPO, stdio: 'inherit' });
    return r.status ?? 1;
}
