#!/usr/bin/env node
/**
 * verify-hand-rules — **EVERY MAZE HAND RULE, CHECKED WITH NO TRUSTED STAMP** (lab slice F7
 * `lab-maze-hand-rules`; ⚖ the maintainer 9696ab76 Q5 (a): costly rules accuracy goes behind a flag, plus a check
 * that runs it on).
 *
 * The lab's export checks each hand rule against the real room and trusts a room's stamp. This CLI runs the SAME
 * export path — `deriveExportAtlasOf(record, {}, {ignoreStamps: true})`, no second copy of the check — so every
 * hand rule gets its own verdict: `verified`, `unverified` (a counted bound or an unknown landing, named), or
 * `looser` (the rule lets a player through where the room does not: `reach`, or strands them: `stranding`). The
 * export has no clock (lab-maze-export-worker): the same set always gives the same verdicts.
 *
 * Run:
 *   node scripts/procgen/verify-hand-rules.mjs <library.json>   a region-library JSON (a lab download)
 *   node scripts/procgen/verify-hand-rules.mjs <record.json>    a set record JSON `{library, overlay}`
 *   node scripts/procgen/verify-hand-rules.mjs --fixtures       every HAND_RULE_FIXTURES room, each as a
 *                                                               one-room library, against its `expect`
 *   ⚠ A plain library is checked with ENTRANCE STARTS ONLY: it carries no overlay, so no links (a room
 *   entered through a link is not checked from that side). Give the set record to check with its links.
 *
 * Output: one line per hand rule, `<room> <id> <verdict>[ <reason>]`; a hand rule the export does not use
 * (its feature now has a derived rule) prints `<room> <id> unused`; then
 * `hand rules: <v> verified, <u> unverified, <l> looser`. With `--fixtures`, a mismatch prints a
 * `MISMATCH <room>: …` line and the last line is `fixtures: <met>/<n> met`.
 *
 * Exit: 0 when no hand rule is looser; 1 when one is looser or the export refuses; 2 on a usage or IO error.
 * With `--fixtures` the `expect` IS the verdict (some fixtures are looser on purpose): 0 when every one is met,
 * 1 on any mismatch.
 *
 * ⛔ The name keeps it OFF the per-push gate roster (`gateRoster.isGateFile` takes `check-*.mjs` only):
 * it is the costly check, run nightly by `test-substrates-nightly.yml`'s `Maze hand-rule check` job.
 */
import { readFileSync } from 'node:fs';

import { argvHelp, isEntryPoint } from './argvHelp.js';
import { deriveExportAtlasOf, emptyMazeOverlay } from '../../frontend/modules/mazeRoom/mazeAtlasDerivation.js';
import { HAND_RULE_FIXTURES, oneRoomLibrary } from '../../frontend/modules/mazeRoom/mazeHandRule.fixtures.js';

argvHelp(import.meta.url);

/** ⛓ The full check's options: the export's own path with no trusted stamp (the export has no clock). */
export const FULL_CHECK_OPTIONS = Object.freeze({ ignoreStamps: true });

/** `{library, overlay}` off a parsed file: a set record as is, a bare library with an empty overlay. */
export function recordOf(json) {
    if (json && typeof json === 'object' && json.library && typeof json.library === 'object') {
        return { library: json.library, overlay: json.overlay ?? emptyMazeOverlay() };
    }
    if (json && typeof json === 'object' && Array.isArray(json.entries)) {
        return { library: json, overlay: emptyMazeOverlay() };
    }
    return null;
}

/** The full check on one record: `{handRules, unused: [{room, id}], refused: string|null}`. */
export function verifyRecord(record) {
    const { derivation } = deriveExportAtlasOf(record, {}, FULL_CHECK_OPTIONS);
    return {
        handRules: derivation.handRules ?? [],
        unused: (derivation.notes ?? []).filter((n) => n.kind === 'hand_rule_unused').map((n) => ({ room: n.region_id, id: n.id })),
        refused: derivation.refused ? derivation.refused.message : null,
    };
}

export const handRuleLine = (h) => `${h.room} ${h.id} ${h.verdict}${h.reason ? ` ${h.reason}` : ''}`;

export function summaryLine(handRules) {
    const n = (v) => handRules.filter((h) => h.verdict === v).length;
    return `hand rules: ${n('verified')} verified, ${n('unverified')} unverified, ${n('looser')} looser`;
}

/** Why one fixture's result misses its `expect`, or null when it is met. */
export function fixtureMismatch(name, expect, { handRules, unused, refused }) {
    if (refused) return `the export refused: ${refused}`;
    const mine = handRules.filter((h) => h.room === name);
    if (expect.verdict === null) {
        if (mine.length > 0) return `expected no hand-rule verdict, got ${mine.map(handRuleLine).join('; ')}`;
    } else {
        if (mine.length === 0) return `expected ${expect.verdict}, got no hand-rule verdict`;
        const off = mine.filter((h) => h.verdict !== expect.verdict || (h.reason ?? null) !== (expect.reason ?? null));
        if (off.length > 0) {
            return `expected ${expect.verdict}${expect.reason ? ` ${expect.reason}` : ''}, got ${off.map(handRuleLine).join('; ')}`;
        }
    }
    const want = [...(expect.unused ?? [])].sort();
    const got = unused.filter((u) => u.room === name).map((u) => u.id).sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) return `expected unused [${want}], got [${got}]`;
    return null;
}

function print(result) {
    for (const h of result.handRules) console.log(handRuleLine(h));
    for (const u of result.unused) console.log(`${u.room} ${u.id} unused`);
}

function usage(msg) {
    console.error(`verify-hand-rules: ${msg}\n(node scripts/procgen/verify-hand-rules.mjs --help)`);
    process.exit(2);
}

function main(argv = process.argv.slice(2)) {
    const fixtures = argv.includes('--fixtures');
    const unknown = argv.filter((a) => a.startsWith('--') && a !== '--fixtures');
    if (unknown.length > 0) usage(`unknown flag ${unknown.join(' ')}`);
    const paths = argv.filter((a) => !a.startsWith('--'));
    if (fixtures ? paths.length !== 0 : paths.length !== 1) {
        usage(fixtures ? '--fixtures takes no path' : 'give ONE library or set-record JSON path, or --fixtures');
    }

    if (fixtures) {
        const all = [];
        let met = 0;
        const names = Object.keys(HAND_RULE_FIXTURES);
        for (const name of names) {
            const { payload, expect } = HAND_RULE_FIXTURES[name];
            const result = verifyRecord({ library: oneRoomLibrary(name, payload), overlay: emptyMazeOverlay() });
            print(result);
            all.push(...result.handRules);
            const why = fixtureMismatch(name, expect, result);
            if (why) console.log(`MISMATCH ${name}: ${why}`);
            else met += 1;
        }
        console.log(summaryLine(all));
        console.log(`fixtures: ${met}/${names.length} met`);
        // ⛓ Three fixtures are looser ON PURPOSE (their `expect` says so), so here the verdict is the expect.
        return met === names.length ? 0 : 1;
    }

    let json;
    try { json = JSON.parse(readFileSync(paths[0], 'utf8')); } catch (e) { usage(`cannot read ${paths[0]}: ${e.message}`); }
    const record = recordOf(json);
    if (!record) usage(`${paths[0]} is neither a region library (\`entries\`) nor a set record (\`{library, overlay}\`)`);
    const result = verifyRecord(record);
    if (result.refused) {
        console.log(`refused: ${result.refused}`);
        return 1;
    }
    print(result);
    console.log(summaryLine(result.handRules));
    return result.handRules.some((h) => h.verdict === 'looser') ? 1 : 0;
}

if (isEntryPoint(import.meta.url)) process.exit(main());
