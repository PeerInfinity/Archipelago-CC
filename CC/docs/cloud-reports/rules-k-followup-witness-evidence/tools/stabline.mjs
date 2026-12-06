#!/usr/bin/env node
// rules-k-followup-witness: "STAB FIRST" lines for a Rule-K row whose lane meets a LavaTrap's reach, held by ONE arm and NO
// Dark Suit. Generic over levels (no level literal):
//   - the traps are the producer's own line-cut pulls (`playthroughLavaTrapPulls`: tile, `always`, `from` = the disc);
//   - the route is boot -> the row's source -> its destination (BFS over the cells the holding may enter, as armline.mjs);
//   - a trap must die first when its tile is the source (a no-suit player stands there only on a dead trap) or its disc
//     meets the route; the order is the route's;
//   - a kill spot is the trap centre + k px on one of its 4 axes, k in --k (default 35: inside every Spear window rule T
//     derives, `seedlingTrapTongueGuard.cardinalKillSpots`, E/W/S 33..37, N 33..39), int(distance) > chompRange 32
//     (`LavaTrap.as:21,81-82`) from EVERY live trap, on a tile the holding may enter. The player walks to a point 8 px
//     further out on the same axis, then steps toward the trap onto the spot, so `direction` faces it (`Player.as:1625-1645`:
//     direction follows the velocity), and presses primary; the stab is `Player.as:954-991` (32 x 5 ahead, damage 2,
//     `spearDamage`); a LavaTrap has the Enemy defaults (`hitsMax 3`, `hitsTimerMax 30`, `Enemy.as:22-24`), so it dies on
//     the 2nd stab >= 31 ticks after the 1st (`Enemy.as:146-160`) and its `update` returns on "die" (`LavaTrap.as:51-54`);
//   - between the stabs the player stands; an auto-arm (armline.mjs's) stabs any LavaRunner that lines up; before the 2nd
//     stab the facing is re-checked and re-made the same way;
//   - the model cannot place a LavaTrap (levelRun refuses a body inside one), so the MODEL runs on the level with its
//     LavaTraps removed: it prices the walk and the chasers; the GAME (wl.mjs, fresh page, the traps live) judges.
//
//   node tools/stabline.mjs --level=78 --pair=r3c9-r8c8 --hold=ghostspear --out=<dir> [--boots=x,y;x,y] [--write=clean|all]
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rowGeometry, walkable, bfs, HOLD } from './armline.mjs';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { parseTape, inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const CHOMP = 32;
const UNIT = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
const DIRN = { 0: 'right', 1: 'up', 2: 'left', 3: 'down' };
const REACH = { sword: { dmax: 22, perp: 14 }, spear: { dmax: 38, perp: 8 } };
const ARM_OF = { sword1: 'sword', ghostspear: 'spear' };
const T = 16;

// the model's level source: the row's level WITHOUT its LavaTraps (header)
const noTraps = (lv) => (n) => { const L = SOURCE(n); return n === lv ? { ...L, entities: (L.entities ?? []).filter((e) => e.type !== 'lavatrap') } : L; };

export function author(L) {
    const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[L.hold]); if (L.suit) items.hasDarkSuit = true;
    const arm = ARM_OF[L.hold];
    const staging = { ...BASE, boot: L.boot, seam: { ...BASE.seam, items } };
    const slots = inventorySlotsFor(items);
    const equipId = arm === 'sword' ? INVENTORY_ITEM_IDS.sword : INVENTORY_ITEM_IDS.spear;
    const equips = [{ t: 0, slot: slots.indexOf(equipId) }];
    const run = createRunForStaging(staging, noTraps(L.boot.level));
    run.equipNow(equips[0].slot);
    const keys = []; const trail = [];
    let contacts = 0; let firstContact = null; let lastHits = 0; let lastPress = -99; let presses = 0; const stabs = [];
    const startLevel = run.level;
    const dstSet = new Set(L.dst);
    const live = () => (run.entities('chasers') ?? []).filter((c) => !c.destroy && !c.dying);
    const inDst = () => run.level === startLevel && dstSet.has(`${Math.floor(run.state.x / T)},${Math.floor(run.state.y / T)}`);
    const W = L.arm;
    const raw = (k) => {
        if (k.includes('primary')) { lastPress = keys.length; presses++; }
        keys.push(new Set(k)); run.advance(new Set(k));
        const drown = run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning);
        const newHit = run.playerHits.length > lastHits; lastHits = run.playerHits.length;
        if (newHit || drown) { contacts++; if (!firstContact) firstContact = { t: keys.length - 1, src: newHit ? `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}` : 'drown', at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        if (L.trace) trail.push(`${keys.length - 1} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) d${run.state.direction} ${live().filter((c) => Math.hypot(c.x - run.state.x, c.y - run.state.y) < 90).map((c) => `${c.tag}(${c.x.toFixed(0)},${c.y.toFixed(0)} h${c.hits ?? 0} ht${c.hitsTimer ?? 0})`).join(' ')} ${k.join('+')}${newHit ? ' HIT' : ''}`);
    };
    // the auto-arm against the chasers (armline.mjs's): a live chaser with i-frames <= ht lined up within the arm's window
    const autoDir = () => {
        if (keys.length - lastPress < (arm === 'spear' ? 11 : 14)) return null;
        let best = null;
        for (const c of live()) {
            if ((c.hitsTimer ?? 0) > W.ht) continue;
            const dx = c.x - run.state.x; const dy = c.y - run.state.y;
            const [along, perp, dir] = Math.abs(dx) >= Math.abs(dy) ? [Math.abs(dx), Math.abs(dy), dx > 0 ? 'right' : 'left'] : [Math.abs(dy), Math.abs(dx), dy > 0 ? 'down' : 'up'];
            if (perp > W.perp || along > W.dmax) continue;
            if (!best || along < best.along) best = { along, dir };
        }
        return best?.dir ?? null;
    };
    // the press faces the body: a one-tick step that way unless already facing it; the step is skipped (no press) when it
    // would put the player's centre on a cell the holding may not enter (lava, for a no-suit holder)
    const okCells = new Set(L.okCells ?? []);
    const stepOk = (d) => { if (!okCells.size || DIRN[run.state.direction] === d) return true; const [ux, uy] = UNIT[d]; return okCells.has(`${Math.floor((run.state.x + ux * 7) / T)},${Math.floor((run.state.y + uy * 7) / T)}`); };
    const tick = (k, walking = true) => {
        const d = autoDir();
        if (d && stepOk(d)) { raw(DIRN[run.state.direction] === d ? ['primary'] : [d, 'primary']); return; }
        // DUEL: a live body with no i-frames within L.duel px stops the walk (stand, the auto-arm fires as it lines up)
        if (walking && L.duel && duelUsed < 240) {
            const near = live().filter((c) => (c.hitsTimer ?? 0) <= 0 && Math.hypot(c.x - run.state.x, c.y - run.state.y) <= L.duel)
                .sort((a, b) => Math.hypot(a.x - run.state.x, a.y - run.state.y) - Math.hypot(b.x - run.state.x, b.y - run.state.y));
            if (near.length) {
                duelUsed++;
                // .al: step on the MINOR axis toward the nearest body, so it comes in on the arm's axis (if the cell allows)
                if (L.align) {
                    const c = near[0]; const dx = c.x - run.state.x; const dy = c.y - run.state.y;
                    const d = Math.abs(dx) >= Math.abs(dy) ? (Math.abs(dy) > 3 ? (dy > 0 ? 'down' : 'up') : null) : (Math.abs(dx) > 3 ? (dx > 0 ? 'right' : 'left') : null);
                    if (d) { const [ux, uy] = UNIT[d]; if (!okCells.size || okCells.has(`${Math.floor((run.state.x + ux * 7) / T)},${Math.floor((run.state.y + uy * 7) / T)}`)) { raw([d]); return; } }
                }
                raw([]); return;
            }
        }
        raw(k);
    };
    let duelUsed = 0;
    const stop = () => contacts > 0;
    const drive = ([tx, ty], tol = 0.75, max = 300, arm_ = true) => {
        for (let i = 0; i < max; i++) {
            if (stop()) return false;
            const dx = tx - run.state.x; const dy = ty - run.state.y;
            if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return true;
            const k = [];
            if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left');
            if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
            // a gated plant/obstacle (a cell the arm opens, e.g. `any(hasSword, hasSpear)`): no progress for 4 ticks while
            // pressing -> face it and press primary (the arm cuts it, `Player.as` slash/spear `hitables`)
            const p0 = [run.state.x, run.state.y];
            arm_ ? tick(k) : raw(k);
            if (Math.hypot(run.state.x - p0[0], run.state.y - p0[1]) < 0.05 && k.length) { if (++noProg >= 4 && keys.length - lastPress >= 11) { raw([k.at(-1), 'primary']); noProg = 0; } } else noProg = 0;
        }
        return false;
    };
    let noProg = 0;
    const settle = (n = 6) => { for (let i = 0; i < n && !stop(); i++) tick([], false); };
    // face the trap from the spot: out to the approach point, then in to the spot (no auto-arm on the last steps)
    const face = (s) => {
        const dist = () => Math.hypot(run.state.x - s.c[0], run.state.y - s.c[1]);
        const ok = () => DIRN[run.state.direction] === s.facing && Math.floor(dist()) > CHOMP && Math.floor(dist()) <= s.k + 3;
        if (ok() && Math.abs(run.state.vx) < 0.05 && Math.abs(run.state.vy) < 0.05) return true;
        for (let tries = 0; tries < 4; tries++) {
            if (!drive(s.approach, 0.75)) return false;
            // settle on the approach point, then press TOWARD the trap only, releasing early enough that the slide stops
            // on the spot (never pressing away, so `direction` ends facing the trap)
            for (let i = 0; i < 12 && (Math.abs(run.state.vx) > 0.05 || Math.abs(run.state.vy) > 0.05); i++) raw([]);
            const lead = 1.5 + tries;
            for (let i = 0; i < 40 && dist() - s.k > lead && !stop(); i++) {
                const k = [s.facing];
                const perp = s.facing === 'left' || s.facing === 'right' ? s.c[1] - run.state.y : s.c[0] - run.state.x;
                if (Math.abs(perp) > 1.5) k.push(s.facing === 'left' || s.facing === 'right' ? (perp > 0 ? 'down' : 'up') : (perp > 0 ? 'right' : 'left'));
                raw(k);
            }
            for (let i = 0; i < 12 && (Math.abs(run.state.vx) > 0.05 || Math.abs(run.state.vy) > 0.05); i++) raw([]);
            if (stop()) return false;
            if (ok()) return true;
        }
        return false;
    };
    let stuck = null;
    for (const s of L.steps) {
        if (stop()) break;
        if (s.wait) for (let i = 0; i < s.wait && !stop(); i++) tick([]);
        else if (s.path) { for (const p of s.path) { if (!drive(p, s.tol ?? 0.75)) { stuck ??= `path@${p}`; break; } if (stop() || (s.toDst && inDst())) break; } }
        // PREKILL (the source's own trap, the boot standing inside its reach while its `wait` holds, `LavaTrap.as:26,81-82,
        // 101-103`): face it (one tick toward it), stab, stand gap-1 ticks, re-face if the auto-arm turned, stab again. The end
        // state is the one a no-suit holder arrives in at that source: the trap dead (it reaches the trap tile no other way)
        else if (s.prekill) {
            for (let n = 0; n < 2 && !stop(); n++) {
                if (DIRN[run.state.direction] !== s.prekill.facing) raw([s.prekill.facing]);
                for (let i = 0; i < 12 && (Math.abs(run.state.vx) > 0.05 || Math.abs(run.state.vy) > 0.05); i++) raw([]);
                while (keys.length - lastPress < 11) raw([]);
                raw(['primary']); stabs.push({ t: keys.length - 1, trap: s.prekill.id, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)], facing: DIRN[run.state.direction], prekill: true });
                if (n === 0) for (let i = 0; i < s.prekill.gap - 1 && !stop(); i++) tick([], false);
            }
        }
        else if (s.kill) {
            for (let n = 0; n < s.kill.hits && !stop(); n++) {
                if (!face(s.kill)) { stuck ??= `face ${s.kill.id}`; break; }
                raw(['primary']); stabs.push({ t: keys.length - 1, trap: s.kill.id, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)], facing: DIRN[run.state.direction] });
                if (n + 1 < s.kill.hits) for (let i = 0; i < s.kill.gap - 1 && !stop(); i++) tick([], false);
            }
            if (stuck) break;
            settle(s.kill.after ?? 4);
        }
    }
    if (!stop() && inDst()) for (let i = 0; i < 4; i++) raw([]);
    const tape = buildStagedTape({ staging: { ...staging, equips }, perTick: keys, name: L.name });
    const ok = contacts === 0 && inDst() && !stuck;
    return { tape, trail, row: { line: L.name, ticks: keys.length, verdict: ok ? 'MODEL-CLEAN' : contacts ? 'MODEL-NO (contact)' : stuck ? `MODEL-NO (stuck ${stuck})` : 'MODEL-NO (not at dst)',
        end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) }, contacts, firstContact, presses, stabs,
        pressHits: (run.chaserPressHits ?? []).filter?.((h) => h.landed).map((h) => `t${h.t}:${String(h.id)}:${h.killed ? 'KILL' : 'hit'}`).join(' ') } };
}

// ── the plan: which traps die, in which order, from which spot ────────────────────────────────────────────────────────
export function planRow(levelNo, pair, hold, { suit = false, boot, inert = [], strict = false }) {
    const geo = rowGeometry(levelNo, pair);
    const flags = { ...HOLD[hold], ...(suit ? { hasDarkSuit: true } : {}) };
    const ok = walkable(geo, { ...flags, hasWand: true, hasSword: true, hasSpear: !!flags.hasSpear, hasShield: true });
    const key = ([x, y]) => `${x},${y}`;
    const pulls = P.playthroughLavaTrapPulls(geo.level).map((p) => ({ id: key(p.tile), tile: p.tile, c: [p.tile[0] * T + T / 2, p.tile[1] * T + T / 2], disc: new Set(p.from.map(key)) }))
        .filter((t) => !inert.includes(t.id));   // --inert: a trap the boot stands inside (its `wait` holds while the player stays within chompRange)
    const src = geo.src.map(key); const dst = geo.dst.map(key);
    const p1 = bfs(ok, boot, src); if (!p1) return { error: `no path ${boot} -> src` };
    // --strict: the src -> dst leg walks the row's own CROSSING tiles (the analyzer's), not a detour through other sub-regions
    const okX = strict ? new Set([...src, ...dst, ...geo.crossing.map(key)]) : ok;
    const p2 = bfs(okX, p1.at(-1), dst); if (!p2) return { error: 'no path src -> dst' };
    const route = [...p1, ...p2.slice(1)];
    const first = (t) => { const i = route.findIndex((c) => t.disc.has(c) || c === t.id); return i < 0 ? Infinity : i; };
    const all = pulls.filter((t) => Number.isFinite(first(t))).sort((a, b) => first(a) - first(b));
    // the MINIMAL kill set: the shortest prefix of that order after which a route avoiding the survivors' discs exists (a
    // trap whose tile is the source is always in it: a no-suit player stands on a trap tile only when it is dead)
    const mustSrc = all.filter((t) => src.includes(t.id));
    let minimal = all;
    for (let n = 0; n <= all.length; n++) {
        const kill = [...new Set([...all.slice(0, n), ...mustSrc])];
        const live = pulls.filter((t) => !kill.includes(t));
        const avoid = new Set(live.flatMap((t) => [...t.disc, t.id]));
        const okL = new Set([...ok].filter((c) => !avoid.has(c) || c === boot));
        const q1 = bfs(okL, boot, src); const q2 = q1 && bfs(new Set([...okL].filter((c) => okX.has(c))), q1.at(-1), dst);
        if (q2) { minimal = kill.sort((a, b) => first(a) - first(b)); break; }
    }
    return { geo, ok, okX, pulls, kills: all, minimal, route, p1, p2, src, dst };
}

export function spotsFor(t, ok, liveTraps, ks) {
    const out = [];
    for (const [dir, [ux, uy]] of Object.entries(UNIT)) for (const k of ks) {
        const p = [t.c[0] + ux * k, t.c[1] + uy * k];
        const tile = `${Math.floor(p[0] / T)},${Math.floor(p[1] / T)}`;
        const appr = [p[0] + ux * 8, p[1] + uy * 8];
        const atile = `${Math.floor(appr[0] / T)},${Math.floor(appr[1] / T)}`;
        if (!ok.has(tile) || !ok.has(atile)) continue;
        if (liveTraps.some((o) => Math.floor(Math.hypot(p[0] - o.c[0], p[1] - o.c[1])) <= CHOMP || Math.floor(Math.hypot(appr[0] - o.c[0], appr[1] - o.c[1])) <= CHOMP)) continue;
        // facing = toward the trap
        const facing = { right: 'left', left: 'right', down: 'up', up: 'down' }[dir];
        out.push({ id: t.id, c: t.c, p, approach: appr, tile, atile, facing, k, axis: dir });
    }
    return out;
}

if (process.argv[1]?.endsWith('stabline.mjs')) {
    const levelNo = +arg('level'); const pair = arg('pair'); const hold = arg('hold') ?? 'ghostspear';
    const suit = arg('suit') === '1';
    const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
    const g0 = rowGeometry(levelNo, pair);
    const bootpx = arg('bootpx')?.split(',').map(Number);   // a pixel boot (boot.x/y as the tape stages them; the centre is +8)
    const boots = bootpx ? [`${Math.floor((bootpx[0] + 8) / T)},${Math.floor((bootpx[1] + 8) / T)}`] : arg('boots') ? arg('boots').split(';') : [...new Set(g0.doors.map(([x, y]) => `${x},${y}`))];
    const prekill = arg('prekill') ? arg('prekill').split(';') : [];
    const inert = [...(arg('inert') ? arg('inert').split(';') : []), ...prekill];
    const strict = arg('strict') === '1';
    const ks = (arg('k') ?? '34,35,36').split(',').map(Number);
    const armC = ARM_OF[hold];
    const ARMS = []; for (const ht of [0, 12]) for (const f of [0.6, 1]) ARMS.push({ ht, dmax: Math.round(REACH[armC].dmax * f), perp: REACH[armC].perp, tag: `a${ht}.${Math.round(REACH[armC].dmax * f)}` });
    const C = (c) => c.split(',').map((v) => +v * T + T / 2);
    const lines = {};
    for (const b of boots) {
        const plan = planRow(levelNo, pair, hold, { suit, boot: b, inert, strict });
        if (plan.error) { console.log('NOPLAN', b, plan.error); continue; }
        console.log('PLAN', JSON.stringify({ boot: b, kills: plan.kills.map((t) => t.id), minimal: plan.minimal.map((t) => t.id), route: plan.route }));
        const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
        const sets = (plan.minimal.length < plan.kills.length ? [['m', plan.minimal], ['a', plan.kills]] : [['a', plan.kills]]);
        // --perm=1: every kill ORDER of the set (the route's order first)
        const ordered = arg('perm') === '1' ? sets.flatMap(([tag, ks]) => perms(ks).map((p, i) => [i ? `${tag}${i}` : tag, p])) : sets;
        for (const [setTag, killSet] of ordered) {
        // per kill: its spots (from every axis); a line takes one spot per trap (the product, capped)
        const live0 = [...plan.kills];
        const choices = []; const deadSoFar = [];
        for (const t of killSet) {
            const others = plan.pulls.filter((o) => o.id !== t.id && !deadSoFar.includes(o.id));
            const sp = spotsFor(t, plan.ok, others, ks);
            choices.push(sp); deadSoFar.push(t.id);
        }
        if (choices.some((c) => !c.length)) { console.log('NOSPOT', b, killSet.map((t, i) => `${t.id}:${choices[i].length}`).join(' ')); continue; }
        // the combos: every axis per trap with the middle k, plus each k on the first axis
        const axesOf = (sp) => [...new Set(sp.map((s) => s.axis))];
        let combos = [[]];
        for (const sp of choices) { const nx = []; for (const c of combos) for (const ax of axesOf(sp)) for (const k of ks) { const s = sp.find((q) => q.axis === ax && q.k === k); if (s) nx.push([...c, s]); } combos = nx; }
        if (combos.length > 64) combos = combos.filter((_, i) => i % Math.ceil(combos.length / 64) === 0);
        const [bx, by] = b.split(',').map(Number);
        for (const combo of combos) for (const a of ARMS) for (const Wt of [0, 30, 90]) for (const gap of [31]) for (const [duel, align] of [[0, false], [40, false], [40, true], [56, true]]) {
            // the walk: from the boot, to each spot's approach tile (BFS over the holding's cells, avoiding the discs of the traps
            // still alive), the kill, then on to the destination (the route after the source)
            const steps = [{ wait: Wt }]; let at = b; const dead = []; let bad = false;
            for (const id of prekill) {
                const [tx, ty] = id.split(',').map(Number); const c = [tx * T + T / 2, ty * T + T / 2];
                const p = [bootpx[0] + 8, bootpx[1] + 8]; const dx = c[0] - p[0]; const dy = c[1] - p[1];
                steps.push({ prekill: { id, c, gap, facing: Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up') } });
            }
            for (const s of combo) {
                const liveDiscs = new Set(plan.pulls.filter((o) => !dead.includes(o.id)).flatMap((o) => [...o.disc, o.id]));
                const okNow = new Set([...plan.ok].filter((c) => !liveDiscs.has(c) || c === s.atile || c === s.tile || c === at));
                const path = bfs(okNow, at, [s.atile]);
                if (!path) { bad = true; break; }
                steps.push({ path: path.slice(1).map(C) });
                steps.push({ kill: { ...s, hits: 2, gap } });
                dead.push(s.id); at = s.tile;
            }
            if (bad) continue;
            const liveDiscs = new Set(plan.pulls.filter((o) => !dead.includes(o.id)).flatMap((o) => [...o.disc, o.id]));
            const okNow = new Set([...plan.ok].filter((c) => !liveDiscs.has(c) || c === at));
            const pSrc = plan.src.includes(at) ? [at] : bfs(okNow, at, plan.src);
            const pDst = pSrc && bfs(new Set([...okNow].filter((c) => plan.okX.has(c))), pSrc.at(-1), plan.dst);
            if (!pDst) continue;
            const tail = [...pSrc.slice(1), ...pDst.slice(1)];
            steps.push({ path: tail.map(C), toDst: true });
            const name = `L${levelNo}.${pair}.${hold}${suit ? '+suit' : ''}.k${setTag}${strict ? 'x' : ''}${prekill.length ? 'p' : ''}.B${bootpx ? `p${bootpx.join('-')}` : `${bx}-${by}`}.${combo.map((s) => `${s.id.replace(',', '-')}${s.axis[0]}${s.k}`).join('_')}.${a.tag}.W${Wt}.g${gap}${duel ? `.D${duel}${align ? 'al' : ''}` : ''}`;
            lines[name] = { hold, suit, boot: { level: levelNo, x: bootpx ? bootpx[0] : bx * T, y: bootpx ? bootpx[1] : by * T }, dst: plan.dst, arm: a, steps, duel, align, okCells: [...plan.ok] };
        }
        }
    }
    console.log('GEO', JSON.stringify({ level: levelNo, pair, boots, lines: Object.keys(lines).length }));
    if (arg('only')) { const keep = new Set(arg('only').split(',')); for (const k of Object.keys(lines)) if (!keep.has(k)) delete lines[k]; }
    const tally = { tried: 0, clean: 0 }; const fc = {};
    for (const [name, L] of Object.entries(lines)) {
        try {
            const { tape, row, trail } = author({ name, ...L, trace: !!arg('trace') });
            tally.tried++; if (/CLEAN/.test(row.verdict)) tally.clean++;
            const k = row.firstContact ? row.firstContact.src.split(':')[0] : row.verdict; fc[k] = (fc[k] ?? 0) + 1;
            if (out && (/CLEAN/.test(row.verdict) || arg('write') === 'all')) {
                writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(tape));
                writeFileSync(join(out, `${name}.meta.json`), JSON.stringify({ level: levelNo, pair, hold, suit, dst: L.dst.map((c) => c.split(',').map(Number)), exitOk: false, model: row }));
            }
            console.log('SRCH', JSON.stringify(row));
            if (arg('trace')) console.log(trail.join('\n'));
        } catch (e) { tally.tried++; console.log('SRCH', JSON.stringify({ line: name, error: String(e.message).slice(0, 300) })); fc.error = (fc.error ?? 0) + 1; }
    }
    console.log('TALLY', JSON.stringify({ level: levelNo, pair, hold, ...tally, byOutcome: fc }));
}
