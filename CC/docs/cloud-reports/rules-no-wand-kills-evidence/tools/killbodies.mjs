// rules-no-wand-kills: the bodies behind every rule-K (chaser guard / K-b′ bottleneck) charge, per level.
// node killbodies.mjs [levels=18,22,25,26,40,53,60,98]  — builds the playthrough atlas in-process (the variant from
// SEEDLING_WAND_KILL_VARIANT) and prints each level's guards and bottlenecks with their body, class, hitsMax and arm.
import * as P from '../../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { ENEMY_CLASSES } from '../../../../../frontend/modules/seedlingDemo/combat.js';
const levels = (process.argv[2] ?? '18,22,25,26,40,53,60,98').split(',').map(Number);
P.buildPlaythroughAtlas();
const brief = (x) => JSON.stringify(x, (k, v) => (Array.isArray(v) && v.length > 12 && typeof v[0] !== 'object' ? `[${v.length} cells]` : v));
for (const lv of levels) {
    const g = P.playthroughChaserGuards.get(lv);
    const b = P.playthroughChaserBottlenecks.get(lv);
    console.log(`== L${lv}`);
    for (const x of g?.guards ?? []) {
        const tag = String(x.body).split('@')[0];
        console.log('  guard', x.body, 'class', ENEMY_CLASSES[tag]?.as3, 'hits', ENEMY_CLASSES[tag]?.kill?.hits, 'arm', JSON.stringify(x.arm ?? x.condition), brief(Object.fromEntries(Object.entries(x).filter(([k]) => !['body', 'arm', 'condition', 'cells', 'cut'].includes(k)))).slice(0, 300));
    }
    for (const x of g?.dropped ?? []) console.log('  dropped', brief(x).slice(0, 200));
    for (const x of b ?? []) {
        const tag = String(x.body).split('@')[0];
        console.log('  bottleneck', x.body, 'class', ENEMY_CLASSES[tag]?.as3, 'hits', ENEMY_CLASSES[tag]?.kill?.hits, brief(x).slice(0, 400));
    }
}
const pinch = P.playthroughChaserPinch.filter((x) => levels.includes(x.level));
for (const x of pinch) console.log('  pinch', brief(x).slice(0, 300));

// Per gate: the sub-regions its `from` cell and its targets fall in (the committed partition), so a row can be named.
import { readFileSync } from 'node:fs';
const part = JSON.parse(readFileSync(new URL('../../../../../frontend/modules/flashPanel/atlases/seedling-subregion-partition.json', import.meta.url), 'utf8'));
const alpha = part.alphabet;
const subOf = (lv, [x, y]) => {
    for (const a of Object.values(part.atlases)) {
        const r = a.regions[`level_${lv}`];
        if (!r) continue;
        const ch = r.rows[y - r.origin[1]]?.[x - r.origin[0]];
        if (ch && ch !== '.') return r.sub_regions[alpha.indexOf(ch)];
    }
    return '·';
};
const flags = (c) => (c?.any ?? (c ? [c] : [])).map((f) => f.flag ?? JSON.stringify(f)).join('|');
console.log('\n== per gate: body | q | from(sub) -> targets(sub) | verdict | charge');
for (const lv of levels) {
    for (const x of P.playthroughChaserBottlenecks.get(lv) ?? []) {
        for (const g of x.gates ?? []) {
            if (!String(g.verdict).startsWith('GATED')) continue;
            const ts = [...new Set((g.targets ?? []).map((t) => subOf(lv, t)))].join(',');
            console.log(`L${lv} ${x.body} q=${g.q} from=${g.from}(${subOf(lv, g.from)}) -> ${ts} | ${g.verdict} | ${flags(g.charge)}`);
        }
    }
}
