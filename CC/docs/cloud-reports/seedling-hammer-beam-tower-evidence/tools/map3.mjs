// MEASURE-ONLY (l103): the room map, the planner corridor, hazards and bodies at the request's start.
import { load, AXE } from './lib.mjs';
const { planWaypoints, isWalkableTile } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js');
const { req, make } = load();
const run = make();
for (const k of req.perTick ?? []) run.advance(new Set(k));
const w = run.world; const W = w.width, H = w.height;
const aim = JSON.parse(process.env.AIM ?? '{"x":304,"y":144}');
const tpi = w.teleporters.findIndex((tp) => aim.x >= tp.rect.x && aim.x < tp.rect.right && aim.y >= tp.rect.y && aim.y < tp.rect.bottom);
console.log('level', run.level, 't', run.ticksCompleted, 'at', run.state.x, run.state.y, 'size', W, H, 'tp', tpi, 'goal', JSON.stringify(req.goal ?? null)?.slice(0, 200));
const wps = planWaypoints(w, { x: run.state.x, y: run.state.y }, aim, tpi < 0 ? null : tpi, {});
console.log('corridor', JSON.stringify(wps?.map((p) => [p.x, p.y])));
const walk = (tx, ty) => isWalkableTile(w, tx, ty, tpi < 0 ? null : tpi, {});
const cells = W > 100 ? [W / 16, H / 16] : [W, H];
const lines = [];
for (let ty = 0; ty < cells[1]; ty++) {
  let s = String(ty).padStart(2) + ' ';
  for (let tx = 0; tx < cells[0]; tx++) {
    const cx = tx * 16 + 8, cy = ty * 16 + 8;
    let c = walk(tx, ty) ? '.' : '#';
    if (Math.hypot(cx - AXE.cx, cy - AXE.cy) <= 32 + 8) c = walk(tx, ty) ? 'r' : 'R';
    if (tx === Math.floor(AXE.cx / 16) && ty === Math.floor(AXE.cy / 16)) c = 'A';
    for (const p of wps ?? []) if (Math.floor(p.x / 16) === tx && Math.floor(p.y / 16) === ty) c = '*';
    if (tx === Math.floor(run.state.x / 16) && ty === Math.floor(run.state.y / 16)) c = 'S';
    if (tx === Math.floor(aim.x / 16) && ty === Math.floor(aim.y / 16)) c = 'G';
    s += c;
  }
  lines.push(s);
}
console.log('   ' + [...Array(cells[0]).keys()].map((i) => i % 10).join(''));
console.log(lines.join('\n'));
console.log('hazards', JSON.stringify((w.combat?.hazards ?? []).map((h) => ({ tag: h.tag, cx: h.cx, cy: h.cy, attrs: h.attrs }))));
const rec = new Map(Object.entries(req.source.records instanceof Map ? Object.fromEntries(req.source.records) : req.source.records)).get(String(run.level));
for (const e of rec?.entities ?? []) console.log('ent', JSON.stringify(e).slice(0, 160));
