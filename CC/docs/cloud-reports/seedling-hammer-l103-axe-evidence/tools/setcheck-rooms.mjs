import { load } from './tools/lib.mjs';
const { l25Sets } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/fidelityL25ApItem.js');
const SETS = l25Sets('/home/user/Archipelago-CC/');
const { req } = load();
const d = SETS.delivered;
console.log(Object.keys(d));
const lv = d.rooms; console.log(typeof lv, Array.isArray(lv) ? JSON.stringify(lv[0]).slice(0, 150) : Object.keys(lv ?? {}).slice(0, 5));
const strip = (o) => { if (!o) return o; const { level, ...r } = o; return JSON.stringify(r); };
for (const n of [102, 103, 104]) {
  const a = req.source.records.get(n);
  const b = Array.isArray(lv) ? lv.find((x) => x.level === n || x.id === n || x.number === n) : lv[n] ?? lv[String(n)];
  const bb = b?.source?.record;
  console.log(n, 'req', !!a, 'del', !!b, b && Object.keys(b), 'equal-ignoring-level', strip(a) === strip(bb));
}
