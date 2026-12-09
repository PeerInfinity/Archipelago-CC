// MEASURE-ONLY helpers for the L101 axe wall (seedling-hammer-l101-axe).
import { readFileSync } from 'node:fs';
export const R = process.env.ROOT ?? '/home/user/Archipelago-CC/';
const M = (p) => import(R + 'frontend/modules/seedlingDemo/' + p);
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { createRunForStaging } = await M('tapeRunner.js');
export const { axeCanReach } = await M('spinningAxe.js');
export const { playerBoxAt } = await M('playerPhysicsV2.js');
export function load(file = process.env.CAP ?? '/tmp/claude-0/s/331591565529/scratchpad/w/cap/reqA.jsonl', i = Number(process.env.REQ ?? 1)) {
  const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse)[0];
  const req = restoreRequest(row.requests[i].request);
  let recs = req.source.records;
  if (process.env.DROP) { const drop = process.env.DROP.split(','); const m = new Map(recs); const l = m.get(Number(process.env.LVL ?? 101)); m.set(Number(process.env.LVL ?? 101), { ...l, entities: l.entities.filter((e) => !drop.includes(e.type) && !drop.includes(`${e.type}@${e.x},${e.y}`)) }); recs = req.source.records instanceof Map ? m : Object.fromEntries(m); }
  const levelSource = levelSourceFromAtlas(recs);
  return { req, levelSource, make: (st = req.staging) => createRunForStaging(st, levelSource, { capabilities: req.capabilities ?? null }) };
}
export const AXE = process.env.AXE ? JSON.parse(process.env.AXE) : { cx: 88, cy: 232 };
