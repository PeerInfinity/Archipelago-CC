// MEASURE-ONLY (lane walk) v2: a wall-side lane steer for previewWalk's `steer` hook.
// The floor interval iv: the walkable centre-y interval at wp.y, intersected over the x span (player, wp, next wp).
// A band is RELEVANT when its blocked centre-y [by-3, by+h+2] meets iv and its x span covers the player.
// Per tick: the next relevant firing (ongoing or starting within `lead` updates, lead = the ticks the walk needs to
// reach the wall or the waypoint at `speed` px a tick, plus `slack`) → the aim's y is the wall of iv on the side
// the firing's remaining updates never reach (the far wall from the band); x still advances. Otherwise the waypoint.
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { phaseBeamTowerAt } = await import(R + 'dangerMap.js');
const { plannerObstacleAt, waypointReached } = await import(R + 'botDriverV2.js');
const SB = await import(R + 'solverBot.js');

export function wallLaneSteer(run, towers, clock, tolerance, wps = [], { horizon = 64, step = 0.25, reach = 24, speed = 0.6, slack = 2, margin = 0, log = null } = {}) {
  const sides = towers.map((h) => {
    const out = new Set(); const rate = Number(h.attrs?.rate ?? 1);
    for (let d = Number(h.attrs?.direction ?? 0), i = 0; i < 4; i += 1, d = (d + rate + 4) % 4) if (d === 0 || d === 2) out.add(d);
    return [...out];
  });
  for (const h of towers) if (phaseBeamTowerAt(run, h, clock, run.ticksCompleted + 1) === null) return null;
  const planOpts = SB.solverPlanOpts(run, new Set(), {});
  const memo = new Map();
  const free = (x, y) => { const k = `${x},${y}`; if (!memo.has(k)) memo.set(k, plannerObstacleAt(run.world, x, y, null, planOpts) === null); return memo.get(k); };
  const colInterval = (x, y) => {
    const xr = Math.round(x); const yr = Math.round(y / step) * step;
    if (!free(xr, yr)) return null;
    let lo = yr; while (lo - step >= yr - reach && free(xr, lo - step)) lo -= step;
    let hi = yr; while (hi + step <= yr + reach && free(xr, hi + step)) hi += step;
    return { lo, hi };
  };
  const spanInterval = (a, b, y) => {
    let iv = null;
    for (let x = a; ; x = Math.min(b, x + 4)) {
      const c = colInterval(x, y); if (!c) return iv;
      iv = iv ? { lo: Math.max(iv.lo, c.lo), hi: Math.min(iv.hi, c.hi) } : c;
      if (x >= b) return iv;
    }
  };
  /** The relevant firing: its updates from `t` on (ongoing, or the next one to start within `horizon`), as {start, lo, hi}. */
  const firingFrom = (t, xL, xR, iv) => {
    let start = null, lo = Infinity, hi = -Infinity;
    for (let u = t; u <= t + horizon; u += 1) {
      let any = false;
      towers.forEach((h, i) => {
        const at = phaseBeamTowerAt(run, h, clock, u);
        for (const d of sides[i]) {
          if (!(at.rect !== null && at.direction === d)) continue;
          const r = at.band(d); if (r.x > xR || r.x + r.w < xL) continue;
          const zl = r.y - 3, zh = r.y + r.h + 2; if (zh < iv.lo || zl > iv.hi) continue;
          any = true; lo = Math.min(lo, zl); hi = Math.max(hi, zh);
        }
      });
      if (any) start ??= u; else if (start !== null) break;
    }
    return start === null ? null : { start, lo, hi };
  };
  return (st, wp, tick, intermediate) => {
    const i = wps.indexOf(wp);
    const xs = [st.x, wp.x, ...(i >= 0 && i + 1 < wps.length ? [wps[i + 1].x] : [])];
    const iv = spanInterval(Math.min(...xs), Math.max(...xs), wp.y);
    const plain = () => (waypointReached(st, wp, tolerance, intermediate) ? true : wp);
    if (!iv) return plain();
    const f = firingFrom(tick, st.x - 2, st.x + 2, iv);
    if (!f) return plain();
    // the waypoint on the player's own side of the firing's zone: walked to plainly
    if ((wp.y < f.lo && st.y < f.lo) || (wp.y > f.hi && st.y > f.hi)) return plain();
    const below = iv.hi - margin > f.hi ? iv.hi - f.hi : -1;
    const above = f.lo > iv.lo + margin ? f.lo - iv.lo : -1;
    let wall;
    if (below < 0 && above < 0) wall = null;
    else if (below >= 0 && (above < 0 || st.y > (f.lo + f.hi) / 2)) wall = iv.hi - margin;
    else wall = iv.lo + margin;
    const far = Math.max(Math.abs((wall ?? wp.y) - st.y), Math.abs(wp.y - st.y));
    const lead = Math.ceil(far / speed) + slack;
    if (f.start > tick + lead) return plain();
    log?.push({ tick, x: st.x, y: st.y, aimY: wall, iv, f });
    if (wall === null) return plain(); // no lane this firing
    if (intermediate && Math.abs(st.x - wp.x) <= tolerance && Math.abs(st.y - wall) <= 1) return true;
    return { x: wp.x, y: wall };
  };
}
