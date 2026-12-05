// Rule-K reach census for BULB_SHOVE: for every body Rule K guards on the delivered playthrough map (and every body it
// drops), does the rung's precondition hold — the shield bump moves its class, and a tile within BULB_SHOVE.reach of
// the body's spawn tile is terrain that kills its class? Read-only. Run from the repo root.
import { PLAYTHROUGH_MAP, playthroughGridFor, playthroughChaserGuards } from '../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { chaserKnocksBack, CHASERS } from '../../../../frontend/modules/seedlingDemo/chasers.js';
import { BULB_SHOVE } from '../../../../frontend/modules/seedlingDemo/bulbShove.js';
import { terrainKillsTag } from '../../../../frontend/modules/seedlingDemo/solverBot.js';
import { buildLevelWorld } from '../../../../frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '../../../../frontend/modules/seedlingDemo/atlasSource.js';

const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
for (const l of PLAYTHROUGH_MAP.levels) playthroughGridFor(l);
const rows = [];
for (const [level, g] of [...playthroughChaserGuards.entries()].sort((a, b) => a[0] - b[0])) {
    for (const [kind, list] of [['guard', g.guards], ['dropped', g.dropped]]) {
        for (const r of list) {
            const [tag, at] = r.body.split('@');
            const [x, y] = at.split(',').map(Number);
            let knocks = null;
            try { knocks = chaserKnocksBack(tag); } catch { knocks = 'untranscribed'; }
            let world = null;
            try { world = buildLevelWorld(source(level)); } catch (e) { world = null; }
            const bx = Math.floor((x + 8) / 16);
            const by = Math.floor((y + 8) / 16);
            const R = BULB_SHOVE.reach;
            const killing = (world?.walkableTiles ?? []).filter((t) => Math.abs(t.tx - bx) <= R && Math.abs(t.ty - by) <= R
                && terrainKillsTag(tag, t.t)).map((t) => `(${t.tx},${t.ty}):${t.name ?? t.t}`);
            rows.push({ level, kind, body: r.body, knocksBack: knocks, killingNear: killing.length,
                applies: knocks === true && killing.length > 0, sample: killing.slice(0, 4).join(' ') });
        }
    }
}
console.log('| level | K | body | bump moves class | killing tiles within reach | rung applies |');
console.log('|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.level} | ${r.kind} | ${r.body} | ${r.knocksBack} | ${r.killingNear}${r.sample ? ` ${r.sample}` : ''} | ${r.applies ? 'YES' : 'no'} |`);
console.log(`\nterrain rows: ${JSON.stringify(Object.fromEntries(['lavarunner', 'puncher', 'drill', 'bulb'].map((t) => [t, CHASERS[t]?.knocksBack ?? null])))}`);
