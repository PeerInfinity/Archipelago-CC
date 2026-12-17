// Rooms where a chaser whose class the shield's bump moves stands (at its spawn) within `reach` tiles of terrain that kills its class.
const ROOT = process.argv[2]; const M = (p) => import(`${ROOT}/${p}`);
const { atlasLevelSource } = await M('frontend/modules/seedlingDemo/levelSource.js');
const { createRunForStaging } = await M('frontend/modules/seedlingDemo/tapeRunner.js');
const { stepOffStagingAt } = await M('frontend/modules/seedlingDemo/fidelityStepOff.js');
const { terrainKillsTag } = await M('frontend/modules/seedlingDemo/solverBot.js');
const { chaserKnocksBack } = await M('frontend/modules/seedlingDemo/chasers.js');
const { readFileSync } = await import('node:fs');
const MAP = JSON.parse(readFileSync(`${ROOT}/frontend/modules/flashPanel/atlases/seedling-map.json`, 'utf8'));
const SRC = atlasLevelSource();
const levels = [...new Set((MAP.levels ?? MAP.records ?? []).map((l) => l.level))].filter(Number.isFinite).sort((a, b) => a - b);
const reach = +(process.argv[3] ?? 2);
const out = []; const unboot = [];
for (const level of levels) {
  const rec = SRC(level);
  const door = rec.entities.find((e) => /teleporter|stairs/i.test(e.type)) ?? rec.entities[0];
  let run;
  try { run = createRunForStaging(stepOffStagingAt({ level, x: door.x, y: door.y }, []), SRC); } catch (e) { unboot.push(level); continue; }
  const tiles = run.world.walkableTiles ?? [];
  const hits = [];
  for (const c of run.entities('chasers') ?? []) {
    let kb = false; try { kb = chaserKnocksBack(c.tag); } catch { kb = false; }
    if (!kb) continue;
    const tx = Math.floor(c.x / 16), ty = Math.floor(c.y / 16);
    const near = tiles.filter((t) => Math.abs(t.tx - tx) <= reach && Math.abs(t.ty - ty) <= reach && terrainKillsTag(c.tag, t.t));
    if (near.length) hits.push({ id: c.id, tag: c.tag, n: near.length });
  }
  if (hits.length) out.push({ level, chasers: hits });
}
console.log(JSON.stringify({ reach, levels: levels.length, unbootable: unboot, rooms: out }));
