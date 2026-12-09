import { phaseBeamTowerAt } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/dangerMap.js'; import { waypointReached } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js'; import { floorIntervalAt, wallSideOf, BEAM_WALL_LANE_RUNG } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/beamWallLane.js';
function horizontalSides(h) {
    const out = new Set();
    const rate = Number(h.attrs?.rate ?? 1);
    for (let d = Number(h.attrs?.direction ?? 0), i = 0; i < 4; i += 1, d = (d + rate + 4) % 4) {
        if (d === 0 || d === 2) out.add(d);
    }
    return [...out];
}
export function beamWallLaneSteer(run, towers, clock, tolerance, wps, floorFree, rung = BEAM_WALL_LANE_RUNG) {
    for (const h of towers) if (phaseBeamTowerAt(run, h, clock, run.ticksCompleted + 1) === null) return null;
    const sides = towers.map(horizontalSides);
    const memo = new Map();
    const free = (x, y) => {
        const k = `${x},${y}`;
        if (!memo.has(k)) memo.set(k, floorFree(x, y));
        return memo.get(k);
    };
    const spanFloor = (a, b, y) => {
        let iv = null;
        for (let x = a; ; x = Math.min(b, x + 4)) {
            const c = floorIntervalAt(free, x, y, rung);
            if (!c) return iv;
            iv = iv ? { lo: Math.max(iv.lo, c.lo), hi: Math.min(iv.hi, c.hi) } : c;
            if (x >= b) return iv;
        }
    };
    /** The relevant firing from update `t` on (ongoing, or the next to start within `lookAhead`): {start, lo, hi}. */
    const firingFrom = (t, xL, xR, floor) => {
        let start = null;
        let lo = Infinity;
        let hi = -Infinity;
        let end = null;
        for (let u = t; u <= t + 2 * rung.lookAhead; u += 1) {
            if (start === null && u > t + rung.lookAhead) break;
            let any = false;
            towers.forEach((h, i) => {
                const at = phaseBeamTowerAt(run, h, clock, u);
                for (const d of sides[i]) {
                    if (at.rect === null || at.direction !== d) continue;
                    const r = at.band(d);
                    if (r.x > xR || r.x + r.w < xL) continue;
                    const zl = r.y - 3;
                    const zh = r.y + r.h + 2;
                    if (zh < floor.lo || zl > floor.hi) continue;
                    any = true;
                    lo = Math.min(lo, zl);
                    hi = Math.max(hi, zh);
                }
            });
            if (any) { start ??= u; end = u; }
            else if (start !== null) break;
        }
        return start === null ? null : { start, end, lo, hi };
    };
    const pace = { anchor: null, out: true, last: -9 };
    return (st, wp, tick, intermediate) => {
        const plain = () => (waypointReached(st, wp, tolerance, intermediate) ? true : wp);
        const i = wps.indexOf(wp);
        const xs = [st.x, wp.x, ...(i >= 0 && i + 1 < wps.length ? [wps[i + 1].x] : [])];
        // the LANE's floor: the waypoint's own floor over the walk's x span; HERE: the player's, when outside it
        const row = spanFloor(Math.min(...xs), Math.max(...xs), wp.y);
        const inRow = row !== null && st.y >= row.lo && st.y <= row.hi;
        const here = inRow ? row : floorIntervalAt(free, st.x, st.y, rung);
        const lane = row ?? here;
        if (!lane) return plain();
        const f = firingFrom(tick, st.x - 2, st.x + 2, process.env.ROWONLY && row ? row : (here && row
            ? { lo: Math.min(here.lo, row.lo), hi: Math.max(here.hi, row.hi) } : lane));
        if (!f) return plain();
        if ((wp.y < f.lo && st.y < f.lo) || (wp.y > f.hi && st.y > f.hi)) return plain();
        if (process.env.FAR && (st.y < f.lo ? f.lo - st.y : st.y > f.hi ? st.y - f.hi : 0) > Number(process.env.FAR)) return plain();
        const soon = (d) => f.start <= tick + Math.ceil(d / rung.speed) + rung.slack;
        const aim = (y) => {
            if (intermediate && Math.abs(st.x - wp.x) <= tolerance && Math.abs(st.y - y) <= 1) return true;
            return { x: inRow || row === null ? wp.x : st.x, y };
        };
        const hold = () => {
            if (process.env.NOHOLD) return plain();
            if (!process.env.PACEHOLD) return { x: inRow ? wp.x : st.x, y: st.y };
            // PACED hold: away from the zone (up when above it) PACEHOLD px and back, instead of standing
            const P = Number(process.env.PACEHOLD); const away = st.y < f.lo ? -1 : 1;
            if (pace.anchor === null || pace.last !== tick - 1) { pace.anchor = st.y; pace.out = true; }
            pace.last = tick;
            if (pace.out && Math.abs(st.y - pace.anchor) >= P) pace.out = false;
            else if (!pace.out && Math.abs(st.y - pace.anchor) <= 0.5) pace.out = true;
            return { x: st.x, y: pace.out ? pace.anchor + away * P : pace.anchor };
        };
        if (st.y < f.lo || st.y > f.hi) {
            // OUTSIDE the zone, the waypoint across it or inside it
            const up = st.y < f.lo;
            if (process.env.LATE && tick + Math.floor((up ? f.lo - st.y : st.y - f.hi) / Number(process.env.LATE)) > f.end) return plain();
            if (process.env.HOLDNEAR && (up ? f.lo - st.y : st.y - f.hi) > Number(process.env.HOLDNEAR)) return plain();
            if (up ? wp.y > f.hi : wp.y < f.lo) return soon(up ? f.hi - st.y : st.y - f.lo) ? hold() : plain();
            const near = up ? lane.lo : lane.hi;
            if (up ? near < f.lo : near > f.hi) return aim(near); // the lane on the player's side: ride its edge
            const far = up ? lane.hi : lane.lo;
            if ((up ? far > f.hi : far < f.lo) && !soon(Math.abs(far - st.y))) return aim(far);
            return hold();
        }
        // INSIDE the zone: out to the free edge before the firing (the waypoint past the zone: plainly, when in time)
        const wall = wallSideOf(lane, f, st.y);
        const clear = wp.y < f.lo ? st.y - f.lo : (wp.y > f.hi ? f.hi - st.y : Infinity);
        if (!soon(clear)) return plain();
        if (wall === null) return plain();
        if (!soon(Math.abs(wall - st.y))) return plain();
        return aim(wall);
    };
}
