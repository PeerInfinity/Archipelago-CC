#!/usr/bin/env node
/**
 * probe-rule-k-dstar-on — the NIGHTLY CHECK of Rule K's no-weapon D* term, which is OFF by default (⚖ the maintainer 2026-12-08,
 * "Flag, off; nightly check on": costly accuracy goes behind a flag, and a check runs it on).
 *
 * Builds the playthrough atlas twice in one process, OFF then ON (`SEEDLING_RULE_K_DSTAR`), and asserts:
 *   (a) the ON build succeeds and compiles (`compilePlaythroughRules`: no composed-rule disagreement);
 *   (b) the ON-vs-OFF difference is EXACTLY the rows in `seedling-rule-k-dstar-on-expected.json`, by name, in BOTH
 *       directions (a row ON changes that the list lacks, a listed row ON no longer changes), every one the K arm dropped,
 *       and nothing else in the atlas moves but its id (`atlas_id`, `provenance.content_hash`);
 *   (c) the OFF build walked nothing (no D* record) and each changed row is a D* record that loosened;
 *   (d) each `reach` entry of the expected file: the location is reachable inside its level from `from` with only
 *       `items` exactly when the expectation says (`off` / `on`), so Darkshield via the Dark Suit alone is held by name.
 *   (e) tile-dead-prune: every D* record the dead prune dropped (`deadDroppedDStar`, ON) names a pruned endpoint (a
 *       `deadSubRegions` member) and is a row the ON atlas no longer has, and the dropped records that LOOSENED are EXACTLY
 *       the expected file's `prunedRows`, by name, in both directions: a row may be missing ON only for a pruned endpoint.
 * The walk's own unit rows (`seedlingChaserDStar.test.js`, `seedlingChaserPinch.test.js` with the flag on) and the ON
 * probes are separate steps of the same nightly job (test-substrates-nightly.yml `rule-k-dstar-on`).
 *
 * ⛔ NOT a `check-*.mjs`: every `check-*.mjs` is a push gate by its name (`gateRoster.isGateFile`), and this one must
 * never run on push (it would red any rules slice that moves a listed row, which is the drift the flag exists to keep
 * off the push path). It ran as `gate: rule-k-dstar-on` on push under its old name until tile-k-dstar-flag renamed it.
 *
 * A SIGNAL, never landing evidence: the committed artifacts are built OFF and every push gate holds those. A red goes to the
 * tile arc's owner.
 *
 * Run: node scripts/procgen/probe-rule-k-dstar-on.mjs [--out=<file.json>]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const EXPECTED_FILE = path.join(REPO, 'scripts/procgen/seedling-rule-k-dstar-on-expected.json');
const ENV = 'SEEDLING_RULE_K_DSTAR';

const exitKey = (regionId, e) => `${regionId} ${e.from}->${e.to}`;

/**
 * The rows whose `access_rule` differs between two atlas documents (`<region> <from>-><to>`, sorted), and whether
 * anything ELSE differs once those rules and the atlas id (and its content hash) are set equal (`otherDiff`).
 */
export function diffRuleRows(offDoc, onDoc) {
    const rules = (doc) => {
        const m = new Map();
        for (const g of doc.regions ?? []) for (const e of g.subgraph?.internal_exits ?? []) m.set(exitKey(g.region_id, e), JSON.stringify(e.access_rule ?? null));
        return m;
    };
    const a = rules(offDoc); const b = rules(onDoc);
    const changed = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
    const same = new Set(changed);
    // the atlas id and its provenance.content_hash are the content's hash, so they move with any rule
    const norm = (doc) => JSON.stringify({ ...doc, atlas_id: null, provenance: doc.provenance && { ...doc.provenance, content_hash: null }, regions: (doc.regions ?? []).map((g) => ({ ...g,
        subgraph: g.subgraph && { ...g.subgraph, internal_exits: (g.subgraph.internal_exits ?? []).map((e) => (same.has(exitKey(g.region_id, e)) ? { ...e, access_rule: '<changed>' } : e)) } })) });
    return { changed, otherDiff: norm(offDoc) !== norm(onDoc) };
}

const holds = (rule, items) => {
    if (!rule) return true;
    switch (rule.rule) {
        case 'True_': return true;
        case 'False_': return false;
        case 'Has': return items.includes(rule.args?.item_name) && (rule.args?.count ?? 1) <= 1;
        case 'And': return (rule.children ?? []).every((c) => holds(c, items));
        case 'Or': return (rule.children ?? []).some((c) => holds(c, items));
        default: return false; // pessimistic: a rule this walk cannot read is closed
    }
};

/** Whether `location` (by name) is reachable inside `level` from sub-region `from` holding only `items`. */
export function reachesLocation(doc, { level, from, items, location }) {
    const g = (doc.regions ?? []).find((r) => r.region_id === level);
    const at = g?.locations?.find((l) => l.name === location)?.sub_region;
    if (!g || !at) throw new Error(`reach: no ${location} in ${level}`);
    const seen = new Set([from]); const todo = [from];
    while (todo.length) {
        const c = todo.pop();
        for (const e of g.subgraph?.internal_exits ?? []) {
            const ends = e.from === c ? e.to : (e.to === c && e.bidirectional !== false ? e.from : null);
            if (ends && !seen.has(ends) && holds(e.access_rule, items)) { seen.add(ends); todo.push(ends); }
        }
    }
    return seen.has(at);
}

/** By name, both ways: `extra` = changed ON but not listed; `missing` = listed but not changed ON. */
export function compareToExpected(changed, expected) {
    const c = new Set(changed); const x = new Set(expected);
    return { extra: changed.filter((k) => !x.has(k)), missing: expected.filter((k) => !c.has(k)) };
}

async function main() {
    const out = process.argv.find((a) => a.startsWith('--out='))?.slice('--out='.length);
    const expected = JSON.parse(readFileSync(EXPECTED_FILE, 'utf8'));
    const P = await import(pathToFileURL(path.join(REPO, 'scripts/procgen/make-seedling-playthrough-rules.mjs')).href);
    const prior = process.env[ENV];
    let failed = 0;
    const fail = (m) => { failed += 1; console.log(`FAIL: ${m}`); };

    delete process.env[ENV];
    let t = Date.now();
    const off = P.buildPlaythroughAtlas();
    const offMs = Date.now() - t;
    const offRecords = P.playthroughChaserDStar.length;
    console.log(`OFF: built ${off.atlas_id} in ${(offMs / 1000).toFixed(1)} s; ${offRecords} D* record(s)`);
    if (offRecords) fail(`the OFF build recorded ${offRecords} D* row(s): a naked walk ran with the term off`);

    process.env[ENV] = 'on';
    t = Date.now();
    let on;
    try { on = P.buildPlaythroughAtlas(); } catch (err) { fail(`(a) the ON build threw: ${err.message}`); }
    const onMs = Date.now() - t;
    const records = [...P.playthroughChaserDStar];
    const droppedByPrune = [...P.deadDroppedDStar];
    const deadNames = new Set(P.deadSubRegions.map((d) => d.name));
    if (prior === undefined) delete process.env[ENV]; else process.env[ENV] = prior;
    let changed = [];
    if (on) {
        console.log(`ON:  built ${on.atlas_id} in ${(onMs / 1000).toFixed(1)} s; ${records.length} D* record(s), ${records.filter((r) => r.loosen).length} loosened`);
        try {
            const compiled = P.compilePlaythroughRules(on);
            if (compiled.disagrees?.length) fail(`(a) the ON rules compile with ${compiled.disagrees.length} composed-rule disagreement(s)`);
            else console.log('PASS: (a) the ON build succeeds and compiles');
        } catch (err) { fail(`(a) the ON rules do not compile: ${err.message}`); }

        const d = diffRuleRows(off, on);
        changed = d.changed;
        const { extra, missing } = compareToExpected(changed, expected.rows);
        for (const k of extra) fail(`(b) ON changes a row the expected list lacks: ${k}`);
        for (const k of missing) fail(`(b) a listed row is NOT changed ON: ${k}`);
        if (d.otherDiff) fail('(b) ON moves something other than the listed rows\' rules and the atlas id');
        if (!extra.length && !missing.length && !d.otherDiff) console.log(`PASS: (b) ON vs OFF = exactly the ${expected.rows.length} listed rows (by name, both ways)`);

        const loosened = new Set(records.filter((r) => r.loosen).map((r) => `${r.region} ${r.pair}`));
        const unexplained = changed.filter((k) => !loosened.has(k));
        const unapplied = [...loosened].filter((k) => !changed.includes(k));
        for (const k of unexplained) fail(`(c) a changed row has no loosened D* record: ${k}`);
        for (const k of unapplied) fail(`(c) a loosened D* record did not change its row: ${k}`);
        const off_ = (r) => r.theta !== expected.theta;
        for (const r of records.filter(off_)) fail(`(c) ${r.region} ${r.pair}: theta ${r.theta}, expected ${expected.theta}`);
        if (!unexplained.length && !unapplied.length && !records.some(off_)) console.log(`PASS: (c) every changed row is a loosened D* row at theta ${expected.theta}, and OFF walked nothing`);

        const failedBeforeE = failed;
        const dropped = [...new Set(droppedByPrune.filter((r) => r.loosen).map((r) => `${r.region} ${r.pair}`))].sort();
        const rowsOn = new Set();
        for (const g of on.regions ?? []) for (const e of g.subgraph?.internal_exits ?? []) rowsOn.add(exitKey(g.region_id, e));
        const pe = compareToExpected(dropped, expected.prunedRows ?? []);
        for (const k of pe.extra) fail(`(e) the prune dropped a loosened D* row the expected prunedRows lack: ${k}`);
        for (const k of pe.missing) fail(`(e) a listed prunedRows row is no longer a loosened row the prune dropped: ${k}`);
        for (const r of droppedByPrune) {
            const [from, to] = r.pair.split('->');
            const k = `${r.region} ${r.pair}`;
            if (!deadNames.has(`${r.region}__${from}`) && !deadNames.has(`${r.region}__${to}`)) fail(`(e) ${k}: dropped, but neither endpoint is a pruned sub-region`);
            if (rowsOn.has(k)) fail(`(e) ${k}: dropped as pruned, but the ON atlas still has the row`);
        }
        if (failed === failedBeforeE) console.log(`PASS: (e) the prune dropped ${droppedByPrune.length} D* record(s), each for a pruned endpoint; the ${dropped.length} loosened are exactly prunedRows`);

        for (const r of expected.reach ?? []) {
            const got = { off: reachesLocation(off, r), on: reachesLocation(on, r) };
            const name = `${r.location} from ${r.level} ${r.from} with [${r.items.join(', ')}]`;
            if (got.off !== r.off || got.on !== r.on) fail(`(d) ${name}: reachable OFF ${got.off} / ON ${got.on}, expected OFF ${r.off} / ON ${r.on}`);
            else console.log(`PASS: (d) ${name}: OFF ${got.off}, ON ${got.on}`);
        }
    }
    if (out) mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    if (out) writeFileSync(out, `${JSON.stringify({ offAtlas: off.atlas_id, onAtlas: on?.atlas_id ?? null, offMs, onMs, changed, failed }, null, 2)}\n`);
    console.log(failed ? `${failed} CHECK(S) FAILED — Rule K's D* term ON has drifted (a nightly signal for the tile arc's owner, not landing evidence)` : 'ALL CHECKS PASSED');
    process.exit(failed ? 1 : 0);
}

if (isEntryPoint(import.meta.url)) await main();
