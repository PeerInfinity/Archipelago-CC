/**
 * seedlingErStaircaseRules — **DOES EVERY SHUFFLED STAIRCASE'S RULE STAY RIGHT WHEREVER THE STAIRCASE LEADS?** (slice
 * rules-er-arrival-charges; the question and its first answer are the census `rules-er-rewire-census`, history repo.)
 *
 * Archipelago's generic entrance randomizer re-joins EXITS and leaves their rules where they are, so no staircase of the
 * pool may carry a charge that belongs to the place it lands on. This compiles layouts of the pool through the producer's own
 * compile and reads the staircases' rules back:
 *
 *   layouts   `cyclicMatching(n, k)`: stairsdown i lands beside stairsup (i + k) mod n, and back (coupled). k = 0 is vanilla;
 *             the n of them hold every stairsdown × stairsup pairing exactly once, in both directions.
 *   charges   `arrivalCharges(layouts)`: one line per staircase whose rule is not the same in every layout, naming the ARRIVAL
 *             that adds to it, and one per arrival no FREE staircase was seen landing on (its charge could hide under the
 *             departure's own rule, so the layouts prove nothing about it). Empty = every rule is its departure part.
 *
 * Imported by `seedlingErStaircaseRules.test.js` (three layouts, the default tier) and `seedlingErStaircaseRules.train.test.js`
 * (all of them).
 */
import { classifySeedlingEntrances } from '../../frontend/modules/flashPanel/seedlingEntranceClassifier.js';
import { compareRules } from '../../frontend/modules/mazeRoom/tileSpike/derivedRuleRows.js';
import { applyPlacements } from '../../frontend/modules/procgenPipeline/entranceShuffleSteps.js';
import { apExitNamesByEndpoint } from '../../frontend/modules/procgenPipeline/entranceRandomizationReach.js';

const TRUE = Object.freeze({ rule: 'True_' });
const isFree = (rule) => compareRules(rule, TRUE) === 'equal';
const say = (rule) => (rule.rule === 'Has' ? `${rule.args.item_name}${(rule.args.count ?? 1) > 1 ? `×${rule.args.count}` : ''}`
    : rule.children ? `${rule.rule}(${rule.children.map(say).join(', ')})` : rule.rule);

/** The pool: the producer's atlas (built once) and the ER mode's classification, with its shuffled pairs, `ups[i]` the vanilla partner of `downs[i]`. */
export async function staircaseContext() {
    const P = await import('./make-seedling-playthrough-rules.mjs');
    const C = await import('./census-seedling-er-doorways.mjs');
    const K = await import('./seedlingErDoorCensus.js');
    const atlas = P.buildPlaythroughAtlas();
    const census = K.censusErDoorways({ ...await C.loadCensusInputs({ producer: false }), atlas });
    const classification = classifySeedlingEntrances(atlas, { census, inScopeClasses: K.IN_SCOPE_CLASSES, opposite: K.OPPOSITE });
    const byId = new Map(classification.doorways.map((d) => [d.id, d]));
    const downs = classification.doorways.filter((d) => !d.pinned && d.group === 'stairsdown').sort((a, b) => a.id.localeCompare(b.id));
    const ups = downs.map((d) => byId.get(d.reverse));
    return { P, atlas, classification, byId, downs, ups };
}

/** Stairsdown i ↔ stairsup (i + k) mod n. */
export const cyclicMatching = (n, k) => Array.from({ length: n }, (_, i) => (i + k) % n);

/** The coupled placements of a matching (`sigma[i] = j`: downs[i] lands beside ups[j], and ups[j] beside downs[i]). */
export const placementsOf = ({ downs, ups }, sigma) => sigma.flatMap((j, i) => [
    { exit: downs[i].id, target: ups[j].id }, { exit: ups[j].id, target: downs[i].id },
]);

/** Compile one matching through the producer: `{doc, rules, partnerOf: Map exit id → the doorway it lands beside, unsealed}`. */
export function compileMatching(ctx, sigma) {
    const placements = placementsOf(ctx, sigma);
    const { atlas: doc, moved } = applyPlacements(ctx.atlas, ctx.classification, placements);
    const out = ctx.P.compilePlaythroughRules(structuredClone(doc), moved.size ? { rekey: { moved }, roomsAtlas: ctx.atlas } : {});
    return { doc, rules: out.rules, unsealed: out.unsealed, partnerOf: new Map(placements.map((p) => [p.exit, p.target])) };
}

/** Every shuffled staircase's compiled exit of one layout: `[{id, partner, name, rule}]`. */
export function staircaseRules(ctx, { rules, partnerOf }) {
    const names = apExitNamesByEndpoint(rules);
    const exitOf = new Map(Object.values(rules.regions['1']).flatMap((r) => (r.exits ?? []).map((e) => [e.name, e])));
    return [...partnerOf].map(([id, partner]) => {
        const name = names.get(ctx.byId.get(id).from.join('/'));
        const exit = exitOf.get(name);
        if (!exit) throw new Error(`staircase rules: ${id} compiled to no AP exit (${name})`);
        return { id, partner, name, rule: exit.access_rule ?? TRUE };
    });
}

/** The lines that say a staircase's rule depends on where it leads (see the header). `layouts` = `staircaseRules` results. Pure. */
export function arrivalCharges(layouts) {
    const seen = new Map();
    const landedFree = new Map();
    for (const row of layouts.flat()) {
        if (!seen.has(row.id)) seen.set(row.id, []);
        seen.get(row.id).push(row);
        landedFree.set(row.partner, (landedFree.get(row.partner) ?? false) || isFree(row.rule));
    }
    const out = [];
    const named = new Set();
    for (const [id, rows] of seen) {
        // The departure part: the rule every other one is at least as strict as.
        const own = rows.find((a) => rows.every((b) => ['equal', 'stricter'].includes(compareRules(b.rule, a.rule))));
        if (!own) {
            out.push(`${id}: its rules over its partners have no common departure part (${rows.map((r) => `${r.partner}: ${say(r.rule)}`).join('; ')})`);
            continue;
        }
        for (const r of rows.filter((x) => compareRules(x.rule, own.rule) !== 'equal')) {
            named.add(r.partner);
            out.push(`the ARRIVAL beside ${r.partner} charges the staircase that lands on it: ${id} costs ${say(r.rule)} there and ${say(own.rule)} `
                + `beside ${own.partner}. A generic randomizer leaves that charge behind: free the arrival (arrivalTurnsRound) or keep the pair out of the pool`);
        }
    }
    for (const [partner, free] of landedFree) {
        if (!free && !named.has(partner)) out.push(`the ARRIVAL beside ${partner}: no free staircase was seen landing on it, so a charge of its own could hide`);
    }
    return out;
}
