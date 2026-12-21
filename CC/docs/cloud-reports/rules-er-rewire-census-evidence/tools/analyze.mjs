#!/usr/bin/env node
/**
 * analyze — the census's tables from the layouts `run-layouts.mjs` wrote (slice rules-er-rewire-census; report only).
 *
 *   node analyze.mjs --layouts=<dir> --out=<dir>
 *
 * Q1  the stair table: every pool exit's VANILLA rule split into a DEPARTURE part (implied by the exit's rule whatever it
 *     lands beside) and a LANDING part (implied by every exit's rule that lands beside that stair), each conjunct
 *     attributed to the producer source that wrote it, and a class (free / departure / landing / mixed / pair).
 *     The parts are FIT on the 25 cyclic matchings only (k = 0 is vanilla; together they hold every stairsdown ×
 *     stairsup pairing once, in both directions).
 * Q2  the fit's PREDICTION dep(X) ∧ land(Y), compared by truth table with what the producer wrote in every HELD-OUT
 *     layout (the pipeline's accepted seeds and the uniform random matchings): every mismatch, the coverage.
 * Q3  everything else that changes with the layout: every non-pool exit (cross-level by atlas endpoint, internal by
 *     name), every location (events included), the region set; for each element that varies, the pool doorway whose
 *     partner explains it (if one does), and the strictest layout-independent form (the AND of every variant seen).
 *
 * Writes <out>/stair-table.json, <out>/q2-mismatches.json, <out>/q3-variants.json and prints the summaries.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { AND, cmp, conjuncts, implies, canon } from './censusLib.mjs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([a-z-]+)=(.*)$/.exec(a); if (!m) { console.error(`bad arg ${a}`); process.exit(2); } return [m[1], m[2]]; }));
for (const k of Object.keys(argv)) if (!['layouts', 'out'].includes(k)) { console.error(`unknown --${k}`); process.exit(2); }
const dir = path.resolve(argv.layouts);
const outDir = path.resolve(argv.out);
fs.mkdirSync(outDir, { recursive: true });

// cmp needs compareRules loaded: censusLib loads it in setup(); load it directly here.
const lib = await import('./censusLib.mjs');
const { compareRules } = await import(pathToFileURL(lib.repoPath('frontend/modules/mazeRoom/tileSpike/derivedRuleRows.js')));
lib.__setCompare?.(compareRules);

const pool = JSON.parse(fs.readFileSync(path.join(dir, 'pool.json'), 'utf8'));
const files = fs.readdirSync(dir).filter((f) => /^(cyclic|seed|random)-\d+\.json$/.test(f));
const layouts = files.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.n - b.n);
const failedLayouts = layouts.filter((l) => l.error);
const ok = layouts.filter((l) => !l.error);
const train = ok.filter((l) => l.kind === 'cyclic');
const held = ok.filter((l) => l.kind !== 'cyclic');
const vanilla = train.find((l) => l.n === 0);
if (!vanilla || vanilla.moved.length) throw new Error('analyze: no vanilla (cyclic-0) layout');
const R = (s) => JSON.parse(s);
const doorIds = Object.keys(vanilla.pool);
const free = new Set(pool.doorways.filter((d) => !d.pinned).map((d) => d.id));
const reverse = new Map(pool.doorways.map((d) => [d.id, d.reverse]));
const levelOf = (id) => Number(/^L(\d+):/.exec(id)[1]);

// ── Q1: fit ───────────────────────────────────────────────────────────────
const obsBy = (set) => {
    const byDep = new Map(); const byLand = new Map();
    for (const L of set) {
        for (const [x, p] of Object.entries(L.pool)) {
            const o = { layout: `${L.kind}-${L.n}`, x, y: p.partner, rule: R(p.rule), raw: p };
            if (!byDep.has(x)) byDep.set(x, []);
            byDep.get(x).push(o);
            if (!byLand.has(p.partner)) byLand.set(p.partner, []);
            byLand.get(p.partner).push(o);
        }
    }
    return { byDep, byLand };
};
const T = obsBy(train);
/** The conjuncts every observation implies (semantic), drawn from the conjuncts the observations carry. */
const commonPart = (obs) => {
    const cands = new Map();
    for (const o of obs) for (const c of conjuncts(o.rule)) cands.set(canon(c), c);
    return [...cands.values()].filter((c) => obs.every((o) => implies(o.rule, c)));
};
const dep = new Map(doorIds.map((x) => [x, commonPart(T.byDep.get(x))]));
const land = new Map(doorIds.map((y) => [y, commonPart(T.byLand.get(y) ?? [])]));
const predict = (x, y) => AND([...(dep.get(x) ?? []), ...(land.get(y) ?? [])]);

const srcName = {
    atlasRow: 'buildPlaythroughAtlas (atlas exit row)', obstacle: 'playthroughObstacleEvents', button: 'playthroughButtonEvents',
    pole: 'playthroughInRoomPoleEvents', talk: 'playthroughTalkEvents', 'lethal-landing': 'playthroughLandingGates',
    rope: 'playthroughRopeEvents', table: 'applyDerivedRuleTable (derived-rule table)',
};
/** Which producer sources wrote conjunct c on this observation. */
const sourcesOf = (raw, c) => {
    const out = [];
    if (conjuncts(R(raw.atlasRow)).some((k) => canon(k) === canon(c))) out.push('atlasRow');
    for (const g of raw.gates) if (conjuncts(R(g.rule)).some((k) => canon(k) === canon(c))) out.push(g.src);
    if (raw.table === 'applied' && conjuncts(R(raw.tableRule)).some((k) => canon(k) === canon(c))) out.push('table');
    return [...new Set(out)];
};

const trainMismatch = [];
for (const obs of T.byDep.values()) for (const o of obs) {
    const r = cmp(predict(o.x, o.y), o.rule);
    if (r !== 'equal') trainMismatch.push({ layout: o.layout, x: o.x, y: o.y, compare: r, actual: canon(o.rule), predicted: canon(predict(o.x, o.y)) });
}
const mismatchX = new Set(trainMismatch.map((m) => m.x));

const table = [];
for (const x of doorIds) {
    const v = vanilla.pool[x];
    const V = R(v.rule);
    const y = v.partner; // vanilla partner = reverse(x)
    const d = dep.get(x);
    const l = land.get(y) ?? [];
    // the landing part that is NOT already implied by the departure part (what the vanilla landing adds)
    const lOnly = l.filter((c) => !implies(AND(d), c));
    const depNeeded = d.length > 0;
    const allObs = T.byDep.get(x);
    const everGated = allObs.filter((o) => canon(o.rule) !== canon({ rule: 'True_' }));
    let cls;
    if (!free.has(x)) cls = 'pinned';
    else if (mismatchX.has(x)) cls = 'PAIR';
    else if (canon(V) === canon({ rule: 'True_' })) cls = 'free';
    else if (depNeeded && lOnly.length === 0) cls = 'DEPARTURE';
    else if (!depNeeded) cls = 'LANDING';
    else cls = 'MIXED';
    const attrib = (cs) => cs.map((c) => ({ conjunct: canon(c), sources: sourcesOf(v, c).map((s) => srcName[s] ?? s) }));
    // the landing part this stair gives to whatever lands beside IT (its own landing's entry rule)
    const asLanding = land.get(x) ?? [];
    const asLandingSources = new Set();
    for (const o of T.byLand.get(x) ?? []) for (const c of asLanding) for (const s of sourcesOf(o.raw, c)) asLandingSources.add(srcName[s] ?? s);
    table.push({
        exit: x, group: pool.doorways.find((q) => q.id === x).group, apName: v.apName, region: v.region, vanillaPartner: y,
        vanillaRule: canon(V), class: cls,
        departurePart: attrib(d), landingPartOfVanillaLanding: attrib(lOnly),
        partnersSeenInFit: new Set(allObs.map((o) => o.y)).size, gatedInFit: everGated.length,
        distinctRulesInFit: [...new Set(allObs.map((o) => canon(o.rule)))],
        landingPartGivenToArrivals: asLanding.map(canon), landingPartSources: [...asLandingSources],
        tableRow: v.table ? { vanilla: v.table, rule: v.tableRule } : null,
        atlasRow: v.atlasRow,
    });
}
fs.writeFileSync(path.join(outDir, 'stair-table.json'), JSON.stringify({ trainLayouts: train.map((l) => `${l.kind}-${l.n}`), trainMismatch, table }, null, 1));
const counts = {};
for (const t of table) counts[t.class] = (counts[t.class] ?? 0) + 1;
console.log(`Q1 fit on ${train.length} cyclic layout(s); classes ${JSON.stringify(counts)}; fit mismatches ${trainMismatch.length}`);
const landingStairs = table.filter((t) => t.landingPartGivenToArrivals.length);
console.log(`stairs whose LANDING gives a part to every arrival: ${landingStairs.length}`);
for (const t of landingStairs) console.log(`  ${t.exit}: ${t.landingPartGivenToArrivals.join(' ∧ ')} [${t.landingPartSources.join(', ')}]`);
for (const t of table.filter((q) => q.class !== 'free' && q.class !== 'pinned')) {
    console.log(`  ${t.class.padEnd(9)} ${t.exit} vanilla ${t.vanillaRule}\n            dep ${JSON.stringify(t.departurePart)}\n            land ${JSON.stringify(t.landingPartOfVanillaLanding)}`);
}

// ── Q2: held-out prediction ───────────────────────────────────────────────
const H = obsBy(held);
const mism = [];
let n = 0;
const pairsSeen = new Set();
const pairsSeenSeeds = new Set();
for (const obs of H.byDep.values()) for (const o of obs) {
    n += 1;
    if (free.has(o.x)) { pairsSeen.add(`${o.x}>${o.y}`); if (o.layout.startsWith('seed')) pairsSeenSeeds.add(`${o.x}>${o.y}`); }
    const r = cmp(predict(o.x, o.y), o.rule);
    if (r !== 'equal') mism.push({ layout: o.layout, x: o.x, y: o.y, compare: r, actual: canon(o.rule), predicted: canon(predict(o.x, o.y)), gates: o.raw.gates, table: o.raw.table });
}
// "partner class": the landing part a partner gives (its canonical string); a stair "met a new class" if a held-out
// SEED layout landed it beside a partner whose landing part differs from its vanilla partner's.
const landClass = (y) => canon(AND(land.get(y) ?? []));
const newClass = [];
const neverNew = [];
for (const x of [...free].sort()) {
    const vy = vanilla.pool[x].partner;
    const seen = (H.byDep.get(x) ?? []).filter((o) => o.layout.startsWith('seed'));
    const classes = new Set(seen.map((o) => landClass(o.y)));
    classes.delete(landClass(vy));
    if (classes.size) newClass.push({ x, classes: [...classes] }); else neverNew.push({ x, vanillaLandingClass: landClass(vy), partnersSeen: new Set(seen.map((o) => o.y)).size });
}
const seedLayouts = held.filter((l) => l.kind === 'seed');
fs.writeFileSync(path.join(outDir, 'q2-mismatches.json'), JSON.stringify({
    heldLayouts: held.map((l) => `${l.kind}-${l.n}`), observations: n, mismatches: mism,
    coverage: { possibleDirected: 2 * 25 * 25, heldOutDirected: pairsSeen.size, seedDirected: pairsSeenSeeds.size },
    newPartnerClassInSeeds: newClass, neverMetNewPartnerClassInSeeds: neverNew,
    recompileEqualsPipeline: seedLayouts.map((l) => ({ seed: l.n, same: l.recompileEqualsPipeline, attempts: l.attempts?.draws, moved: l.moved.length })),
}, null, 1));
console.log(`\nQ2 held-out: ${held.length} layout(s) (${seedLayouts.length} pipeline seeds), ${n} exit observations, ${mism.length} mismatch(es)`);
console.log(`  coverage: held-out ${pairsSeen.size}/1250 directed pairings; seeds alone ${pairsSeenSeeds.size}/1250`);
for (const m of mism.slice(0, 40)) console.log(`  MISMATCH ${m.layout} ${m.x} > ${m.y}: ${m.compare}; actual ${m.actual} predicted ${m.predicted}`);
console.log(`  stairs that never met a new partner class in the seeds: ${neverNew.length}`);

// ── Q3: everything else ─────────────────────────────────────────────────
const poolKeys = new Set(pool.doorways.map((d) => `X:${d.from.join('/')}`));
const variants = (pick) => {
    const m = new Map();
    for (const L of ok) {
        for (const [k, v] of Object.entries(pick(L))) {
            if (!m.has(k)) m.set(k, new Map());
            const s = typeof v === 'string' ? v : JSON.stringify(v);
            if (!m.get(k).has(s)) m.get(k).set(s, []);
            m.get(k).get(s).push(L);
        }
    }
    return m;
};
const exitV = variants((L) => Object.fromEntries(Object.entries(L.exits).filter(([k]) => !poolKeys.has(k)).map(([k, v]) => [k, `${v.region} ${v.rule}`])));
const locV = variants((L) => Object.fromEntries(Object.entries(L.locations).map(([k, v]) => [k, `${v.region} ${v.rule} ${v.item}`])));
const presence = (getKeys) => {
    const all = new Set(ok.flatMap((L) => getKeys(L)));
    return [...all].filter((k) => ok.some((L) => !getKeys(L).includes(k)));
};
const regionDiff = presence((L) => L.regions);
const exitPresence = presence((L) => Object.keys(L.exits).filter((k) => !poolKeys.has(k)));
const locPresence = presence((L) => Object.keys(L.locations));
/** The pool doorway whose PARTNER explains the variant (same partner ⇒ same variant), or null. */
const explain = (vmap) => {
    const byLayout = new Map();
    for (const [s, Ls] of vmap) for (const L of Ls) byLayout.set(`${L.kind}-${L.n}`, s);
    const out = [];
    for (const yId of doorIds) {
        const f = new Map();
        let okk = true;
        for (const L of ok) {
            const k = L.pool[yId].partner;
            const s = byLayout.get(`${L.kind}-${L.n}`);
            if (s === undefined) continue;
            if (f.has(k) && f.get(k) !== s) { okk = false; break; }
            f.set(k, s);
        }
        if (okk) out.push(yId);
    }
    return out;
};
const report = (vmap, label) => {
    const rows = [];
    for (const [k, vs] of vmap) {
        if (vs.size < 2) continue;
        rows.push({
            key: k, variants: [...vs].map(([s, Ls]) => ({ value: s, layouts: Ls.length, vanilla: Ls.includes(vanilla), sample: Ls.slice(0, 3).map((L) => `${L.kind}-${L.n}`) })),
            explainedByPartnerOf: explain(vs),
        });
    }
    return rows;
};
const q3 = {
    layouts: ok.length,
    exitsVarying: report(exitV, 'exit'),
    locationsVarying: report(locV, 'location'),
    regionsNotInEveryLayout: regionDiff, exitsNotInEveryLayout: exitPresence, locationsNotInEveryLayout: locPresence,
    lethalVariants: [...variants((L) => Object.fromEntries(L.lethal.map((s, i) => [String(i), s])))].length,
    guards: ok.filter((L) => L.guards.length).map((L) => ({ layout: `${L.kind}-${L.n}`, guards: L.guards })),
    failedLayouts: failedLayouts.map((l) => ({ layout: `${l.kind}-${l.n}`, error: l.error.split('\n')[0] })),
};
fs.writeFileSync(path.join(outDir, 'q3-variants.json'), JSON.stringify(q3, null, 1));
console.log(`\nQ3 over ${ok.length} layouts: ${q3.exitsVarying.length} non-pool exit(s) vary, ${q3.locationsVarying.length} location(s) vary, `
    + `${regionDiff.length} region(s) not in every layout, ${exitPresence.length} exit key(s) not in every layout, ${locPresence.length} location(s) not in every layout; `
    + `guards fired in ${q3.guards.length} layout(s); ${failedLayouts.length} layout(s) failed`);
for (const r of q3.exitsVarying) console.log(`  EXIT ${r.key}: ${r.variants.length} variants; explained by partner of [${r.explainedByPartnerOf.join(', ')}]`);
for (const r of q3.locationsVarying) console.log(`  LOC ${r.key}: ${r.variants.length} variants; explained by partner of [${r.explainedByPartnerOf.join(', ')}]`);
