const { load } = await import('./lib.mjs');
const { planWaypoints } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js');
const { make } = load(process.env.CAP, 1); const r = make(); const w = r.world;
const to = { x: 8, y: 72 };
const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
console.log(tpi, JSON.stringify(planWaypoints(w, { x: r.state.x, y: r.state.y }, to, tpi < 0 ? null : tpi, {}).map(p => [p.x, p.y])));
