/**
 * axeTurnSide — ⛓⛓⛓ SEEDLING HAMMER-PHASE AXE TURN SIDE: THE AXE ARM'S CORRIDOR ROUND THE OTHER SIDE OF THE HUB,
 * THE SIDE THE BLADE TURNS TOWARD (`AXE_TURN_SIDE`, ON by default).
 *
 * ⚖ The user approved the slice on 2026-12-06 (*"L101 axe wall (Recommended)"*): the next spinning-axe wall, the L101
 * leg `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96`, refused on `spinningaxe@80,224` at every budget.
 *
 * MEASURED (report `seedling-hammer-l101-axe.md` §3, §6): the planner's corridor goes round the hub AGAINST the blade's
 * turn (its angle round the hub falls while the blade's rises), so the blade's angle relative to the walk turns by the
 * walk's own turn PLUS the blade's: no stall of it is clean (the stall search's 286 previews; the hub-hug's 630, which
 * pulls the same side's bend). The corridor round the other side of the hub, the same length, turns WITH the blade:
 * the solver's own walker crosses it clean at 18 of 72 stalls, and the game crosses it hitless (GAME YES ×2). No rung
 * offered it: the stall search and the hub-hug vary only time and the bend's distance from the hub on the planner's
 * side, and the bent-via search orders its vias by planned length plus the straight line home, so the vias on the
 * planner's own corridor (each one the planner's corridor again) come first, and its leg bound was spent before a via
 * on the other side was asked.
 *
 * ON: asked by the AXE arm before the hub-hug and the stall search, only when the planner's corridor turns round a hit
 * axe's hub against the blade: the candidates are the corridors `from → v → aim`, each leg the planner's own, for every
 * lattice cell `v` the planner can stand on inside a hit axe's reach, kept when the corridor turns round every hit
 * axe's hub WITH its blade, deduplicated, shortest first (ties by the via's y, then x), at most `maxCandidates`. Each is
 * handed to the caller's `certify` — the bent-via search's own certificate (the walk as it stands, then the stall
 * search) — and the first certified one is the arm's dodge, driven by the arm's own code. Nothing else changes.
 *
 * Nothing here reads a level, a coordinate or a class name: the axes the probe named (their hub and `rate`), the
 * corridor, the caller's planner and walkability test, and `SPINNING_AXE`'s geometry (the model's own blade length).
 *
 * ⛓ THE THREAD: read inside `solveSegment`'s ladder (solverBot), i.e. the page's SOLVE WORKER and node; no main-thread
 * mapper reads it, so the worker's env channel (`?seedlingSolverEnv=SEEDLING_AXE_TURN_SIDE=0`) is the whole page wiring.
 * `withAxeTurnSide(enabled, fn)` for a row or a witness. OFF nothing here is read.
 */
import { SPINNING_AXE } from './solverView.js';

// ON with the other five L102-L104 switches (⚖ the maintainer 2026-12-16: on if no route is lost and no hit appears); `SEEDLING_AXE_TURN_SIDE=0` turns it off.
export const AXE_TURN_SIDE = {
    enabled: globalThis.process?.env?.SEEDLING_AXE_TURN_SIDE !== '0',
    /** the reach a turn is counted in: the blade's length plus this margin, px (`AXE_HUB_HUG.hubMargin`'s value) */
    reachMargin: 5,
    /** the step the corridor is sampled at when its turn is measured, px */
    sampleStep: 1,
    /** the most turn-side corridors certified per ask */
    maxCandidates: 8,
};
export const AXE_TURN_SIDE_DEFAULT = true;

/** The instrument (ON only): `asked` (against-turn corridors), `candidates` (summed), `crossed` (certified dodges). */
export const AXE_TURN_SIDE_COUNTS = { asked: 0, candidates: 0, crossed: 0, rows: [] };

export function resetAxeTurnSideCounts() {
    AXE_TURN_SIDE_COUNTS.asked = 0;
    AXE_TURN_SIDE_COUNTS.candidates = 0;
    AXE_TURN_SIDE_COUNTS.crossed = 0;
    AXE_TURN_SIDE_COUNTS.rows.length = 0;
}

/** Record one decision (the last 32). */
export function noteAxeTurnSide(row) {
    AXE_TURN_SIDE_COUNTS.rows.push(row);
    if (AXE_TURN_SIDE_COUNTS.rows.length > 32) AXE_TURN_SIDE_COUNTS.rows.shift();
}

/** Run `fn` with `AXE_TURN_SIDE` set to `enabled`, restoring the previous value (`withAxeHubHug`'s shape). */
export function withAxeTurnSide(enabled, fn) {
    const was = AXE_TURN_SIDE.enabled;
    AXE_TURN_SIDE.enabled = enabled === true;
    const restore = () => { AXE_TURN_SIDE.enabled = was; };
    try {
        const out = fn();
        if (out && typeof out.then === 'function') return out.finally(restore);
        restore();
        return out;
    } catch (e) {
        restore();
        throw e;
    }
}

/**
 * The sign of the blade's turn in screen angle (`atan2(dy, dx)`, y down): `axeLine` draws the blade at `−rate·u`
 * degrees, so a negative `rate` turns it toward +angle. 0 for an axe that does not turn.
 */
export function bladeTurnSign(axe) {
    return Math.sign(-Number(axe.rate ?? 0)) || 0;
}

/**
 * The walk's signed turn round the hub `(cx, cy)`, radians: the polyline `from → wps…` sampled every `sampleStep` px,
 * the angle `atan2(y − cy, x − cx)` unwrapped between consecutive samples, summed over the steps whose both ends lie
 * within the blade's length plus `reachMargin` of the hub. Positive turns toward +angle (the sense `bladeTurnSign`
 * reports). Pure.
 */
export function axeTurn(from, wps, axe) {
    const reach = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin;
    const step = AXE_TURN_SIDE.sampleStep;
    let turn = 0;
    let prev = null;
    let at = from;
    const visit = (x, y) => {
        const d = Math.hypot(x - axe.cx, y - axe.cy);
        const inside = d <= reach && d > 0;
        const a = inside ? Math.atan2(y - axe.cy, x - axe.cx) : null;
        if (a !== null && prev !== null) {
            let da = a - prev;
            while (da > Math.PI) da -= 2 * Math.PI;
            while (da < -Math.PI) da += 2 * Math.PI;
            turn += da;
        }
        prev = a;
    };
    visit(at.x, at.y);
    for (const w of wps) {
        const len = Math.hypot(w.x - at.x, w.y - at.y);
        const n = Math.max(1, Math.ceil(len / step));
        for (let i = 1; i <= n; i += 1) visit(at.x + (w.x - at.x) * (i / n), at.y + (w.y - at.y) * (i / n));
        at = w;
    }
    return turn;
}

/** Does the corridor turn round ANY of `axes` against its blade (a turn of the opposite sign)? */
export function turnsAgainst(from, wps, axes) {
    return axes.some((a) => bladeTurnSign(a) !== 0 && axeTurn(from, wps, a) * bladeTurnSign(a) < 0);
}

/** Does the corridor turn round EVERY one of `axes` with its blade (or not at all)? */
export function turnsWith(from, wps, axes) {
    return axes.every((a) => axeTurn(from, wps, a) * bladeTurnSign(a) >= 0);
}

/**
 * The centres of the lattice cells (`pitch` px, `cols` × `rows`) within the blade's length plus `reachMargin` of any of
 * `axes`' hubs: the vias `turnSideCandidates` asks. Pure.
 */
export function viasNear(axes, pitch, cols, rows) {
    const reach = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin;
    const out = [];
    for (let ny = 0; ny < rows; ny += 1) {
        for (let nx = 0; nx < cols; nx += 1) {
            const c = { x: nx * pitch + pitch / 2, y: ny * pitch + pitch / 2 };
            if (axes.some((a) => Math.hypot(c.x - a.cx, c.y - a.cy) <= reach)) out.push(c);
        }
    }
    return out;
}

/**
 * The turn-side candidates: for every via `v` of `vias` (the caller's lattice cells the planner can stand on) inside a
 * hit axe's reach, the corridor `plan(from, v, false) ++ plan(v, aim, true)` (`plan` returns waypoints or null; the
 * flag says whether the leg ends at the aim), kept when it `turnsWith` every axe, differs from `corridor`, and is not a
 * repeat. Ordered by length, then the via's y, then x; at most `AXE_TURN_SIDE.maxCandidates`.
 * Returns `[{wps, via, length}, …]`. Pure apart from `plan`.
 */
export function turnSideCandidates({ from, aim, corridor, axes, vias, plan }) {
    const reach = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin;
    const key = (wps) => wps.map((w) => `${w.x},${w.y}`).join(' ');
    const seen = new Set([key(corridor)]);
    const out = [];
    const near = vias.filter((v) => axes.some((a) => Math.hypot(v.x - a.cx, v.y - a.cy) <= reach))
        .sort((p, q) => (p.y - q.y) || (p.x - q.x));
    for (const v of near) {
        const head = plan(from, v, false);
        if (!head || head.length === 0) continue;
        const tail = plan(v, aim, true);
        if (!tail) continue;
        const wps = [...head, ...tail];
        const k = key(wps);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!turnsWith(from, wps, axes)) continue;
        let length = 0;
        let at = from;
        for (const w of wps) { length += Math.hypot(w.x - at.x, w.y - at.y); at = w; }
        out.push({ wps, via: { x: v.x, y: v.y }, length });
    }
    out.sort((p, q) => (p.length - q.length) || (p.via.y - q.via.y) || (p.via.x - q.via.x));
    return out.slice(0, AXE_TURN_SIDE.maxCandidates);
}
