// pairfoot: one level world's pairs under the old reading and the foothold rule, with entrances and owners.
// node pairfoot.mjs <repo> <whole-game-rules.json> <level> [from]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [repo, rulesFile, level, fromOnly] = process.argv.slice(2);
const imp = (p) => import(pathToFileURL(`${repo}/${p}`).href);
const { deserializeMazeWorld, sharedWorldOwnerAt } = await imp('frontend/modules/mazeRoom/mazeRoomEngine.js');
const { deriveLevelWorldLogic } = await imp('frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.js');
const { ruleFromMinimalSets } = await imp('frontend/modules/mazeRoom/tileSpike/deriveTileLogic.js');
const HELPERS = JSON.parse(readFileSync(`${repo}/frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json`, 'utf8'));
const RULES = JSON.parse(readFileSync(rulesFile, 'utf8'));
const SC = RULES.preset_sidecars['1'];
const carrier = Object.values(SC).find((s) => s.playable_payload?.atlas_region === level && s.playable_payload.shared_world);
const world = deserializeMazeWorld(carrier.playable_payload);
const sw = world.sharedWorld;
console.log('members', sw.regions.join(' '));
for (const r of sw.regions) console.log(`  entrance ${r}: ${JSON.stringify(sw.entrances[r])} owner ${sharedWorldOwnerAt(world, sw.entrances[r].x, sw.entrances[r].y)}`);
const f = (m) => JSON.stringify(ruleFromMinimalSets(m));
const opts = { native: true, ...(fromOnly ? { fromOnly } : {}) };
const a = deriveLevelWorldLogic(world, HELPERS, opts);
const b = deriveLevelWorldLogic(world, HELPERS, { ...opts, foothold: true });
for (const p of b.pairs) {
    const o = a.pairs.find((q) => q.from === p.from && q.to === p.to);
    const ap = RULES.regions['1'][p.from].exits.filter((e) => e.connected_region === p.to).map((e) => JSON.stringify(e.access_rule));
    const moved = f(o.minimal) !== f(p.minimal);
    console.log(`${moved ? '*' : ' '} ${p.from} -> ${p.to} [${p.foothold}] old ${f(o.minimal)} new ${f(p.minimal)} ap ${ap.join(' | ') || '-'}`);
    if (moved) for (const w of p.witnesses) console.log(`      new witness [${w.inventory}] ends ${w.cell}`);
    if (moved) for (const w of o.witnesses) console.log(`      old witness [${w.inventory}] ends ${w.cell}`);
}
