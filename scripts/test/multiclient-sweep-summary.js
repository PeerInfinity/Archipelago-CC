#!/usr/bin/env node
/**
 * multiclient-sweep-summary.js — the morning read of the NIGHTLY multiclient sweep
 * (.github/workflows/test-multiclient-nightly.yml; slice sdc-multiclient-guard,
 * ⚖ Robert 2026-12-02, "On push + nightly": "a nightly run of the full multiclient
 * sweep on main that pushes nothing, as a drift signal").
 *
 * Reads the shard results the nightly's summary job downloaded:
 *   <artifacts>/multiclient-split-<k>/test-results-split-<k>.json
 *       each shard's `test-all-templates.py --multiclient` output
 *       ({ metadata, results: { "<Template>.yaml": {...} } });
 * and writes:
 *   - markdown for $GITHUB_STEP_SUMMARY: one row per game — generation,
 *     client 1 (checked/total), client 2 (received/total), seconds, verdict;
 *   - multiclient-nightly-summary.json: { runId, sha, ref, red, shards, games }.
 *
 * A shard whose results file is missing (the job died before writing it) is
 * red by name: a summary that silently graded the shards that did report would
 * read green with a quarter of the roster absent.
 *
 * Exit 1 when any game or shard is red, so the run reads red in the Actions
 * list; exit 0 otherwise.
 *
 * Usage:
 *   node scripts/test/multiclient-sweep-summary.js --artifacts=<dir> --shards=<n> \
 *     [--run-id=<id>] [--sha=<sha>] [--ref=<ref>] \
 *     [--out=multiclient-nightly-summary.json] [--md=<file>]
 */
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Where shard k's results file lands after download-artifact (one dir per artifact). */
export function shardFile(artifactsDir, k) {
    return path.join(artifactsDir, `multiclient-split-${k}`, `test-results-split-${k}.json`);
}

/** One game's row off a test-all-templates result entry. */
export function gradeGame(template, r) {
    const gen = r.generation || {};
    const mc = r.multiclient_test || {};
    const generated = gen.success !== false; // --test-only results carry no generation block
    const pass = generated && mc.success === true;
    let reason = null;
    if (!generated) reason = `generation failed (rc ${gen.return_code ?? '?'})`;
    else if (!mc.success) {
        const bits = [];
        if (mc.client1_passed === false) bits.push(`client 1 ${mc.client1_locations_checked ?? '?'}/${mc.client1_total_locations ?? '?'}`);
        if (mc.client2_passed === false) bits.push(`client 2 ${mc.client2_locations_received ?? '?'}/${mc.client2_total_locations ?? '?'}`);
        if (!bits.length) bits.push(`rc ${mc.return_code ?? '?'}`);
        reason = bits.join(', ');
        if (mc.first_error_line) reason += ` — ${String(mc.first_error_line).slice(0, 160)}`;
    }
    return {
        template,
        game: r.world_info?.world_directory || r.game_name_from_filename || template,
        pass,
        reason,
        client1: mc.client1_total_locations != null ? `${mc.client1_locations_checked ?? 0}/${mc.client1_total_locations}` : null,
        client2: mc.client2_total_locations != null ? `${mc.client2_locations_received ?? 0}/${mc.client2_total_locations}` : null,
        seconds: (gen.processing_time_seconds || 0) + (mc.processing_time_seconds || 0),
    };
}

/** Grade every shard: { red, shards: [{k, present, games}], games: [...] }. */
export function summarize(artifactsDir, shardCount) {
    const shards = [];
    const games = [];
    for (let k = 1; k <= shardCount; k++) {
        const file = shardFile(artifactsDir, k);
        if (!existsSync(file)) { shards.push({ k, present: false, games: 0 }); continue; }
        const results = JSON.parse(readFileSync(file, 'utf8')).results || {};
        const rows = Object.keys(results).sort().map((t) => ({ ...gradeGame(t, results[t]), shard: k }));
        shards.push({ k, present: true, games: rows.length });
        games.push(...rows);
    }
    games.sort((a, b) => a.template.localeCompare(b.template));
    const red = shards.some((s) => !s.present) || games.some((g) => !g.pass) || games.length === 0;
    return { red, shards, games };
}

export function toMarkdown(s, { runId, sha, ref } = {}) {
    const passed = s.games.filter((g) => g.pass).length;
    const lines = [];
    lines.push(`## Multiclient nightly sweep — ${s.red ? '🔴 RED' : '🟢 green'}`);
    lines.push('');
    lines.push(`A drift SIGNAL at \`${ref || '?'}\` ${sha ? `\`${sha.slice(0, 10)}\`` : ''} (run ${runId || '?'}), never landing evidence for any SHA.`);
    lines.push('');
    lines.push(`**${passed}/${s.games.length}** games passed.`);
    const missing = s.shards.filter((sh) => !sh.present).map((sh) => sh.k);
    if (missing.length) lines.push(`**Shard(s) with no results file: ${missing.join(', ')}** — their games were not graded.`);
    const red = s.games.filter((g) => !g.pass);
    if (red.length) {
        lines.push('');
        lines.push('### Red');
        for (const g of red) lines.push(`- **${g.template}** (\`${g.game}\`, shard ${g.shard}): ${g.reason}`);
    }
    lines.push('');
    lines.push('| Game | Client 1 checked | Client 2 received | s | Verdict |');
    lines.push('|---|---|---|---|---|');
    for (const g of s.games) {
        lines.push(`| ${g.template.replace(/\.yaml$/, '')} | ${g.client1 ?? '—'} | ${g.client2 ?? '—'} | ${g.seconds.toFixed(0)} | ${g.pass ? 'PASS' : 'FAIL'} |`);
    }
    return lines.join('\n') + '\n';
}

function parseArgs(argv) {
    const a = {};
    for (const arg of argv) {
        const m = /^--([^=]+)=(.*)$/.exec(arg);
        if (m) a[m[1]] = m[2];
    }
    return a;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const a = parseArgs(process.argv.slice(2));
    if (!a.artifacts || !a.shards) {
        console.error('usage: multiclient-sweep-summary.js --artifacts=<dir> --shards=<n> [--out=…] [--md=…]');
        process.exit(2);
    }
    const s = summarize(a.artifacts, Number(a.shards));
    const meta = { runId: a['run-id'] || null, sha: a.sha || null, ref: a.ref || null };
    const md = toMarkdown(s, meta);
    process.stdout.write(md);
    if (a.md) appendFileSync(a.md, md);
    writeFileSync(a.out || 'multiclient-nightly-summary.json', JSON.stringify({ ...meta, ...s }, null, 2) + '\n');
    process.exit(s.red ? 1 : 0);
}
