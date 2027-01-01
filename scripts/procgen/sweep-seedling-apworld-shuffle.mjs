#!/usr/bin/env node
/**
 * sweep-seedling-apworld-shuffle — **THE SAMPLE CHECK OF THE APWORLD'S STAIRCASE SHUFFLE** (slice rules-er-apworld-shuffle;
 * ⚖ the maintainer 2026-12-22 "Sample in CI"): generate N seeds of the world with `shuffle_staircases` on and check each one
 * with the tools that exist. Nothing checks a seed when it is loaded, so this sample is the guard.
 *
 * Per seed:
 *   generate   `Generate.py`, the command a player runs, in a scratch player folder (`scripts/test/player_folder.py`: the
 *              tree and its presets are not written).
 *   layout     the spoiler's staircase pairs: every staircase of the pool once, each pair both ways (`<=>`), a stairsdown
 *              with a stairsup, no pinned staircase; and the exported rules' connections are those pairs, the rest vanilla's.
 *   rules      the exported rules against the JS producer's compile of the SAME layout (`compileMatching`), rule by rule: for
 *              each region pair the way across, for each location its rule, by truth table (`compareRules`).
 *   certify    the whole-game maze certifier over the same layout (probe-seedling-whole-game-certify.mjs's worker). Known rows are
 *              excused BY NAME, never by count: see `excuse`.
 *   beatable   the JS sphere walk over the exported rules collects every location and the goal (`beatability`).
 *
 * One line per seed. Exit 0 only when no seed has a problem that is not excused by name; 1 otherwise; 2 on a bad flag.
 * It reads the committed `seedling_playthrough` world and AP_1: a stale one shows as a rule difference.
 * It needs Archipelago's Python packages (`requirements.txt`), so it is no `check-*.mjs`: those are gates of the headless JS job.
 * About 7 s a seed, and 100 s more for a certified one (4 cores), after 25 s of setup.
 *
 * Run: node scripts/procgen/sweep-seedling-apworld-shuffle.mjs [--seeds=12] [--first=2] [--certify=3] [--shards=4] [--out=<dir for the json and each seed's files>]
 *   `--certify`: how many of the seeds, from the first, also go through the certifier.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';

import { argvHelp, isEntryPoint } from './argvHelp.js';
import { REPO, arg } from './reference/lib.mjs';
import { KILL_ARM_CONDITION } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { compareRules } from '../../frontend/modules/mazeRoom/tileSpike/derivedRuleRows.js';

argvHelp(import.meta.url);

const GAME = 'Seedling Playthrough';
const AP1 = join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json');
const CERTIFIER = join(REPO, 'scripts/procgen/probe-seedling-whole-game-certify.mjs');
const TRUE = Object.freeze({ rule: 'True_' });

/** The world's own `entrance_shuffle` effect: the pool the generated world shuffles. */
export const shuffleEffectOf = (rules) => {
    const effect = (rules.world['1'].option_effects ?? []).find((e) => e.kind === 'entrance_shuffle');
    if (!effect) throw new Error('the world declares no entrance_shuffle: regenerate it (scripts/procgen/regen-seedling.mjs)');
    return effect;
};

/** The entrance lines of a spoiler: `[{a, b, both}]`. Pure. */
export function spoilerPairs(text) {
    const body = /\nEntrances:\n\n([\s\S]*?)\n\n/.exec(text)?.[1] ?? '';
    return body.split('\n').filter(Boolean).map((line) => {
        const m = /^(.*?) (<=>|=>|<=) (.*)$/.exec(line);
        if (!m) throw new Error(`spoiler: not an entrance line: ${line}`);
        return { a: m[1], b: m[3], both: m[2] === '<=>' };
    });
}

/**
 * The layout a spoiler lists, against the pool. Returns `{partner: Map exit name → exit name, problems}`. A pinned staircase
 * that was shuffled shows as a label the pool doesn't have. Pure.
 */
export function layoutOf(pairs, effect) {
    const byLabel = new Map(effect.exits.map((e) => [e.label, e]));
    const partner = new Map();
    const problems = [];
    for (const { a, b, both } of pairs) {
        const [A, B] = [byLabel.get(a), byLabel.get(b)];
        for (const [label, row] of [[a, A], [b, B]]) if (!row) problems.push(`"${label}" is not a staircase of the pool`);
        if (!both) problems.push(`"${a}" is joined to "${b}" one way only: the shuffle is not coupled`);
        if (!A || !B) continue;
        if (!effect.target_groups[A.group].includes(B.group)) problems.push(`"${a}" and "${b}" are both ${A.group}`);
        for (const [x, y] of [[A, B], [B, A]]) {
            if (partner.has(x.exit)) problems.push(`"${x.label}" is listed twice`);
            partner.set(x.exit, y.exit);
        }
    }
    for (const e of effect.exits) if (!partner.has(e.exit)) problems.push(`"${e.label}" is missing from the spoiler`);
    return { partner, problems };
}

/**
 * Every staircase of the ER mode's classes by its AP exit (`names`: `apExitNamesByEndpoint` of the original rules): `Map exit
 * name → doorway id`. The pool's, and the ones the world keeps where they are. Pure.
 */
export const doorwaysOf = (ctx, names) => new Map(ctx.classification.doorways.filter((d) => !d.pinned).map((d) => [names.get(d.from.join('/')), d.id]));

/** A layout (`layoutOf`'s `partner`) as the matching `compileMatching` takes; a staircase the world keeps where it is stays with its own partner. Pure. */
export function matchingOf(ctx, doorway, partner) {
    const exitOf = new Map([...doorway].map(([exit, id]) => [id, exit]));
    return ctx.downs.map((d, i) => {
        const exit = exitOf.get(d.id);
        return partner.has(exit) ? ctx.ups.findIndex((u) => u.id === doorway.get(partner.get(exit))) : i;
    });
}

/** The exported rules' connections against the layout: a shuffled exit leads to where its partner stands, any other to vanilla's. Pure. */
export function connectionProblems(exported, vanilla, partner) {
    const exitsOf = (doc) => new Map(Object.entries(doc.regions['1']).flatMap(([region, r]) => (r.exits ?? []).map((e) => [e.name, { region, to: e.connected_region }])));
    const [got, was] = [exitsOf(exported), exitsOf(vanilla)];
    const out = [];
    for (const [name, { to }] of was) {
        const want = partner.has(name) ? was.get(partner.get(name)).region : to;
        if (got.get(name)?.to !== want) out.push(`"${name}" leads to ${got.get(name)?.to ?? 'nothing'}, not ${want}`);
    }
    for (const name of got.keys()) if (!was.has(name)) out.push(`"${name}" is no exit of the world`);
    return out;
}

/** An exported rule in the producer's words: Has / And / Or / True_ / False_. A kind it doesn't know is refused. Pure. */
export function plainRule(rule) {
    const has = (item_name, count = 1) => ({ rule: 'Has', args: { item_name, count } });
    const a = rule?.args ?? {};
    switch (rule?.rule) {
    case undefined: return TRUE;
    case 'And': case 'Or': return { rule: rule.rule, children: rule.children.map(plainRule) };
    case 'HasAll': return { rule: 'And', children: a.item_names.map((n) => has(n)) };
    case 'HasAny': return { rule: 'Or', children: a.item_names.map((n) => has(n)) };
    case 'HasAllCounts': return { rule: 'And', children: Object.entries(a.item_counts).map(([n, c]) => has(n, c)) };
    case 'HasAnyCount': return { rule: 'Or', children: Object.entries(a.item_counts).map(([n, c]) => has(n, c)) };
    case 'Has': return has(a.item_name, a.count);
    case 'True_': case 'False_': return rule;
    default: throw new Error(`the exported rules hold a rule kind this check doesn't read: ${rule.rule}`);
    }
}

/** `{way: Map "from → to" → rule (any exit between them), locations: Map name → {region, rule}}` of a rules document. Pure. */
export function rulesByPlace(doc) {
    const ways = new Map();
    const locations = new Map();
    for (const [region, r] of Object.entries(doc.regions['1'])) {
        for (const e of r.exits ?? []) {
            const k = `${region} → ${e.connected_region}`;
            ways.set(k, [...(ways.get(k) ?? []), plainRule(e.access_rule)]);
        }
        for (const l of r.locations ?? []) locations.set(l.name, { region, rule: plainRule(l.access_rule) });
    }
    return { ways: new Map([...ways].map(([k, rules]) => [k, rules.length === 1 ? rules[0] : { rule: 'Or', children: rules }])), locations };
}

/** Every rule of `exported` that is not the producer's for the same layout, one line each; `compared` counts them. Pure. */
export function ruleDifferences(exported, recompiled) {
    const [got, want] = [rulesByPlace(exported), rulesByPlace(recompiled)];
    const problems = [];
    let compared = 0;
    const same = (what, a, b) => {
        compared += 1;
        if (JSON.stringify(a) === JSON.stringify(b)) return;
        const verdict = compareRules(a, b);
        if (verdict !== 'equal') problems.push(`${what}: the generated rule is ${verdict} than the JS recompile's`.replace('incomparable than', 'incomparable with'));
    };
    for (const k of new Set([...got.ways.keys(), ...want.ways.keys()])) {
        if (!got.ways.has(k) || !want.ways.has(k)) problems.push(`${k}: only in the ${got.ways.has(k) ? 'generated rules' : 'JS recompile'}`);
        else same(k, got.ways.get(k), want.ways.get(k));
    }
    for (const n of new Set([...got.locations.keys(), ...want.locations.keys()])) {
        const [a, b] = [got.locations.get(n), want.locations.get(n)];
        if (!a || !b || a.region !== b.region) problems.push(`${n}: in ${a?.region ?? 'no region'} of the generated rules, ${b?.region ?? 'no region'} of the JS recompile`);
        else same(`location ${n}`, a.rule, b.rule);
    }
    return { problems, compared };
}

/**
 * What the rules charge at a live sand trap (rules-l8-weapon), by name: "from → to" for a way between two parts of one level,
 * the location's own name for a location. READ from this layout's compile: the rows of a level the producer recorded a cut in
 * (`playthroughSandTrapCuts`) whose rule is the trap's `arms`, alone or beside the row's own price
 * (rules-l88-drill: a drill's too, and a rope it sees: `And(cut, arms)`). Pure.
 */
export function sandTrapCharges(doc, levels, arms) {
    const levelOf = (region) => Number(/^level_(\d+)/.exec(region)?.[1]);
    const charged = (rule) => compareRules(rule, arms) === 'equal'
        || (rule?.rule === 'And' && rule.children.some((c) => compareRules(c, arms) === 'equal'));
    const { ways, locations } = rulesByPlace(doc);
    return new Set([
        ...[...ways].filter(([way, rule]) => {
            const [from, to] = way.split(' → ').map(levelOf);
            return from === to && levels.has(from) && charged(rule);
        }).map(([way]) => way),
        ...[...locations].filter(([, l]) => levels.has(levelOf(l.region)) && charged(l.rule)).map(([name]) => name),
    ]);
}

/**
 * The names a certifier row is excused under, or null. Two known families.
 * Live sand traps and drills (`OPEN_SAND_TRAPS`, `OPEN_DRILLS`, rules-l8-weapon; ⚖ the maintainer 2026-12-31, c2a16e3d "2A for now"): the rules ask for a
 * weapon there, the maze worlds have no sand traps and let everybody through. Only the LOOSER side is excused, on a way or a
 * location charged for a trap (`sandTrapCharges`), or on a row walked in over such a way.
 * Freed arrivals (`OPEN_TURN_ROUNDS`, rules-er-arrival-charges): a staircase arrival the rules leave free because the player can turn round, which the certifier counts as shut. The arrival is
 * READ from the producer (`turnRounds` of this layout's compile), so a room edit moves the pin with it, and only the
 * STRICTER side is excused, on a crossing by a staircase of this layout into exactly that sub-region. Pure.
 *
 * @param {string} row a certifier problem
 * @param {{landings: Set<string>, ways: Set<string>, traps?: Set<string>}} o the freed AP regions; the layout's staircases as "from → to"; `sandTrapCharges`
 */
export function excuse(row, { landings, ways, traps = new Set() }) {
    const looser = /^(\S+) (?:→ (\S+?)|@ (.+?))(?: \((?:walk-in from (\S+)|[^)]*)\))? holding \[.*\]: derived true, atlas false$/.exec(row);
    if (looser) {
        const [, at, to, location, from] = looser;
        const charge = [location ?? `${at} → ${to}`, `${from} → ${at}`].find((c) => traps.has(c));
        return charge ? `sand trap: ${charge}` : null;
    }
    const m = /^(\S+) → (\S+?)(?: \([^)]*\))? holding \[.*\]: (derived false, atlas true|AP enters, but the arrival stands in an armed lane)$/.exec(row);
    if (!m || !landings.has(m[2]) || !ways.has(`${m[1]} → ${m[2]}`)) return null;
    return `free arrival ${m[2]}`;
}

/** One seed of the shuffled world: `{rules, spoiler, redraws}` or `{failed}`. */
function generate(home, seed, out) {
    const python = existsSync(join(REPO, '.venv/bin/python')) ? join(REPO, '.venv/bin/python') : 'python3';
    const run = spawnSync(python, ['Generate.py', '--weights_file_path', 'shuffled.yaml', '--multi', '1', '--seed', String(seed), '--outputpath', out],
        { cwd: home, encoding: 'utf8', input: '' });
    const archive = existsSync(out) ? readdirSync(out).find((f) => f.endsWith('.zip')) : null;
    if (run.status !== 0 || !archive) return { failed: (run.stderr || run.stdout).trim().split('\n').at(-1) };
    const unzip = spawnSync(python, ['-m', 'zipfile', '-e', archive, '.'], { cwd: out, encoding: 'utf8' });
    if (unzip.status !== 0) return { failed: `could not read ${archive}: ${unzip.stderr.trim().split('\n').at(-1)}` };
    const read = (suffix) => { const f = readdirSync(out).find((x) => x.endsWith(suffix)); return f ? readFileSync(join(out, f), 'utf8') : null; };
    const [rules, spoiler] = [read('_rules.json'), read('_Spoiler.txt')];
    if (!rules || !spoiler) return { failed: `no ${rules ? 'spoiler' : 'rules file'} in the output` };
    return { rules: JSON.parse(rules), spoiler, redraws: Number(/took layout \d+ \((\d+) drawn again\)/.exec(`${run.stdout}${run.stderr}`)?.[1] ?? NaN) };
}

/** The scratch player folder, with the shuffled player's yaml and the rules export on. */
function playerFolder(dir, option) {
    const home = join(dir, 'Archipelago');
    const made = spawnSync('python3', [join(REPO, 'scripts/test/player_folder.py'), home], { encoding: 'utf8' });
    if (made.status !== 0) throw new Error(`player folder: ${made.stderr}`);
    // What turns the rules export on: the folder has a player's own settings, without it.
    copyFileSync(join(REPO, 'json_tools_config.json'), join(home, 'json_tools_config.json'));
    writeFileSync(join(home, 'host.yaml'), `${readFileSync(join(home, 'host.yaml'), 'utf8')}  save_rules_json: true\n`);
    writeFileSync(join(home, 'Players/shuffled.yaml'), `name: Player1\ngame: ${GAME}\n${GAME}:\n  ${option}: true\n  randomize_items: true\n`);
    return home;
}

/** The certifier over one layout. Returns `mergeArm`'s result. */
async function certify(ctx, M, probe, doc, dir, shards) {
    const source = { atlas: doc, roomsAtlas: ctx.atlas };
    const built = M.buildPlaythroughMaze({ levels: doc.regions.map((r) => r.region_id), source, embedSphereLog: false });
    const [rulesFile, atlasFile] = [join(dir, 'maze-rules.json'), join(dir, 'maze-atlas.json')];
    writeFileSync(rulesFile, built.text);
    writeFileSync(atlasFile, JSON.stringify(doc));
    const permissive = M.playthroughPermissiveLocations({ source });
    const parts = await Promise.all(Array.from({ length: shards }, (_, shard) => new Promise((ok, bad) => {
        const w = new Worker(CERTIFIER, { workerData: { rulesFile, shard, shards, arm: 'new', permissive, atlasFile }, resourceLimits: { maxOldGenerationSizeMb: 6144 } });
        w.once('message', ok);
        w.once('error', bad);
    })));
    return probe.mergeArm(parts, new Set(Object.keys(JSON.parse(built.text).preset_sidecars['1']).map((s) => s.split('__')[0])));
}

const positive = (name, value) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) { console.error(`--${name} takes a whole number, got ${value}`); process.exit(2); }
    return n;
};

async function main() {
    const seeds = positive('seeds', arg('seeds', '12'));
    const first = positive('first', arg('first', '2'));
    const shards = positive('shards', arg('shards', '4'));
    const certified = positive('certify', arg('certify', '3'));
    const keep = arg('out', '');
    if (!seeds || !shards) { console.error('--seeds and --shards take at least 1'); process.exit(2); }
    const vanilla = JSON.parse(readFileSync(AP1, 'utf8'));
    const effect = shuffleEffectOf(vanilla);
    const canonical = JSON.parse(readFileSync(join(REPO, 'scripts/data/worldgen-package-recipes.json'), 'utf8')).packages.seedling_playthrough.canonical_seed;
    if (first <= canonical && canonical < first + seeds) {
        console.error(`seed ${canonical} always generates the original world, with no shuffle: start after it (--first=${canonical + 1})`);
        process.exit(2);
    }
    const S = await import('./seedlingErStaircaseRules.js');
    const M = await import('./make-seedling-playthrough-maze.mjs');
    const probe = await import('./probe-seedling-whole-game-certify.mjs');
    const { beatability } = await import('../../frontend/modules/procgenPipeline/entranceShuffleSteps.js');
    const { apExitNamesByEndpoint } = await import('../../frontend/modules/procgenPipeline/entranceRandomizationReach.js');
    const { apRegionName } = await import('../../frontend/modules/procgenPipeline/regionAtlasValidator.js');
    const t0 = Date.now();
    const ctx = await S.staircaseContext();
    const names = apExitNamesByEndpoint(vanilla);
    const doorway = doorwaysOf(ctx, names);
    const regionOf = new Map(Object.entries(vanilla.regions['1']).flatMap(([region, r]) => (r.exits ?? []).map((e) => [e.name, region])));
    const setup = [
        ...effect.exits.filter((e) => doorway.get(e.exit) !== e.doorway).map((e) => `"${e.exit}" is ${e.doorway} in the world, ${doorway.get(e.exit) ?? 'no staircase'} in the atlas`),
        ...[...doorway].filter(([exit]) => !effect.exits.some((e) => e.exit === exit) && !effect.fixed.some((e) => e.exit === exit)).map(([exit, id]) => `${id} ("${exit}") is a staircase the world neither shuffles nor keeps`),
    ];
    for (const p of setup) console.log(`PROBLEM the pool: ${p}`);
    const dir = mkdtempSync(join(tmpdir(), 'seedling-apworld-shuffle-'));
    const results = [];
    try {
        const home = playerFolder(dir, effect.option);
        console.log(`setup ${((Date.now() - t0) / 1000).toFixed(1)}s; pool ${effect.exits.length / 2} pairs; seeds ${first}..${first + seeds - 1}, ${Math.min(certified, seeds)} certified`);
        for (let seed = first; seed < first + seeds; seed += 1) {
            const problems = [];
            const excused = new Map();
            const ms = {};
            const time = async (name, fn) => { const t = Date.now(); const r = await fn(); ms[name] = Date.now() - t; return r; };
            const out = keep ? resolve(keep, `seed-${seed}`) : join(dir, `seed-${seed}`);
            mkdirSync(out, { recursive: true });
            const gen = await time('generate', () => generate(home, seed, out));
            let compared = 0;
            let accepted = null;
            if (gen.failed) problems.push(`generation failed: ${gen.failed}`);
            else {
                const { partner, problems: layout } = layoutOf(spoilerPairs(gen.spoiler), effect);
                problems.push(...layout, ...(layout.length ? [] : connectionProblems(gen.rules, vanilla, partner)));
                const walk = await time('beatable', () => beatability(gen.rules));
                if (!walk.ok) problems.push(`not beatable: ${walk.why}`);
                if (!layout.length && !setup.length) {
                    const compiled = await time('recompile', () => S.compileMatching(ctx, matchingOf(ctx, doorway, partner)));
                    problems.push(...compiled.unsealed);
                    const diff = await time('compare', () => ruleDifferences(gen.rules, compiled.rules));
                    problems.push(...diff.problems);
                    compared = diff.compared;
                    if (seed < first + certified) {
                        const landings = new Set(ctx.P.turnRounds.map((r) => apRegionName(r.region_id, r.sub_region ?? undefined)));
                        const ways = new Set([...partner].map(([a, b]) => `${regionOf.get(a)} → ${regionOf.get(b)}`));
                        const traps = sandTrapCharges(compiled.rules, new Set([...ctx.P.playthroughSandTrapCuts].filter(([, cuts]) => cuts.length).map(([level]) => level)),
                            plainRule(ctx.P.playthroughAnalyzerOptions.resolveCondition(KILL_ARM_CONDITION)));
                        const arm = await time('certify', () => certify(ctx, M, probe, compiled.doc, dir, shards));
                        accepted = arm.accepted.length;
                        problems.push(...arm.threw.map((t) => `the certifier threw: ${t}`));
                        for (const row of arm.problems) {
                            const name = excuse(row, { landings, ways, traps });
                            if (name) excused.set(name, (excused.get(name) ?? 0) + 1);
                            else problems.push(`certifier: ${row}`);
                        }
                    }
                }
            }
            const total = Object.values(ms).reduce((a, b) => a + b, 0);
            results.push({ seed, problems, redraws: gen.redraws ?? null, compared, accepted, excused: Object.fromEntries(excused), ms });
            console.log(`${problems.length ? 'FAIL' : 'OK  '} seed ${seed}: ${gen.failed ? 'no seed' : `${gen.redraws} redraw(s)`}, ${compared} rules ${problems.length ? 'compared with' : 'equal'} the recompile${accepted === null ? '' : `, certified (${accepted} accepted)`}`
                + `${excused.size ? `, excused by name: ${[...excused].map(([k, n]) => `${k} (${n} rows)`).join(', ')}` : ''}; ${(total / 1000).toFixed(1)}s (${Object.entries(ms).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(', ')})`);
            for (const p of problems) console.log(`  PROBLEM ${p}`);
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
    if (keep) writeFileSync(resolve(keep, 'sweep-seedling-apworld-shuffle.json'), `${JSON.stringify({ setup, results }, null, 1)}\n`);
    const bad = results.filter((r) => r.problems.length);
    console.log(bad.length || setup.length ? `FAIL: ${bad.length} of ${results.length} seed(s) with a problem${bad.length ? ` (${bad.map((r) => r.seed).join(', ')})` : ''}` : `ALL CHECKS PASSED: ${results.length} seed(s)`);
    process.exitCode = bad.length || setup.length ? 1 : 0;
}

/** ⛔ NOTHING RUNS ON IMPORT (the pure parts are the unit test's). */
if (isEntryPoint(import.meta.url)) await main();
