import { readFileSync, writeFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP } from '/home/user/Archipelago-CC/scripts/procgen/make-seedling-playthrough-rules.mjs';
import { ROLES, buildLevelWorld } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/atlasSource.js';
const src = levelSourceFromAtlas(PLAYTHROUGH_MAP); const memo = new Map();
const axes = (l) => { if (!memo.has(l)) { let n = 0; try { n = buildLevelWorld(src(l), { roles: ROLES }).combat.hazards.filter((h) => ['lavachain','beamtower','spinningaxe'].includes(h.tag)).map((h)=>h.tag+'@'+h.x+','+h.y); } catch { n = []; } memo.set(l, n); } return memo.get(l); };
const lines = readFileSync(process.argv[2], 'utf8').trim().split('\n');
const keep = lines.filter((l) => axes(JSON.parse(l).level).length);
writeFileSync(process.argv[3], keep.join('\n') + '\n');
const lv = {}; for (const l of keep) { const j = JSON.parse(l); lv[j.level] = axes(j.level); }
console.log(keep.length, JSON.stringify(lv));
