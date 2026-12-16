#!/usr/bin/env node
// rules-lava-chain-measure: CAN A FORCED ARM CROSSING BE CROSSED HITLESS? (brief step 3), on the repo's JS engine.
//   node phases.mjs <lines.json> [--only=a,b] [--out=<dir>] [--write=best|all|none] [--waits=0-89]
// A line: { level, boot:[x,y] (the boot's top-left: the player spawns at +8,+8), hold, path:[[x,y] | [x,y,{phase:p}],…],
//           goal:{level, dst:[[cx,cy]…]}, maxTicks?, tol? }. A path point with {phase:p} is a STAND: the driver holds still
//           there until the next update's Game.time % 90 == p (waiting on safe ground, keyed to the chains' shared clock).
// For every wait W (default 0..89, the whole 90-tick cycle `TIME_PER_FRAME 45 x loops 2`), a fresh run is booted at `boot`
// on `level` with the holding (`wl.mjs`'s staging: the step-195 boot's seam, every arm flag cleared, then `hold`), stands
// still W ticks, then a closed-loop driver presses the axis keys toward each path point in turn (both axes at once, so
// diagonals are allowed, as the game allows: `Player.as:1525-1547`), until the last point. The engine is
// `tapeRunner.createRunForStaging` with `CONTACT_FIDELITY.lavaChainPlayerHit` (the `"Player"` arm of `LavaChain.reach`,
// default ON). Recorded per W: lava-chain hits, any other hit, the tick the goal is reached, and the keys (a tape).
// The answer per line: the set of W with 0 hits of any kind and the goal reached; its runs; the best W (centre of the
// longest run) and its SPARE = how many ticks the wait can move either way before a hit.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k, d = null) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE0 = l25Sets(R).deliveredSource;
// --drop=<type>[,<type>]: a MODEL-ONLY view with those entity types removed from every level record (e.g. lavarunner, to
// time the arms alone). Never used for a tape that is played: the game page keeps every body.
const DROP = new Set((arg('drop') ?? '').split(',').filter(Boolean));
const SOURCE = DROP.size ? (lv) => { const r = SOURCE0(lv); return { ...r, entities: r.entities.filter((e) => !DROP.has(e.type)) }; } : SOURCE0;
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
export const HOLD = { sword1: { hasSword: true }, ghostspear: { hasSpear: true }, shield2: { hasShield: true, hasDarkShield: true },
    naked: {}, suit: { hasDarkSuit: true } };
const EQUIP = { sword1: 'sword', ghostspear: 'spear' };
export function stagingFor(L) {
    const st = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
    const items = { ...st.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]);
    const slots = inventorySlotsFor(items);
    const equips = EQUIP[L.hold] ? [{ t: 0, slot: slots.indexOf(INVENTORY_ITEM_IDS[EQUIP[L.hold]]) }] : [];
    return { ...st, boot: { level: L.level, x: L.boot[0], y: L.boot[1] }, seam: { ...st.seam, items }, equips };
}
const AUTO_ARM = process.argv.includes('--auto-arm');
// centre-to-centre reach (px) of the auto-arm, from armline.mjs: sword = slash rect 16 ahead x 32 wide (`Player.as:899-951`),
// spear = 32 x 5 ahead (`Player.as:954-991`), shield = a bump on contact while moving
const ARM_REACH = { sword1: { dmax: 22, perp: 14, cool: 14, press: true }, ghostspear: { dmax: 38, perp: 8, cool: 12, press: true },
    shield2: { dmax: 20, perp: 8, cool: 6, press: false } };
export function runLine(L, W) {
    const staging = stagingFor(L);
    const run = createRunForStaging(staging, SOURCE);
    if (staging.equips.length) run.equipNow(staging.equips[0].slot);
    const keys = []; const tol = L.tol ?? 0.6; let k = 0; let reachedAt = null; let refused = null; const trail = [];
    let lastPress = -99; let swings = 0; const clearUsed = {};
    const inGoal = () => run.level === L.goal.level && L.goal.dst.some(([cx, cy]) => Math.floor(run.state.x / 16) === cx && Math.floor(run.state.y / 16) === cy);
    const max = W + (L.maxTicks ?? 400);
    for (let t = 0; t < max; t++) {
        const ks = new Set();
        if (t >= W && k < L.path.length) {
            const [tx, ty, opt] = L.path[k]; const dx = tx - run.state.x, dy = ty - run.state.y;
            // a STAND: once there, hold still until the NEXT update's Game.time % 90 is `opt.phase` (a phase-keyed wait,
            // the line still an open-loop tape: the game runs the same clock from the same boot)
            // {clear: D, cap: N} (with --auto-arm): also stand there while a live chaser is within D px, at most N ticks
            // in all at that stand, so the weapon deals with it before the crossing starts
            const near = opt?.clear && (clearUsed[k] ?? 0) < (opt.cap ?? 200) && (run.entities('chasers') ?? [])
                .some((c) => !c.destroy && !c.dying && Math.hypot(c.x - run.state.x, c.y - run.state.y) <= opt.clear);
            if (near && Math.abs(dx) <= tol && Math.abs(dy) <= tol) clearUsed[k] = (clearUsed[k] ?? 0) + 1;
            const holding = opt && Math.abs(dx) <= tol && Math.abs(dy) <= tol && Number.isFinite(run.gameTime)
                && (near || (opt.phase !== undefined && ((run.gameTime + 1) % 90) !== opt.phase));
            if (holding) { /* stand */ }
            else if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) { k += 1; t -= 1; if (k < L.path.length) continue; }
            else {
                if (dx > tol) ks.add('right'); else if (dx < -tol) ks.add('left');
                if (dy > tol) ks.add('down'); else if (dy < -tol) ks.add('up');
            }
        }
        if (t >= W && k >= L.path.length && inGoal()) { reachedAt = t; break; }
        // --auto-arm (rules-l72-chain-witness's armline.mjs AUTO-ARM, its reach table): a live chaser with no i-frames lined
        // up on an axis within the arm's reach: sword / spear face it and press primary the same tick (`Player.as:1561-1612`);
        // the Shield x2 steps toward it (the dark shield bumps a body its box meets while moving, `Player.as:1691-1709`).
        if (AUTO_ARM && ARM_REACH[L.hold] && t - lastPress >= ARM_REACH[L.hold].cool) {
            const R0 = ARM_REACH[L.hold]; let best = null;
            for (const c of run.entities('chasers') ?? []) {
                if (c.destroy || c.dying || (c.hitsTimer ?? 0) > 0) continue;
                const dx = c.x - run.state.x, dy = c.y - run.state.y;
                const [along, perp, dir] = Math.abs(dx) >= Math.abs(dy) ? [Math.abs(dx), Math.abs(dy), dx > 0 ? 'right' : 'left'] : [Math.abs(dy), Math.abs(dx), dy > 0 ? 'down' : 'up'];
                if (perp > R0.perp || along > R0.dmax) continue;
                if (!best || along < best.along) best = { along, dir };
            }
            if (best) { ks.clear(); ks.add(best.dir); if (R0.press) ks.add('primary'); lastPress = t; swings += 1; }
        }
        keys.push(ks);
        try { run.advance(ks); } catch (e) { refused = { t, why: String(e.message).slice(0, 200) }; break; }
        trail.push([t, +run.state.x.toFixed(2), +run.state.y.toFixed(2), run.gameTime]);
    }
    const hits = run.playerHits;
    return { W, keys, staging, reachedAt, refused, chainHits: hits.filter((h) => h.source === 'lavachain'), otherHits: hits.filter((h) => h.source !== 'lavachain'),
        swings, end: { level: run.level, x: +run.state.x.toFixed(2), y: +run.state.y.toFixed(2) }, trail, gameTimeAtBoot: trail[0] ? trail[0][3] - 1 : null };
}
function runs(ws) { const out = []; let a = null, p = null; for (const w of ws) { if (a === null) a = w; else if (w !== p + 1) { out.push([a, p]); a = w; } p = w; } if (a !== null) out.push([a, p]); return out; }
if (import.meta.url === `file://${process.argv[1]}`) {
    const lines = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    const only = arg('only')?.split(',');
    const [w0, w1] = (arg('waits', '0-89')).split('-').map(Number);
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    const summary = {};
    for (const [name, L] of Object.entries(lines)) {
        if (name.startsWith('_') || (only && !only.includes(name))) continue;
        const rows = [];
        for (let W = w0; W <= w1; W++) rows.push(runLine(L, W));
        const ok = rows.filter((r) => r.reachedAt !== null && !r.refused && r.chainHits.length === 0 && r.otherHits.length === 0).map((r) => r.W);
        const rr = runs(ok); const best = rr.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0] ?? null;
        const bestW = best ? Math.floor((best[0] + best[1]) / 2) : null;
        const spare = best ? Math.min(bestW - best[0], best[1] - bestW) : null;
        const hitW = rows.filter((r) => r.chainHits.length > 0).map((r) => r.W);
        const crossTicks = rows.find((r) => r.W === bestW)?.reachedAt - (bestW ?? 0);
        const s = { level: L.level, hold: L.hold, safeWaits: ok.length, of: rows.length, safeRuns: runs(ok), chainHitWaits: runs(hitW),
            otherHitWaits: runs(rows.filter((r) => r.otherHits.length).map((r) => r.W)), refusedWaits: runs(rows.filter((r) => r.refused).map((r) => r.W)),
            notReached: runs(rows.filter((r) => r.reachedAt === null && !r.refused).map((r) => r.W)), bestW, spare, crossTicks,
            gameTimeAtBoot: rows[0]?.gameTimeAtBoot, firstRefusal: rows.find((r) => r.refused)?.refused ?? null,
            firstOtherHit: rows.find((r) => r.otherHits.length)?.otherHits[0] ?? null };
        summary[name] = s;
        console.log('PHASES', name, JSON.stringify(s));
        if (out && arg('write', 'best') !== 'none') {
            const pick = arg('write', 'best') === 'all' ? rows : [rows.find((r) => r.W === bestW), rows.find((r) => r.W === (L.controlW ?? hitW[Math.floor(hitW.length / 2)]))].filter(Boolean);
            for (const r of pick) {
                const tn = `${name}.W${r.W}`;
                const tape = buildStagedTape({ staging: r.staging, perTick: r.keys, name: tn });
                writeFileSync(join(out, `${tn}.tape.json`), JSON.stringify(tape));
                writeFileSync(join(out, `${tn}.meta.json`), JSON.stringify({ level: L.goal.level, dst: L.goal.dst, line: name, W: r.W,
                    model: { reachedAt: r.reachedAt, chainHits: r.chainHits.map((h) => h.t), otherHits: r.otherHits.map((h) => [h.t, h.source]), end: r.end } }));
            }
        }
    }
    if (out) writeFileSync(join(out, 'phases-summary.json'), JSON.stringify(summary, null, 1));
}
