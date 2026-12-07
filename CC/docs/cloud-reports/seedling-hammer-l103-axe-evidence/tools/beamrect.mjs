// MEASURE-ONLY (l103): each beam tower's beam rect per side, and the player's box on the corridor's bottom row.
import { load, playerBoxAt } from './lib.mjs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const BT = await import(R + 'beamTower.js');
const DM = await import(R + 'dangerMap.js');
const { make } = load();
const run = make();
for (const h of run.world.combat.hazards.filter((x) => x.tag === 'beamtower')) {
  const t = BT.createBeamTower(h, run.world.world);
  const sides = new Set(); for (let d = t.direction, i = 0; i < 4; i += 1, d = (d + t.rate + 4) % 4) sides.add(d);
  for (const d of sides) console.log(`${h.tag}@${h.x},${h.y} side ${d}`, JSON.stringify(DM.beamRectAt ? DM.beamRectAt(t, d) : BT.beamRectAt?.(t, d)), 'BOB span', DM.BEAM_BOB_SPAN);
}
for (const y of [246, 247, 248, 249]) console.log('box at y', y, JSON.stringify(playerBoxAt(150, y)));
