/**
 * censusLib — the rules-er-rewire-census instrument's core (slice rules-er-rewire-census; REPORT ONLY, nothing here
 * writes a rule, preset, atlas or table).
 *
 * One node process: the Seedling ER hooks' pool + classify (the producer's own atlas build and E1's census), then any
 * COUPLED MATCHING of the 25 unpinned stairsdown doorways onto the 25 unpinned stairsup doorways is applied to the atlas
 * with the mode's own `applyPlacements` and compiled with the producer's own `compilePlaythroughRules` (the call
 * `seedlingEntranceShuffleHooks.compile` makes, but keeping the producer's internals so every conjunct of a stair's rule
 * can be attributed to the producer function that wrote it).
 *
 * Exports: `setup()`, `compileMatching(ctx, sigma)`, `extractLayout(ctx, compiled)`, rule helpers.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../..');
export const repoPath = (p) => path.join(REPO, p);
const imp = (p) => import(pathToFileURL(repoPath(p)));

// ── rules ────────────────────────────────────────────────────────────────

/** A canonical string for a rule: And/Or children flattened and sorted; True_ for null. */
export function canon(rule) {
    if (!rule) return '{"rule":"True_"}';
    return JSON.stringify(norm(rule));
}
function norm(rule) {
    if (!rule || rule.rule === 'True_') return { rule: 'True_' };
    if (rule.rule === 'And' || rule.rule === 'Or') {
        const kids = [];
        for (const c of rule.children ?? []) {
            const n = norm(c);
            if (n.rule === rule.rule) kids.push(...n.children); else kids.push(n);
        }
        const uniq = [...new Map(kids.map((k) => [JSON.stringify(k), k])).values()].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        if (rule.rule === 'And') {
            const k2 = uniq.filter((k) => k.rule !== 'True_');
            if (k2.some((k) => k.rule === 'False_')) return { rule: 'False_' };
            if (k2.length === 0) return { rule: 'True_' };
            if (k2.length === 1) return k2[0];
            return { rule: 'And', children: k2 };
        }
        if (uniq.some((k) => k.rule === 'True_')) return { rule: 'True_' };
        const k2 = uniq.filter((k) => k.rule !== 'False_');
        if (k2.length === 0) return { rule: 'False_' };
        if (k2.length === 1) return k2[0];
        return { rule: 'Or', children: k2 };
    }
    if (rule.rule === 'Has') return { rule: 'Has', args: { item_name: rule.args.item_name, ...(rule.args.count && rule.args.count !== 1 ? { count: rule.args.count } : {}) } };
    return rule;
}
/** Top-level conjuncts of a (normalised) rule. */
export function conjuncts(rule) {
    const n = norm(rule);
    if (n.rule === 'True_') return [];
    return n.rule === 'And' ? n.children : [n];
}
export const AND = (list) => norm({ rule: 'And', children: list.length ? list : [{ rule: 'True_' }] });

let compareRules = null;
/** For a process that never runs setup() (the analysis). */
export const __setCompare = (f) => { compareRules = f; };
/** Truth-table compare ('equal' | 'stricter' | 'looser' | 'incomparable'); a rule kind it cannot evaluate → 'unknown:<kind>'. */
export function cmp(a, b) {
    try { return compareRules(norm(a), norm(b)); } catch (e) { return `unknown:${e.message}`; }
}
/** Does `a` imply `c` (every point that admits a admits c)? */
export const implies = (a, c) => { const r = cmp(AND([a, c]), a); return r === 'equal'; };
/** The item/event names a rule mentions. */
export function namesIn(rule, out = new Set()) {
    if (rule?.rule === 'Has') out.add(rule.args.item_name);
    for (const c of rule?.children ?? []) namesIn(c, out);
    return out;
}

// ── setup ────────────────────────────────────────────────────────────────

export async function setup() {
    const { loadPipelineSubstrates } = await imp('scripts/procgen/registerPipelineSubstrates.js');
    await loadPipelineSubstrates();
    ({ compareRules } = await imp('frontend/modules/mazeRoom/tileSpike/derivedRuleRows.js'));
    const H = await imp('scripts/procgen/seedlingEntranceShuffleHooks.mjs');
    const P = await imp('scripts/procgen/make-seedling-playthrough-rules.mjs');
    const S = await imp('frontend/modules/procgenPipeline/entranceShuffleSteps.js');
    const R = await imp('frontend/modules/procgenPipeline/entranceRandomizationReach.js');
    const { seedlingErState } = await imp('scripts/procgen/make-seedling-er-preset.mjs');
    const hooks = await H.seedlingEntranceShuffleHooks();
    const state = seedlingErState();
    const { atlas } = await hooks.pool({ atlasId: state.params.atlasId });
    const classification = await hooks.classify(atlas);
    const free = classification.doorways.filter((d) => !d.pinned);
    const downs = free.filter((d) => d.group === 'stairsdown').sort((a, b) => a.id.localeCompare(b.id));
    const byId = new Map(classification.doorways.map((d) => [d.id, d]));
    const ups = downs.map((d) => byId.get(d.reverse)); // ups[i] = vanilla partner of downs[i]
    if (ups.some((u) => !u || u.pinned || u.group !== 'stairsup')) throw new Error('census: a down\'s reverse is not a free stairsup');
    if (free.length !== downs.length + ups.length) throw new Error('census: the free pool is not downs + their reverses');
    // atlas exit rows (rules baked at atlas build time, before any layout)
    const atlasExitRule = new Map();
    for (const r of atlas.regions) for (const e of r.exits ?? []) atlasExitRule.set(`${r.region_id}/${e.exit_id}`, e.access_rule ?? null);
    const arrivalOwner = new Map(classification.doorways.filter((d) => d.arrival).map((d) => [d.arrival.join('/'), d.id]));
    const table = (await imp('scripts/procgen/seedlingDerivedRuleTable.js')).readDerivedRuleTable();
    return { H, P, S, R, hooks, state, atlas, classification, downs, ups, byId, atlasExitRule, arrivalOwner, table,
        atlasRowsFromTable: P.derivedTableAtlasRows.map((r) => ({ ...r })) };
}

/**
 * Placements for a matching `sigma` (sigma[i] = j: downs[i] lands beside ups[j] and ups[j] beside downs[i]).
 */
export function placementsOf(ctx, sigma) {
    const out = [];
    sigma.forEach((j, i) => {
        out.push({ exit: ctx.downs[i].id, target: ctx.ups[j].id });
        out.push({ exit: ctx.ups[j].id, target: ctx.downs[i].id });
    });
    return out;
}

/** Compile one matching through the producer. Returns `{sigma, doc, moved, out, guards, error?}`. */
export function compileMatching(ctx, sigma) {
    const placements = placementsOf(ctx, sigma);
    const { atlas: doc, moved } = ctx.S.applyPlacements(ctx.atlas, ctx.classification, placements);
    const landing = ctx.S.landingSetProblems(ctx.atlas, doc);
    if (landing.length) throw new Error(`census: landing set broken: ${landing.join('; ')}`);
    let out;
    try {
        out = ctx.P.compilePlaythroughRules(structuredClone(doc), moved.size ? { rekey: { moved }, roomsAtlas: ctx.atlas } : {});
    } catch (e) {
        return { sigma, placements, doc, moved, error: e?.stack ?? String(e) };
    }
    const guards = [
        ...out.disagrees.map((d) => `COMPOSED≠TABLE ${d.key} (${d.compare})`),
        ...out.uncharged.map((u) => `UNCHARGED ${u.exit}`),
        ...out.stray.map((n) => `STRAY-ROPE ${n}`),
        ...(out.strayRockEvents ?? []).map((n) => `STRAY-ROCK ${n}`),
    ];
    return { sigma, placements, doc, moved, out, guards, lethal: ctx.P.lethalLandings.map((l) => ({ ...l })) };
}

const GATE_SOURCES = (out) => [
    ['obstacle', out.layer.obstacle.exitGates],
    ['button', out.layer.buttons.exitGates],
    ['pole', out.layer.poles.exitGates],
    ['talk', out.layer.talks.exitGates],
    ['lethal-landing', out.landingGates],
    ['rope', out.ropes.exitGates],
];

/**
 * Everything one compiled layout says, keyed so layouts compare: the pool exits with attribution, every exit by atlas
 * endpoint (cross-level) or by name (internal), every location, regions, events.
 */
export function extractLayout(ctx, c) {
    const { out, doc } = c;
    const rules = out.rules;
    const REG = rules.regions['1'];
    const names = ctx.R.apExitNamesByEndpoint(rules);
    const endpointOfName = new Map([...names].map(([k, v]) => [v, k]));
    const connTo = new Map(doc.vanilla_layout.connections.map((x) => [x.from.join('/'), x.to.join('/')]));
    const exitByName = new Map();
    for (const [region, r] of Object.entries(REG)) for (const e of r.exits ?? []) exitByName.set(e.name, { region, e });
    const skipped = new Set((out.override.skipped ?? []).map((s) => s.at));
    const tableRowAt = new Map(ctx.table.rows.filter((r) => r.kind === 'exit').map((r) => [`${r.atlas.region_id}/${r.atlas.exit_id}`, r]));
    const gatesAt = new Map();
    for (const [src, list] of GATE_SOURCES(out)) {
        for (const g of list ?? []) {
            const k = `${g.region_id}/${g.exit_id}`;
            if (!gatesAt.has(k)) gatesAt.set(k, []);
            gatesAt.get(k).push({ src, rule: canon(g.rule) });
        }
    }
    const pool = {};
    for (const d of ctx.classification.doorways) {
        const k = d.from.join('/');
        const name = names.get(k);
        const hit = exitByName.get(name);
        const to = connTo.get(k);
        const tableRow = tableRowAt.get(k);
        pool[d.id] = {
            apName: name, region: hit?.region ?? null, to, connected: hit?.e.connected_region ?? null,
            partner: ctx.arrivalOwner.get(to) ?? null,
            rule: canon(hit?.e.access_rule),
            atlasRow: canon(ctx.atlasExitRule.get(k)),
            gates: gatesAt.get(k) ?? [],
            table: tableRow ? (skipped.has(k) ? 'skipped' : 'applied') : null,
            tableRule: tableRow ? canon(tableRow.rule) : null,
        };
    }
    // every exit: cross-level by atlas endpoint, internal by name
    const exits = {};
    for (const [region, r] of Object.entries(REG)) {
        for (const e of r.exits ?? []) {
            const ep = endpointOfName.get(e.name);
            const key = ep ? `X:${ep}` : `I:${region}|${e.connected_region}|${e.name}`;
            exits[key] = { region, to: e.connected_region, rule: canon(e.access_rule) };
        }
    }
    const locations = {};
    for (const [region, r] of Object.entries(REG)) {
        for (const l of r.locations ?? []) {
            locations[l.name] = { region, rule: canon(l.access_rule), item: l.item?.name ?? null, event: l.item?.event === true || l.event === true };
        }
    }
    return {
        sigma: c.sigma, moved: [...c.moved].sort(), guards: c.guards, pool, exits, locations,
        regions: Object.keys(REG).sort(),
        lethal: c.lethal.map((l) => `${l.gated ? 'GATED' : 'not'} ${l.where}`),
    };
}

/** Cyclic shift k: downs[i] ↔ ups[(i + k) % n]. */
export const cyclic = (n, k) => Array.from({ length: n }, (_, i) => (i + k) % n);
