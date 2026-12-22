import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const { seedlingMountKey } = await import('../../../../../frontend/modules/flashPanel/seedlingMountKey.js');
for (const f of process.argv.slice(2)) { const rules = JSON.parse(readFileSync(f, 'utf8'));
  const locations = new Map(Object.values(rules.regions['1']).flatMap(r => r.locations ?? []).map(l => [l.name, l]));
  for (const pid of ['1', 1]) console.log(f.split('/').pop(), typeof pid, createHash('sha256').update(seedlingMountKey({ rules, playerId: pid, locations })).digest('hex')); }
