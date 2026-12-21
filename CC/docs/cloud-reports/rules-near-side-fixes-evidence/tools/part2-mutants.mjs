// Part 2 mutants: apply one source edit, run the named bounded tests, expect RED, restore the file.
// node CC/docs/cloud-reports/rules-near-side-fixes-evidence/tools/part2-mutants.mjs [id...]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const R = 'scripts/procgen/make-seedling-playthrough-rules.mjs';
const CERT = 'frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js';
const T_RULES = ['scripts/procgen/seedlingPlaythroughObstacleEvents.test.js'];
const T_SEAL = ['scripts/procgen/seedlingPocketSeal.test.js'];
const T_CERT = ['frontend/modules/mazeRoom/tileSpike/certifyEventCredits.test.js', 'frontend/modules/mazeRoom/tileSpike/encounterKillArms.test.js'];
const MUTANTS = [
    ['seal-arm-crossing', R, ' && !(placedHere && w.from === place.sub_region && sealImplies(w.rule, B.arm))', '', [...T_SEAL, ...T_RULES]],
    ['seal-already-credited', R, ' && credited(has).length === 0', '', T_SEAL],
    ['seal-and-some', R, "if (rule.rule === 'And' && rule.children.some(", "if (rule.rule === 'And' && rule.children.every(", T_SEAL],
    ['seal-or-every', R, "rule.children.every((c) => sealImplies(c, want))", "rule.children.some((c) => sealImplies(c, want))", T_SEAL],
    ['freed-without-credit', R, 'if (why && seal.credit) freed.push', 'if (why) freed.push', T_RULES],
    ['no-encounter-credits', R, 'if (!row?.through?.event) continue;', 'continue;', T_RULES],
    ['no-pole-credits', R, 'if (seal.credit) credits.push(seal.credit);', '', T_RULES],
    ['compiler-no-credit-branch', 'frontend/modules/procgenPipeline/regionAtlasCompiler.js', 'const credit = ev.fields?.credit_of !== undefined;', 'const credit = false;', ['frontend/modules/procgenPipeline/regionAtlasCompiler.test.js']],
    ['cert-own-place-only', CERT, 'return places.some((c) => c.at === name) ? places : [{ at: name, rule }, ...places];', 'return [{ at: name, rule }];', T_CERT],
    ['cert-credit-not-priced', CERT, 'const pricedAsCredit = (world, l) => l.credit_of !== undefined', 'const pricedAsCredit = (world, l) => false && l.credit_of !== undefined', T_CERT],
    ['cert-event-rule-overwrite', CERT, 'eventRule.set(item, eventRule.has(item) ? anyOf([eventRule.get(item), rule]) : rule);', 'eventRule.set(item, rule);', T_CERT],
    ['runtime-collects-credit', 'frontend/modules/flashPanel/seedlingPlaybackController.js', 'if (loc.credit_of !== undefined) continue;', '', ['frontend/modules/mazeRoom/tileSpike/certifyEventCredits.test.js']],
    ['maze-needed-by-name', 'scripts/procgen/make-seedling-playthrough-maze.mjs', 'produced(e.item ?? e.name) || needed.has(e.item ?? e.name)', 'produced(e.name) || needed.has(e.name)', ['frontend/modules/mazeRoom/tileSpike/certifyEventCredits.test.js']],
];
const want = process.argv.slice(2);
let bad = 0;
for (const [id, file, from, to, tests] of MUTANTS) {
    if ((want.length && !want.includes(id))) continue;
    const src = readFileSync(file, 'utf8');
    if (src.split(from).length !== 2) { console.log(`${id}: anchor not found once in ${file}`); bad++; continue; }
    writeFileSync(file, src.replace(from, to));
    try {
        const r = spawnSync('npx', ['vitest', 'run', '--maxWorkers=3', ...tests], { encoding: 'utf8' });
        const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
        const tl = out.split('\n').find((l) => /^\s*Tests\s/.test(l))?.trim() ?? '(no Tests line)';
        const red = r.status !== 0;
        if (!red) bad++;
        console.log(`${red ? 'RED  ' : 'GREEN'} ${id}: ${tl}`);
        for (const l of out.split('\n').filter((l) => /^\s*(FAIL|×)/.test(l)).slice(0, 4)) console.log(`      ${l.trim()}`);
    } finally { writeFileSync(file, src); }
}
console.log(bad ? `${bad} mutant(s) survived or did not apply` : 'every mutant went red');
process.exit(bad ? 1 : 0);
