#!/usr/bin/env node
/**
 * rules-checker-leftovers: EVERY MISMATCH POINT of the whole-game certifier's rows, with every excuse that would cover it.
 *
 * The certifier (`certifyPlaythroughMaze.js`) records only the FIRST excuse per point and only the row label. This tool
 * writes an instrumented SCRATCH copy of it next to the original (named `*.oldframing.tmp.js`, which .gitignore covers,
 * deleted in `finally`), which logs, for every compared point where derived ≠ atlas:
 *   label, source, point, derived, atlas, the excuse taken, and the full list of excuses that would apply
 *   (each implied item, the permissive reason, the unadmitted-fresh reason).
 * It can also PLANT a wrong rule into the compiled rules document (Q4 of the brief): `--plant=<file.json>` holds
 *   [{ "region": "<AP region>", "exit_to": "<AP region>" | "location": "<name>", "index": 0, "rule": {…} }, …]
 * and each entry replaces that AP rule in a scratch copy of the document (never written back to the tree).
 *
 * Reads: the compiled whole-game rules document the whole-game probe wrote (`--rules`), the vanilla playthrough atlas.
 * Run: node CC/docs/cloud-reports/rules-checker-leftovers-evidence/tools/rowpoints.mjs --rules=<whole-game-rules.json>
 *        [--levels=level_39,level_57,level_63,level_82] [--plant=<plant.json>] [--atlas=<atlas.json>]
 *        [--permissive='<atlas region>/<location>|…'] (a stand-in for the producer's permissive list, to plant against it)
 */
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const T = (p) => resolve(REPO, p);
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const CERT = T('frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js');
const SCRATCH = T(`frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.leftovers${process.pid}.oldframing.tmp.js`);

const HOOK = '            const excuse = derived ? null :';
const src = readFileSync(CERT, 'utf8');
if (!src.includes(HOOK)) throw new Error('the excuse hook moved');
const patched = src.replace(HOOK, `            {
                const held0 = new Set(inv);
                const fresh0 = notHere?.unadmittedFresh?.(inv) ?? null;
                globalThis.__LEFT.push({ label, source, point: formatPoint(inv), derived, atlas,
                    implied: items.filter((i) => !held0.has(i) && needs(source, i)), permissive: stricterOk, fresh: fresh0 });
            }
${HOOK}`);

const rulesFile = arg('rules');
if (!rulesFile) throw new Error('--rules=<whole-game-rules.json> is required');
const RULES = JSON.parse(readFileSync(rulesFile, 'utf8'));
const ATLAS = JSON.parse(readFileSync(arg('atlas', T('frontend/modules/flashPanel/atlases/seedling-playthrough.json')), 'utf8'));
const HELPERS = JSON.parse(readFileSync(T('frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const levels = arg('levels', 'level_39,level_57,level_63,level_82').split(',');

const planted = [];
if (arg('plant')) {
    for (const p of JSON.parse(readFileSync(arg('plant'), 'utf8'))) {
        const R = RULES.regions['1'][p.region];
        if (!R) throw new Error(`plant: no region ${p.region}`);
        const list = p.exit_to ? R.exits.filter((e) => e.connected_region === p.exit_to) : R.locations.filter((l) => l.name === p.location);
        const el = list[p.index ?? 0];
        if (!el) throw new Error(`plant: no element ${JSON.stringify(p)}`);
        planted.push({ ...p, was: el.access_rule });
        el.access_rule = p.rule;
    }
}

writeFileSync(SCRATCH, patched);
globalThis.__LEFT = [];
let out;
try {
    const { certifyPlaythroughMaze } = await import(pathToFileURL(SCRATCH).href);
    const regions = Object.keys(RULES.preset_sidecars['1']).filter((n) => levels.includes(n.split('__')[0]));
    out = certifyPlaythroughMaze(RULES, HELPERS, { native: true, regions, atlas: ATLAS, permissive: arg('permissive', '') ? arg('permissive').split('|') : [], rows: true });
} finally {
    unlinkSync(SCRATCH);
}
const fmt = (r) => (!r ? 'null' : r.rule === 'Has' ? r.args.item_name.replace(/: .*/, '') + (r.args.count > 1 ? `×${r.args.count}` : '')
    : r.rule === 'True_' ? 'T' : r.rule === 'False_' ? 'F' : `${r.rule}(${(r.children ?? []).map(fmt).join(', ')})`);
for (const p of planted) console.log(`PLANTED ${p.region} ${p.exit_to ? `→ ${p.exit_to}` : `@ ${p.location}`}[${p.index ?? 0}]: ${fmt(p.was)}  ⇒  ${fmt(p.rule)}`);
console.log(`TRIPLE ${out.problems.length} / ${out.accepted.length} / 0 over ${levels.join(',')}`);
for (const p of out.problems) console.log(`PROBLEM ${p}`);
for (const a of out.accepted) console.log(`ACCEPTED ${JSON.stringify(a)}`);
const excused = new Set(out.accepted.map((a) => a.label));
for (const row of out.rows.filter((r) => r.verdict !== 'agrees' || excused.has(r.label))) {
    console.log(`\nROW ${row.label}  [${row.verdict}]  arrival=${row.arrival}`);
    console.log(`  derived: ${fmt(row.derived)}`);
    console.log(`  ap:      ${fmt(row.ap)}`);
    for (const x of row.exits ?? []) console.log(`    exit ${x.name}: ap ${fmt(x.ap)}${x.derived ? `, derived ${fmt(x.derived)}` : ''}`);
    console.log(`  counts:  ${JSON.stringify(row.counts)}`);
    for (const m of globalThis.__LEFT.filter((m) => m.label === row.label)) {
        console.log(`  point [${m.point}] derived ${m.derived} atlas ${m.atlas} | implied: ${m.implied.join(' + ') || '-'} | permissive: ${m.permissive ?? '-'} | fresh: ${m.fresh ? 'unadmitted' : '-'}`);
    }
}
