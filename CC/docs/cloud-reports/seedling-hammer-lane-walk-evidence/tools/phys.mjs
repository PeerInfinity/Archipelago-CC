// MEASURE-ONLY: the physics' reachable y range of the beam row, by previewWalk from a state placed at (x, 246)
// (a copy of the arrival state with x/y moved; the preview's own step is the physics).
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { load } = await import('./lib.mjs'); const SB = await import(R + 'solverBot.js');
const { make } = load();
for (const x of [104, 108, 116, 124, 132, 136, 140, 148, 156, 164, 168, 172, 180, 188, 196, 200]) {
  const r = make(); r.state.x = x; r.state.y = 246; r.state.vx = 0; r.state.vy = 0;
  const dn = SB.previewWalk(r, [{ x, y: 270 }], 0, {}); const up = SB.previewWalk(r, [{ x, y: 220 }], 0, {});
  const lastY = (w) => w.samples.at(-1)?.y;
  console.log(x, 'down→', lastY(dn)?.toFixed(2), dn.truncated?.kind ?? '', ' up→', lastY(up)?.toFixed(2), up.truncated?.kind ?? '');
}
