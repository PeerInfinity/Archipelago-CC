// remeasure-14 step-195 solver-side probe (read-only): the planner's own planTilePath on L74 from (4,6) to (1,8),
// static vs a Bulb-death lava write at (3,7), without vs with the Dark Suit (the planner's lethal arm's inventory).
const R='/home/user/Archipelago-CC/';
const { atlasLevelSource } = await import(R+'frontend/modules/seedlingDemo/levelSource.js');
const { buildLevelWorld, withTileWrites } = await import(R+'frontend/modules/seedlingDemo/levelWorld.js');
const bd = await import(R+'frontend/modules/seedlingDemo/botDriverV2.js');
const W0 = buildLevelWorld(atlasLevelSource()(74));
const W1 = withTileWrites(W0, new Map([['3,7', 17]]));
const from = { x: 4*16+8, y: 6*16+8 }, to = { x: 1*16+8, y: 8*16+8 };
const tp = W0.teleporters.find((t) => t.x === 16 && t.y === 144) ?? null;
for (const [name, W] of [['static', W0], ['lava@(3,7)', W1]]) {
  for (const [iname, inv] of [['no suit', null], ['dark suit', { canSwim: false, hasDarkSuit: true, hasFeather: false }]]) {
    let out;
    try { const p = bd.planTilePath(W, from, to, tp, inv ? { inventory: inv } : {}); out = 'PATH ' + JSON.stringify(p?.map?.((n) => [n.tx, n.ty]) ?? p).slice(0, 200); }
    catch (e) { out = 'REFUSED ' + String(e.message).slice(0, 400); }
    console.log(`${name} / ${iname}: ${out}`);
  }
}
// the corridor's tiles, as the planner sees them in each world (no suit)
for (const [name, W] of [['static', W0], ['lava@(3,7)', W1]]) {
  const row = [1,2,3,4].map((tx) => { const o = bd.plannerObstacleAt(W, tx*16+8, 7*16+8, null, {}); return `(${tx},7)=${o ? o.kind + (o.blocker?.name ? ':' + o.blocker.name : '') : 'open'}`; });
  console.log(name, row.join(' '));
}
