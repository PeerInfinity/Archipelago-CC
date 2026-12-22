#!/usr/bin/env node
/**
 * other-landing-gates — the turn-round condition (`arrivalTurnsRound`) asked of every EVENT-LAYER gate (obstacle, lock, button,
 * pole, talk) that sits on a cross-level departure, at the arrival that departure's connection reaches (slice
 * rules-er-arrival-charges, build item 2). The rope and lethal-terrain charges are asked by the producer itself. Report only.
 *
 *   node other-landing-gates.mjs
 */
if (process.argv.length > 2) { console.error('takes no argument'); process.exit(2); }
import { repoPath } from './censusLib.mjs';

const P = await import(repoPath('scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { gameLandings } = await import(repoPath('frontend/modules/seedlingDemo/fidelityArrival.js'));
const doc = P.buildPlaythroughAtlas();
P.setPlaythroughLandingAtlas(doc);
const landings = new Map(gameLandings(P.PLAYTHROUGH_MAP).map((L) => {
    const [cls, xy] = L.door.split('@');
    return [`level_${L.level}|in_L${L.from}_${xy.replace(',', '_')}`, { L, cls }];
}));
const toOf = new Map();
for (const c of doc.vanilla_layout.connections) {
    toOf.set(c.from.join('/'), c.to);
    if (c.one_way !== true) toOf.set(c.to.join('/'), c.from);
}
const out = [];
for (const g of P.playthroughEventLayer(doc).exitGates) {
    const to = toOf.get(`${g.region_id}/${g.exit_id}`);
    const hit = to && landings.get(to.join('|'));
    const head = `${g.region_id}/${g.exit_id} -> ${to?.join('/') ?? '(no connection)'}`;
    if (!hit) { out.push(`NO LANDING ${head}`); continue; }
    const v = P.arrivalTurnsRound(doc, hit.L, g.rule);
    out.push(`${v.fits ? 'FITS' : 'no'}${v.inPool ? ' [POOL]' : ''} ${head}: ${JSON.stringify(g.rule)}: ${v.why}`);
}
console.log(out.join('\n'));
