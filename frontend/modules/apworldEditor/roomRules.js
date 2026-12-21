/**
 * apworldEditor/roomRules — **A PLACED LIBRARY ROOM'S OWN RULES, ONTO THE REGION THAT TAKES THEM** (library-room-rules1;
 * ⚖ the maintainer 2026-12-20, fe3c76fb-6f54-4449-a09c-3c240f2c03ff: a library room brings its own rules;
 * f9ef9142-5b96-4abd-8dde-f0704ac32ae2: the world's locks and hand-written rules on that region go with the old room).
 *
 * `rules` is `{exits: {<exit name>: rule}, locations: {<location name>: rule}}`, by the document's own names, and total:
 * the edit that writes the room writes them too, so one Undo takes back both. No substrate is named here.
 */
import { extractItemRequirementFromRule } from '../procgenPipeline/ruleRequirements.js';
import { compileRegion } from '../shared/procgen/pathsAndObstaclesCompiler.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';

const bytes = (v) => JSON.stringify(v ?? null);
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * ⛓⛓ **RULE EQUIVALENCE, OVER A NAMED FRAGMENT.** Two rule trees count as the
 * same rule when they are byte-equal, OR when `extractItemRequirementFromRule`
 * — the repo's own inverse compiler — reports the SAME item requirement for
 * both AND says it was EXACT for both.
 *
 * ⛔ The `exact` guard is load-bearing and measured: the extractor answers
 * `{requirement: [], exact: true}` for `True_` and `{requirement: [], exact:
 * false}` for `False_`, so without it an unreachable exit would compare equal
 * to an always-open one. With it, the fragment is exactly the one the extractor
 * documents as logically equivalent — `True_ / Has / And / HasAll` — which is
 * what the Python round trip renormalizes (`And(Has a, Has b)` ⇄
 * `HasAll([a, b])`) and therefore what Edit ▸ and a library room have to see through.
 */
export function sameRule(a, b) {
    if (bytes(a) === bytes(b)) return true;
    const ra = extractItemRequirementFromRule(a);
    const rb = extractItemRequirementFromRule(b);
    if (!ra.exact || !rb.exact) return false;
    return [...ra.requirement].sort().join(' ') === [...rb.requirement].sort().join(' ')
        && bytes(ra.counts) === bytes(rb.counts);
}

/**
 * The rules a placed room gives, compiled from what its own hook extracted. `exits` and `locations` are the extracted
 * endpoints in the order of `source`'s own lists (the region of the document).
 */
export function compileRoomRules(descriptor, { exits, locations, source }) {
    const obstacleLib = { ...DEFAULT_OBSTACLES, ...descriptor.obstacle_defs, ...descriptor.playable_payload?.obstacleLib };
    const own = compileRegion({ region_id: descriptor.region_id, exits, locations }, { obstacleLib });
    const named = (list, compiled) => Object.fromEntries((list ?? []).map((e, k) => [e.name, compiled[k].rule]));
    return { exits: named(source.exits, own.exits), locations: named(source.locations, own.locations) };
}

/** Why `rules` cannot be written onto `region`, or null: they name every exit and location of it once, and nothing else. */
export function roomRulesRefusal(name, region, rules) {
    if (!isMap(rules) || !isMap(rules.exits) || !isMap(rules.locations)) {
        return 'apworld: `rules` is {exits: {<exit name>: rule}, locations: {<location name>: rule}}, by the names the '
            + `document holds, got ${JSON.stringify(rules)}.`;
    }
    const problems = [['exit', 'exits'], ['location', 'locations']].flatMap(([what, key]) => {
        const names = (region[key] ?? []).map((e) => e?.name);
        return [
            ...names.filter((n, k) => names.indexOf(n) !== k).map((n) => `two ${what}s named "${n}"`),
            ...names.filter((n) => !Object.hasOwn(rules[key], n)).map((n) => `no rule for ${what} "${n}"`),
            ...Object.entries(rules[key]).flatMap(([n, rule]) => [
                ...(names.includes(n) ? [] : [`a rule for ${what} "${n}", which the region does not have`]),
                ...(isMap(rule) && typeof rule.rule === 'string' ? [] : [`${what} "${n}" has no Rule Builder rule`]),
            ]),
        ];
    });
    return problems.length ? `apworld: the room's rules do not fit region "${name}": ${problems.join('; ')}.` : null;
}

/**
 * ⛓ `region` with the room's rules, and the endpoints whose rule changed, exits first. A rule that asks for the same as
 * the region's own keeps the region's spelling.
 *
 * @returns {{region: object, changed: Array<{kind: 'exit'|'check', name: string}>}}
 */
export function withRoomRules(region, rules) {
    const changed = [];
    const move = (kind, list, map) => (list ?? []).map((e) => {
        if (sameRule(e.access_rule, map[e.name])) return e;
        changed.push({ kind, name: e.name });
        return { ...e, access_rule: map[e.name] };
    });
    const exits = move('exit', region.exits, rules.exits);
    const locations = move('check', region.locations, rules.locations);
    return { region: { ...region, ...(region.exits ? { exits } : {}), ...(region.locations ? { locations } : {}) }, changed };
}

/** ⛓ What the edit says it did to the rules: every one that changed, by name, uncut, so no lost lock hides in a count. */
export function roomRulesClause(changed) {
    const n = changed.length;
    const what = n === 0 ? 'the room gives the same access rules'
        : `${n} access rule${n === 1 ? ' now comes' : 's now come'} from the room (${changed.map((c) => `${c.kind} "${c.name}"`).join(', ')})`;
    return `${what}; location names unchanged`;
}
