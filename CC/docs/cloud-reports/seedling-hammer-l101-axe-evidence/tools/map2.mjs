import { load, AXE } from './lib.mjs';
const { planWaypoints, isWalkableTile } = await import('/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js');
const { make } = load();
const run = make();
const w = run.world;
const W = w.width, H = w.height;
console.log('size', W, H, 'tiles type', Array.isArray(w.walkableTiles) ? 'arr' : typeof w.walkableTiles, w.walkableTiles?.constructor?.name);
const tpi = w.teleporters.findIndex((tp) => 56 >= tp.rect.x && 56 < tp.rect.right && 104 >= tp.rect.y && 104 < tp.rect.bottom);
const wps = planWaypoints(w, { x: run.state.x, y: run.state.y }, { x: 56, y: 104 }, tpi < 0 ? null : tpi, {});
console.log('tp', tpi, 'corridor', JSON.stringify(wps.map((p) => [p.x, p.y])));
const walk = (tx, ty) => isWalkableTile(w, tx, ty, tpi < 0 ? null : tpi, {}); const _old = (tx, ty) => { const ww = w.walkableTiles; if (ww instanceof Set) return ww.has(`${tx},${ty}`) || ww.has(ty * W + tx); if (Array.isArray(ww)) return Array.isArray(ww[0]) ? ww[ty]?.[tx] : ww[ty * W + tx]; return null; };
console.log('sample walk', walk(18, 15), walk(0, 0));
const cw = Math.ceil(W / 16) || W, ch = Math.ceil(H / 16) || H;
const cells = W > 100 ? [W / 16, H / 16] : [W, H];
const lines = [];
for (let ty = 0; ty < cells[1]; ty++) {
  let s = String(ty).padStart(2) + ' ';
  for (let tx = 0; tx < cells[0]; tx++) {
    const cx = tx * 16 + 8, cy = ty * 16 + 8;
    let c = walk(tx, ty) ? '.' : '#';
    if (Math.hypot(cx - AXE.cx, cy - AXE.cy) <= 32) c = walk(tx, ty) ? 'r' : 'R';
    if (tx === Math.floor(AXE.cx/16) && ty === Math.floor(AXE.cy/16)) c = 'A';
    for (const p of wps) if (Math.floor(p.x / 16) === tx && Math.floor(p.y / 16) === ty) c = '*';
    if (tx === 18 && ty === 15) c = 'S';
    if (tx === 7 && ty === 15) c = 'F';
    if (tx === 3 && ty === 6) c = 'G';
    s += c;
  }
  lines.push(s);
}
console.log('   ' + [...Array(cells[0]).keys()].map((i) => i % 10).join(''));
console.log(lines.join('\n'));
console.log('hazards', JSON.stringify((w.combat?.hazards ?? []).map((h) => ({ tag: h.tag, cx: h.cx, cy: h.cy, rate: h.attrs?.rate }))));
console.log('bodies', JSON.stringify(Object.keys(w.combat ?? {})));
