#!/usr/bin/env node
/**
 * compare-seedling-reach — **DOES A RULES CHANGE MOVE A CHECK OR A ROOM?** Two Seedling rules files (or two folders of them:
 * a tree's presets, a batch of generated seeds) are compared (feather-ledge1, ⚖ the maintainer 2026-12-29):
 *
 *   ROOMS    the levels the sidecars deliver are the same, the start is the same;
 *   REACH    for every set of held items tried (nothing, everything, everything but one, and --count random ones), the same
 *            checks can be reached, by the plain closure over regions, exits and locations. An event's item counts once its
 *            location is reached. A region may come or go: it is named, it is no difference.
 *
 * What is held is the item SET, never the seed's own placement, so two seeds whose items lie elsewhere compare too.
 *
 * Usage:
 *   node scripts/procgen/compare-seedling-reach.mjs --old=<rules.json | folder> --new=<rules.json | folder> [--count=400]
 *
 * With folders, every `*_rules.json` under --old is compared with the file of the same relative path under --new; a file with no
 * partner is a failure. Exit 0: nothing lost, nothing gained, the same rooms everywhere. Exit 1: a difference, by name.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

/** Is `rule` met by `inv` (item → count)? A rule kind this does not know refuses, by name: a guess would hide a difference. */
export function ruleHolds(rule, inv) {
    if (rule === null || rule === undefined) return true;
    const { args = {}, children = [] } = rule;
    const at = (name) => inv.get(name) ?? 0;
    switch (rule.rule) {
        case 'True_': return true;
        case 'False_': return false;
        case 'Has': return at(args.item_name) >= (args.count ?? 1);
        case 'HasAll': return args.item_names.every((n) => at(n) >= 1);
        case 'HasAny': return args.item_names.some((n) => at(n) >= 1);
        case 'HasAllCounts': return Object.entries(args.item_counts).every(([n, c]) => at(n) >= c);
        case 'HasAnyCount': return Object.entries(args.item_counts).some(([n, c]) => at(n) >= c);
        case 'And': return children.every((c) => ruleHolds(c, inv));
        case 'Or': return children.some((c) => ruleHolds(c, inv));
        default: throw new Error(`compare-seedling-reach: rule kind "${rule.rule}" is not read here`);
    }
}

/** What the rules name, item → the most of it any rule asks for. */
function itemsAsked(regions) {
    const asked = new Map();
    const note = (n, c = 1) => asked.set(n, Math.max(asked.get(n) ?? 0, c));
    const walk = (rule) => {
        if (!rule) return;
        const a = rule.args ?? {};
        if (a.item_name) note(a.item_name, a.count ?? 1);
        for (const n of a.item_names ?? []) note(n);
        for (const [n, c] of Object.entries(a.item_counts ?? {})) note(n, c);
        (rule.children ?? []).forEach(walk);
    };
    for (const r of Object.values(regions)) for (const x of [...(r.exits ?? []), ...(r.locations ?? [])]) walk(x.access_rule);
    return asked;
}

const regionsOf = (rules, player) => rules.regions[player];
const startsOf = (rules, player) => {
    const own = rules.start_regions?.[player];
    const named = Array.isArray(own) ? own : own?.default ?? [];
    return named.length ? [...named] : ['Menu'];
};
/** Location → the item an EVENT gives (a location without an id: the game's own happening, the same in every seed). */
const eventsOf = (regions) => new Map(Object.values(regions).flatMap((r) => (r.locations ?? [])
    .filter((l) => (l.id ?? 0) === 0 && l.item?.name).map((l) => [l.name, l.item.name])));

/** The checks and regions reached holding `held`. */
export function reached(rules, held, player = '1') {
    const regions = regionsOf(rules, player);
    const events = eventsOf(regions);
    const inv = new Map(held);
    const places = new Set(startsOf(rules, player));
    const checks = new Set();
    for (let moved = true; moved;) {
        moved = false;
        for (const name of places) {
            for (const e of regions[name].exits ?? []) {
                if (!e.connected_region || places.has(e.connected_region) || !ruleHolds(e.access_rule, inv)) continue;
                places.add(e.connected_region);
                moved = true;
            }
            for (const l of regions[name].locations ?? []) {
                if (checks.has(l.name) || !ruleHolds(l.access_rule, inv)) continue;
                checks.add(l.name);
                moved = true;
                const gives = events.get(l.name);
                if (gives) inv.set(gives, (inv.get(gives) ?? 0) + 1);
            }
        }
    }
    return { checks, places };
}

/** The levels a rules file delivers rooms for, sorted. */
export function roomSet(rules, player = '1') {
    const own = Object.entries(rules.preset_sidecars?.[player] ?? {});
    return [...new Set(own.map(([region, s]) => String(s.playable_payload?.level ?? /^level_(\d+)/.exec(region)?.[1] ?? region)))].sort();
}

/** Deterministic numbers in [0, 1) (mulberry32): the same item sets on every run. */
function numbers(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** @returns {{sets, lost: string[], gained: string[], placesGone: string[], placesNew: string[], rooms: string[], differ: boolean}} */
export function compareReach(before, after, { count = 400, player = '1' } = {}) {
    const [a, b] = [regionsOf(before, player), regionsOf(after, player)];
    const given = new Set([...eventsOf(a).values(), ...eventsOf(b).values()]);
    const most = itemsAsked(a);
    for (const [n, c] of itemsAsked(b)) most.set(n, Math.max(most.get(n) ?? 0, c));
    const items = [...most].filter(([n]) => !given.has(n)).sort(([x], [y]) => (x < y ? -1 : 1));
    const next = numbers(7);
    const sets = [[], items, ...items.map((_, i) => items.filter((__, j) => j !== i))];
    for (let i = 0; i < count; i += 1) {
        const share = next();
        sets.push(items.filter(() => next() < share).map(([n, c]) => [n, 1 + Math.floor(next() * c)]));
    }
    const lost = new Set(), gained = new Set();
    for (const held of sets) {
        const [x, y] = [reached(before, held, player).checks, reached(after, held, player).checks];
        for (const n of x) if (!y.has(n)) lost.add(n);
        for (const n of y) if (!x.has(n)) gained.add(n);
    }
    const minus = (p, q) => p.filter((n) => !q.includes(n));
    const [ra, rb] = [roomSet(before, player), roomSet(after, player)];
    const rooms = [...minus(ra, rb).map((l) => `-${l}`), ...minus(rb, ra).map((l) => `+${l}`)];
    if (String(startsOf(before, player)) !== String(startsOf(after, player))) rooms.push('the start');
    return { sets: sets.length, lost: [...lost].sort(), gained: [...gained].sort(), rooms,
        placesGone: minus(Object.keys(a), Object.keys(b)), placesNew: minus(Object.keys(b), Object.keys(a)),
        differ: lost.size + gained.size + rooms.length > 0 };
}

function rulesFilesUnder(dir) {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith('_rules.json')).map((e) => relative(dir, join(e.parentPath, e.name))).sort();
}

function main() {
    /**
     * @own-argv an absent flag answers undefined; lib's arg answers the string "undefined"
     */
    const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
    const [from, to, count] = [arg('old'), arg('new'), Number(arg('count') ?? 400)];
    if (!from || !to || !existsSync(from) || !existsSync(to) || !Number.isInteger(count)) {
        console.error('usage: compare-seedling-reach.mjs --old=<rules.json | folder> --new=<rules.json | folder> [--count=400]');
        process.exit(2);
    }
    const pairs = statSync(from).isDirectory() ? rulesFilesUnder(from).map((f) => [f, join(from, f), join(to, f)]) : [[to, from, to]];
    if (pairs.length === 0) { console.error(`no *_rules.json under ${from}`); process.exit(2); }
    let bad = 0;
    for (const [name, x, y] of pairs) {
        if (!existsSync(y)) { bad += 1; console.log(`FAIL ${name}: no such file under --new`); continue; }
        const r = compareReach(JSON.parse(readFileSync(x, 'utf8')), JSON.parse(readFileSync(y, 'utf8')), { count });
        if (r.differ) bad += 1;
        console.log(`${r.differ ? 'FAIL' : 'OK'} ${name}: ${r.sets} item sets, ${r.lost.length} lost${r.lost.length ? ` (${r.lost.slice(0, 5).join(', ')})` : ''}, `
            + `${r.gained.length} gained${r.gained.length ? ` (${r.gained.slice(0, 5).join(', ')})` : ''}, rooms ${r.rooms.length ? `DIFFER (${r.rooms.join(' ')})` : 'the same'}`
            + `${r.placesNew.length ? `; new places: ${r.placesNew.join(', ')}` : ''}${r.placesGone.length ? `; places gone: ${r.placesGone.join(', ')}` : ''}`);
    }
    console.log(`${pairs.length} file(s), ${bad} with a difference`);
    process.exit(bad ? 1 : 0);
}

if (isEntryPoint(import.meta.url)) main();
